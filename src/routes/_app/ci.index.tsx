import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import {
  ArrowUpRight,
  Box,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { Fragment, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { BarChart, BarChartSkeleton } from '#/components/charts'
import {
  Empty,
  ErrorNote,
  Field,
  Fields,
  FilterInput,
  GroupSelect,
  GroupToggle,
  Hint,
  Loading,
  Page,
  PageHeader,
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
  countOf,
  share,
  timeValue,
  useSort,
} from '#/components/kit'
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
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
import { ApiError, errorMessage } from '#/instabox/client'
import { machinesQuery } from '#/instabox/queries'
import { useDashboard } from '#/lib/dashboard'
import { renderNow } from '#/lib/now'
import { cn } from '#/lib/utils'
import type { UseQueryResult } from '@tanstack/react-query'
import type { MouseEvent, ReactNode } from 'react'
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

function validateSearch(search: Record<string, unknown>): CiSearch {
  const from = isoText(search.from)
  return {
    range: oneOf(RANGES, search.range),
    from,
    to: from ? isoText(search.to) : undefined,
    state: oneOf(JOB_GROUPS.slice(1) as Array<Exclude<JobGroup, 'all'>>, search.state),
    page: positive(search.page),
    size: oneOf(PAGE_SIZES, Number(search.size)),
  }
}

export const Route = createFileRoute('/_app/ci/')({
  validateSearch,
  loader: loadCi,
  head: () => ({ meta: [{ title: 'CI · instabox' }] }),
  component: CiPage,
})

// The numbers in a row; the charts and the wait beside them; the history over
// the frame's width; the sizes and the GitHub installs under it.
const TILES = [
  { id: 'jobs', title: 'Jobs', size: 'fit', band: 0, column: 0, span: 3 },
  { id: 'passrate', title: 'Pass rate', size: 'fit', band: 0, column: 1, span: 3 },
  { id: 'run', title: 'Median run', size: 'fit', band: 0, column: 2, span: 3 },
  { id: 'wait', title: 'Median wait', size: 'fit', band: 0, column: 3, span: 3 },
  { id: 'volume', title: 'Jobs over time', size: 'fit', band: 1, column: 0, span: 4 },
  { id: 'failures', title: 'Failure rate', size: 'fit', band: 1, column: 1, span: 4 },
  { id: 'waits', title: 'Where the wait goes', size: 'fit', band: 1, column: 2, span: 4 },
  { id: 'history', title: 'Job history', size: 'fill', band: 2 },
  { id: 'sizes', title: 'Sizes', size: 'fit', band: 3, column: 0, span: 6 },
  { id: 'github', title: 'GitHub', size: 'fit', band: 3, column: 1, span: 6 },
] as const satisfies ReadonlyArray<TileSpec>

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
  const navigate = useNavigate({ from: Route.fullPath })
  const setSearch = (patch: Partial<CiSearch>) =>
    navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })

  const now = useClock()
  const w = useMemo(() => windowOfSearch(search, now), [search, now])
  const page = pageOf(search)
  const stats = useQuery(ciStatsQuery(org.id, w))
  const jobs = useQuery(ciJobsQuery(org.id, w, page))
  const tiles = useTiles('ci', TILES)

  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<GroupKey>('none')
  const [repo, setRepo] = useState('all')
  const repos = useMemo(
    () => [...new Set((jobs.data?.jobs ?? []).map((j) => j.repo))].sort(),
    [jobs.data],
  )
  const repoShown = repos.includes(repo) ? repo : 'all'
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
        {repos.length > 1 && (
          <Select value={repoShown} onValueChange={setRepo}>
            <SelectTrigger aria-label="Repository" className="w-full sm:w-auto sm:max-w-64">
              <SelectValue>{repoShown === 'all' ? 'All repositories' : repoShown}</SelectValue>
            </SelectTrigger>
            <SelectContent align="start">
              <SelectItem value="all">All repositories</SelectItem>
              {repos.map((r) => (
                <SelectItem key={r} value={r}>
                  {r}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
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
                ? { value: seconds(s.run.p50), context: `running → done · p90 ${seconds(s.run.p90)}` }
                : { value: '–', context: 'No job ran' }
            }
          />
        </Tile>
        <Tile id="wait">
          <StatTile
            stats={stats}
            render={(s) =>
              s.wait
                ? { value: seconds(s.wait.p50), context: `queued → running · p90 ${seconds(s.wait.p90)}` }
                : { value: '–', context: 'No job was taken' }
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
            <WaitFields stats={stats.data} />
          )}
        </Tile>
        <Tile id="history">
          <History
            jobs={jobs}
            search={search}
            window={w}
            query={query}
            repo={repoShown}
            group={group}
            onClear={() => {
              setQuery('')
              setRepo('all')
              setSearch({ state: undefined, page: undefined })
            }}
            onWider={() => setSearch({ range: '30d', from: undefined, to: undefined, page: undefined })}
            onPage={(p) => setSearch({ page: p > 1 ? p : undefined })}
            onSize={(size) =>
              setSearch({ size: size === DEFAULT_PAGE_SIZE ? undefined : size, page: undefined })
            }
          />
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
  return (
    <div className="px-(--pad) py-4">
      {stats.isPending ? (
        <div role="status" aria-label="Loading the chart">
          <BarChartSkeleton height={CHART_H} />
        </div>
      ) : stats.isError ? (
        <ErrorNote error={stats.error} onRetry={() => stats.refetch()} />
      ) : (
        children(stats.data)
      )}
    </div>
  )
}

// The charts are as tall as "Where the wait goes" beside them (a head and six
// rows of the density): the head, 32px of padding, the legend (28px) and the
// axis (20px) take the rest.
const CHART_H = 'calc(6 * var(--row-h) - 80px)'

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
      height={CHART_H}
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
      height={CHART_H}
      legend
    />
  )
}

