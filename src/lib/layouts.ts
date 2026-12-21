// The arrangement of the tiles of each page (see `#/components/tiles`): the
// bands one under the other, the columns of a band on the 12-column grid, the
// tiles of a column in a stack, which tiles are folded and which are hidden.
//
// Inside a column the stack is made of rows. A row holds one to three groups
// side by side (tiles put "beside" another), and a group holds one tile or
// several tiles as the tabs of one card. The column keeps its tiles in one
// list; each tile says how it joins the tile before it (`join`): a new row
// (none), a new group in the same row (`row`), or a tab of the same group
// (`tab`).
//
// It lives in one small cookie of its own, so that the server renders the
// page in the user's arrangement and nothing moves after the load. Every
// stored value is checked: an unknown or damaged value is the page's default,
// a tile that no longer exists goes away, and a tile that is new (or that the
// stored value does not name) takes its default place.
//
// Presets: a page shows one of Bento (packed without holes), Columns (the
// designed arrangement), Tabbed (every tile a tab of one card), Zen (the
// page's main tile alone) or Custom (what the user arranged). The preset of
// each page, the tiles that are folded and hidden (`flags`, the same in every
// preset), the packing of Bento and the tile Zen and Tabbed show are short
// stored values beside the arrangements.
import { createIsomorphicFn } from '@tanstack/react-start'
import { createContext, useContext, useMemo, useSyncExternalStore } from 'react'

/** The columns of the grid, and the fewest a column may span. */
export const COLS = 12
export const MIN_SPAN = 3
/** A band holds at most this many columns. */
export const MAX_COLUMNS = COLS / MIN_SPAN
/** A row holds at most this many groups side by side. */
export const MAX_BESIDE = 3
/** The smallest and the largest share of a row a group may take, in percent. */
export const MIN_SHARE = 20
export const MAX_SHARE = 80

/** The fewest and the most pixels the user may give a band. */
export const MIN_BAND = 192
export const MAX_BAND = 4000

/**
 * One tile of a page, as the page describes it.
 * `fit`: as tall as its content (fields, a stat, a form).
 * `fill`: it takes the height that is left and scrolls inside (a table).
 * Its default place: `band` (from 0), `column` (from 0 in that band), and the
 * `span` of that column; tiles with the same band and column stack in the
 * order of the description.
 */
export interface TileSpec {
  id: string
  title: string
  size: 'fit' | 'fill'
  band?: number
  column?: number
  span?: number
  /**
   * The tile can use more room (a table, a list, a chart): where the columns
   * of a band end on one line, a growing tile takes the room that is left in
   * its column. Without one, the column's cards share it.
   */
  grow?: boolean
  /** The page's main thing: what Zen shows. Without one, the first tile. */
  main?: boolean
}

export type Join = 'row' | 'tab'

export interface TilePlace {
  id: string
  folded: boolean
  /** How it joins the tile before it in its column: none (a new row), `row` (beside it), `tab`. */
  join?: Join
  /** The share of its row, in percent, on the first tile of a group in a row of two or three. */
  share?: number
  /** The tab that shows in its group. */
  active?: boolean
}
export interface Column {
  span: number
  tiles: Array<TilePlace>
}
export interface Band {
  columns: Array<Column>
  /** Pixels the user gave the band; null: its natural height. */
  height: number | null
}
export interface Layout {
  bands: Array<Band>
  hidden: Array<string>
}

/** Where a moved tile lands. Indexes count without the moved tile. */
export type DropTarget =
  /** In a column, as a row of its own before the row at `index` (the count of rows: at the foot). */
  | { kind: 'slot'; band: number; column: number; index: number }
  /** A new column in a band, before the column at `at` (`columns.length`: at the right edge). */
  | { kind: 'column'; band: number; at: number }
  /** A new band before the band at `index` (`bands.length`: at the end). */
  | { kind: 'band'; index: number }
  /** Beside the group of tile `id`, in its row, at that side. */
  | { kind: 'beside'; id: string; side: 'left' | 'right' }
  /** A tab of the group of tile `id`. */
  | { kind: 'tab'; id: string }

const ID = /^[a-z][a-z0-9]{0,23}$/

// ---------------------------------------------------------------------------
// Rows and groups inside a column.

const level = (t: TilePlace) => (t.join === 'tab' ? 2 : t.join === 'row' ? 1 : 0)
const joinOf = (l: number): Join | undefined => (l >= 2 ? 'tab' : l === 1 ? 'row' : undefined)

export interface GroupOf {
  /** The index of its first tile in the column. */
  start: number
  tiles: Array<TilePlace>
  /** The tab that shows. */
  shown: TilePlace
}
export interface RowOf {
  start: number
  /** After its last tile. */
  end: number
  groups: Array<GroupOf>
}

/** The rows of a column, each with its groups. */
export function rowsOf(tiles: ReadonlyArray<TilePlace>): Array<RowOf> {
  const rows: Array<RowOf> = []
  tiles.forEach((t, i) => {
    const l = i === 0 ? 0 : level(t)
    const group = { start: i, tiles: [t], shown: t }
    if (l === 0) rows.push({ start: i, end: i + 1, groups: [group] })
    else {
      const row = rows[rows.length - 1]
      row.end = i + 1
      if (l === 1) row.groups.push(group)
      else row.groups[row.groups.length - 1].tiles.push(t)
    }
  })
  for (const row of rows)
    for (const g of row.groups) g.shown = g.tiles.find((t) => t.active) ?? g.tiles[0]
  return rows
}

/**
 * Makes a column's joins whole: the first tile starts a row, a fourth group
 * starts a new row, one tab at most is active in a group, and shares are on
 * the first tile of a group in a row of two or three, all or none.
 */
