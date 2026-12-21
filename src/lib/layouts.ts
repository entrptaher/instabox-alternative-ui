// The arrangement of the tiles of each page (see `#/components/tiles`): the
// bands one under the other, the columns of a band on the 12-column grid, the
// tiles of a column in a stack, which tiles are folded and which are hidden.
//
// It lives in one small cookie of its own, so that the server renders the
// page in the user's arrangement and nothing moves after the load. Every
// stored value is checked: an unknown or damaged value is the page's default,
// a tile that no longer exists goes away, and a tile that is new (or that the
// stored value does not name) takes its default place.
import { createIsomorphicFn } from '@tanstack/react-start'
import { createContext, useContext, useMemo, useSyncExternalStore } from 'react'

/** The columns of the grid, and the fewest a column may span. */
export const COLS = 12
export const MIN_SPAN = 3
/** A band holds at most this many columns. */
export const MAX_COLUMNS = COLS / MIN_SPAN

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
   * The tile can show more when it has room (a list that scrolls). Set on
   * any tile of a page (true or false), it makes the columns of a band of
   * `fit` tiles end on one line: the growing tiles take what is left.
   */
  grow?: boolean
}

export interface TilePlace {
  id: string
  folded: boolean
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

/** Where a moved tile lands. */
export type DropTarget =
  /** In a column, before the tile at `index` (counted without the moved tile). */
  | { kind: 'slot'; band: number; column: number; index: number }
  /** A new column in a band, before the column at `at` (`columns.length`: at the right edge). */
  | { kind: 'column'; band: number; at: number }
  /** A new band before the band at `index` (`bands.length`: at the end). */
  | { kind: 'band'; index: number }

const ID = /^[a-z][a-z0-9]{0,23}$/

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

const clone = (layout: Layout): Layout => ({
  bands: layout.bands.map((b) => ({
    height: b.height,
    columns: b.columns.map((c) => ({
      span: c.span,
      tiles: c.tiles.map((t) => ({ ...t })),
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
    for (const column of band.columns)
      column.tiles = column.tiles.filter((t) => take(t.id))
    // A fifth column and more join the fourth.
    if (band.columns.length > MAX_COLUMNS) {
      const extra = band.columns.splice(MAX_COLUMNS)
      band.columns[MAX_COLUMNS - 1].tiles.push(...extra.flatMap((c) => c.tiles))
    }
    if (band.height !== null)
      band.height = Number.isFinite(band.height)
        ? Math.min(MAX_BAND, Math.max(MIN_BAND, Math.round(band.height)))
        : null
  }
  prune(layout)
  for (const band of layout.bands) fixSpans(band.columns)
  layout.hidden = layout.hidden.filter(take)
  for (const s of specs) if (!seen.has(s.id)) place(layout, s.id, specs)
  return layout
}

/** Puts a tile that is not in the arrangement at its default place, or as near to it as the arrangement allows. */
function place(layout: Layout, id: string, specs: ReadonlyArray<TileSpec>) {
  const spec = specs.find((s) => s.id === id)!
  const tile = { id, folded: false }
  const sameBand = (s: TileSpec) => (s.band ?? 0) === (spec.band ?? 0)
  const sameColumn = (s: TileSpec) => sameBand(s) && (s.column ?? 0) === (spec.column ?? 0)
  const where = (other: string) => {
    for (const [b, band] of layout.bands.entries())
      for (const [c, column] of band.columns.entries()) {
        const i = column.tiles.findIndex((t) => t.id === other)
        if (i >= 0) return { b, c, i }
      }
    return undefined
  }
  // 1. Beside a tile of its default column: before the first one that comes after it.
  const mates = specs.filter((s) => s.id !== id && sameColumn(s))
  const after = specs.slice(specs.indexOf(spec) + 1).filter((s) => mates.includes(s))
  for (const s of after) {
    const at = where(s.id)
    if (at) {
      layout.bands[at.b].columns[at.c].tiles.splice(at.i, 0, tile)
      return
    }
  }
  for (const s of [...mates].reverse()) {
    const at = where(s.id)
    if (at) {
      layout.bands[at.b].columns[at.c].tiles.splice(at.i + 1, 0, tile)
      return
    }
  }
  // 2. A column of its own in the band that holds a tile of its default band.
  for (const s of specs.filter((x) => x.id !== id && sameBand(x))) {
    const at = where(s.id)
    if (!at) continue
    const band = layout.bands[at.b]
    if (band.columns.length >= MAX_COLUMNS) break
    const left = (spec.column ?? 0) < (s.column ?? 0)
    const column = { span: spec.span ?? 4, tiles: [tile] }
    band.columns.splice(left ? at.c : band.columns.length, 0, column)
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

/** Where a tile is: band, column, index. */
export function locate(layout: Layout, id: string) {
  for (const [b, band] of layout.bands.entries())
    for (const [c, column] of band.columns.entries()) {
      const i = column.tiles.findIndex((t) => t.id === id)
      if (i >= 0) return { band: b, column: c, index: i }
    }
  return undefined
}

/** Whether a band can take one more column for this tile (the tile's own column may empty). */
export function canAddColumn(layout: Layout, band: number, id: string) {
  const b = layout.bands[band]
  if (!b) return false
  const at = locate(layout, id)
  const frees =
    at?.band === band && b.columns[at.column].tiles.length === 1 ? 1 : 0
  return b.columns.length - frees < MAX_COLUMNS
}

/**
 * Moves a tile to a target. The same arrangement when the target is where the
 * tile is. `span`: the width a new column for the tile asks for (4 for a `fit`
 * tile beside a wide one, which keeps 8); it comes from the widest columns.
 */
export function moveTile(layout: Layout, id: string, target: DropTarget, span = 4): Layout {
  const at = locate(layout, id)
  if (!at) return layout
  const next = clone(layout)
  const fromBand = next.bands[at.band]
  const fromColumn = fromBand.columns[at.column]
  const [tile] = fromColumn.tiles.splice(at.index, 1)
  const alone = fromColumn.tiles.length === 0

  if (target.kind === 'slot') {
    const column = next.bands[target.band]?.columns[target.column]
    if (!column) return layout
    column.tiles.splice(Math.min(target.index, column.tiles.length), 0, tile)
  } else if (target.kind === 'column') {
    const band = next.bands[target.band]
    if (!band) return layout
    const at = Math.max(0, Math.min(target.at, band.columns.length))
    if (alone && band === fromBand) {
      // The tile's own column moves to that place, with its width.
      const from = band.columns.indexOf(fromColumn)
      fromColumn.tiles.push(tile)
      band.columns.splice(from, 1)
      band.columns.splice(at > from ? at - 1 : at, 0, fromColumn)
    } else {
      if (!canAddColumn(layout, target.band, id)) return layout
      const column = { span, tiles: [tile] }
      band.columns.splice(at, 0, column)
      takeSpan(band, column)
    }
  } else {
    next.bands.splice(Math.max(0, Math.min(target.index, next.bands.length)), 0, {
      columns: [{ span: COLS, tiles: [tile] }],
      height: null,
    })
  }
  prune(next)
  for (const band of next.bands) fixSpans(band.columns)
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
  next.bands[at.band].columns[at.column].tiles.splice(at.index, 1)
  next.hidden.push(id)
  prune(next)
  return next
}

/** Shows a hidden tile again, at its default place. */
export function showTile(layout: Layout, id: string, specs: ReadonlyArray<TileSpec>): Layout {
  if (!layout.hidden.includes(id)) return layout
  const next = clone(layout)
  next.hidden = next.hidden.filter((h) => h !== id)
  place(next, id, specs)
  for (const band of next.bands) fixSpans(band.columns)
  return next
}

/** The tiles in reading order: band by band, column by column, top to bottom. The order of the one column on a phone. */
export function readingOrder(layout: Layout): Array<string> {
  return layout.bands.flatMap((b) => b.columns.flatMap((c) => c.tiles.map((t) => t.id)))
}

/**
 * Moves a tile one place up or down in reading order (the phone's Move up
 * and Move down). Inside its column it changes places with its neighbour;
 * at the top or the foot of its column it joins the column before or after.
 */
export function stepTile(layout: Layout, id: string, step: -1 | 1): Layout {
  const order = readingOrder(layout)
  const i = order.indexOf(id)
  const other = order[i + step]
  if (i < 0 || other === undefined) return layout
  const at = locate(layout, id)!
  const to = locate(layout, other)!
  if (at.band === to.band && at.column === to.column) {
    const next = clone(layout)
    const tiles = next.bands[at.band].columns[at.column].tiles
    ;[tiles[at.index], tiles[to.index]] = [tiles[to.index], tiles[at.index]]
    return next
  }
  // Into the neighbour's column: before it when going up, after it when going down.
  const count = layout.bands[to.band].columns[to.column].tiles.length
  const index = step === -1 ? to.index : to.index + 1
  return moveTile(layout, id, {
    kind: 'slot',
    band: to.band,
    column: to.column,
    index: Math.min(index, count),
  })
}

// ---------------------------------------------------------------------------
// The text form, for the cookie. Only characters a cookie value may hold
// without escapes:
//   page    = key ":" band *("/" band) ["!" id *("+" id)]     the ids after "!" are hidden
//   band    = column *("|" column) ["@" height]
//   column  = span "=" tile *("+" tile)
//   tile    = id ["~"]                                         "~": folded
// Pages are joined by "&": `usage:8=machines|4=cost+limits~@560&members:8=members|4=invitations`.

export function encodeLayout(layout: Layout): string {
  const bands = layout.bands
    .map(
      (b) =>
        b.columns
          .map((c) => `${c.span}=${c.tiles.map((t) => t.id + (t.folded ? '~' : '')).join('+')}`)
          .join('|') + (b.height === null ? '' : `@${b.height}`),
    )
    .join('/')
  return layout.hidden.length ? `${bands}!${layout.hidden.join('+')}` : bands
}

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
      const tiles = m[2].split('+').map((t) => ({
        id: t.endsWith('~') ? t.slice(0, -1) : t,
        folded: t.endsWith('~'),
      }))
      if (!tiles.every((t) => ID.test(t.id))) return null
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
// pane had last. `key` is named like a page; `value` is a few characters of
// [a-z0-9]. Other tabs are not told: each tab measures and keeps its own.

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

/** A stored value: the request's on the server and during hydration, the current one after. */
export function useStoredValue(key: string): string | undefined {
  const rendered = useContext(Rendered)
  return useSyncExternalStore(
    subscribe,
    () => read()[key],
    () => rendered[key],
  )
}