/** Where the median job's wait went: each step after it was queued, instabox's part and GitHub's. */
function WaitFields({ stats }: { stats: CiStats }) {
  const w = stats.wait
  if (!w) return <Empty title="No wait yet">No job was taken in this range.</Empty>
  const at = (s?: number) => (s === undefined ? '–' : `+${seconds(s)}`)
  const p90 = (s?: number) =>
    s === undefined ? null : <span className="text-subtle-foreground"> · p90 {seconds(s)}</span>
  return (
    <Fields className="[--field-label:1fr]">
      <Field label="Machine created" numeric>
        {at(w.slot)}
      </Field>
      <Field label="Machine running" numeric>
        {at(w.boot)}
      </Field>
      <Field label="Runner ready (instabox)" numeric>
        {at(w.ready?.p50)}
        {p90(w.ready?.p90)}
      </Field>
      <Field label="Job handed over (GitHub)" numeric>
        {at(w.handover)}
      </Field>
      <Field label="Job running" numeric>
        {at(w.p50)}
        {p90(w.p90)}
      </Field>
      {w.pickup && (
        <Field label="GitHub pickup" numeric>
          {seconds(w.pickup.p50)}
          {p90(w.pickup.p90)}
        </Field>
      )}
    </Fields>
  )
}

function SizesTable({ stats }: { stats: CiStats }) {
  if (stats.bySize.length === 0)
    return <Empty title="No jobs">No job of a size ran in this range.</Empty>
  return (
    <Table className={TABLE.fixed}>
      <TableHeader>
        <TableRow className={TABLE.headRow}>
          <TableHead className={TABLE.head} style={share(100)}>
            Size
          </TableHead>
          <TableHead className={cn(TABLE.head, TABLE.num)} style={share(50)}>
            Jobs
          </TableHead>
          <TableHead className={cn(TABLE.head, TABLE.num)} style={share(60)}>
            Median wait
          </TableHead>
          <TableHead className={cn(TABLE.head, TABLE.num)} style={share(60)}>
            p90 wait
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {stats.bySize.map((s) => (
          <TableRow key={s.size} className={TABLE.row}>
            <TableCell className={cn(TABLE.cell, TABLE.clip, 'font-mono')}>{s.size}</TableCell>
            <TableCell className={cn(TABLE.cell, TABLE.num)}>{count(s.jobs)}</TableCell>
            <TableCell className={cn(TABLE.cell, TABLE.num)}>{s.p50 === undefined ? '–' : seconds(s.p50)}</TableCell>
            <TableCell className={cn(TABLE.cell, TABLE.num, 'text-muted-foreground')}>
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

// The columns that hide on a narrow window, the widest first to go.
const COL = {
  repo: 'hidden xl:table-cell',
  branch: 'hidden lg:table-cell',
  commit: 'hidden 2xl:table-cell',
  actor: 'hidden 2xl:table-cell',
  size: 'hidden md:table-cell',
  ready: 'hidden lg:table-cell',
  pickup: 'hidden lg:table-cell',
  queued: 'hidden sm:table-cell',
}

function History({
  jobs,
  search,
  window: w,
  query,
  repo,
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
  repo: string
  group: GroupKey
  onClear: () => void
  onWider: () => void
  onPage: (page: number) => void
  onSize: (size: number) => void
}) {
  const machines = useQuery(machinesQuery)
  const live = useMemo(
    () => new Set((machines.data ?? []).filter((m) => m.state !== 'deleted').map((m) => m.id)),
    [machines.data],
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
      (repo === 'all' || j.repo === repo) &&
      (!q ||
        [j.repo, j.workflow, j.job, j.branch, j.commit, j.actor, j.size, String(j.id)]
          .filter(Boolean)
          .some((v) => v!.toLowerCase().includes(q))),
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
  if (list.counts.all === 0 && !list.linked)
    return (
      <Empty title="No GitHub App linked">
        <p>Link the instabox GitHub App, then set a job’s runs-on to a size such as instabox-medium.</p>
        {list.installUrl && (
          <Button variant="outline" className="mt-3" asChild>
            <a href={list.installUrl} target="_blank" rel="noreferrer">
              Connect GitHub
              <ArrowUpRight aria-hidden />
            </a>
          </Button>
        )}
      </Empty>
    )
  if (list.counts.all === 0)
    return (
      <Empty title="No jobs in this range">
        {(search.range ?? DEFAULT_RANGE) !== '30d' || search.from ? (
          <Button variant="outline" className="mt-3" onClick={onWider}>
            Show the last 30 days
          </Button>
        ) : (
          'A job appears here when GitHub queues it for an instabox size.'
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
  const cols = { ...COL }

  return (
    <Table className={TABLE.fixed}>
      <TableHeader>
        <TableRow className={TABLE.headRow}>
          <SortHead label="Job" column="name" style={share(90)} {...sortProps} />
          <SortHead label="State" column="state" style={share(45)} {...sortProps} />
          <SortHead label="Repository" column="repo" className={cols.repo} style={share(64)} {...sortProps} />
          <SortHead label="Branch" column="branch" className={cols.branch} style={share(60)} {...sortProps} />
          <SortHead label="Commit" column="commit" className={cols.commit} style={share(40)} {...sortProps} />
          <SortHead label="Actor" column="actor" className={cols.actor} style={share(40)} {...sortProps} />
          <SortHead label="Size" column="size" className={cols.size} style={share(32)} {...sortProps} />
          <SortHead label="Ready" column="ready" numeric className={cols.ready} title="Queued until a runner was ready: instabox’s part of the wait" style={share(36)} {...sortProps} />
          <SortHead label="Pickup" column="pickup" numeric className={cols.pickup} title="Runner ready until GitHub gave it the job: GitHub’s part of the wait" style={share(36)} {...sortProps} />
          <SortHead label="Run" column="run" numeric style={share(34)} {...sortProps} />
          <SortHead label="Queued" column="queued" className={cols.queued} style={share(48)} {...sortProps} />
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
                  <TableCell className={cn(TABLE.groupCell, cols.repo)} />
                  <TableCell className={cn(TABLE.groupCell, cols.branch)} />
                  <TableCell className={cn(TABLE.groupCell, cols.commit)} />
                  <TableCell className={cn(TABLE.groupCell, cols.actor)} />
                  <TableCell className={cn(TABLE.groupCell, cols.size)} />
                  <MedianCell values={t.map((x) => x.ready)} className={cols.ready} />
                  <MedianCell values={t.map((x) => x.pickup)} className={cols.pickup} />
                  <MedianCell values={t.map((x) => x.run)} />
                  <TableCell className={cn(TABLE.groupCell, cols.queued)} />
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
                {count(first)}–{count(last)} of {countOf(total, total, 'job')}
              </span>
              {/* On a phone the count takes the row. */}
              <span className="hidden sm:inline-flex">
                <PageSize size={page.limit} onSize={onSize} />
              </span>
            </span>
          </TableCell>
          <TableCell className={cn(TABLE.foot, cols.repo)} />
          <TableCell className={cn(TABLE.foot, cols.branch)} />
          <TableCell className={cn(TABLE.foot, cols.commit)} />
          <TableCell className={cn(TABLE.foot, cols.actor)} />
          <TableCell className={cn(TABLE.foot, cols.size)} />
          <TableCell className={cn(TABLE.foot, cols.ready)} />
          <TableCell className={cn(TABLE.foot, cols.pickup)} />
          <TableCell className={TABLE.foot} />
          <TableCell className={cn(TABLE.foot, cols.queued)} />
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
        <span title={job.reason ?? job.wait ?? undefined}>
          <StateText look={state.look} label={state.label} dot="narrow" />
        </span>
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, COL.repo, 'text-muted-foreground')}>
        <span title={job.repo}>{job.repo}</span>
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, COL.branch)}>
        {job.branch ? <span title={job.branch}>{job.branch}</span> : dash}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, COL.commit, 'font-mono text-muted-foreground')}>
        {job.commit ? <span title={job.commit}>{job.commit.slice(0, 7)}</span> : dash}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, COL.actor, 'text-muted-foreground')}>
        {job.actor ? <span title={job.actor}>{job.actor}</span> : dash}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, COL.size)}>
        {job.size ? <span title={job.labels.join(', ')}>{sizeWord(job.size)}</span> : dash}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.num, COL.ready)}>
        {t.ready === undefined ? dash : seconds(t.ready)}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.num, COL.pickup)}>
        {t.pickup === undefined ? dash : seconds(t.pickup)}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.num)}>
        {/* A running job's time grows each second: the browser may hydrate a second later than the server rendered. */}
        {t.run === undefined ? dash : <span suppressHydrationWarning>{seconds(t.run)}</span>}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, COL.queued, 'text-muted-foreground')}>
        <Time iso={job.createdAt} />
      </TableCell>
      <TableCell className={TABLE.cell}>
        <RowActions
          name={name}
          primary={
            machine && (
              <MachineLink id={machine} />
            )
          }
        >
          <DropdownMenuItem asChild>
            <Link to="/ci/$job" params={{ job: String(job.id) }}>
              Open job
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <a href={githubJobUrl(job)} target="_blank" rel="noreferrer">
              Open the log on GitHub
              <ArrowUpRight aria-hidden className="ml-auto" />
            </a>
          </DropdownMenuItem>
          {machine && (
            <DropdownMenuItem asChild>
              <Link to="/machines/$id" params={{ id: machine }}>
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
// The GitHub App installs.

function GitHubInstalls({ orgId, list }: { orgId: string; list?: CiJobList }) {
  const installs = useQuery(ciInstallsQuery(orgId))
  const [unlinking, setUnlinking] = useState<CiInstall | null>(null)
  const connect = list?.installUrl && (
    <a
      href={list.installUrl}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 rounded-sm text-brand hover:underline"
    >
      Connect GitHub
      <ArrowUpRight aria-hidden className="size-3.5" />
    </a>
  )

  if (installs.isPending) return <SkeletonRows rows={2} />
  if (installs.isError) {
    const refused = installs.error instanceof ApiError && installs.error.status === 403
    return refused ? (
      <Empty title="Installs are for admins">
        The owner and the admins of this workspace see and unlink the GitHub App installs.
      </Empty>
    ) : (
      <ErrorNote error={installs.error} onRetry={() => installs.refetch()} />
    )
  }
  const unlinked = list?.unlinked ?? []
  if (installs.data.length === 0 && unlinked.length === 0)
    return (
      <Empty title="No GitHub App linked">
        {connect ?? 'An owner or admin links the instabox GitHub App to this workspace.'}
      </Empty>
    )

  return (
    <>
      <Table className={TABLE.fixed}>
        <TableHeader>
          <TableRow className={TABLE.headRow}>
            <TableHead className={TABLE.head} style={share(100)}>
              Account
            </TableHead>
            <TableHead className={TABLE.head} style={share(60)}>
              State
            </TableHead>
            <TableHead className={cn(TABLE.head, 'hidden sm:table-cell')} style={share(50)}>
              Linked
            </TableHead>
            <TableHead className={cn(TABLE.head, TABLE.actions)}>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {installs.data.map((i) => (
            <TableRow key={i.id} className={TABLE.row}>
              <TableCell className={cn(TABLE.cell, TABLE.clip, 'font-medium')}>
                <span title={i.account}>{i.account}</span>
              </TableCell>
              <TableCell className={cn(TABLE.cell, TABLE.clip)}>
                {i.suspended ? (
                  <span title="Suspended on GitHub: its jobs start no machines">
                    <StateText look="error" label="Suspended" dot="narrow" />
                  </span>
                ) : (
                  <StateText look="running" label="Linked" dot="narrow" />
                )}
              </TableCell>
              <TableCell className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground sm:table-cell')}>
                <Time iso={i.createdAt} />
              </TableCell>
              <TableCell className={TABLE.cell}>
                <RowActions name={i.account}>
                  <DropdownMenuItem variant="destructive" onSelect={() => setUnlinking(i)}>
                    Unlink…
                  </DropdownMenuItem>
                </RowActions>
              </TableCell>
            </TableRow>
          ))}
          {unlinked.map((u) => (
            <TableRow key={`u${u.id}`} className={TABLE.row}>
              <TableCell className={cn(TABLE.cell, TABLE.clip, 'font-medium text-muted-foreground')}>
                <span title={u.account}>{u.account}</span>
              </TableCell>
              <TableCell className={cn(TABLE.cell, TABLE.clip)}>
                <span title={(u as { reason?: string }).reason}>
                  <StateText look="stopped" label="Unlinked" dot="narrow" />
                </span>
              </TableCell>
              <TableCell className={cn(TABLE.cell, 'hidden sm:table-cell')} />
              <TableCell className={TABLE.cell} />
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow className={TABLE.headRow}>
            <TableCell className={TABLE.foot} colSpan={2}>
              <span className="flex items-center gap-3 whitespace-nowrap">
                <span className="truncate">
                  {countOf(installs.data.length, installs.data.length, 'linked install')}
                </span>
                {connect}
              </span>
            </TableCell>
            <TableCell className={cn(TABLE.foot, 'hidden sm:table-cell')} />
            <TableCell className={TABLE.foot} />
          </TableRow>
        </TableFooter>
      </Table>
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
      toast.error(`Could not unlink ${shown.account}`, { description: errorMessage(error) })
    }
    onClose()
  }

  return (
    <AlertDialog open={!!install} onOpenChange={(next) => !next && !unlink.isPending && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">Unlink {shown?.account}?</AlertDialogTitle>
          <AlertDialogDescription>
            Its jobs start no machines until it is linked again. The App stays installed on GitHub, so
            Connect GitHub links it again.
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
            Unlink install
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