function normalize(tiles: Array<TilePlace>) {
  let groups = 0
  tiles.forEach((t, i) => {
    if (i === 0) delete t.join
    const l = i === 0 ? 0 : level(t)
    if (l === 0) groups = 1
    else if (l === 1 && ++groups > MAX_BESIDE) {
      delete t.join
      groups = 1
    }
  })
  for (const row of rowsOf(tiles)) {
    for (const g of row.groups) {
      const first = g.tiles.find((t) => t.active)
      for (const t of g.tiles) if (t.active && t !== first) delete t.active
      for (const t of g.tiles.slice(1)) delete t.share
    }
    const heads = row.groups.map((g) => g.tiles[0])
    const valid = (s: number | undefined) =>
      s !== undefined && Number.isInteger(s) && s >= MIN_SHARE && s <= MAX_SHARE
    if (heads.length < 2 || !heads.every((h) => valid(h.share)))
      for (const h of heads) delete h.share
  }
}

/** Removes the tile at `i`; the tile after it takes its join where it led a group or a row. */
function removeAt(tiles: Array<TilePlace>, i: number): TilePlace {
  // A group of its own in a row of several: the others share the row equally again.
  const row = rowsOf(tiles).find((r) => r.start <= i && i < r.end)
  const lone = row?.groups.find((g) => g.start === i)?.tiles.length === 1
  if (row && lone && row.groups.length > 1)
    for (const t of tiles.slice(row.start, row.end)) delete t.share
  const [gone] = tiles.splice(i, 1)
  const next = tiles[i]
  if (next && i > 0 && level(next) > 0) next.join = joinOf(Math.min(i === 0 ? 0 : level(gone), level(next)))
  else if (next && i === 0) delete next.join
  // The head of a group of tabs: the next tab leads the group, with its share.
  if (next && gone.share && !lone) next.share = gone.share
  return gone
}

// ---------------------------------------------------------------------------
// The default, and the repair of any arrangement.

/** The arrangement the page was designed with. */
export function defaultLayout(specs: ReadonlyArray<TileSpec>): Layout {
  const bands: Array<Band> = []
  const bandOf = new Map<number, Map<number, Column>>()
  const order = [...new Set(specs.map((s) => s.band ?? 0))].sort((a, b) => a - b)
  for (const b of order) bandOf.set(b, new Map())
  for (const s of specs) {
    const columns = bandOf.get(s.band ?? 0)!
    const c = s.column ?? 0
    if (!columns.has(c)) columns.set(c, { span: s.span ?? COLS, tiles: [] })
    columns.get(c)!.tiles.push({ id: s.id, folded: false })
  }
  for (const b of order) {
    const columns = bandOf.get(b)!
    bands.push({
      columns: [...columns.keys()].sort((x, y) => x - y).map((k) => columns.get(k)!),
      height: null,
    })
  }
  return repair({ bands, hidden: [] }, specs)
}

const clonePlace = (t: TilePlace): TilePlace => ({ ...t })

export const clone = (layout: Layout): Layout => ({
  bands: layout.bands.map((b) => ({
    height: b.height,
    columns: b.columns.map((c) => ({
      span: c.span,
      tiles: c.tiles.map(clonePlace),
    })),
  })),
  hidden: [...layout.hidden],
})

/** The spans of a band, made whole: each at least `MIN_SPAN`, together `COLS`. */
function fixSpans(columns: Array<Column>) {
  for (const c of columns)
    c.span = Math.min(COLS, Math.max(MIN_SPAN, Math.round(c.span) || MIN_SPAN))
  let sum = columns.reduce((s, c) => s + c.span, 0)
  while (sum > COLS) {
    const widest = columns.reduce((w, c) => (c.span > w.span ? c : w))
    if (widest.span <= MIN_SPAN) break
    widest.span--
    sum--
  }
  while (sum < COLS) {
    columns.reduce((w, c) => (c.span > w.span ? c : w)).span++
    sum++
  }
}

/** Removes empty columns (their span goes to a neighbour) and empty bands. */
function prune(layout: Layout) {
  for (const band of layout.bands) {
    for (let i = band.columns.length - 1; i >= 0; i--) {
      if (band.columns[i].tiles.length > 0) continue
      const [gone] = band.columns.splice(i, 1)
      const next = band.columns[i - 1] ?? band.columns[i]
      if (next) next.span += gone.span
    }
  }
  layout.bands = layout.bands.filter((b) => b.columns.length > 0)
}

/** Every column whole, every band whole. */
function tidyUp(layout: Layout) {
  for (const band of layout.bands) for (const column of band.columns) normalize(column.tiles)
  prune(layout)
  for (const band of layout.bands) fixSpans(band.columns)
}

/**
 * Any arrangement becomes a valid one for these tiles: unknown and repeated
 * tiles go away, a band has 1 to 4 columns whose spans add up to 12, and every
 * tile that is neither placed nor hidden goes to its default place.
 */
export function repair(stored: Layout, specs: ReadonlyArray<TileSpec>): Layout {
  const known = new Set(specs.map((s) => s.id))
  const seen = new Set<string>()
  const take = (id: string) => {
    if (!known.has(id) || seen.has(id)) return false
    seen.add(id)
    return true
  }
  const layout = clone(stored)
  for (const band of layout.bands) {
    // A fifth column and more join the fourth.
    if (band.columns.length > MAX_COLUMNS) {
      const extra = band.columns.splice(MAX_COLUMNS)
      band.columns[MAX_COLUMNS - 1].tiles.push(
        ...extra.flatMap((c) => c.tiles.map((t, i) => (i === 0 ? { ...t, join: undefined } : t))),
      )
    }
    if (band.height !== null)
      band.height = Number.isFinite(band.height)
        ? Math.min(MAX_BAND, Math.max(MIN_BAND, Math.round(band.height)))
        : null
  }
  // Unknown ids go; of repeated ids the first in reading order stays.
  for (const band of layout.bands)
    for (const column of band.columns)
      for (let i = 0; i < column.tiles.length; i++)
        if (!take(column.tiles[i].id)) removeAt(column.tiles, i--)
  tidyUp(layout)
  layout.hidden = layout.hidden.filter(take)
  for (const s of specs) if (!seen.has(s.id)) place(layout, s.id, specs)
  for (const band of layout.bands) for (const column of band.columns) normalize(column.tiles)
  return layout
}

