import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import {
  ArrowUpRight,
  Box,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { RadioGroup } from 'radix-ui'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { BarChart, BarChartSkeleton } from '#/components/charts'
import {
  Block,
  Blocks,
  CopyButton,
  Empty,
  ErrorNote,
  FilterInput,
  GroupSelect,
  GroupToggle,
  Hint,
  Loading,
  Page,
  PageHeader,
  Panel,
  RowActions,
  RowButton,
  SkeletonFields,
  SkeletonRows,
  SortHead,
  Spinner,
  StateText,
  StatBody,
  StatBodySkeleton,
  TABLE,
  Time,
  Toolbar,
  ToolbarEnd,
  share,
  timeValue,
  useSort,
} from '#/components/kit'
import { Step, Steps, useStep } from '#/components/steps'
import { Tile, Tiles, TilesMenu, useTiles } from '#/components/tiles'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#/components/ui/alert-dialog'
import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { Input } from '#/components/ui/input'
import { Label } from '#/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '#/components/ui/popover'
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import {
  DEFAULT_PAGE_SIZE,
  DEFAULT_RANGE,
  JOB_GROUPS,
  PAGE_SIZES,
  RANGES,
  ciInstallsQuery,
  ciJobsQuery,
  ciStatsQuery,
  githubJobUrl,
  jobName,
  jobState,
  loadCi,
  pageOf,
  seconds,
  timesOf,
  useUnlinkInstall,
  windowOfSearch,
} from '#/instabox/ci-queries'
import { ApiError, api, errorMessage, unwrap } from '#/instabox/client'
import { within, workspaceIdOf } from '#/instabox/preload'
import { machinesQuery } from '#/instabox/queries'
import { useDashboard } from '#/lib/dashboard'
import { specLabel } from '#/lib/format'
import { defaultLayout } from '#/lib/layouts'
import { renderNow } from '#/lib/now'
import { cn } from '#/lib/utils'
import type { UseQueryResult } from '@tanstack/react-query'
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'
import type { TileSpec } from '#/components/tiles'
import type {
  CiInstall,
  CiJob,
  CiJobList,
  CiSearch,
  CiStats,
  CiWindow,
  JobGroup,
  RangeKey,
} from '#/instabox/ci-queries'

const text = (v: unknown) => (typeof v === 'string' && v ? v : undefined)
const oneOf = <T extends string | number>(list: ReadonlyArray<T>, v: unknown) =>
  list.includes(v as T) ? (v as T) : undefined
const isoText = (v: unknown) => {
  const t = text(v)
  return t && Number.isFinite(Date.parse(t)) ? t : undefined
}
const positive = (v: unknown) => {
  const n = Number(v)
  return Number.isSafeInteger(n) && n > 1 ? n : undefined
}

const SETUP_STEPS = ['connect', 'size', 'run'] as const
type SetupStep = (typeof SETUP_STEPS)[number]

/** The page's address: the jobs in view, and during the first setup its step and the chosen size. */
interface Search extends CiSearch {
  step?: SetupStep
  machine?: string
}

function validateSearch(search: Record<string, unknown>): Search {
  const from = isoText(search.from)
  return {
    range: oneOf(RANGES, search.range),
    from,
    to: from ? isoText(search.to) : undefined,
    state: oneOf(JOB_GROUPS.slice(1) as Array<Exclude<JobGroup, 'all'>>, search.state),
    page: positive(search.page),
    size: oneOf(PAGE_SIZES, Number(search.size)),
    step: oneOf(SETUP_STEPS, search.step),
    machine: text(search.machine),
  }
}

export const Route = createFileRoute('/_app/ci/')({
  validateSearch,
  // The jobs answer decides the form of the page (the setup or the jobs), so
  // the first paint waits for it; the rest streams in.
  loader: async (ctx) => {
    loadCi(ctx)
    const { queryClient, prefs } = ctx.context
    const search = ctx.location.search as CiSearch
    await within(
      workspaceIdOf(queryClient, prefs).then(async (orgId) => {
        if (!orgId) return
        const jobs = ciJobsQuery(orgId, windowOfSearch(search, Date.now()), pageOf(search))
        await queryClient.prefetchQuery(jobs)
        if (mayBeFirst(queryClient.getQueryData(jobs.queryKey)))
          await queryClient.prefetchQuery(everQuery(orgId))
      }),
    )
  },
  head: () => ({ meta: [{ title: 'CI · instabox' }] }),
  component: CiPage,
})

/** No job in the range and none of the linked accounts: perhaps the workspace never had a job. */
const mayBeFirst = (list?: CiJobList) => !!list && list.counts.all === 0 && !list.setup.queued

/** One job of any time: whether the workspace ever had one. */
const everQuery = (orgId: string) =>
  queryOptions({
    queryKey: ['ci', 'jobs', orgId, 'ever'],
    queryFn: () =>
      unwrap(
        api.GET('/v1/orgs/{id}/github/jobs', {
          params: { path: { id: orgId }, query: { limit: 1 } },
        }),
      ),
    staleTime: 60_000,
  })

// The numbers in a row; the history under them, with the charts beside it;
// then why jobs wait, the sizes and the GitHub accounts. On a phone the numbers
// are two in a row, so that the history comes sooner.
const TILES = [
  { id: 'jobs', title: 'Jobs', size: 'fit', band: 0, column: 0, span: 3, half: true },
  { id: 'passrate', title: 'Pass rate', size: 'fit', band: 0, column: 1, span: 3, half: true },
  { id: 'run', title: 'Typical run', size: 'fit', band: 0, column: 2, span: 3, half: true },
  { id: 'wait', title: 'Typical wait', size: 'fit', band: 0, column: 3, span: 3, half: true },
  { id: 'history', title: 'Job history', size: 'fill', band: 1, column: 0, span: 8, main: true },
  { id: 'volume', title: 'Jobs over time', size: 'fit', band: 1, column: 1, span: 4, grow: true },
  { id: 'failures', title: 'Failure rate', size: 'fit', band: 1, column: 1, span: 4, grow: true },
  { id: 'waits', title: 'Why jobs wait', size: 'fit', band: 2, column: 0, span: 4 },
  { id: 'sizes', title: 'Sizes', size: 'fit', band: 2, column: 1, span: 4 },
  { id: 'github', title: 'GitHub', size: 'fit', band: 2, column: 2, span: 4 },
] as const satisfies ReadonlyArray<TileSpec>

// The history is why the user comes: its band has a height of its own (a dozen
// jobs) and the page scrolls, instead of the rows under it taking its room.
const BASE = defaultLayout(TILES)
BASE.bands[1].height = 640

const STATE_FILTERS: Array<{ value: JobGroup; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'running', label: 'Running' },
  { value: 'waiting', label: 'Waiting' },
  { value: 'succeeded', label: 'Passed' },
  { value: 'failed', label: 'Failed' },
]

