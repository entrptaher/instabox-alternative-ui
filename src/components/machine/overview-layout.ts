// The default arrangement of the Overview: packed from the real heights of
// its tiles, for this machine in its state, at the pane's width.
//
// The metrics take the whole width on top. The other tiles go, in the order
// of their importance, each into the column that is shortest so far, so the
// columns end near one line; the tiles that can show more (Activity,
// Processes, Ports) then take what is left (`grow`, see `#/components/tiles`),
// and the columns end on one line. When a height changes (the machine
// pauses, data arrives, a tile folds), the tiles are packed again.
//
// Before any height is known (the server render), each tile has an
// estimate for its state, so that the first HTML is already near the final
// packing. In the browser the tiles are measured at their own height (the
// growing is switched off for the moment of the measure) and packed again
// when that balances the columns better.
//
// A tile that would be empty only because the machine sleeps is not one of
// the tiles then (`Flags`): the others take its room, and it comes back to
// its place, with its fold, when the machine runs (`keepAsleep`).
//
// This packing is the Overview's Bento; its Columns are the tiles by topic
// (`topicLayout`). An arrangement the user made by hand (a move, a new
// width) is its Custom, kept for each count of columns; folding, hiding and
// showing a tile is not one: it is kept apart (`overviewflags`, the same in
// every preset) and the packing goes on.
import { findingsOf } from '#/lib/health'
import { COLS, decodeLayout, encodeLayout, locate } from '#/lib/layouts'
import type { TileSpec } from '#/components/tiles'
import type { Machine } from '#/instabox/client'
import type { Layout } from '#/lib/layouts'

/** The columns of the Overview at the pane's width. */
export type PaneColumns = 1 | 2 | 3

/** From these widths of the pane's content (px): three columns, two columns. */
export const THREE_COLUMNS_PX = 1120
export const TWO_COLUMNS_PX = 768

export const columnsFor = (width: number): PaneColumns =>
  width >= THREE_COLUMNS_PX ? 3 : width >= TWO_COLUMNS_PX ? 2 : 1

export const TITLES = {
  problems: 'Problems',
  metrics: 'Metrics',
  details: 'Details',
  activity: 'Activity',
  processes: 'Processes',
  disk: 'Disk use',
  ports: 'Ports',
  snapshots: 'Snapshots',
} as const

export type TileId = keyof typeof TITLES

/**
 * The cookie key of a tile's correction: how its height measured last (on
 * any machine) stood to its estimate, at this many columns and in this
 * state. The next server render multiplies the estimate by it, so that it
 * packs from heights near the real ones.
 */
export const ratioKey = (columns: PaneColumns, running: boolean, id: string) =>
  `k${columns}${running ? 'r' : 'o'}${id}`

/** The order of importance: the packing places them in it. */
export const ORDER: Array<TileId> = [
  'problems',
  'details',
  'activity',
  'processes',
  'ports',
  'disk',
  'snapshots',
]

/** The tiles that show more rows when they have room. */
const GROW = new Set<TileId>(['activity', 'processes', 'ports'])

/** Whether the tiles that come and go have something to show now. */
export interface Flags {
  problems: boolean
  metrics: boolean
  processes: boolean
  ports: boolean
  disk: boolean
}

/** The tiles that need the machine to run, or a click on "Load". */
export const SLEEPERS = ['metrics', 'processes', 'ports', 'disk'] as const satisfies ReadonlyArray<TileId>

/** The page key of the arrangement the user made at this many columns. */
export const pageOf = (columns: PaneColumns) => `overview${columns}`
/** The page key of the folded and hidden tiles, the same at every width. */
export const FLAGS_PAGE = 'overviewflags'

/**
 * The tiles, with a designed place each for an arrangement made by hand (a
 * tile shown again goes there). The packing does not use these places.
 */
