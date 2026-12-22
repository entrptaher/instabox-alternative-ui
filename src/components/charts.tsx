// Bar charts, drawn as SVG on the server with the theme's tokens only, so
// that a chart is in the page's HTML and has its final size before any data
// script runs.
//
//   <BarChart
//     label="Jobs per day"
//     series={[{ key: 'passed', label: 'Passed', tone: 'muted' }, …]}
//     points={[{ label: 'Dec 4', values: [112, 1, 5] }, …]}
//     format={(n) => String(n)}
//   />
//
// The bars of a point stack from the first series up. Each point has a title
// ("Dec 4: 112 passed, 1 failed, 5 other") that shows on hover; the chart as a
// whole is one image with a summary for a screen reader. The labels of the
// axes are HTML beside the SVG, so they keep their size when the SVG stretches.
import { Skeleton } from '#/components/ui/skeleton'
import { cn } from '#/lib/utils'

/** The colours a series may take: grey steps, and red for failure. */
const TONES = {
  /** The bulk of the data. */
  muted: { fill: 'fill-muted-foreground', swatch: 'bg-muted-foreground' },
  /** The rest that matters less. */
  faint: { fill: 'fill-line-strong', swatch: 'bg-line-strong' },
  /** Failure: the one colour. */
  urgent: { fill: 'fill-urgent', swatch: 'bg-urgent' },
} as const

export interface BarSeries {
  key: string
  label: string
  tone: keyof typeof TONES
}

export interface BarPoint {
  /** The label under the bar: "Dec 4", "14:00". */
  label: string
  /** One value for each series, in the order of `series`. */
  values: Array<number>
  /** The hover text; by default the label and each series' value. */
  title?: string
}

// The SVG's own units: each point is 10 wide, the height is 100.
const SLOT = 10
const H = 100
/** The share of a slot a bar takes. */
const BAR = 0.68

/** A round maximum for the axis at or above `max`: 1, 2, 2.5 or 5 times a power of ten. */
export function niceMax(max: number) {
  if (!(max > 0)) return 1
  const power = 10 ** Math.floor(Math.log10(max))
  for (const step of [1, 2, 2.5, 5, 10]) if (step * power >= max) return step * power
  return 10 * power
}

/** The indices of the points that get a label under the axis: at most `most`, evenly spread, the last one included. */
function labelled(count: number, most: number) {
  if (count <= most) return Array.from({ length: count }, (_, i) => i)
  const every = Math.ceil((count - 1) / (most - 1))
  const picks: Array<number> = []
  for (let i = count - 1; i >= 0; i -= every) picks.unshift(i)
  return picks
}