/** Where a tile is: band, column, index. */
export function locate(layout: Layout, id: string) {
  for (const [b, band] of layout.bands.entries())
    for (const [c, column] of band.columns.entries()) {
      const i = column.tiles.findIndex((t) => t.id === id)
      if (i >= 0) return { band: b, column: c, index: i }
    }
  return undefined
}

/** The row of the tile at `index` in a column. */
const rowAt = (tiles: ReadonlyArray<TilePlace>, index: number) =>
  rowsOf(tiles).find((r) => r.start <= index && index < r.end)

/** Puts a tile that is not in the arrangement at its default place, or as near to it as the arrangement allows. */
function place(layout: Layout, id: string, specs: ReadonlyArray<TileSpec>) {
  const spec = specs.find((s) => s.id === id)!
  const tile: TilePlace = { id, folded: false }
  const sameBand = (s: TileSpec) => (s.band ?? 0) === (spec.band ?? 0)
  const sameColumn = (s: TileSpec) => sameBand(s) && (s.column ?? 0) === (spec.column ?? 0)
  // 1. Beside a tile of its default column: as a row of its own before the
  // row of the first one that comes after it, or after the row of one before it.
  const mates = specs.filter((s) => s.id !== id && sameColumn(s))
  const after = specs.slice(specs.indexOf(spec) + 1).filter((s) => mates.includes(s))
  for (const s of after) {
    const at = locate(layout, s.id)
    if (at) {
      const tiles = layout.bands[at.band].columns[at.column].tiles
      tiles.splice(rowAt(tiles, at.index)!.start, 0, tile)
      return
    }
  }
  for (const s of [...mates].reverse()) {
    const at = locate(layout, s.id)
    if (at) {
      const tiles = layout.bands[at.band].columns[at.column].tiles
      tiles.splice(rowAt(tiles, at.index)!.end, 0, tile)
      return
    }
  }
  // 2. A column of its own in the band that holds a tile of its default band.
  for (const s of specs.filter((x) => x.id !== id && sameBand(x))) {
    const at = locate(layout, s.id)
    if (!at) continue
    const band = layout.bands[at.band]
    if (band.columns.length >= MAX_COLUMNS) break
    const left = (spec.column ?? 0) < (s.column ?? 0)
    const column = { span: spec.span ?? 4, tiles: [tile] }
    band.columns.splice(left ? at.column : band.columns.length, 0, column)
    takeSpan(band, column)
    return
  }
  // 3. A band of its own, at its default band's place.
  layout.bands.splice(Math.min(spec.band ?? 0, layout.bands.length), 0, {
    columns: [{ span: COLS, tiles: [tile] }],
    height: null,
  })
}

/** A new column in a band: its span comes from the widest columns. */
function takeSpan(band: Band, column: Column) {
  const others = band.columns.filter((c) => c !== column)
  const free = others.reduce((s, c) => s + c.span - MIN_SPAN, 0)
  column.span = Math.max(MIN_SPAN, Math.min(column.span, free))
  let need = others.reduce((s, c) => s + c.span, 0) + column.span - COLS
  while (need > 0) {
    const widest = others.reduce((w, c) => (c.span > w.span ? c : w))
    if (widest.span <= MIN_SPAN) break
    widest.span--
    need--
  }
  fixSpans(band.columns)
}

// ---------------------------------------------------------------------------
// The changes the user makes. Each returns a new arrangement.

/** Whether a band can take one more column for this tile (the tile's own column may empty). */
export function canAddColumn(layout: Layout, band: number, id: string) {
  const b = layout.bands[band]
  if (!b) return false
  const at = locate(layout, id)
  const frees =
    at?.band === band && b.columns[at.column].tiles.length === 1 ? 1 : 0
  return b.columns.length - frees < MAX_COLUMNS
}

/** The arrangement without the tile, its column and band kept even when they empty (the indexes of a drop target). */
export function without(layout: Layout, id: string): Layout {
  const next = clone(layout)
  const at = locate(next, id)
  if (at) removeAt(next.bands[at.band].columns[at.column].tiles, at.index)
  return next
}

/** The row and the group of a tile, in an arrangement. */
export function groupOf(layout: Layout, id: string) {
  const at = locate(layout, id)
  if (!at) return undefined
  const tiles = layout.bands[at.band].columns[at.column].tiles
  const rows = rowsOf(tiles)
  const r = rows.findIndex((row) => row.start <= at.index && at.index < row.end)
  const row = rows[r]
  const g = row.groups.findIndex((x) => x.start <= at.index && at.index < x.start + x.tiles.length)
  return { ...at, rows, row: r, group: g, groups: row.groups }
}

/** Whether the tile may go beside the group of `target` (its row has room). */
export function canBeside(layout: Layout, id: string, target: string) {
  if (id === target) return false
  const found = groupOf(without(layout, id), target)
  return !!found && found.groups.length < MAX_BESIDE
}

/**
 * Moves a tile to a target. The same arrangement when the target is where the
 * tile is. `span`: the width a new column for the tile asks for (4 for a `fit`
 * tile beside a wide one, which keeps 8); it comes from the widest columns.
 */
