// The Metrics tile: CPU, memory, network and disk I/O over 1 hour or 24.
import { useQuery } from '@tanstack/react-query'
import { ErrorNote, Skeleton } from '#/components/kit'
import { HEAD_CONTROL, ShortRow, useReads } from '#/components/machine/parts'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import { RANGE_MS, metricsQuery } from '#/instabox/machine-data-queries'
import { bytes } from '#/lib/format'
import type { ReactNode } from 'react'
import type { Machine } from '#/instabox/client'
import type {
  MachineMetric,
  MetricsRange,
} from '#/instabox/machine-data-queries'

const SAMPLE_MS = 30_000
// Samples come every 30 seconds; a longer silence means the machine did not run.
const GAP_MS = 90_000

/** "1.2 GB", without a ".0". */
const size = (n: number) => bytes(n).replace('.0 ', ' ')
const rate = (n: number) => `${size(n)}/s`
const percent = (n: number) => `${Math.round(n)}%`

// One locale on the server and in the browser, so that the axis hydrates as rendered.
const clock = new Intl.DateTimeFormat('en', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** A round ceiling for a chart of bytes per second: 1, 2 or 5 of a unit. */
function rateMax(peak: number) {
  if (peak <= 0) return 1024
  // Below 10 B/s the half-way line would read as the top ("1 B/s" twice).
  if (peak <= 10) return 10
  let unit = 1
  while (peak / unit >= 1024) unit *= 1024
  const x = peak / unit
  const p = 10 ** Math.floor(Math.log10(x))
  const m = x / p
  const max = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p * unit
  // "1000 KB/s" is 1 MB/s: go to the next unit.
  return max >= 1000 * unit ? 1024 * unit : max
}

type Read = (m: MachineMetric) => number | undefined

/** The range of the charts, in the Metrics tile's head. */
export function MetricsTools({
  range,
  onRange,
}: {
  range: MetricsRange
  onRange: (range: MetricsRange) => void
}) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      className={HEAD_CONTROL}
      value={range}
      onValueChange={(v) => v && onRange(v as MetricsRange)}
      aria-label="Range"
    >
      <ToggleGroupItem value="1h">1h</ToggleGroupItem>
      <ToggleGroupItem value="24h">24h</ToggleGroupItem>
    </ToggleGroup>
  )
}

// Four charts in a row in a wide tile, two in a middle one, one in a narrow one.
const GRID = 'grid gap-x-8 gap-y-6 px-(--pad) py-4 @2xl/tile:grid-cols-2 @6xl/tile:grid-cols-4'

const RANGE_WORDS: Record<MetricsRange, string> = { '1h': 'last hour', '24h': 'last 24 hours' }

/** CPU, memory, network and disk I/O over the range, each with its present value. */
export function MetricsBody({ machine, range }: { machine: Machine; range: MetricsRange }) {
  const { allowed } = useReads()
  const query = useQuery({ ...metricsQuery(machine.id, range), enabled: allowed })

  if (query.isPending && !query.isFetching && !allowed)
    return <ShortRow>Not read: the machine is not running.</ShortRow>
  if (query.isPending)
    return (
      <div role="status" aria-label="Loading metrics" className={GRID}>
        {['CPU', 'Memory', 'Network', 'Disk I/O'].map((title) => (
          <ChartSkeleton key={title} title={title} />
        ))}
      </div>
    )
  if (query.isError)
    return <ErrorNote error={query.error} onRetry={() => query.refetch()} />

  const samples = query.data.metrics
  // A machine that did not run in the range has no samples: one line says so.
  if (samples.length === 0)
    return (
      <div className="flex min-h-(--row-h) items-center px-(--pad) py-3 text-muted-foreground">
        No readings in the {RANGE_WORDS[range]}:{' '}
        {machine.state === 'running'
          ? 'the first one comes within a minute.'
          : 'the machine did not run. They come while it runs.'}
      </div>
    )

  const to = query.dataUpdatedAt
  const from = to - RANGE_MS[range]
  const last = samples.at(-1)
  const peak = (reads: Array<Read>) =>
    Math.max(0, ...samples.flatMap((s) => reads.map((r) => r(s) ?? 0)))
  const memTotal = last?.memTotal ?? 0
  const netIn: Read = (s) => s.netInBytesPerSec
  const netOut: Read = (s) => s.netOutBytesPerSec
  const diskRead: Read = (s) => s.diskReadBytesPerSec
  const diskWrite: Read = (s) => s.diskWriteBytesPerSec
  // The newest sample often has no rates yet: take the last one that has.
  const lastOf = (read: Read) => {
    for (let i = samples.length - 1; i >= 0; i--) {
      const value = read(samples[i])
      if (value !== undefined) return value
    }
  }
  // The key of a chart with two lines: each name has its line's colour.
  const pair = (first: Read, second: Read, [x, y] = ['in', 'out']) => {
    const [a, b] = [lastOf(first), lastOf(second)]
    return (
      <>
        <span className="text-foreground">
          {x} {a === undefined ? '–' : rate(a)}
        </span>
        {' · '}
        {y} {b === undefined ? '–' : rate(b)}
      </>
    )
  }

  const chart = (reads: Array<Read>, max: number, format: (n: number) => string) => (
    <LineChart samples={samples} series={reads} from={from} to={to} max={max} format={format} />
  )

  return (
    <div className={GRID}>
      <Chart title="CPU" latest={last && percent(last.cpuUsedPct)}>
        {chart([(s) => s.cpuUsedPct], 100, percent)}
      </Chart>
      <Chart title="Memory" latest={last && `${size(last.memUsed)} of ${size(last.memTotal)}`}>
        {chart([(s) => s.memUsed], memTotal || peak([(s) => s.memUsed]) || 1, size)}
      </Chart>
      <Chart title="Network" latest={pair(netIn, netOut)}>
        {chart([netIn, netOut], rateMax(peak([netIn, netOut])), rate)}
      </Chart>
      <Chart title="Disk I/O" latest={pair(diskRead, diskWrite, ['read', 'write'])}>
        {chart([diskRead, diskWrite], rateMax(peak([diskRead, diskWrite])), rate)}
      </Chart>
    </div>
  )
}

