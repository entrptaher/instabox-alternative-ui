// The workspace's CI: GitHub Actions jobs that run on instabox machines, their
// numbers over a time range, one job, and the linked GitHub App installs.
import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { ApiError, api, retryRead, unwrap } from './client'
import { startForWorkspace } from './preload'
import type { QueryClient } from '@tanstack/react-query'
import type { Schemas } from './client'
import type { Lifecycle } from '#/lib/health'
import type { Prefs } from '#/lib/prefs'

export type CiJob = Schemas['GitHubJob']
export type CiJobList = Schemas['GitHubJobList']
export type CiJobDetail = Schemas['GitHubJobDetail']
export type CiStats = Schemas['GitHubJobStats']
export type CiInstall = Schemas['GitHubInstallation']
export type CiCounts = Schemas['GitHubJobCounts']

/** The state groups of the job list, as the API takes them. */
export const JOB_GROUPS = ['all', 'running', 'waiting', 'succeeded', 'failed'] as const
export type JobGroup = (typeof JOB_GROUPS)[number]

// ---------------------------------------------------------------------------
// The time range.

/** The ranges the toolbar offers. */
export const RANGES = ['1h', '6h', '24h', '7d', '30d'] as const
export type RangeKey = (typeof RANGES)[number]
export const DEFAULT_RANGE: RangeKey = '7d'

const SPANS: Record<RangeKey, { seconds: number; step: number; words: string }> = {
  '1h': { seconds: 3600, step: 300, words: 'in the last hour' },
  '6h': { seconds: 6 * 3600, step: 1800, words: 'in the last 6 hours' },
  '24h': { seconds: 86400, step: 3600, words: 'in the last 24 hours' },
  '7d': { seconds: 7 * 86400, step: 86400, words: 'in the last 7 days' },
  '30d': { seconds: 30 * 86400, step: 86400, words: 'in the last 30 days' },
}

/** What the stats and the job list are asked for: the start, an end (none: now), the size of a bar, the time zone of the days. */
export interface CiWindow {
  from: string
  to?: string
  step: number
  tz: string
  /** "in the last 7 days", "Dec 1 – Dec 5". */
  words: string
}

/** The time zone the days are counted in: this computer's, the same for the server's render and the browser. */
export const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

// The bar sizes a chosen range can have, in seconds: at most 60 bars.
const STEPS = [300, 900, 1800, 3600, 2 * 3600, 3 * 3600, 6 * 3600, 12 * 3600, 86400]

const shortDay = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' })

/**
 * The window of a range at `now`. A preset ends now; its start is rounded to
 * the size of a bar, so that the server's render and the browser ask for the
 * same window (and the same cache entry) within that time. A day range starts
 * at midnight, today included. `custom`: a range the user chose.
 */
export function windowOf(
  range: RangeKey,
  now: number,
  custom?: { from: string; to?: string },
): CiWindow {
  const tz = timeZone()
  if (custom) {
    const from = Date.parse(custom.from)
    const to = custom.to ? Date.parse(custom.to) : now
    const span = Math.max(to - from, 60_000) / 1000
    const step = STEPS.find((s) => span / s <= 60) ?? 86400
    const words = `${shortDay.format(from)} – ${custom.to ? shortDay.format(to) : 'now'}`
    return { from: new Date(from).toISOString(), to: custom.to, step, tz, words }
  }
  const { seconds, step, words } = SPANS[range]
  if (step === 86400) {
    const start = new Date(now)
    start.setHours(0, 0, 0, 0)
    start.setDate(start.getDate() - (seconds / 86400 - 1))
    return { from: start.toISOString(), step, tz, words }
  }
  const stepMs = step * 1000
  const from = Math.floor(now / stepMs) * stepMs - seconds * 1000 + stepMs
  return { from: new Date(from).toISOString(), step, tz, words }
}

// ---------------------------------------------------------------------------
// Reads.

const retry = retryRead

// A read the role may not make (403) or the server does not offer (404) is
// not tried again: the page says why.
const retryUnlessRefused = (failures: number, error: Error) =>
  !(error instanceof ApiError && (error.status === 403 || error.status === 404)) &&
  retryRead(failures, error)