export function specsFor(columns: PaneColumns, flags: Flags): Array<TileSpec> {
  const shown = (id: TileId) => !(id in flags) || flags[id as keyof Flags]
  const span = COLS / columns
  return [
    ...(flags.metrics
      ? [{ id: 'metrics', title: TITLES.metrics, size: 'fit' as const, band: 0, span: COLS, grow: false }]
      : []),
    ...ORDER.filter(shown).map((id, i) => ({
      id,
      title: TITLES[id],
      size: 'fit' as const,
      band: 1,
      column: i % columns,
      span,
      grow: GROW.has(id),
    })),
  ]
}

/**
 * A stored arrangement after a change made while some tiles were put away:
 * those (`ids`) keep the place, the fold or the hiding they had in `before`.
 * One whose neighbours are gone is left out: it takes its default place.
 */
export function keepAsleep(now: string, before: string, ids: ReadonlyArray<string>): string {
  const next = decodeLayout(now)
  const old = decodeLayout(before)
  if (!next || !old) return now
  for (const id of ids) {
    if (locate(next, id) || next.hidden.includes(id)) continue
    if (old.hidden.includes(id)) {
      next.hidden.push(id)
      continue
    }
    const at = locate(old, id)
    if (!at) continue
    const stack = old.bands[at.band].columns[at.column].tiles
    const tile = { id, folded: stack[at.index].folded }
    const above = stack.slice(0, at.index).reverse().find((t) => locate(next, t.id))
    const below = stack.slice(at.index + 1).find((t) => locate(next, t.id))
    if (above || below) {
      const to = locate(next, (above ?? below)!.id)!
      next.bands[to.band].columns[to.column].tiles.splice(to.index + (above ? 1 : 0), 0, tile)
    } else if (old.bands[at.band].columns.length === 1)
      // A band of its own (the metrics on top).
      next.bands.splice(Math.min(at.band, next.bands.length), 0, {
        columns: [{ span: COLS, tiles: [tile] }],
        height: null,
      })
  }
  return encodeLayout(next)
}

export type Heights = Partial<Record<string, number>>

/**
 * An estimate of each tile's height for the first paint, from the machine
 * alone: its state, its problems, its details (ports and snapshots count two
 * rows). `row`: the row height of the density; `head`: the height of a
 * table's head row.
 */
export function estimate(
  m: Machine,
  { row, head }: { row: number; head: number },
): Heights {
  const labels = Math.min(Object.keys(m.metadata).length, 4)
  const findings = findingsOf(m).length
  const table = (n: number) => row + head + n * row
  const details = 8 + (m.state === 'running' && m.runStartedAt ? 1 : 0) + (m.archiveAt ? 1 : 0)
  return {
    problems: row + findings * (row + 88),
    details: row + details * row + Math.max(0, labels - 1) * 20,
    activity: table(6) + head,
    // Loaded only on a click: a short row until then.
    processes: row + 100,
    ports: table(2),
    disk: row + 138,
    snapshots: table(2),
  }
}

const GAP = 24

/**
 * Which column each tile goes to: each into the shortest column so far, in
 * the order of importance; then single moves and swaps between the highest
 * and the lowest column while they bring the ends closer. Inside a column
 * the tiles keep the order of importance.
 */
export function assign(
  ids: Array<string>,
  heights: Heights,
  columns: PaneColumns,
): Record<string, number> {
  const h = (id: string) => (heights[id] ?? 0) + GAP
  const sums = Array.from({ length: columns }, () => 0)
  const out: Record<string, number> = {}
  for (const id of ids) {
    let c = 0
    for (let i = 1; i < columns; i++) if (sums[i] < sums[c] - 1) c = i
    out[id] = c
    sums[c] += h(id)
  }
  for (let round = 0; round < 24 && columns > 1; round++) {
    const hi = sums.indexOf(Math.max(...sums))
    const lo = sums.indexOf(Math.min(...sums))
    const spread = sums[hi] - sums[lo]
    let best: { gain: number; apply: () => void } | null = null
    const inHi = ids.filter((id) => out[id] === hi)
    const inLo = ids.filter((id) => out[id] === lo)
    for (const a of inHi) {
      // Move a from the highest to the lowest column.
      const moved = Math.abs(spread - 2 * h(a))
      if (moved < spread - 1 && (!best || spread - moved > best.gain))
        best = { gain: spread - moved, apply: () => (out[a] = lo) }
      // Swap a with b.
      for (const b of inLo) {
        const d = h(a) - h(b)
        if (d <= 0) continue
        const swapped = Math.abs(spread - 2 * d)
        if (swapped < spread - 1 && (!best || spread - swapped > best.gain))
          best = {
            gain: spread - swapped,
            apply: () => {
              out[a] = lo
              out[b] = hi
            },
          }
      }
    }
    if (!best) break
    best.apply()
    sums.fill(0)
    for (const id of ids) sums[out[id]] += h(id)
  }
  return out
}

