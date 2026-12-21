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
// This packing is the Overview's Bento; its Columns are the tiles by topic
// (`topicLayout`). An arrangement the user made by hand (a move, a new
// width) is its Custom, kept for each count of columns; folding, hiding and
// showing a tile is not one: it is kept apart (`overviewflags`, the same in
// every preset) and the packing goes on.
import { findingsOf } from '#/lib/health'
import { COLS, locate } from '#/lib/layouts'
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
  labels: 'Labels',
  activity: 'Activity',
  processes: 'Processes',
  disk: 'Disk',
  ports: 'Ports',
  snapshots: 'Snapshots',
  integrations: 'Integrations',
  autopause: 'Auto-pause and max runtime',
  network: 'Outbound network',
  resources: 'Size and disk',
  delete: 'Delete',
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

/** The order of importance: the packing places them in it, Delete last. */
export const ORDER: Array<TileId> = [
  'problems',
  'details',
  'activity',
  'processes',
  'ports',
  'disk',
  'snapshots',
  'labels',
  'integrations',
  'autopause',
  'network',
  'resources',
  'delete',
]

/** The tiles that show more rows when they have room. */
const GROW = new Set<TileId>(['activity', 'processes', 'ports'])

export interface Flags {
  problems: boolean
  network: boolean
}

/** The page key of the arrangement the user made at this many columns. */
export const pageOf = (columns: PaneColumns) => `overview${columns}`
/** The page key of the folded and hidden tiles, the same at every width. */
export const FLAGS_PAGE = 'overviewflags'

/**
 * The tiles, with a designed place each for an arrangement made by hand (a
 * tile shown again goes there). The packing does not use these places.
 */
export function specsFor(columns: PaneColumns, { problems, network }: Flags): Array<TileSpec> {
  const ids = ORDER.filter((id) => (id !== 'problems' || problems) && (id !== 'network' || network))
  const span = COLS / columns
  return [
    { id: 'metrics', title: TITLES.metrics, size: 'fit', band: 0, span: COLS, grow: false },
    ...ids.map((id, i) => ({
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

export type Heights = Partial<Record<string, number>>

/**
 * An estimate of each tile's height for the first paint, from the machine
 * alone: its state, its problems, its labels, its details (ports and
 * snapshots count two rows). `row`: the row height of the density; `head`:
 * the height of a table's head row.
 */
export function estimate(
  m: Machine,
  { row, head }: { row: number; head: number },
): Heights {
  const running = m.state === 'running'
  const labels = Object.keys(m.metadata).length
  const findings = findingsOf(m).length
  const setting = row + 40
  const table = (n: number) => row + head + n * row
  const details =
    10 + (running && m.runStartedAt ? 1 : 0) + (m.cooldownUntil ? 1 : 0) + (m.deleteAt ? 1 : 0) + (m.archiveAt ? 1 : 0)
  // A short row whose action wraps under its sentence in a third of the pane.
  const short = row + row + 34
  return {
    problems: row + findings * (row + 88),
    details: row + details * row,
    activity: table(6) + head,
    // Read only on a click: a short row until then.
    processes: row + 100,
    ports: table(2),
    disk: running ? row + 138 : short,
    snapshots: table(2),
    labels: row + Math.max(1, labels) * row,
    integrations: row + 4 * row,
    autopause: row + 2 * (setting + 35),
    network: row + setting + 42 + (m.networkPolicy?.outbound === 'restricted' ? 353 : 0),
    resources: row + 2 * (setting + 35),
    delete: row + setting + 26,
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

/** The arrangement: the metrics on top, then the columns of the assignment. */
export function layoutOf(
  assigned: Record<string, number>,
  ids: Array<string>,
  columns: PaneColumns,
  flags: Layout,
): Layout {
  const folded = (id: string) => {
    const at = locate(flags, id)
    return !!at && flags.bands[at.band].columns[at.column].tiles[at.index].folded
  }
  const cols = Array.from({ length: columns }, () => [] as Array<{ id: string; folded: boolean }>)
  for (const id of ids) cols[assigned[id] ?? 0].push({ id, folded: folded(id) })
  const used = cols.filter((c) => c.length > 0)
  const bands: Layout['bands'] = []
  if (!flags.hidden.includes('metrics'))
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
 * problems, details, labels and attachments), what happens in it (activity,
 * processes, disk, snapshots), and how it is set up (ports and the settings).
 */
const TOPICS: Record<PaneColumns, Array<Array<TileId>>> = {
  3: [
    ['problems', 'details', 'labels', 'integrations'],
    ['activity', 'processes', 'disk', 'snapshots'],
    ['ports', 'autopause', 'network', 'resources', 'delete'],
  ],
  2: [
    ['problems', 'details', 'labels', 'integrations', 'disk', 'resources', 'snapshots'],
    ['activity', 'processes', 'ports', 'autopause', 'network', 'delete'],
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
      { columns: [{ span: COLS, tiles: [{ id: 'metrics', folded: false }] }], height: null },
      { columns: cols.map((tiles) => ({ span: COLS / cols.length, tiles })), height: null },
    ],
    hidden: [],
  }
}