export const ciStatsQuery = (orgId: string, w: CiWindow) =>
  queryOptions({
    queryKey: ['ci', 'stats', orgId, w.from, w.to ?? null, w.step, w.tz],
    queryFn: () =>
      unwrap(
        api.GET('/v1/orgs/{id}/github/stats', {
          params: {
            path: { id: orgId },
            query: { from: w.from, to: w.to, step: w.step, tz: w.tz },
          },
        }),
      ),
    retry,
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  })

export interface JobPage {
  group: JobGroup
  limit: number
  offset: number
}

export const ciJobsQuery = (orgId: string, w: CiWindow, page: JobPage) =>
  queryOptions({
    queryKey: ['ci', 'jobs', orgId, w.from, w.to ?? null, page.group, page.limit, page.offset],
    queryFn: () =>
      unwrap(
        api.GET('/v1/orgs/{id}/github/jobs', {
          params: {
            path: { id: orgId },
            query: {
              from: w.from,
              to: w.to,
              state: page.group,
              limit: page.limit,
              offset: page.offset,
            },
          },
        }),
      ),
    retry,
    placeholderData: keepPreviousData,
    // A running job changes its state: the list follows while the page is in view.
    refetchInterval: (query) =>
      query.state.data?.jobs.some((j) => j.state !== 'completed' && j.state !== 'refused' && j.state !== 'failed')
        ? 10_000
        : 60_000,
  })

export const ciJobQuery = (orgId: string, job: number) =>
  queryOptions({
    queryKey: ['ci', 'job', orgId, job],
    queryFn: () =>
      unwrap(
        api.GET('/v1/orgs/{id}/github/jobs/{job}', {
          params: { path: { id: orgId, job } },
        }),
      ),
    retry: retryUnlessRefused,
    refetchInterval: (query) => {
      const state = query.state.data?.job.state
      return state && state !== 'completed' && state !== 'refused' && state !== 'failed'
        ? 10_000
        : false
    },
  })

/** The linked installs of the GitHub App (the owner and admins only). */
export const ciInstallsQuery = (orgId: string) =>
  queryOptions({
    queryKey: ['ci', 'installs', orgId],
    queryFn: () =>
      unwrap(
        api.GET('/v1/orgs/{id}/github/installations', {
          params: { path: { id: orgId } },
        }),
      ).then((r) => r.installations),
    retry: retryUnlessRefused,
    staleTime: 60_000,
  })

export function useUnlinkInstall() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ orgId, installationId }: { orgId: string; installationId: number }) =>
      unwrap(
        api.DELETE('/v1/orgs/{id}/github/installations/{installationId}', {
          params: { path: { id: orgId, installationId } },
        }),
      ),
    onSettled: (_data, _error, { orgId }) =>
      queryClient.invalidateQueries({ queryKey: ['ci'], predicate: (q) => q.queryKey[2] === orgId }),
  })
}

// ---------------------------------------------------------------------------
// The loaders.

export interface CiSearch {
  range?: RangeKey
  from?: string
  to?: string
  state?: Exclude<JobGroup, 'all'>
  page?: number
  size?: number
}

/** The page size of the job history: the choices, and the default. */
export const PAGE_SIZES = [25, 50, 100] as const
export const DEFAULT_PAGE_SIZE = 50

export const pageOf = (search: CiSearch): JobPage => {
  const limit = search.size ?? DEFAULT_PAGE_SIZE
  return { group: search.state ?? 'all', limit, offset: ((search.page ?? 1) - 1) * limit }
}

export const windowOfSearch = (search: CiSearch, now: number) =>
  windowOf(
    search.range ?? DEFAULT_RANGE,
    now,
    search.from ? { from: search.from, to: search.to } : undefined,
  )

interface LoaderContext {
  context: { queryClient: QueryClient; prefs: Prefs }
}

/** CI: the numbers, the history and the installs are started, not waited for. */
export function loadCi({
  context: { queryClient, prefs },
  location,
}: LoaderContext & { location: { search: unknown } }) {
  const search = (location.search ?? {}) as CiSearch
  const w = windowOfSearch(search, Date.now())
  void startForWorkspace(queryClient, prefs, (orgId) => [
    queryClient.prefetchQuery(ciStatsQuery(orgId, w)),
    queryClient.prefetchQuery(ciJobsQuery(orgId, w, pageOf(search))),
    queryClient.prefetchQuery(ciInstallsQuery(orgId)),
  ])
}