export function moveTile(layout: Layout, id: string, target: DropTarget, span = 4): Layout {
  const at = locate(layout, id)
  if (!at) return layout
  if ((target.kind === 'beside' || target.kind === 'tab') && target.id === id) return layout
  const next = clone(layout)
  const fromBand = next.bands[at.band]
  const fromColumn = fromBand.columns[at.column]
  const gone = removeAt(fromColumn.tiles, at.index)
  // A new place: it keeps its fold, not its joins (a tab shows, unfolded).
  const tile: TilePlace = { id, folded: target.kind === 'tab' ? false : gone.folded }
  const alone = fromColumn.tiles.length === 0

  if (target.kind === 'slot') {
    const column = next.bands[target.band]?.columns[target.column]
    if (!column) return layout
    const rows = rowsOf(column.tiles)
    const index = target.index < rows.length ? rows[Math.max(0, target.index)].start : column.tiles.length
    column.tiles.splice(index, 0, tile)
  } else if (target.kind === 'beside' || target.kind === 'tab') {
    const found = groupOf(next, target.id)
    if (!found) return layout
    const tiles = next.bands[found.band].columns[found.column].tiles
    const g = found.groups[found.group]
    if (target.kind === 'tab') {
      for (const t of g.tiles) delete t.active
      tile.join = 'tab'
      tile.active = true
      tiles.splice(g.start + g.tiles.length, 0, tile)
    } else {
      if (found.groups.length >= MAX_BESIDE) return layout
      for (const x of found.groups) delete x.tiles[0].share
      if (target.side === 'left') {
        const head = tiles[g.start]
        tile.join = head.join
        head.join = 'row'
        tiles.splice(g.start, 0, tile)
      } else {
        tile.join = 'row'
        tiles.splice(g.start + g.tiles.length, 0, tile)
      }
    }
  } else if (target.kind === 'column') {
    const band = next.bands[target.band]
    if (!band) return layout
    const to = Math.max(0, Math.min(target.at, band.columns.length))
    if (alone && band === fromBand) {
      // The tile's own column moves to that place, with its width.
      const from = band.columns.indexOf(fromColumn)
      fromColumn.tiles.push(tile)
      band.columns.splice(from, 1)
      band.columns.splice(to > from ? to - 1 : to, 0, fromColumn)
    } else {
      if (!canAddColumn(layout, target.band, id)) return layout
      const column = { span, tiles: [tile] }
      band.columns.splice(to, 0, column)
      takeSpan(band, column)
    }
  } else {
    next.bands.splice(Math.max(0, Math.min(target.index, next.bands.length)), 0, {
      columns: [{ span: COLS, tiles: [tile] }],
      height: null,
    })
  }
  tidyUp(next)
  return next
}

/** Sets the span of the column left of a gutter; the column right of it gives or takes the difference. */
export function resizeGutter(
  layout: Layout,
  band: number,
  gutter: number,
  leftSpan: number,
): Layout {
  const b = layout.bands[band]
  const left = b?.columns[gutter]
  const right = b?.columns[gutter + 1]
  if (!left || !right) return layout
  const pair = left.span + right.span
  const span = Math.min(pair - MIN_SPAN, Math.max(MIN_SPAN, Math.round(leftSpan)))
  if (span === left.span) return layout
  const next = clone(layout)
  next.bands[band].columns[gutter].span = span
  next.bands[band].columns[gutter + 1].span = pair - span
  return next
}

/** The shares of a row, in percent: the stored ones, or equal ones. */
export function sharesOf(groups: ReadonlyArray<GroupOf>): Array<number> {
  const stored = groups.map((g) => g.tiles[0].share)
  if (stored.every((s): s is number => s !== undefined)) return stored
  const n = groups.length
  return groups.map((_, i) => Math.floor(100 / n) + (i < 100 % n ? 1 : 0))
}

/**
 * Sets the share of the group left of a gutter inside a row (the row of tile
 * `id`, the gutter after group `gutter`); the group right of it gives or takes
 * the difference.
 */
export function resizeRow(layout: Layout, id: string, gutter: number, leftShare: number): Layout {
  const found = groupOf(layout, id)
  if (!found || gutter + 1 >= found.groups.length) return layout
  const shares = sharesOf(found.groups)
  const pair = shares[gutter] + shares[gutter + 1]
  const low = Math.max(MIN_SHARE, pair - MAX_SHARE)
  const high = Math.min(MAX_SHARE, pair - MIN_SHARE)
  const share = Math.min(high, Math.max(low, Math.round(leftShare)))
  if (share === shares[gutter]) return layout
  shares[gutter] = share
  shares[gutter + 1] = pair - share
  const next = clone(layout)
  const tiles = next.bands[found.band].columns[found.column].tiles
  found.groups.forEach((g, i) => (tiles[g.start].share = shares[i]))
  normalize(tiles)
  return next
}

/** Shows the tab `id` in its group. */
export function selectTab(layout: Layout, id: string): Layout {
  const found = groupOf(layout, id)
  if (!found) return layout
  const g = found.groups[found.group]
  if (g.shown.id === id && g.tiles.length > 1) return layout
  const next = clone(layout)
  const tiles = next.bands[found.band].columns[found.column].tiles
  for (let i = g.start; i < g.start + g.tiles.length; i++) {
    if (tiles[i].id === id) tiles[i].active = true
    else delete tiles[i].active
  }
  return next
}

/** Gives a band a height in pixels; null: its natural height again. */
export function setBandHeight(layout: Layout, band: number, height: number | null): Layout {
  if (!layout.bands[band]) return layout
  const next = clone(layout)
  next.bands[band].height =
    height === null ? null : Math.min(MAX_BAND, Math.max(MIN_BAND, Math.round(height)))
  return next
}

export function toggleFold(layout: Layout, id: string): Layout {
  const at = locate(layout, id)
  if (!at) return layout
  const next = clone(layout)
  const tile = next.bands[at.band].columns[at.column].tiles[at.index]
  tile.folded = !tile.folded
  return next
}

export function hideTile(layout: Layout, id: string): Layout {
  const at = locate(layout, id)
  if (!at) return layout
  const next = clone(layout)
  removeAt(next.bands[at.band].columns[at.column].tiles, at.index)
  next.hidden.push(id)
  tidyUp(next)
  return next
}

/** Shows a hidden tile again, at its default place. */
export function showTile(layout: Layout, id: string, specs: ReadonlyArray<TileSpec>): Layout {
  if (!layout.hidden.includes(id)) return layout
  const next = clone(layout)
  next.hidden = next.hidden.filter((h) => h !== id)
  place(next, id, specs)
  tidyUp(next)
  return next
}

/** The tiles in reading order: band by band, column by column, top to bottom. The order of the one column on a phone. */
export function readingOrder(layout: Layout): Array<string> {
  return layout.bands.flatMap((b) => b.columns.flatMap((c) => c.tiles.map((t) => t.id)))
}

/**
 * Moves a tile one place up or down in reading order (the phone's Move up
 * and Move down). A tile beside another or in tabs first becomes a row of its
 * own, above or below its row; a row of its own changes places with the row
 * before or after it, or joins the column before or after.
 */