export function BarChart({
  label,
  series,
  points,
  format,
  max,
  height = 176,
  legend = series.length > 1,
  summary,
}: {
  /** What the chart shows, for a screen reader: "Jobs per day". */
  label: string
  series: Array<BarSeries>
  points: Array<BarPoint>
  /** A value as text, for the axis and the titles. */
  format: (n: number) => string
  /** The top of the axis; by default a round number above the highest stack. */
  max?: number
  /**
   * The height of the bars' area: px, or a CSS length. `fill`: the chart is as
   * tall as its box, a flex column with a height; 176px where the page is one column.
   */
  height?: number | string
  legend?: boolean
  /** The whole chart in one sentence, for a screen reader, where the sum of the bars means nothing (a rate). */
  summary?: string
}) {
  const fill = height === 'fill'
  const totals = points.map((p) => p.values.reduce((s, v) => s + v, 0))
  const top = max ?? niceMax(Math.max(0, ...totals))
  const width = Math.max(points.length, 1) * SLOT
  const y = (v: number) => (Math.min(v, top) / top) * H
  const titleOf = (p: BarPoint) =>
    p.title ??
    `${p.label}: ${series.map((s, i) => `${format(p.values[i] ?? 0)} ${s.label.toLowerCase()}`).join(', ')}`
  const text = summary ?? `${label}: ${series
    .map((s, i) => `${format(points.reduce((sum, p) => sum + (p.values[i] ?? 0), 0))} ${s.label.toLowerCase()}`)
    .join(', ')} in ${points.length} bars`
  // A dense chart gets fewer labels, so that they keep apart in a narrow tile.
  const ticks = labelled(points.length, points.length > 14 ? 4 : 6)

  return (
    <div className={cn('flex flex-col gap-3', fill && 'min-h-0 flex-1')}>
      {legend && (
        <ul className="flex flex-wrap justify-end gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {series.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <span aria-hidden className={cn('size-2 rounded-full', TONES[s.tone].swatch)} />
              {s.label}
            </li>
          ))}
        </ul>
      )}
      <div role="img" aria-label={text} className={cn(fill && 'flex min-h-0 flex-1 flex-col')}>
        <div className={cn('flex', fill && BARS_FILL)} style={fill ? undefined : { height }}>
          <div aria-hidden className="relative w-10 flex-none">
            {[0, 0.5, 1].map((f) => (
              <span
                key={f}
                className="absolute right-2 -translate-y-1/2 text-xs text-subtle-foreground tabular-nums"
                style={{ top: `${(1 - f) * 100}%` }}
              >
                {format(top * f)}
              </span>
            ))}
          </div>
          <svg
            viewBox={`0 0 ${width} ${H}`}
            preserveAspectRatio="none"
            className={cn(
              'h-full min-w-0 flex-1 overflow-visible',
              // Out of the flow: its own shape must not set the height of the box.
              fill && 'absolute inset-y-0 left-10 w-[calc(100%-2.5rem)]',
            )}
          >
            {[0, 0.5, 1].map((f) => (
              <line
                key={f}
                x1={0}
                x2={width}
                y1={H - f * H}
                y2={H - f * H}
                className={f === 0 ? 'stroke-border' : 'stroke-line-subtle'}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {points.map((p, i) => {
              let base = H
              const x = i * SLOT + (SLOT * (1 - BAR)) / 2
              return (
                <g key={i} className="[&>rect.bar]:transition-opacity hover:[&>rect.bar]:opacity-75">
                  <title>{titleOf(p)}</title>
                  {/* The whole slot answers the pointer, also where the bar is short. */}
                  <rect x={i * SLOT} y={0} width={SLOT} height={H} className="fill-transparent" />
                  {series.map((s, k) => {
                    const h = y(p.values[k] ?? 0)
                    if (h <= 0) return null
                    base -= h
                    return (
                      <rect
                        key={s.key}
                        x={x}
                        y={base}
                        width={SLOT * BAR}
                        height={h}
                        className={cn('bar', TONES[s.tone].fill)}
                      />
                    )
                  })}
                </g>
              )
            })}
          </svg>
        </div>
        <div aria-hidden className="relative mt-1 ml-10 h-4 flex-none text-xs text-subtle-foreground tabular-nums">
          {ticks.map((i) => (
            <span
              key={i}
              className={cn(
                'absolute top-0 whitespace-nowrap',
                // The first and the last label stay inside the chart's edges.
                i === 0 && points.length > 1 ? '' : i === points.length - 1 ? '-translate-x-full' : '-translate-x-1/2',
              )}
              style={{
                left:
                  i === 0 && points.length > 1
                    ? `${((i * SLOT + (SLOT * (1 - BAR)) / 2) / width) * 100}%`
                    : i === points.length - 1
                      ? `${(((i + 1) * SLOT - (SLOT * (1 - BAR)) / 2) / width) * 100}%`
                      : `${(((i + 0.5) * SLOT) / width) * 100}%`,
              }}
            >
              {points[i].label}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}

/** The bars' area of a chart that fills its box. */
const BARS_FILL = 'relative min-h-24 flex-1 @max-3xl/page:min-h-44'

/** Grey bars in the size of a `BarChart`, while its data loads. */
export function BarChartSkeleton({
  height = 176,
  legend = true,
}: {
  height?: number | string
  legend?: boolean
}) {
  const fill = height === 'fill'
  const bars = [40, 65, 50, 80, 55, 70, 45, 90, 60, 75, 50, 65, 35, 70]
  // The same boxes as the chart: the legend's line, the bars, the axis under them.
  return (
    <div aria-hidden className={cn('flex flex-col gap-3', fill && 'min-h-0 flex-1')}>
      {legend && <div className="h-4" />}
      <div className={cn(fill && 'flex min-h-0 flex-1 flex-col')}>
        <div
          className={cn('ml-10 flex items-end gap-2', fill && BARS_FILL)}
          style={fill ? undefined : { height }}
        >
          {bars.map((h, i) => (
            <Skeleton key={i} className="flex-1 rounded-sm" style={{ height: `${h}%` }} />
          ))}
        </div>
        <div className="mt-1 h-4" />
      </div>
    </div>
  )
}