const GROUPS = [
  { value: 'none', label: 'No groups', short: '' },
  { value: 'repo', label: 'Repository', short: 'Repository' },
  { value: 'workflow', label: 'Workflow', short: 'Workflow' },
  { value: 'branch', label: 'Branch', short: 'Branch' },
  { value: 'size', label: 'Size', short: 'Size' },
  { value: 'state', label: 'State', short: 'State' },
]
type GroupKey = 'none' | 'repo' | 'workflow' | 'branch' | 'size' | 'state'

const count = (n: number) => n.toLocaleString('en')

/** "large" for `instabox-large`: the size word; the label stays in the title. */
const sizeWord = (size?: string) => size?.replace(/^instabox-/, '')

/**
 * The time the windows are counted from: the render's instant (the server's,
 * while the browser hydrates), then the clock once a minute. A preset rounds
 * it to a bar, so the window only moves when a new bar starts.
 */
function useClock() {
  const [now, setNow] = useState(renderNow)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])
  return now
}

function CiPage() {
  const { org } = useDashboard()
  const search = Route.useSearch()
  const now = useClock()
  const w = useMemo(() => windowOfSearch(search, now), [search, now])
  const query = ciJobsQuery(org.id, w, pageOf(search))
  const jobs = useQuery({
    ...query,
    // During the setup the page follows closely: it turns into the jobs by itself.
    refetchInterval: (q) => {
      if (mayBeFirst(q.state.data)) return 10_000
      const usual = query.refetchInterval
      return typeof usual === 'function' ? usual(q) : usual
    },
  })
  const unsure = mayBeFirst(jobs.data)
  const ever = useQuery({ ...everQuery(org.id), enabled: unsure })
  const first = unsure && ever.data?.counts.all === 0

  // The numbers were loaded before the first job: they load again with it.
  const queryClient = useQueryClient()
  const was = useRef(first)
  useEffect(() => {
    if (was.current && !first) void queryClient.invalidateQueries({ queryKey: ['ci', 'stats', org.id] })
    was.current = first
  }, [first, org.id, queryClient])

  if (first) return <CiSetup list={jobs.data!} />
  if (unsure && ever.isPending)
    return (
      <Page>
        <PageHeader title="CI" />
        <Blocks>
          <Block span={8}>
            <Panel>
              <Loading />
            </Panel>
          </Block>
        </Blocks>
      </Page>
    )
  return <CiJobs jobs={jobs} window={w} />
}