export function stepTile(layout: Layout, id: string, step: -1 | 1): Layout {
  const found = groupOf(layout, id)
  if (!found) return layout
  const own = found.rows[found.row]
  const single = own.groups.length === 1 && own.groups[0].tiles.length === 1
  const rest = without(layout, id)
  const rows = rowsOf(rest.bands[found.band].columns[found.column].tiles)
  const slot = (band: number, column: number, index: number): DropTarget => ({
    kind: 'slot',
    band,
    column,
    index,
  })
  if (!single) return moveTile(layout, id, slot(found.band, found.column, step === -1 ? found.row : found.row + 1))
  const r = found.row
  if (step === -1 && r > 0) return moveTile(layout, id, slot(found.band, found.column, r - 1))
  if (step === 1 && r < rows.length) return moveTile(layout, id, slot(found.band, found.column, r + 1))
  // Into the column before or after, in reading order.
  const places = layout.bands.flatMap((b, bi) => b.columns.map((_, ci) => [bi, ci] as const))
  const k = places.findIndex(([b, c]) => b === found.band && c === found.column) + step
  const to = places[k]
  if (!to) return layout
  const count = rowsOf(rest.bands[to[0]].columns[to[1]].tiles).length
  return moveTile(layout, id, slot(to[0], to[1], step === -1 ? count : 0))
}

/**
 * The structure of an arrangement without its folds, active tabs and hidden
 * list: what a move or a new size changes, and a fold, a tab or a hide does not.
 */
export function shape(layout: Layout) {
  return layout.bands
    .map(
      (b) =>
        b.columns
          .map((c) => `${c.span}=${c.tiles.map((t, i) => (i ? sep(t) : '') + t.id + (t.share ? `.${t.share}` : '')).join('')}`)
          .join('|') + (b.height === null ? '' : `@${b.height}`),
    )
    .join('/')
}

/** The tiles on the page, in any order. */
export const visibleIds = (layout: Layout) => readingOrder(layout).sort().join(' ')

// ---------------------------------------------------------------------------
// Presets, flags and packing.

export type Preset = 'bento' | 'columns' | 'tabbed' | 'zen' | 'custom'
export const PRESETS: ReadonlyArray<{ id: Preset; label: string; hint: string }> = [
  { id: 'bento', label: 'Bento', hint: 'Every tile, packed without holes' },
  { id: 'columns', label: 'Columns', hint: 'The designed arrangement, by topic' },
  { id: 'tabbed', label: 'Tabbed', hint: 'One tile at a time' },
  { id: 'zen', label: 'Zen', hint: 'Only the main thing' },
  { id: 'custom', label: 'Custom', hint: 'What you arranged' },
]

/** The keys of a page's stored values. `base`: the page key of its preset (the machine's Overview: `overview`). */
export const keysOf = (base: string) => ({
  preset: `preset${base}`,
  flags: `${base}flags`,
  focus: `focus${base}`,
})

/** A stored preset: `zen` keeps the preset it came from (`zenbento`). */
export function parsePreset(value: string | undefined): { preset: Preset; before: Preset } | null {
  if (!value) return null
  const zen = value.startsWith('zen')
  const rest = (zen ? value.slice(3) : value) as Preset
  const known = (p: string): p is Preset => PRESETS.some((x) => x.id === p) && p !== 'zen'
  if (zen) return { preset: 'zen', before: known(rest) ? rest : 'bento' }
  return known(rest) ? { preset: rest, before: rest } : null
}

/** The tiles in one column, for the flags of a page. */
export const flagSpecs = (specs: ReadonlyArray<TileSpec>): Array<TileSpec> =>
  specs.map((s) => ({ id: s.id, title: s.title, size: 'fit' }))

/** The flags of an arrangement: its tiles with their folds and active tabs, and its hidden tiles. */
export function flagsOf(layout: Layout): Layout {
  return {
    bands: [
      {
        columns: [
          {
            span: COLS,
            tiles: readingOrder(layout).map((id) => {
              const at = locate(layout, id)!
              const t = layout.bands[at.band].columns[at.column].tiles[at.index]
              return t.active ? { id, folded: t.folded, active: true } : { id, folded: t.folded }
            }),
          },
        ],
        height: null,
      },
    ],
    hidden: [...layout.hidden],
  }
}

/**
 * An arrangement with a page's flags: the hidden tiles go away, the others
 * come back to their default place, and the folds and active tabs are the
 * flags' ones.
 */
export function withFlags(layout: Layout, flags: Layout, specs: ReadonlyArray<TileSpec>): Layout {
  const known = new Set(specs.map((s) => s.id))
  const hidden = flags.hidden.filter((id) => known.has(id))
  const next = clone(layout)
  for (const id of hidden) {
    const at = locate(next, id)
    if (at) removeAt(next.bands[at.band].columns[at.column].tiles, at.index)
  }
  next.hidden = hidden
  tidyUp(next)
  for (const s of specs) if (!hidden.includes(s.id) && !locate(next, s.id)) place(next, s.id, specs)
  const of = new Map<string, TilePlace>()
  for (const b of flags.bands) for (const c of b.columns) for (const t of c.tiles) of.set(t.id, t)
  for (const b of next.bands)
    for (const c of b.columns)
      for (const t of c.tiles) {
        const f = of.get(t.id)
        if (!f) continue
        t.folded = f.folded
        if (f.active) t.active = true
        else delete t.active
      }
  tidyUp(next)
  return next
}

/** Every tile that is not hidden, as the tabs of one card. */
export function tabbedLayout(order: ReadonlyArray<string>, flags: Layout, main: string): Layout {
  const shown = order.filter((id) => !flags.hidden.includes(id))
  const of = new Map<string, TilePlace>()
  for (const b of flags.bands) for (const c of b.columns) for (const t of c.tiles) of.set(t.id, t)
  const active = shown.find((id) => of.get(id)?.active) ?? (shown.includes(main) ? main : shown[0])
  const tiles: Array<TilePlace> = shown.map((id, i) => ({
    id,
    folded: false,
    ...(i ? { join: 'tab' as const } : {}),
    ...(id === active ? { active: true } : {}),
  }))
  return {
    bands: tiles.length ? [{ columns: [{ span: COLS, tiles }], height: null }] : [],
    hidden: [...flags.hidden],
  }
}