function Chart({
  title,
  latest,
  children,
}: {
  title: string
  latest?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="min-w-0">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
        {latest && <span className="truncate text-muted-foreground tabular-nums">{latest}</span>}
      </div>
      {children}
    </section>
  )
}

/** A chart while its samples load: the same height. */
function ChartSkeleton({ title }: { title: string }) {
  return (
    <section aria-hidden className="min-w-0">
      <div className="flex h-5 items-center justify-between gap-3">
        <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
        <Skeleton className="h-3 w-20" />
      </div>
      <div className="mt-4 ml-16 h-30">
        <Skeleton className="h-full w-full rounded-md" />
      </div>
      <div className="mt-1 h-4" />
    </section>
  )
}

// The SVG is 1000 by 100 units, stretched to the box; the lines keep 1.5px.
const W = 1000
const H = 100
const STROKES = ['stroke-foreground', 'stroke-muted-foreground']

function pathOf(
  samples: Array<MachineMetric>,
  read: Read,
  from: number,
  to: number,
  max: number,
) {
  const x = (t: number) => ((t - from) / (to - from)) * W
  const y = (v: number) => H - (Math.min(Math.max(v, 0), max) / max) * H
  const runs: Array<Array<[number, number]>> = []
  let run: Array<[number, number]> = []
  let prev = -Infinity
  for (const s of samples) {
    const t = Date.parse(s.timestamp)
    const v = read(s)
    if (v === undefined || t - prev > GAP_MS) {
      if (run.length) runs.push(run)
      run = []
    }
    if (v !== undefined) run.push([t, v])
    prev = t
  }
  if (run.length) runs.push(run)

  return runs
    .map((r) => {
      // A lone sample is drawn as a short level line over its 30 seconds.
      const points = r.length === 1 ? [r[0], [r[0][0] + SAMPLE_MS, r[0][1]]] : r
      return (
        'M' +
        points
          .map(([t, v]) => `${x(Math.max(t, from)).toFixed(2)} ${y(v).toFixed(2)}`)
          .join('L')
      )
    })
    .join('')
}

function LineChart({
  samples,
  series,
  from,
  to,
  max,
  format,
}: {
  samples: Array<MachineMetric>
  series: Array<Read>
  from: number
  to: number
  max: number
  format: (n: number) => string
}) {
  const hasData = series.some((read) =>
    samples.some((s) => read(s) !== undefined),
  )
  if (!hasData)
    return (
      // The height of a chart and its time axis.
      <div className="mt-4 flex h-35 items-center justify-center text-muted-foreground">
        No data
      </div>
    )

  const lines = [0, 0.5, 1]
  const times = [0, 1, 2, 3].map((i) => from + ((to - from) * i) / 3)

  return (
    <div className="mt-4" aria-hidden>
      <div className="flex h-30">
        <div className="relative w-16 flex-none">
          {lines.map((f) => (
            <span
              key={f}
              className="absolute right-2 -translate-y-1/2 text-xs text-subtle-foreground tabular-nums"
              style={{ top: `${(1 - f) * 100}%` }}
            >
              {f === 0 ? '0' : format(max * f)}
            </span>
          ))}
        </div>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="h-full min-w-0 flex-1 overflow-visible"
        >
          {lines.map((f) => (
            <line
              key={f}
              x1={0}
              x2={W}
              y1={H - f * H}
              y2={H - f * H}
              className="stroke-border"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {series.map((read, i) => (
            <path
              key={i}
              d={pathOf(samples, read, from, to, max)}
              fill="none"
              className={STROKES[i] ?? STROKES[1]}
              strokeWidth={1.5}
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
      </div>
      <div className="mt-1 ml-16 flex justify-between text-xs text-subtle-foreground tabular-nums">
        {times.map((t) => (
          <span key={t}>{clock.format(t)}</span>
        ))}
      </div>
    </div>
  )
}