function CiJobs({ jobs, window: w }: { jobs: UseQueryResult<CiJobList>; window: CiWindow }) {
  const { org } = useDashboard()
  const search = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const setSearch = (patch: Partial<CiSearch>) =>
    navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })

  const stats = useQuery(ciStatsQuery(org.id, w))
  const tiles = useTiles('ci', TILES, { columns: BASE })

  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<GroupKey>('none')
  const counts = jobs.data?.counts

  return (
    <Page>
      <PageHeader title="CI">
        <RangeControl
          search={search}
          window={w}
          onPreset={(range) =>
            setSearch({ range: range === DEFAULT_RANGE ? undefined : range, from: undefined, to: undefined, page: undefined })
          }
          onCustom={(from, to) => setSearch({ range: undefined, from, to, page: undefined })}
        />
      </PageHeader>
      <Toolbar>
        <FilterInput
          aria-label="Filter jobs"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <ToggleGroup
          type="single"
          variant="outline"
          aria-label="State"
          className="w-full sm:w-auto [&>*]:flex-auto max-sm:[&>*]:px-2 sm:[&>*]:flex-none"
          value={search.state ?? 'all'}
          onValueChange={(v) => {
            if (!v) return
            setSearch({ state: v === 'all' ? undefined : (v as Exclude<JobGroup, 'all'>), page: undefined })
          }}
        >
          {STATE_FILTERS.map((f) => (
            <ToggleGroupItem key={f.value} value={f.value}>
              {f.label}
              <span className="hidden text-xs font-normal text-subtle-foreground tabular-nums sm:inline">
                {counts ? count(counts[f.value]) : ''}
              </span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <GroupSelect
          options={GROUPS}
          value={group}
          onChange={(v) => setGroup(v as GroupKey)}
          fixed={GROUPS.length}
        />
        <ToolbarEnd>
          <TilesMenu tiles={tiles} />
        </ToolbarEnd>
      </Toolbar>
      <Tiles tiles={tiles}>
        <Tile id="jobs">
          <StatTile stats={stats} render={(s) => ({ value: count(s.jobs), context: w.words })} />
        </Tile>
        <Tile id="passrate">
          <StatTile
            stats={stats}
            render={(s) =>
              s.ran > 0
                ? { value: `${Math.round((s.passed / s.ran) * 100)}%`, context: `of ${count(s.ran)} jobs that ran` }
                : { value: '–', context: 'No job ran' }
            }
          />
        </Tile>
        <Tile id="run">
          <StatTile
            stats={stats}
            render={(s) =>
              s.run
                ? { value: <Typical s={s.run.p50} />, context: `90% under ${seconds(s.run.p90)}` }
                : { value: '–', context: 'No job ran' }
            }
          />
        </Tile>
        <Tile id="wait">
          <StatTile
            stats={stats}
            render={(s) =>
              s.wait
                ? { value: <Typical s={s.wait.p50} />, context: `90% under ${seconds(s.wait.p90)}` }
                : { value: '–', context: 'No job started' }
            }
          />
        </Tile>
        <Tile id="history">
          <History
            jobs={jobs}
            search={search}
            window={w}
            query={query}
            group={group}
            onClear={() => {
              setQuery('')
              setSearch({ state: undefined, page: undefined })
            }}
            onWider={() => setSearch({ range: '30d', from: undefined, to: undefined, page: undefined })}
            onPage={(p) => setSearch({ page: p > 1 ? p : undefined })}
            onSize={(size) =>
              setSearch({ size: size === DEFAULT_PAGE_SIZE ? undefined : size, page: undefined })
            }
          />
        </Tile>
        <Tile id="volume" action={stats.data && <span className="text-xs">{perWords(stats.data.step)}</span>}>
          <ChartBody stats={stats}>{(s) => <VolumeChart stats={s} />}</ChartBody>
        </Tile>
        <Tile id="failures" action={stats.data && <span className="text-xs">{perWords(stats.data.step)}</span>}>
          <ChartBody stats={stats}>{(s) => <FailureChart stats={s} />}</ChartBody>
        </Tile>
        <Tile id="waits">
          {stats.isPending ? (
            <SkeletonFields rows={5} />
          ) : stats.isError ? (
            <ErrorNote error={stats.error} onRetry={() => stats.refetch()} />
          ) : (
            <WaitTable stats={stats.data} />
          )}
        </Tile>
        <Tile id="sizes">
          {stats.isPending ? (
            <SkeletonRows rows={2} />
          ) : stats.isError ? (
            <ErrorNote error={stats.error} onRetry={() => stats.refetch()} />
          ) : (
            <SizesTable stats={stats.data} />
          )}
        </Tile>
        <Tile id="github">
          <GitHubInstalls orgId={org.id} list={jobs.data} />
        </Tile>
      </Tiles>
    </Page>
  )
}

// ---------------------------------------------------------------------------
// The time range: the presets, and a range the user chooses.

const RANGE_LABEL: Record<RangeKey, string> = {
  '1h': '1h',
  '6h': '6h',
  '24h': '24h',
  '7d': '7d',
  '30d': '30d',
}

/** A time for `<input type="datetime-local">`: local, to the minute. */
const localInput = (ms: number) => {
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function RangeControl({
  search,
  window: w,
  onPreset,
  onCustom,
}: {
  search: CiSearch
  window: CiWindow
  onPreset: (range: RangeKey) => void
  onCustom: (from: string, to?: string) => void
}) {
  const custom = !!search.from
  const [open, setOpen] = useState(false)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const valid = from && Number.isFinite(Date.parse(from)) && (!to || Date.parse(to) > Date.parse(from))
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ToggleGroup
        type="single"
        variant="outline"
        aria-label="Time range"
        value={custom ? '' : (search.range ?? DEFAULT_RANGE)}
        onValueChange={(v) => v && onPreset(v as RangeKey)}
      >
        {RANGES.map((r) => (
          <ToggleGroupItem key={r} value={r} className="tabular-nums">
            {RANGE_LABEL[r]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <Popover
        open={open}
        onOpenChange={(next) => {
          if (next) {
            // The fields start at the window in view.
            setFrom(localInput(Date.parse(w.from)))
            setTo(w.to ? localInput(Date.parse(w.to)) : '')
          }
          setOpen(next)
        }}
      >
        <PopoverTrigger asChild>
          <Button variant="outline" aria-pressed={custom} className={cn(custom && 'bg-accent-strong')}>
            <CalendarRange aria-hidden />
            {custom ? w.words : 'Custom'}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-80">
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault()
              if (!valid) return
              onCustom(new Date(from).toISOString(), to ? new Date(to).toISOString() : undefined)
              setOpen(false)
            }}
          >
            <div className="grid gap-2">
              <Label htmlFor="ci-from">From</Label>
              <Input id="ci-from" type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} required />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="ci-to">To</Label>
              <Input id="ci-to" type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} />
              <Hint>Empty: up to now.</Hint>
            </div>
            <div className="flex justify-end gap-2">
              {custom && (
                <Button type="button" variant="outline" onClick={() => (onPreset(DEFAULT_RANGE), setOpen(false))}>
                  Last 7 days
                </Button>
              )}
              <Button type="submit" disabled={!valid}>
                Show range
              </Button>
            </div>
          </form>
        </PopoverContent>
      </Popover>
    </div>
  )
}

// ---------------------------------------------------------------------------
// The numbers.

type StatsResult = UseQueryResult<CiStats>

function StatTile({
  stats,
  render,
}: {
  stats: StatsResult
  render: (s: CiStats) => { value: ReactNode; context: ReactNode }
}) {
  if (stats.isPending) return <StatBodySkeleton />
  if (stats.isError)
    return <StatBody value="–" context={<span title={errorMessage(stats.error)}>Could not load</span>} />
  const { value, context } = render(stats.data)
  return <StatBody value={value} context={context} />
}

/** "per day", "per hour", "per 5 min": the size of a bar. */
function perWords(step?: number) {
  if (!step || step >= 86400) return 'per day'
  if (step >= 3600) return step === 3600 ? 'per hour' : `per ${step / 3600} h`
  return `per ${step / 60} min`
}

const dayLabel = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' })
const clockLabel = new Intl.DateTimeFormat('en', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

/** The bars of the window, from `buckets` (a step) or `perDay` (the last 7 days). */
function barsOf(stats: CiStats) {
  const day = !stats.step || stats.step >= 86400
  if (stats.buckets?.length)
    return stats.buckets.map((b) => ({
      label: (day ? dayLabel : clockLabel).format(Date.parse(b.start)),
      passed: b.passed,
      failed: b.failed,
      other: b.other,
    }))
  return stats.perDay.map((d) => ({
    label: dayLabel.format(Date.parse(`${d.date}T12:00:00`)),
    passed: d.passed,
    failed: d.failed,
    other: d.other,
  }))
}

function ChartBody({
  stats,
  children,
}: {
  stats: StatsResult
  children: (stats: CiStats) => ReactNode
}) {
  if (stats.isError) return <ErrorNote error={stats.error} onRetry={() => stats.refetch()} />
  return (
    <div className="flex min-h-0 flex-1 flex-col px-(--pad) py-4">
      {stats.isPending ? (
        <div role="status" aria-label="Loading the chart" className="flex min-h-0 flex-1 flex-col">
          <BarChartSkeleton height="fill" />
        </div>
      ) : (
        children(stats.data)
      )}
    </div>
  )
}

function VolumeChart({ stats }: { stats: CiStats }) {
  const bars = barsOf(stats)
  return (
    <BarChart
      label="Jobs"
      series={[
        { key: 'passed', label: 'Passed', tone: 'muted' },
        { key: 'failed', label: 'Failed', tone: 'urgent' },
        { key: 'other', label: 'Other', tone: 'faint' },
      ]}
      points={bars.map((b) => ({ label: b.label, values: [b.passed, b.failed, b.other] }))}
      format={(n) => (Number.isInteger(n) ? count(n) : n.toFixed(1))}
      height="fill"
    />
  )
}

function FailureChart({ stats }: { stats: CiStats }) {
  const bars = barsOf(stats).map((b) => {
    const ran = b.passed + b.failed
    return { label: b.label, rate: ran ? (b.failed / ran) * 100 : 0, failed: b.failed, ran }
  })
  const pct = (n: number) => `${n < 10 && !Number.isInteger(n) ? n.toFixed(1) : Math.round(n)}%`
  return (
    <BarChart
      label="Failure rate"
      series={[{ key: 'rate', label: 'Failed', tone: 'urgent' }]}
      points={bars.map((b) => ({
        label: b.label,
        values: [b.rate],
        title: b.ran ? `${b.label}: ${pct(b.rate)} failed, ${b.failed} of ${b.ran} jobs that ran` : `${b.label}: no job ran`,
      }))}
      format={pct}
      height="fill"
      legend
    />
  )
}

/** A typical (median) length of time. */
const Typical = ({ s }: { s: number }) => <span title="Median">{seconds(s)}</span>

/** The last column in view of a narrow tile keeps the card's inset. */
const LAST = '@max-[22rem]/tile:pr-(--pad)'

/** When each step came after the job was queued, for the typical job; at the foot, the part of the wait that is GitHub's. */
function WaitTable({ stats }: { stats: CiStats }) {
  const w = stats.wait
  if (!w) return <Empty title="No wait yet">No job started in this range.</Empty>
  const steps: Array<[string, number | undefined, number | undefined]> = [
    ['Machine created', w.slot, undefined],
    ['Machine started', w.boot, undefined],
    ['Machine ready', w.ready?.p50, w.ready?.p90],
    ['GitHub assigns the job', w.handover, undefined],
    ['GitHub starts the job', w.p50, w.p90],
  ]
  const time = (s?: number) => (s === undefined ? '' : seconds(s))
  // In a narrow tile the long times go to the title of the typical one.
  const long = 'hidden @[22rem]/tile:table-cell'
  const under = (s?: number) => (s === undefined ? undefined : `90% under ${seconds(s)}`)
  return (
    <Table className={TABLE.fixed}>
      <TableHeader>
        <TableRow className={TABLE.headRow}>
          <TableHead className={TABLE.head} style={share(100)}>
            After the job is queued
          </TableHead>
          <TableHead title="Median" className={cn(TABLE.head, TABLE.num, LAST)} style={share(46)}>
            Typical
          </TableHead>
          <TableHead className={cn(TABLE.head, TABLE.num, long)} style={share(54)}>
            90% under
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {steps
          .filter(([, typical]) => typical !== undefined)
          .map(([label, typical, most]) => (
            <TableRow key={label} className={TABLE.row}>
              <TableCell className={cn(TABLE.cell, TABLE.clip)}>{label}</TableCell>
              <TableCell title={under(most)} className={cn(TABLE.cell, TABLE.num, LAST)}>
                {time(typical)}
              </TableCell>
              <TableCell className={cn(TABLE.cell, TABLE.num, long, 'text-muted-foreground')}>{time(most)}</TableCell>
            </TableRow>
          ))}
      </TableBody>
      {w.pickup && (
        <TableFooter>
          <TableRow className={TABLE.headRow}>
            <TableCell className={cn(TABLE.foot, TABLE.clip)} title="From a ready machine to the start of the job">
              GitHub’s part of the wait
            </TableCell>
            <TableCell title={under(w.pickup.p90)} className={cn(TABLE.foot, TABLE.num, LAST)}>
              {time(w.pickup.p50)}
            </TableCell>
            <TableCell className={cn(TABLE.foot, TABLE.num, long)}>{time(w.pickup.p90)}</TableCell>
          </TableRow>
        </TableFooter>
      )}
    </Table>
  )
}

function SizesTable({ stats }: { stats: CiStats }) {
  if (stats.bySize.length === 0) return <Empty title="No jobs in this range" />
  return (
    <Table className={TABLE.fixed}>
      <TableHeader>
        <TableRow className={TABLE.headRow}>
          <TableHead className={TABLE.head} style={share(70)}>
            Size
          </TableHead>
          <TableHead className={cn(TABLE.head, TABLE.num)} style={share(50)}>
            Jobs
          </TableHead>
          <TableHead title="Median" className={cn(TABLE.head, TABLE.num, LAST)} style={share(76)}>
            Typical wait
          </TableHead>
          <TableHead className={cn(TABLE.head, TABLE.num, 'hidden @[22rem]/tile:table-cell')} style={share(70)}>
            90% under
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {stats.bySize.map((s) => (
          <TableRow key={s.size} className={TABLE.row}>
            <TableCell title={s.size} className={cn(TABLE.cell, TABLE.clip)}>
              {sizeWord(s.size)}
            </TableCell>
            <TableCell className={cn(TABLE.cell, TABLE.num)}>{count(s.jobs)}</TableCell>
            <TableCell
              title={s.p90 === undefined ? undefined : `90% under ${seconds(s.p90)}`}
              className={cn(TABLE.cell, TABLE.num, LAST)}
            >
              {s.p50 === undefined ? '–' : seconds(s.p50)}
            </TableCell>
            <TableCell
              className={cn(TABLE.cell, TABLE.num, 'hidden text-muted-foreground @[22rem]/tile:table-cell')}
            >
              {s.p90 === undefined ? '–' : seconds(s.p90)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

// ---------------------------------------------------------------------------
// The job history.

const JOB_SORT = {
  name: (j: CiJob) => jobName(j),
  state: (j: CiJob) => jobState(j).label,
  repo: (j: CiJob) => j.repo,
  branch: (j: CiJob) => j.branch,
  commit: (j: CiJob) => j.commit,
  actor: (j: CiJob) => j.actor,
  size: (j: CiJob) => j.size,
  ready: (j: CiJob) => timesOf(j, renderNow()).ready,
  pickup: (j: CiJob) => timesOf(j, renderNow()).pickup,
  run: (j: CiJob) => timesOf(j, renderNow()).run,
  queued: (j: CiJob) => timeValue(j.createdAt),
}

const groupKeyOf = (j: CiJob, by: GroupKey) => {
  switch (by) {
    case 'repo':
      return j.repo
    case 'workflow':
      return j.workflow ?? 'No workflow'
    case 'branch':
      return j.branch ?? 'No branch'
    case 'size':
      return j.size ?? 'No size'
    case 'state':
      return jobState(j).label
    default:
      return ''
  }
}

const median = (values: Array<number | undefined>) => {
  const v = values.filter((x): x is number => x !== undefined).sort((a, b) => a - b)
  if (v.length === 0) return undefined
  const mid = Math.floor(v.length / 2)
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2
}

// The columns that a narrow tile leaves out, the first to go last. The job's
// page has each of them.
const COL = {
  run: 'hidden @[26rem]/tile:table-cell',
  queued: 'hidden @[34rem]/tile:table-cell',
  repo: 'hidden @[41rem]/tile:table-cell',
  branch: 'hidden @[46rem]/tile:table-cell',
  size: 'hidden @[52rem]/tile:table-cell',
  ready: 'hidden @[65rem]/tile:table-cell',
  pickup: 'hidden @[65rem]/tile:table-cell',
  commit: 'hidden @[78rem]/tile:table-cell',
  actor: 'hidden @[78rem]/tile:table-cell',
}
// The narrowest tile shows a state as its dot; the word is in the row's title.
const STATE_WORD = '@max-[22rem]/tile:[&>span:last-child]:sr-only'

/** "api" for `northwind/api`: most jobs are of one account, and the title has the whole name. */
const repoWord = (repo: string) => repo.slice(repo.indexOf('/') + 1)

function History({
  jobs,
  search,
  window: w,
  query,
  group,
  onClear,
  onWider,
  onPage,
  onSize,
}: {
  jobs: UseQueryResult<CiJobList>
  search: CiSearch
  window: CiWindow
  query: string
  group: GroupKey
  onClear: () => void
  onWider: () => void
  onPage: (page: number) => void
  onSize: (size: number) => void
}) {
  const machines = useQuery(machinesQuery).data
  const live = useMemo(
    () => new Set(machines?.filter((m) => m.state !== 'deleted').map((m) => m.id)),
    [machines],
  )
  const [folded, setFolded] = useState<{ group: GroupKey; keys: Set<string> }>({ group, keys: new Set() })
  const foldedKeys = folded.group === group ? folded.keys : new Set<string>()
  const toggle = (key: string) => {
    const keys = new Set(foldedKeys)
    if (keys.has(key)) keys.delete(key)
    else keys.add(key)
    setFolded({ group, keys })
  }

  const q = query.trim().toLowerCase()
  const filtered = jobs.data?.jobs.filter(
    (j) =>
      !q ||
      [j.repo, j.workflow, j.job, j.branch, j.commit, j.actor, j.size, String(j.id)]
        .filter(Boolean)
        .some((v) => v!.toLowerCase().includes(q)),
  )
  const { sorted, ...sortProps } = useSort(filtered, JOB_SORT, { key: 'queued', dir: 'desc' })

  const groups = useMemo(() => {
    if (!sorted) return []
    if (group === 'none') return [{ key: '', rows: sorted }]
    const map = new Map<string, Array<CiJob>>()
    for (const j of sorted) {
      const k = groupKeyOf(j, group)
      map.set(k, [...(map.get(k) ?? []), j])
    }
    return [...map.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([key, rows]) => ({ key, rows }))
  }, [sorted, group])

  if (jobs.isPending) return <Loading />
  if (jobs.isError) return <ErrorNote error={jobs.error} onRetry={() => jobs.refetch()} />

  const list = jobs.data
  const page = pageOf(search)
  const total = list.counts[page.group]
  if (list.counts.all === 0)
    return (
      <Empty title="No jobs in this range">
        {(search.range ?? DEFAULT_RANGE) !== '30d' || search.from ? (
          <Button variant="outline" className="mt-3" onClick={onWider}>
            Show the last 30 days
          </Button>
        ) : (
          'A job shows here when GitHub queues it for an instabox size.'
        )}
      </Empty>
    )
  if (!sorted || sorted.length === 0)
    return (
      <Empty title="No job matches">
        <Button variant="outline" className="mt-3" onClick={onClear}>
          Clear filters
        </Button>
      </Empty>
    )

  const first = page.offset + 1
  const last = page.offset + list.jobs.length
  const current = search.page ?? 1
  const shownNote =
    sorted.length < list.jobs.length ? `${sorted.length} shown · ` : ''

  return (
    <Table className={TABLE.fixed}>
      <TableHeader>
        <TableRow className={TABLE.headRow}>
          <SortHead label="Job" column="name" style={share(84)} {...sortProps} />
          <SortHead label="State" column="state" style={share(70)} {...sortProps} />
          <SortHead label="Repository" column="repo" className={COL.repo} style={share(54)} {...sortProps} />
          <SortHead label="Branch" column="branch" className={COL.branch} style={share(64)} {...sortProps} />
          <SortHead label="Commit" column="commit" className={COL.commit} style={share(40)} {...sortProps} />
          <SortHead label="Started by" column="actor" className={COL.actor} style={share(46)} {...sortProps} />
          <SortHead label="Size" column="size" className={COL.size} style={share(46)} {...sortProps} />
          <SortHead
            label="Machine wait"
            column="ready"
            numeric
            className={COL.ready}
            title="From queued until the machine was ready"
            style={share(56)}
            {...sortProps}
          />
          <SortHead
            label="GitHub wait"
            column="pickup"
            numeric
            className={COL.pickup}
            title="From a ready machine until GitHub started the job"
            style={share(52)}
            {...sortProps}
          />
          <SortHead label="Run" column="run" numeric className={COL.run} style={share(50)} {...sortProps} />
          <SortHead label="Queued" column="queued" className={COL.queued} style={share(58)} {...sortProps} />
          <TableHead className={cn(TABLE.head, TABLE.actions)}>
            <span className="sr-only">Actions</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {groups.map((g) => {
          const open = !foldedKeys.has(g.key)
          const t = g.rows.map((j) => timesOf(j, renderNow()))
          return (
            <Fragment key={g.key}>
              {group !== 'none' && (
                <TableRow className={TABLE.groupRow}>
                  <TableCell className={TABLE.groupCell} colSpan={2}>
                    <GroupToggle open={open} onToggle={() => toggle(g.key)} label={g.key} count={g.rows.length} />
                  </TableCell>
                  <TableCell className={cn(TABLE.groupCell, COL.repo)} />
                  <TableCell className={cn(TABLE.groupCell, COL.branch)} />
                  <TableCell className={cn(TABLE.groupCell, COL.commit)} />
                  <TableCell className={cn(TABLE.groupCell, COL.actor)} />
                  <TableCell className={cn(TABLE.groupCell, COL.size)} />
                  <MedianCell values={t.map((x) => x.ready)} className={COL.ready} />
                  <MedianCell values={t.map((x) => x.pickup)} className={COL.pickup} />
                  <MedianCell values={t.map((x) => x.run)} className={COL.run} />
                  <TableCell className={cn(TABLE.groupCell, COL.queued)} />
                  <TableCell className={TABLE.groupCell} />
                </TableRow>
              )}
              {open && g.rows.map((j) => <JobRow key={j.id} job={j} live={live} />)}
            </Fragment>
          )
        })}
      </TableBody>
      <TableFooter>
        <TableRow className={TABLE.headRow}>
          <TableCell className={TABLE.foot} colSpan={2}>
            <span className="flex items-center gap-3 whitespace-nowrap">
              <span className="truncate tabular-nums">
                {shownNote}
                {count(first)}–{count(last)} of {count(total)} {total === 1 ? 'job' : 'jobs'}
              </span>
              {/* In a narrow tile the count takes the row. */}
              <span className="hidden @[24rem]/tile:inline-flex">
                <PageSize size={page.limit} onSize={onSize} />
              </span>
            </span>
          </TableCell>
          <TableCell className={cn(TABLE.foot, COL.repo)} />
          <TableCell className={cn(TABLE.foot, COL.branch)} />
          <TableCell className={cn(TABLE.foot, COL.commit)} />
          <TableCell className={cn(TABLE.foot, COL.actor)} />
          <TableCell className={cn(TABLE.foot, COL.size)} />
          <TableCell className={cn(TABLE.foot, COL.ready)} />
          <TableCell className={cn(TABLE.foot, COL.pickup)} />
          <TableCell className={cn(TABLE.foot, COL.run)} />
          <TableCell className={cn(TABLE.foot, COL.queued)} />
          <TableCell className={TABLE.foot}>
            <span className="flex items-center justify-end gap-1">
              <PageButton label="Newer jobs" disabled={current <= 1 || jobs.isFetching} onClick={() => onPage(current - 1)}>
                <ChevronLeft aria-hidden />
              </PageButton>
              <PageButton label="Older jobs" disabled={!list.hasMore || jobs.isFetching} onClick={() => onPage(current + 1)}>
                <ChevronRight aria-hidden />
              </PageButton>
            </span>
          </TableCell>
        </TableRow>
      </TableFooter>
      <caption className="sr-only">Jobs queued {w.words}</caption>
    </Table>
  )
}

function MedianCell({ values, className }: { values: Array<number | undefined>; className?: string }) {
  const m = median(values)
  return (
    <TableCell
      title="Median of the group"
      className={cn(TABLE.groupCell, TABLE.num, 'text-muted-foreground', className)}
    >
      {m === undefined ? '' : seconds(m)}
    </TableCell>
  )
}

function PageButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string
  disabled: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="text-muted-foreground hover:text-foreground"
    >
      {children}
    </Button>
  )
}

function PageSize({ size, onSize }: { size: number; onSize: (size: number) => void }) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="xs" className="-my-1 text-muted-foreground hover:text-foreground">
          {size} per page
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuLabel>Jobs per page</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={String(size)} onValueChange={(v) => onSize(Number(v))}>
          {PAGE_SIZES.map((n) => (
            <DropdownMenuRadioItem key={n} value={String(n)}>
              {n}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

const copy = async (value: string, what: string) => {
  await navigator.clipboard.writeText(value)
  toast(`Copied ${what}`)
}

function JobRow({ job, live }: { job: CiJob; live: Set<string> }) {
  const state = jobState(job)
  const t = timesOf(job, renderNow())
  const name = jobName(job)
  const machine = job.machineId && live.has(job.machineId) ? job.machineId : undefined
  const dash = <span className="text-subtle-foreground">–</span>
  return (
    <TableRow className={TABLE.row}>
      <TableCell className={cn(TABLE.cell, TABLE.clip)}>
        <Link
          to="/ci/$job"
          params={{ job: String(job.id) }}
          title={`${job.repo} · ${name}`}
          className="rounded-sm font-medium hover:underline"
        >
          {name}
        </Link>
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip)}>
        <span title={[state.label, job.reason ?? job.wait].filter(Boolean).join(': ')}>
          <StateText look={state.look} label={state.label} className={STATE_WORD} />
        </span>
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, COL.repo, 'text-muted-foreground')}>
        <span title={job.repo}>{repoWord(job.repo)}</span>
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, COL.branch)}>
        {job.branch && <span title={job.branch}>{job.branch}</span>}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, COL.commit, 'font-mono text-muted-foreground')}>
        {job.commit && <span title={job.commit}>{job.commit.slice(0, 7)}</span>}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, COL.actor, 'text-muted-foreground')}>
        {job.actor && <span title={job.actor}>{job.actor}</span>}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, COL.size)}>
        {job.size && <span title={job.labels.join(', ')}>{sizeWord(job.size)}</span>}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.num, COL.ready)}>
        {t.ready === undefined ? dash : seconds(t.ready)}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.num, COL.pickup)}>
        {t.pickup === undefined ? dash : seconds(t.pickup)}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.num, COL.run)}>
        {/* A running job's time grows each second: the browser may hydrate a second later than the server rendered. */}
        {t.run === undefined ? dash : <span suppressHydrationWarning>{seconds(t.run)}</span>}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, COL.queued, 'text-muted-foreground')}>
        <Time iso={job.createdAt} />
      </TableCell>
      <TableCell className={TABLE.cell}>
        <RowActions
          name={name}
          primary={machine && <MachineLink id={machine} />}
        >
          <DropdownMenuItem asChild>
            <Link to="/ci/$job" params={{ job: String(job.id) }}>
              Open job
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <a href={githubJobUrl(job)} target="_blank" rel="noreferrer">
              Open log on GitHub
              <ArrowUpRight aria-hidden className="ml-auto" />
            </a>
          </DropdownMenuItem>
          {machine && (
            <DropdownMenuItem asChild>
              <Link to="/machines/$id" preload={false} params={{ id: machine }}>
                Open machine
              </Link>
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => copy(String(job.id), 'the job ID')}>Copy job ID</DropdownMenuItem>
          {job.commit && (
            <DropdownMenuItem onSelect={() => copy(job.commit!, 'the commit')}>Copy commit</DropdownMenuItem>
          )}
        </RowActions>
      </TableCell>
    </TableRow>
  )
}