/** One tile alone. */
export function zenLayout(specs: ReadonlyArray<TileSpec>, focus: string): Layout {
  return {
    bands: [{ columns: [{ span: COLS, tiles: [{ id: focus, folded: false }] }], height: null }],
    hidden: specs.map((s) => s.id).filter((id) => id !== focus),
  }
}

/** The main tile of a page: the one marked `main`, else the first. */
export const mainOf = (specs: ReadonlyArray<TileSpec>) => (specs.find((s) => s.main) ?? specs[0])?.id ?? ''

export type Heights = Partial<Record<string, number>>

/** The gap between two tiles, in px (`gap-6`). */
export const GAP_PX = 24

/**
 * Which column each unit goes to: each into the shortest column so far, in
 * the given order; then single moves and swaps between the highest and the
 * lowest column while they bring the ends closer. `start`: the height each
 * column holds already (its pinned units); `allowed`: the columns that may
 * take units.
 */
export function balance(
  ids: ReadonlyArray<string>,
  heights: Heights,
  start: ReadonlyArray<number>,
  allowed: ReadonlyArray<number>,
): Record<string, number> {
  const h = (id: string) => (heights[id] ?? 0) + GAP_PX
  const sums = [...start]
  const out: Record<string, number> = {}
  if (!allowed.length) return out
  for (const id of ids) {
    let c = allowed[0]
    for (const i of allowed) if (sums[i] < sums[c] - 1) c = i
    out[id] = c
    sums[c] += h(id)
  }
  const recount = () => {
    sums.splice(0, sums.length, ...start)
    for (const id of ids) sums[out[id]] += h(id)
  }
  for (let round = 0; round < 24 && allowed.length > 1; round++) {
    const hi = allowed.reduce((a, b) => (sums[b] > sums[a] ? b : a))
    const lo = allowed.reduce((a, b) => (sums[b] < sums[a] ? b : a))
    const spread = sums[hi] - sums[lo]
    let best: { gain: number; apply: () => void } | null = null
    const inHi = ids.filter((id) => out[id] === hi)
    const inLo = ids.filter((id) => out[id] === lo)
    for (const a of inHi) {
      const moved = Math.abs(spread - 2 * h(a))
      if (moved < spread - 1 && (!best || spread - moved > best.gain))
        best = { gain: spread - moved, apply: () => (out[a] = lo) }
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
    recount()
  }
  return out
}

/** How far the lowest and the highest column of each band end apart, summed, in px. */
export function spreadOf(layout: Layout, heights: Heights, unitOf: (tiles: Array<TilePlace>) => Array<Array<string>>) {
  let total = 0
  for (const band of layout.bands) {
    if (band.columns.length < 2) continue
    const sums = band.columns.map((c) =>
      unitOf(c.tiles).reduce((s, unit) => s + Math.max(...unit.map((id) => heights[id] ?? 0)) + GAP_PX, 0),
    )
    total += Math.max(...sums) - Math.min(...sums)
  }
  return total
}

const isFill = (specs: ReadonlyArray<TileSpec>, id: string) => specs.find((s) => s.id === id)?.size === 'fill'

/**
 * Bento for a page: in each band of the arrangement, its tiles go between
 * its columns so that the columns end near one line. A `fill` tile (a table)
 * keeps its column, and no other tile joins a column that holds one. The
 * columns keep their widths; inside a column the tiles keep the page's order.
 */
export function packBands(base: Layout, specs: ReadonlyArray<TileSpec>, heights: Heights): Layout {
  const order = new Map(specs.map((s, i) => [s.id, i]))
  const next = clone(base)
  for (const band of next.bands) {
    if (band.columns.length < 2) continue
    const pinnedCols = band.columns.map((c) => c.tiles.some((t) => isFill(specs, t.id)))
    const allowed = band.columns.map((_, i) => i).filter((i) => !pinnedCols[i])
    if (allowed.length < 2) continue
    const ids = band.columns
      .filter((_, i) => !pinnedCols[i])
      .flatMap((c) => c.tiles.map((t) => t.id))
      .sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0))
    const assigned = balance(ids, heights, band.columns.map(() => 0), allowed)
    const places = new Map(band.columns.flatMap((c) => c.tiles.map((t) => [t.id, t] as const)))
    const lists = new Map(allowed.map((i) => [i, ids.filter((id) => assigned[id] === i)]))
    // Columns of one width change places so that the page's first tiles read first, at the left.
    for (const span of new Set(allowed.map((i) => band.columns[i].span))) {
      const same = allowed.filter((i) => band.columns[i].span === span)
      const sorted = same
        .map((i) => lists.get(i)!)
        .sort((x, y) => (order.get(x[0] ?? '') ?? 99) - (order.get(y[0] ?? '') ?? 99))
      same.forEach((i, k) => lists.set(i, sorted[k]))
    }
    for (const i of allowed)
      band.columns[i].tiles = lists.get(i)!.map((id) => ({ ...places.get(id)!, join: undefined, share: undefined }))
  }
  tidyUp(next)
  return next
}

/**
 * The packing of Bento in a short stored value: for each tile of the page,
 * in the order of the page, the column of its band it goes to.
 */
export function encodePacking(layout: Layout, specs: ReadonlyArray<TileSpec>): string {
  return specs
    .map((s) => {
      const at = locate(layout, s.id)
      return at ? String(at.column) : '0'
    })
    .join('')
    .slice(0, 24)
}