/** One job: started, not waited for. */
export function loadCiJob({
  context: { queryClient, prefs },
  params,
}: LoaderContext & { params: { job: string } }) {
  const job = Number(params.job)
  if (!Number.isSafeInteger(job)) return
  void startForWorkspace(queryClient, prefs, (orgId) => [
    queryClient.prefetchQuery(ciJobQuery(orgId, job)),
  ])
}

// ---------------------------------------------------------------------------
// Words and numbers.

/** "5.6s", "12s", "4m 52s", "1h 12m": a length of time from seconds. */
export function seconds(s: number) {
  // Under 10 seconds a tenth tells two short waits apart: "0.3s", "5.6s".
  if (s < 9.95) return `${Math.round(s * 10) / 10}s`
  const n = Math.round(s)
  if (n < 60) return `${n}s`
  if (n < 3600) {
    const m = Math.floor(n / 60)
    const rest = n % 60
    return rest ? `${m}m ${rest}s` : `${m}m`
  }
  const h = Math.floor(n / 3600)
  const m = Math.floor((n % 3600) / 60)
  return m ? `${h}h ${m}m` : `${h}h`
}

/** Seconds between two times; undefined when one is missing. */
export const between = (from?: string, to?: string) =>
  from && to ? Math.max(0, (Date.parse(to) - Date.parse(from)) / 1000) : undefined

/** The parts of a job's time: until a runner is ready (instabox's part of the wait), the pickup (GitHub's), the run. */
export function timesOf(job: CiJob, now: number) {
  const nowIso = new Date(now).toISOString()
  const done = job.state === 'completed' || job.state === 'refused' || job.state === 'failed'
  return {
    ready: between(job.createdAt, job.readyAt),
    pickup: between(job.readyAt, job.startedAt),
    wait: between(job.createdAt, job.startedAt ?? (done ? undefined : nowIso)),
    run: between(job.startedAt, job.completedAt ?? (done ? undefined : nowIso)),
  }
}

/**
 * How a job's state reads, and its dot: under way (waiting, starting), live
 * (running), done and well (passed), failed, or ended otherwise (hollow).
 */
export function jobState(job: CiJob): { label: string; look: Lifecycle } {
  switch (job.state) {
    case 'waiting':
      return { label: 'Waiting', look: 'changing' }
    case 'starting':
      return { label: 'Starting', look: 'changing' }
    case 'started':
      return { label: 'Running', look: 'running' }
    case 'refused':
      return { label: 'Not started', look: 'error' }
    case 'failed':
      return { label: 'Failed to start', look: 'error' }
    case 'completed':
      switch (job.conclusion) {
        case 'success':
          return { label: 'Passed', look: 'paused' }
        case 'failure':
          return { label: 'Failed', look: 'error' }
        case 'timed_out':
          return { label: 'Timed out', look: 'error' }
        case 'cancelled':
          return { label: 'Cancelled', look: 'stopped' }
        case 'skipped':
          return { label: 'Skipped', look: 'stopped' }
        default:
          return {
            label: job.conclusion ? capitalizeWords(job.conclusion) : 'Done',
            look: 'stopped',
          }
      }
  }
}

const capitalizeWords = (s: string) => {
  const t = s.replace(/_/g, ' ')
  return t[0].toUpperCase() + t.slice(1)
}

/** "build / test": the workflow and the job, as GitHub names them. */
export const jobName = (job: CiJob) =>
  [job.workflow, job.job].filter(Boolean).join(' / ') || `Job ${job.id}`

/** How instabox learned that the job ended, in words. */
export const COMPLETION_WORDS: Record<NonNullable<CiJob['completionSource']>, string> = {
  webhook: 'GitHub reported it',
  runner_gone: 'Its machine left GitHub',
  runner_gone_timeout: 'Its machine left GitHub and was deleted 5 minutes later',
  github_api: 'instabox asked GitHub',
  access_lost: 'instabox lost access to GitHub and ended it',
}

/** The job's page on GitHub, where its log is: a check run's address is the job's. */
export const githubJobUrl = (job: CiJob) => `https://github.com/${job.repo}/runs/${job.id}`