/** The direct row action: the machine the job runs on, while it exists. */
function MachineLink({ id }: { id: string }) {
  const navigate = useNavigate()
  return (
    <RowButton label="Open machine" onClick={() => navigate({ to: '/machines/$id', params: { id } })}>
      <Box aria-hidden />
    </RowButton>
  )
}

// ---------------------------------------------------------------------------
// The GitHub accounts that are connected to the workspace.

function ConnectLink({ href, more = false }: { href: string; more?: boolean }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 rounded-sm text-brand hover:underline"
    >
      {more ? 'Connect another account' : 'Connect GitHub'}
      <ArrowUpRight aria-hidden className="size-3.5" />
    </a>
  )
}

const ASK_ADMIN = 'An owner or admin of this workspace connects GitHub.'

function GitHubInstalls({ orgId, list }: { orgId: string; list?: CiJobList }) {
  const installs = useQuery(ciInstallsQuery(orgId))
  const [unlinking, setUnlinking] = useState<CiInstall | null>(null)

  if (installs.isPending) return <SkeletonRows rows={2} />
  if (installs.isError) {
    const refused = installs.error instanceof ApiError && installs.error.status === 403
    return refused ? (
      <Empty title={list?.linked ? 'GitHub is connected' : 'GitHub is not connected'}>
        Only an owner or admin sees and changes the accounts.
      </Empty>
    ) : (
      <ErrorNote error={installs.error} onRetry={() => installs.refetch()} />
    )
  }
  const unlinked = list?.unlinked ?? []
  if (installs.data.length === 0 && unlinked.length === 0)
    return (
      <Empty title="GitHub is not connected">
        {list?.installUrl ? <ConnectLink href={list.installUrl} /> : ASK_ADMIN}
      </Empty>
    )

  // The account takes the room that is left. A narrow tile leaves out the date,
  // then the state, which is then a dot before the account.
  const since = 'hidden w-28 @[29rem]/tile:table-cell'
  const state = 'hidden w-29 @[22rem]/tile:table-cell'
  const rows = [
    ...installs.data.map((i) => ({
      key: `i${i.id}`,
      account: i.account,
      at: i.createdAt as string | undefined,
      look: i.suspended ? ('error' as const) : ('running' as const),
      label: i.suspended ? 'Suspended' : 'Connected',
      about: i.suspended ? 'Suspended on GitHub. Its jobs start no machines.' : 'Connected',
      install: i as CiInstall | undefined,
    })),
    ...unlinked.map((u) => ({
      key: `u${u.id}`,
      account: u.account,
      at: u.unlinkedAt as string | undefined,
      look: 'stopped' as const,
      label: 'Removed',
      about: u.reason,
      install: undefined,
    })),
  ]
  return (
    <>
      <Table className={TABLE.fixed}>
        <TableHeader>
          <TableRow className={TABLE.headRow}>
            <TableHead className={TABLE.head}>Account</TableHead>
            <TableHead className={cn(TABLE.head, state)}>State</TableHead>
            <TableHead className={cn(TABLE.head, since)}>Since</TableHead>
            <TableHead className={cn(TABLE.head, TABLE.actions)}>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.key} className={TABLE.row}>
              <TableCell className={cn(TABLE.cell, TABLE.clip, 'font-medium', !r.install && 'text-muted-foreground')}>
                <span role="img" aria-label={r.label} title={r.about} className="mr-2 @[22rem]/tile:hidden">
                  <StateText look={r.look} label="" className="[&>span:last-child]:hidden" />
                </span>
                <span title={r.account}>{r.account}</span>
              </TableCell>
              <TableCell className={cn(TABLE.cell, TABLE.clip, state)}>
                <span title={r.about}>
                  <StateText look={r.look} label={r.label} />
                </span>
              </TableCell>
              <TableCell className={cn(TABLE.cell, TABLE.clip, since, 'text-muted-foreground')}>
                {r.at && <Time iso={r.at} />}
              </TableCell>
              <TableCell className={TABLE.cell}>
                {r.install && (
                  <RowActions name={r.account}>
                    <DropdownMenuItem variant="destructive" onSelect={() => setUnlinking(r.install!)}>
                      Disconnect…
                    </DropdownMenuItem>
                  </RowActions>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {list?.installUrl && (
        <div className="flex-none border-t border-border px-(--pad) py-2 text-xs">
          <ConnectLink href={list.installUrl} more={installs.data.length > 0} />
        </div>
      )}
      <UnlinkDialog orgId={orgId} install={unlinking} onClose={() => setUnlinking(null)} />
    </>
  )
}

function UnlinkDialog({
  orgId,
  install,
  onClose,
}: {
  orgId: string
  install: CiInstall | null
  onClose: () => void
}) {
  const unlink = useUnlinkInstall()
  const [shown, setShown] = useState<CiInstall | null>(null)
  if (install && install !== shown) setShown(install)

  const confirm = async (e: MouseEvent) => {
    e.preventDefault()
    if (!shown) return
    try {
      await unlink.mutateAsync({ orgId, installationId: shown.id })
    } catch (error) {
      toast.error(`Could not disconnect ${shown.account}`, { description: errorMessage(error) })
    }
    onClose()
  }

  return (
    <AlertDialog open={!!install} onOpenChange={(next) => !next && !unlink.isPending && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">Disconnect {shown?.account}?</AlertDialogTitle>
          <AlertDialogDescription>
            Its jobs start no machines until you connect it again. The instabox app stays installed on
            GitHub.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={unlink.isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={unlink.isPending}
            aria-busy={unlink.isPending}
            onClick={confirm}
          >
            {unlink.isPending && <Spinner />}
            Disconnect account
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

// ---------------------------------------------------------------------------
// The first setup: a workspace that never had a job. Three steps; the page
// turns into the jobs by itself when the first one is queued.

interface RunnerSize {
  /** The word in `runs-on`. */
  label: string
  name: string
  spec?: { vcpus: number; memMiB: number }
}

// The sizes a workflow can name, and what each is. The workspace's plan offers some of them.
const RUNNER_SIZES: Array<RunnerSize> = [
  { label: 'instabox-small', name: 'Small', spec: { vcpus: 2, memMiB: 4096 } },
  { label: 'instabox-medium', name: 'Medium', spec: { vcpus: 4, memMiB: 8192 } },
  { label: 'instabox-large', name: 'Large', spec: { vcpus: 8, memMiB: 16384 } },
  { label: 'instabox-xlarge', name: 'XLarge', spec: { vcpus: 16, memMiB: 32768 } },
  { label: 'instabox-2xlarge', name: '2XLarge', spec: { vcpus: 32, memMiB: 65536 } },
]
const MACOS_SIZES: Array<RunnerSize> = [
  { label: 'instabox-macos', name: 'macOS' },
  { label: 'instabox-macos-large', name: 'macOS large' },
]
const FIRST_SIZE = 'instabox-medium'

function CiSetup({ list }: { list: CiJobList }) {
  const { org } = useDashboard()
  const search = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const installs = useQuery(ciInstallsQuery(org.id))

  const allowed = org.allowedSpecs
  const offered = RUNNER_SIZES.filter(
    ({ spec }) =>
      !allowed?.length || allowed.some((a) => a.vcpus === spec!.vcpus && a.memMiB === spec!.memMiB),
  )
  const sizes = [...offered, ...(list.macosJobs ? MACOS_SIZES : [])]
  const size =
    sizes.find((s) => s.label === search.machine) ??
    sizes.find((s) => s.label === FIRST_SIZE) ??
    sizes[0] ??
    RUNNER_SIZES[1]

  const step = search.step ?? (list.linked ? 'size' : 'connect')
  const accounts = installs.data ?? []
  const suspended = accounts.length > 0 && accounts.every((i) => i.suspended)

  return (
    <Page>
      <PageHeader title="CI" />
      <Blocks>
        <Block span={8}>
          <Steps
            // A connected account puts the first step behind: the steps start again from there.
            key={list.linked ? 'linked' : 'new'}
            label="Set up CI"
            value={step}
            onChange={(id) =>
              navigate({ search: (prev) => ({ ...prev, step: id as SetupStep }), resetScroll: false })
            }
          >
            <Step
              id="connect"
              title="Connect GitHub"
              error={!list.linked || suspended}
              summary={
                !list.linked
                  ? 'Not connected'
                  : suspended
                    ? 'Suspended on GitHub'
                    : accounts.map((i) => i.account).join(', ') || 'Connected'
              }
            >
              <ConnectStep list={list} />
            </Step>
            <Step
              id="size"
              title="Choose a size"
              summary={[size.name, size.spec && specLabel(size.spec)].filter(Boolean).join(' · ')}
            >
              <SizeStep
                sizes={sizes.length > 0 ? sizes : [size]}
                value={size.label}
                onChange={(label) =>
                  navigate({
                    search: (prev) => ({ ...prev, machine: label === FIRST_SIZE ? undefined : label }),
                    replace: true,
                    resetScroll: false,
                  })
                }
              />
            </Step>
            <Step id="run" title="Run a job" summary={list.linked && 'Waiting for the first job'}>
              <RunStep linked={list.linked && !suspended} />
            </Step>
          </Steps>
        </Block>
      </Blocks>
    </Page>
  )
}

const STEP_BODY = 'grid gap-3 px-(--pad) pt-1 pb-3'

function ConnectStep({ list }: { list: CiJobList }) {
  const { org } = useDashboard()
  if (list.linked)
    return (
      <div className="@container/tile mb-3 border-y border-line-subtle">
        <GitHubInstalls orgId={org.id} list={list} />
      </div>
    )
  return (
    <div className={STEP_BODY}>
      <p className="max-w-prose text-muted-foreground">
        Install the instabox app on the GitHub account whose jobs you want to run here.
      </p>
      {list.unlinked.map((u) => (
        <p key={u.id} className="max-w-prose">
          <span className="font-medium">{u.account}</span>{' '}
          <span className="text-muted-foreground">was {u.reason}. Connect it again.</span>
        </p>
      ))}
      {list.installUrl ? (
        <Button className="justify-self-start" data-step-focus asChild>
          <a href={list.installUrl} target="_blank" rel="noreferrer">
            Connect GitHub
            <ArrowUpRight aria-hidden />
          </a>
        </Button>
      ) : (
        <Hint>{ASK_ADMIN}</Hint>
      )}
    </div>
  )
}

// A choice of one: the surface of a field, filled and ringed when it is chosen (as in New machine).
const CHOICE =
  'group/choice relative flex min-w-0 items-start gap-2.5 rounded-lg bg-background px-3 py-2.5 text-left shadow-[inset_0_0_0_1px_var(--color-input)] transition-colors hover:bg-accent/60 data-[state=checked]:bg-accent data-[state=checked]:shadow-[inset_0_0_0_1px_var(--color-foreground)]'

// The arrow keys move the choice too, as in a native radio group: Radix moves only the focus.
const arrowKeys = (onPick: (value: string) => void) => (e: KeyboardEvent<HTMLElement>) => {
  const by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]
  if (!by) return
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[role=radio]')]
  const at = all.indexOf(document.activeElement as HTMLElement)
  if (at < 0) return
  e.preventDefault()
  e.stopPropagation()
  const next = all[(at + by + all.length) % all.length]
  next.focus()
  if (next.dataset.value) onPick(next.dataset.value)
}

function SizeStep({
  sizes,
  value,
  onChange,
}: {
  sizes: Array<RunnerSize>
  value: string
  onChange: (label: string) => void
}) {
  const line = `runs-on: ${value}`
  const about = (s: RunnerSize) => (s.spec ? specLabel(s.spec) : 'A Mac')
  return (
    <div className={cn(STEP_BODY, 'gap-4')}>
      {sizes.length > 1 ? (
        <RadioGroup.Root
          aria-label="Size"
          value={value}
          onValueChange={onChange}
          onKeyDownCapture={arrowKeys(onChange)}
          className="grid grid-cols-[repeat(auto-fit,minmax(min(10rem,100%),1fr))] gap-2"
        >
          {sizes.map((s) => (
            <RadioGroup.Item key={s.label} value={s.label} data-value={s.label} className={CHOICE}>
              <span
                aria-hidden
                className="mt-0.5 flex size-4 flex-none items-center justify-center rounded-full border border-line-strong group-data-[state=checked]/choice:border-brand group-data-[state=checked]/choice:bg-brand"
              >
                <span className="size-1.5 rounded-full bg-background opacity-0 group-data-[state=checked]/choice:opacity-100" />
              </span>
              <span className="min-w-0">
                <span className="block truncate font-medium">{s.name}</span>
                <span className="block truncate text-xs text-muted-foreground tabular-nums">{about(s)}</span>
              </span>
            </RadioGroup.Item>
          ))}
        </RadioGroup.Root>
      ) : (
        <div>
          <p className="tabular-nums">
            {sizes[0].name} <span className="text-muted-foreground">· {about(sizes[0])}</span>
          </p>
          <Hint>Your plan runs jobs on this size.</Hint>
        </div>
      )}
      <div className="grid gap-2">
        <p id="ci-runs-on" className="font-medium">
          In your workflow file
        </p>
        <div className="flex min-h-10 items-center justify-between gap-3 rounded-lg border border-input bg-background py-1 pr-1.5 pl-3">
          <code aria-labelledby="ci-runs-on" className="min-w-0 font-mono wrap-anywhere">
            {line}
          </code>
          <CopyButton text={line} label="Copy the line" />
        </div>
        <Hint>Give it to each job that must run on instabox.</Hint>
      </div>
    </div>
  )
}

function RunStep({ linked }: { linked: boolean }) {
  const { go } = useStep()
  if (!linked)
    return (
      <div className={STEP_BODY}>
        <p className="text-muted-foreground">Jobs start after you connect GitHub.</p>
        <Button variant="outline" className="justify-self-start" onClick={() => go('connect', true)}>
          Go to Connect GitHub
        </Button>
      </div>
    )
  return (
    <div className={STEP_BODY} role="status">
      <StateText look="changing" label="Waiting for the first job" />
      <p className="max-w-prose text-muted-foreground">
        Push the changed workflow, or start it on GitHub. The job shows here by itself.
      </p>
    </div>
  )
}