/** Bento from a stored packing; the arrangement as it is where the value does not fit it. */
export function applyPacking(base: Layout, specs: ReadonlyArray<TileSpec>, value: string | undefined): Layout {
  if (!value || !/^[0-3]{1,24}$/.test(value)) return base
  const next = clone(base)
  const order = new Map(specs.map((s, i) => [s.id, i]))
  for (const band of next.bands) {
    if (band.columns.length < 2) continue
    const pinned = band.columns.map((c) => c.tiles.some((t) => isFill(specs, t.id)))
    const moves: Array<[TilePlace, number]> = []
    for (const [ci, column] of band.columns.entries()) {
      if (pinned[ci]) continue
      for (const t of column.tiles) {
        const i = order.get(t.id) ?? -1
        const to = Number(value[i] ?? ci)
        if (to !== ci && to < band.columns.length && !pinned[to]) moves.push([t, to])
      }
    }
    for (const [t, to] of moves) {
      for (const c of band.columns) {
        const i = c.tiles.indexOf(t)
        if (i >= 0) removeAt(c.tiles, i)
      }
      band.columns[to].tiles.push({ ...t, join: undefined, share: undefined })
    }
    for (const c of band.columns) c.tiles.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))
  }
  tidyUp(next)
  return next
}

/**
 * "Tidy" for an arrangement the user made: in each band, its rows go between
 * its columns so that the columns end near one line (a row, with its tiles
 * beside and its tabs, moves as one). Rows with a `fill` tile keep their place.
 */
export function tidyLayout(layout: Layout, specs: ReadonlyArray<TileSpec>, heights: Heights): Layout {
  const next = clone(layout)
  for (const band of next.bands) {
    if (band.columns.length < 2) continue
    type Unit = { key: string; tiles: Array<TilePlace>; fill: boolean; from: number; at: number }
    const units: Array<Unit> = []
    band.columns.forEach((c, ci) =>
      rowsOf(c.tiles).forEach((r, ri) =>
        units.push({
          key: c.tiles[r.start].id,
          tiles: c.tiles.slice(r.start, r.end),
          fill: c.tiles.slice(r.start, r.end).some((t) => isFill(specs, t.id)),
          from: ci,
          at: ri,
        }),
      ),
    )
    const pinnedCols = band.columns.map((_, i) => units.some((u) => u.fill && u.from === i))
    const allowed = band.columns.map((_, i) => i).filter((i) => !pinnedCols[i])
    if (allowed.length < 2) continue
    const free = units.filter((u) => !pinnedCols[u.from])
    const unitHeights: Heights = {}
    for (const u of free) unitHeights[u.key] = Math.max(...u.tiles.map((t) => heights[t.id] ?? 0))
    // In reading order: down the first column, then the next.
    const assigned = balance(
      free.map((u) => u.key),
      unitHeights,
      band.columns.map(() => 0),
      allowed,
    )
    for (const i of allowed) band.columns[i].tiles = []
    for (const u of free) {
      const tiles = u.tiles.map(clonePlace)
      delete tiles[0].join
      band.columns[assigned[u.key]].tiles.push(...tiles)
    }
  }
  tidyUp(next)
  return next
}

// ---------------------------------------------------------------------------
// The text form, for the cookie. Only characters a cookie value may hold
// without escapes:
//   page    = key ":" band *("/" band) ["!" id *("+" id)]     the ids after "!" are hidden
//   band    = column *("|" column) ["@" height]
//   column  = span "=" tile *(sep tile)
//   sep     = "+" (a new row) / ">" (beside, in the same row) / "*" (a tab of the same card)
//   tile    = id ["." share] ["^"] ["~"]                       "^": the tab that shows; "~": folded
// Pages are joined by "&": `usage:8=machines|4=cost+limits~@560&members:8=members|4=invitations`.

const sep = (t: TilePlace) => (t.join === 'tab' ? '*' : t.join === 'row' ? '>' : '+')

export function encodeLayout(layout: Layout): string {
  const bands = layout.bands
    .map(
      (b) =>
        b.columns
          .map(
            (c) =>
              `${c.span}=${c.tiles
                .map(
                  (t, i) =>
                    (i ? sep(t) : '') +
                    t.id +
                    (t.share ? `.${t.share}` : '') +
                    (t.active ? '^' : '') +
                    (t.folded ? '~' : ''),
                )
                .join('')}`,
          )
          .join('|') + (b.height === null ? '' : `@${b.height}`),
    )
    .join('/')
  return layout.hidden.length ? `${bands}!${layout.hidden.join('+')}` : bands
}

const TILE = /^([a-z][a-z0-9]{0,23})(?:\.(\d{1,2}))?(\^)?(~)?$/

/** The arrangement in a text, or null when the text is not one. Not yet checked against the page's tiles. */
export function decodeLayout(text: string): Layout | null {
  const [body, hiddenText, ...rest] = text.split('!')
  if (rest.length || body === undefined) return null
  const hidden = hiddenText ? hiddenText.split('+') : []
  if (!hidden.every((h) => ID.test(h))) return null
  const bands: Array<Band> = []
  for (const bandText of body ? body.split('/') : []) {
    const [columnsText, heightText, ...more] = bandText.split('@')
    if (more.length) return null
    const height = heightText === undefined ? null : Number(heightText)
    if (height !== null && !/^\d{1,5}$/.test(heightText!)) return null
    const columns: Array<Column> = []
    for (const columnText of columnsText.split('|')) {
      const m = /^(\d{1,2})=(.+)$/.exec(columnText)
      if (!m) return null
      const parts = m[2].split(/([+>*])/)
      const tiles: Array<TilePlace> = []
      for (let i = 0; i < parts.length; i += 2) {
        const t = TILE.exec(parts[i])
        if (!t) return null
        const s = i ? parts[i - 1] : '+'
        const place: TilePlace = { id: t[1], folded: !!t[4] }
        if (s === '>') place.join = 'row'
        if (s === '*') place.join = 'tab'
        if (t[2]) place.share = Number(t[2])
        if (t[3]) place.active = true
        tiles.push(place)
      }
      columns.push({ span: Number(m[1]), tiles })
    }
    bands.push({ columns, height })
  }
  return { bands, hidden }
}

/** The page's arrangement from its stored text: the default when there is none or it is damaged. */
export function resolveLayout(text: string | undefined, specs: ReadonlyArray<TileSpec>): Layout {
  const decoded = text ? decodeLayout(text) : null
  return decoded ? repair(decoded, specs) : defaultLayout(specs)
}