/** How far the lowest and the highest column end apart, in px, for an assignment. */
export function imbalance(assigned: Record<string, number>, heights: Heights, columns: PaneColumns) {
  const sums = Array.from({ length: columns }, () => 0)
  for (const [id, c] of Object.entries(assigned)) sums[c] += (heights[id] ?? 0) + GAP
  return Math.max(...sums) - Math.min(...sums)
}

/** The ids the packing places now: in the order of importance, not hidden. */
export function packedIds(specs: ReadonlyArray<TileSpec>, hidden: ReadonlyArray<string>) {
  const known = new Set(specs.map((s) => s.id))
  return ORDER.filter((id) => known.has(id) && !hidden.includes(id))
}

/** The arrangement: the metrics on top (`metrics`: they are on the page), then the columns of the assignment. */
export function layoutOf(
  assigned: Record<string, number>,
  ids: Array<string>,
  columns: PaneColumns,
  flags: Layout,
  metrics: boolean,
): Layout {
  const folded = (id: string) => {
    const at = locate(flags, id)
    return !!at && flags.bands[at.band].columns[at.column].tiles[at.index].folded
  }
  const cols = Array.from({ length: columns }, () => [] as Array<{ id: string; folded: boolean }>)
  for (const id of ids) cols[assigned[id] ?? 0].push({ id, folded: folded(id) })
  const used = cols.filter((c) => c.length > 0)
  const bands: Layout['bands'] = []
  if (metrics && !flags.hidden.includes('metrics'))
    bands.push({ columns: [{ span: COLS, tiles: [{ id: 'metrics', folded: folded('metrics') }] }], height: null })
  if (used.length)
    bands.push({
      columns: used.map((tiles) => ({ span: COLS / used.length, tiles })),
      height: null,
    })
  return { bands, hidden: [...flags.hidden] }
}

/**
 * Columns for the Overview: the tiles by topic. The machine itself (its
 * problems and details), what happens in it (activity, processes), and what
 * it holds (ports, disk, snapshots).
 */
const TOPICS: Record<PaneColumns, Array<Array<TileId>>> = {
  3: [
    ['problems', 'details'],
    ['activity', 'processes'],
    ['ports', 'disk', 'snapshots'],
  ],
  2: [
    ['problems', 'details', 'snapshots'],
    ['activity', 'processes', 'ports', 'disk'],
  ],
  1: [ORDER],
}

/** The metrics on top, then the tiles by topic in the pane's columns. */
export function topicLayout(columns: PaneColumns, specs: ReadonlyArray<TileSpec>): Layout {
  const known = new Set(specs.map((s) => s.id))
  const cols = TOPICS[columns]
    .map((ids) => ids.filter((id) => known.has(id)).map((id) => ({ id, folded: false })))
    .filter((tiles) => tiles.length > 0)
  return {
    bands: [
      ...(known.has('metrics')
        ? [{ columns: [{ span: COLS, tiles: [{ id: 'metrics', folded: false }] }], height: null }]
        : []),
      { columns: cols.map((tiles) => ({ span: COLS / cols.length, tiles })), height: null },
    ],
    hidden: [],
  }
}