export const isDefaultLayout = (layout: Layout, specs: ReadonlyArray<TileSpec>) =>
  encodeLayout(layout) === encodeLayout(defaultLayout(specs))

// ---------------------------------------------------------------------------
// The cookie, and the store in the browser.

export const LAYOUTS_COOKIE = 'instabox-tiles'

/** The stored text of each page. */
export type StoredLayouts = Readonly<Record<string, string>>

const EMPTY: StoredLayouts = Object.freeze({})

/** The stored arrangements in a `Cookie` header (or `document.cookie`). Damaged parts are left out. */
export function parseLayouts(cookies: string | null | undefined): StoredLayouts {
  const found = (cookies ?? '')
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(LAYOUTS_COOKIE + '='))
  if (!found) return EMPTY
  let value = found.slice(LAYOUTS_COOKIE.length + 1)
  try {
    value = decodeURIComponent(value)
  } catch {
    return EMPTY
  }
  const out: Record<string, string> = {}
  for (const part of value.split('&')) {
    const colon = part.indexOf(':')
    const key = part.slice(0, colon)
    if (colon > 0 && ID.test(key)) out[key] = part.slice(colon + 1)
  }
  return out
}

/** Whether a stored text is an arrangement (not a short value). */
export const isArrangement = (text: string) => text.includes('=')

/** The whole `document.cookie` assignment that stores the arrangements for a year. */
export function layoutsCookie(stored: StoredLayouts): string {
  const value = Object.entries(stored)
    .map(([key, text]) => `${key}:${text}`)
    .join('&')
  return value
    ? `${LAYOUTS_COOKIE}=${value}; Path=/; Max-Age=31536000; SameSite=Lax`
    : `${LAYOUTS_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`
}

// The browser's copy. The server never touches it: it renders from the request's cookie.
let current: StoredLayouts | undefined
const listeners = new Set<() => void>()
const channel =
  typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel(LAYOUTS_COOKIE)

function read(): StoredLayouts {
  if (typeof document === 'undefined') return EMPTY
  return (current ??= parseLayouts(document.cookie))
}

function apply(stored: StoredLayouts) {
  current = stored
  listeners.forEach((l) => l())
}

// Another tab changed them: show the same in this one.
if (channel)
  channel.onmessage = () => {
    if (typeof document !== 'undefined') apply(parseLayouts(document.cookie))
  }

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/**
 * Stores a page's arrangement. The default (or null) removes the page's
 * entry, so that the cookie holds only what the user changed.
 */
export function storeLayout(page: string, layout: Layout | null, specs: ReadonlyArray<TileSpec>) {
  if (typeof document === 'undefined') return
  const next: Record<string, string> = { ...read() }
  if (!layout || isDefaultLayout(layout, specs)) delete next[page]
  else next[page] = encodeLayout(layout)
  document.cookie = layoutsCookie(next)
  apply(next)
  channel?.postMessage(page)
}

/** Stores a page's arrangement as it is, also when it is the default (a Custom that equals Columns). */
export function storeArrangement(page: string, layout: Layout) {
  if (typeof document === 'undefined') return
  const next: Record<string, string> = { ...read(), [page]: encodeLayout(layout) }
  document.cookie = layoutsCookie(next)
  apply(next)
  channel?.postMessage(page)
}

/** Changes several stored entries at once (null removes one): one cookie write, one render. */
export function storeMany(changes: Record<string, string | null>) {
  if (typeof document === 'undefined') return
  const next: Record<string, string> = { ...read() }
  for (const [key, value] of Object.entries(changes)) {
    if (!ID.test(key)) continue
    if (value === null) delete next[key]
    else next[key] = value
  }
  document.cookie = layoutsCookie(next)
  apply(next)
  channel?.postMessage('many')
}

// The request's cookie on the server (its module stays out of the browser's
// bundle); the browser's own copy in the browser.
const requestLayouts = createIsomorphicFn()
  .server(() =>
    import('#/server/request.server').then((m) => parseLayouts(m.requestCookies())),
  )
  .client(() => Promise.resolve(read()))

/** The stored arrangements to render with: the request's on the server, the current ones in the browser. */
export const loadLayouts = (): Promise<StoredLayouts> => requestLayouts()

/** The arrangements the server rendered this page with; the root route provides them. */
const Rendered = createContext<StoredLayouts>(EMPTY)
export const LayoutsProvider = Rendered.Provider

/**
 * The arrangement of a page's tiles. `specs` must keep its identity between
 * renders (a constant of the module, or memoized), apart from tiles that come
 * and go with the data.
 */
export function usePageLayout(page: string, specs: ReadonlyArray<TileSpec>): Layout {
  const rendered = useContext(Rendered)
  const text = useSyncExternalStore(
    subscribe,
    () => read()[page],
    () => rendered[page],
  )
  const ids = specs.map((s) => s.id).join(' ')
  return useMemo(() => resolveLayout(text, specs), [text, ids])
}

// ---------------------------------------------------------------------------
// Short values that the server renders with, beside the arrangements in the
// same cookie: the view a machine page had last, the number of columns its
// pane had last, a page's preset. `key` is named like a page; `value` is a
// few characters of [a-z0-9]. Other tabs are not told: each tab measures and
// keeps its own.

/** Stores a value (null removes it). */
export function storeValue(key: string, value: string | null) {
  if (typeof document === 'undefined' || !ID.test(key)) return
  if (value !== null && !/^[a-z0-9]{1,24}$/.test(value)) return
  const stored = read()
  if ((stored[key] ?? null) === value) return
  const next: Record<string, string> = { ...stored }
  if (value === null) delete next[key]
  else next[key] = value
  document.cookie = layoutsCookie(next)
  apply(next)
}

/** A stored value now, outside render (in an event or an effect). */
export const storedValue = (key: string): string | undefined => read()[key]

/** A stored value: the request's on the server and during hydration, the current one after. */
export function useStoredValue(key: string): string | undefined {
  const rendered = useContext(Rendered)
  return useSyncExternalStore(
    subscribe,
    () => read()[key],
    () => rendered[key],
  )
}
