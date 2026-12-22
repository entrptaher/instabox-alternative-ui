// The blocks of a page are tiles: a bento of cards that always fills the
// frame's width, as a tiling window manager fills a screen, and that the user
// arranges. The structure is the same on every page:
//
//   the frame holds bands, one under the other;
//   a band holds columns side by side on the 12-column grid;
//   a column holds rows in a stack;
//   a row holds one to three cards side by side ("beside");
//   a card holds one tile, or several tiles as its tabs.
//
// A tile is `fit` (as tall as its content) or `fill` (it takes the height that
// is left and scrolls inside). A band that holds an open `fill` tile takes
// the height that is left in the window at most, so such a page does not
// scroll as a whole. In a band of two columns or more every column ends on
// one line: in each column the tile that can use the room (`fill`, or
// `grow`: a table, a list, a chart) takes what is left; without one, its
// cards share it, except a `rigid` one, which ends where its content ends.
//
//   const TILES = [
//     { id: 'machines', title: 'Machines', size: 'fill', span: 8, main: true },
//     { id: 'cost', title: 'Cost', size: 'fit', column: 1, span: 4 },
//   ] satisfies Array<TileSpec>
//
//   const tiles = useTiles('usage', TILES)
//   <Toolbar> … <ToolbarEnd><TilesMenu tiles={tiles} /></ToolbarEnd> </Toolbar>
//   <Tiles tiles={tiles}>
//     <Tile id="machines"> a table </Tile>
//     <Tile id="cost" action="December 2026"> fields </Tile>
//   </Tiles>
//
// Presets, in the Layout menu (`TilesMenu`), stored for each page; the
// default comes from Preferences (`prefs.layout`):
//   - Bento: every tile, packed without holes (the columns of a band get
//     tiles by their measured heights, the shortest column first).
//   - Columns: the designed arrangement, also without holes.
//   - Tabbed: every tile a tab of one card that takes the whole area.
//   - Zen: the page's main tile (`main`) alone, the navigation folded to its
//     rail; the others are one step away in the Layout menu; Escape leaves.
//   - Custom: what the user arranged. A move or a new width makes it; a
//     preset never deletes it; "Reset the layout" does.
// Folded and hidden tiles are the same in every preset.
//
// The server renders plain grid markup in the stored arrangement (the
// tables are in the HTML); the browser makes it move:
//   - Move: drag a tile by its head (a tab by its title). Over the left or
//     the right part of a card it goes beside that card, in its row; over the
//     top of a card it becomes one of its tabs; over the rest, above or under
//     that row; over the outer edge of a column it makes a new column; above,
//     between or under the bands it makes a new band. A green line or outline
//     shows where it lands before the drop.
//   - Size: drag the gutter between two columns (it snaps to the grid, at
//     least 3 columns each), between two cards in a row, or the lower edge of
//     a band with a `fill` tile.
//   - Fold, Hide (the tile's "…" menu), "Add a tile", "Tidy" and "Reset the
//     layout" (`TilesMenu` in the toolbar).
//   - Keyboard: the title (or a tab) is focusable; Space picks the tile up,
//     the arrows move it, Space drops it, Escape cancels. The arrows move
//     between tabs, and move a focused gutter or band edge. A screen reader
//     hears each step.
// On a phone there is one column in the stored order; the tile's menu has
// Move up and Move down. A page with one tile shows it without a head.
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Ellipsis,
  EyeOff,
  GripVertical,
  LayoutGrid,
  LogOut,
  Plus,
  RotateCcw,
  Sparkles,
  SquareArrowOutDownLeft,
} from 'lucide-react'
import {
  Children,
  isValidElement,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { CARD, CARD_HEAD } from '#/components/kit'
import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { useSidebar } from '#/components/ui/sidebar'
import { Tooltip, TooltipContent, TooltipTrigger } from '#/components/ui/tooltip'
import {
  COLS,
  GAP_PX,
  MAX_BAND,
  MAX_BESIDE,
  MIN_BAND,
  MIN_SHARE,
  MAX_SHARE,
  MIN_SPAN,
  PRESETS,
  applyPacking,
  canAddColumn,
  canBeside,
  defaultLayout,
  encodeLayout,
  encodePacking,
  flagSpecs,
  flagsOf,
  groupOf,
  hideTile,
  isArrangement,
  keysOf,
  locate,
  mainOf,
  moveTile,
  packBands,
  parsePreset,
  readingOrder,
  resizeGutter,
  resizeRow,
  resolveLayout,
  rowsOf,
  selectTab,
  setBandHeight,
  shape,
  sharesOf,
  showTile,
  spreadOf,
  stepTile,
  storeArrangement,
  storeMany,
  storeValue,
  storedValue,
  tabbedLayout,
  tidyLayout,
  toggleFold,
  usePageLayout,
  useStoredValue,
  visibleIds,
  withFlags,
  without,
  zenLayout,
} from '#/lib/layouts'
import { usePref } from '#/lib/prefs'
import { cn } from '#/lib/utils'
import type { DragEndEvent, DragStartEvent } from '@dnd-kit/core'
import type { CSSProperties, KeyboardEvent, PointerEvent, ReactNode, RefObject } from 'react'
import type {
  DropTarget,
  GroupOf,
  Heights,
  Layout,
  Preset,
  RowOf,
  TilePlace,
  TileSpec as PlacedTile,
} from '#/lib/layouts'

/** A tile's description: its place (`#/lib/layouts`) and how its card uses the room. */
export interface TileSpec extends PlacedTile {
  /**
   * The card always ends where its content ends: it takes no spare room, also
   * where no tile of its column can use it (a few rows beside a long table).
   */
  rigid?: boolean
  /** On a phone, a column of this tile alone takes half of the row (a number). */
  half?: boolean
}

/** The gap of the grid, in px (`gap-6`). */
const GAP = GAP_PX
/** The motion of tiles that make room. */
const MOTION_MS = 150
/** The narrowest a card beside another may be, in px. */
const MIN_BESIDE_PX = 240
/** How much better a packing must balance the columns to replace the one on screen. */
const REPACK_PX = 96

// ---------------------------------------------------------------------------
// The state of a page's tiles, shared by `Tiles` and `TilesMenu`.

export interface TilesOptions {
  /** The page key of its preset, flags and Zen tile; by default the page's. The machine's Overview: `overview`. */
  base?: string
  /** The page's own Bento (the Overview packs from its tiles' heights); by default the bands of Columns, packed. */
  packed?: Layout
  /** The page's own Columns; by default the designed arrangement of its specs. */
  columns?: Layout
  /** The page keys of its arrangements made by hand, all removed by "Reset" (by default the page's). */
  customPages?: Array<string>
  /** Packs the page's own Bento again ("Tidy"). */
  repack?: () => void
  /** False: this handle does not fold the navigation in Zen nor listen for Escape (another one on the page does). */
  shell?: boolean
}

export interface TilesHandle {
  page: string
  specs: ReadonlyArray<TileSpec>
  /** The arrangement on the page, in its preset. */
  layout: Layout
  /** Nothing to reset: no arrangement of its own, no preset chosen, no tile folded or hidden. */
  isDefault: boolean
  /**
   * Stores a new arrangement (null: the default) and says `message` to a
   * screen reader. A fold, a hide, a show or a tab keeps the preset; a move
   * or a new size becomes Custom.
   */
  commit: (next: Layout | null, message?: string) => void
  announce: (message: string) => void
  announcement: string
  root: RefObject<HTMLDivElement | null>
  /** The places of the tiles before the last change, for the motion. */
  before: RefObject<Map<string, DOMRect> | null>
  /** The toolbar's layout button: focus goes there after a tile is hidden. */
  menuButton: RefObject<HTMLButtonElement | null>
  preset: Preset
  /** The preset Zen came from, and goes back to. */
  zenFrom: Preset
  setPreset: (preset: Preset) => void
  /** The page has an arrangement the user made. */
  hasCustom: boolean
  /** The tile Zen shows. */
  focus: string
  setFocus: (id: string) => void
  /** Packs the tiles on the page again. */
  tidy: () => void
}

function rectsOf(root: HTMLElement | null) {
  const map = new Map<string, DOMRect>()
  root
    ?.querySelectorAll<HTMLElement>('[data-tile]')
    .forEach((el) => map.set(el.dataset.tile!, el.getBoundingClientRect()))
  return map
}

/** While the tiles are measured, none grows: each shows its own height. */
const MEASURING =
  '[data-slot=tiles][data-measuring] [data-band]{align-items:start!important}' +
  '[data-slot=tiles][data-measuring] [data-tile],[data-slot=tiles][data-measuring] [data-tile-row]{flex:none!important}'

/** The height of each tile at its own size (no tile grows for the moment of the measure). */
export function measureNatural(root: HTMLElement): Heights {
  root.setAttribute('data-measuring', '')
  const out: Heights = {}
  root
    .querySelectorAll<HTMLElement>('[data-tile]')
    .forEach((el) => (out[el.dataset.tile!] = Math.round(el.getBoundingClientRect().height)))
  root.removeAttribute('data-measuring')
  return out
}

/** The units of a column that move as one: its rows. */
const unitsOf = (tiles: Array<TilePlace>) =>
  rowsOf(tiles).map((r) => tiles.slice(r.start, r.end).map((t) => t.id))

const titleOf = (specs: ReadonlyArray<TileSpec>, id: string) =>
  specs.find((s) => s.id === id)?.title ?? id

const labelOf = (preset: Preset) => PRESETS.find((p) => p.id === preset)?.label ?? preset

/**
 * The arrangement of a page's tiles and the means to change it. `specs`: a
 * constant of the module, or memoized.
 */
export function useTiles(
  page: string,
  specs: ReadonlyArray<TileSpec>,
  options: TilesOptions = {},
): TilesHandle {
  const base = options.base ?? page
  const keys = keysOf(base)
  const root = useRef<HTMLDivElement>(null)
  const before = useRef<Map<string, DOMRect> | null>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const [announcement, announce] = useState('')

  const customText = useStoredValue(page)
  const hasCustom = customText !== undefined && isArrangement(customText)
  const custom = usePageLayout(page, specs)
  const fspecs = useMemo(() => flagSpecs(specs), [specs])
  const flagsText = useStoredValue(keys.flags)
  const flags = useMemo(
    () => (flagsText ? resolveLayout(flagsText, fspecs) : flagsOf(custom)),
    [flagsText, fspecs, custom],
  )
  const global = usePref('layout')
  const stored = parsePreset(useStoredValue(keys.preset))
  const fallback: Preset = hasCustom ? 'custom' : global
  const preset = stored?.preset ?? fallback
  const zenFrom = stored?.preset === 'zen' ? stored.before : preset === 'zen' ? 'bento' : preset
  const focusValue = useStoredValue(keys.focus)
  const main = mainOf(specs)
  const focus = focusValue && specs.some((s) => s.id === focusValue) ? focusValue : main
  const packValue = useStoredValue(`pack${page}`)
  const columnsBase = useMemo(() => options.columns ?? defaultLayout(specs), [options.columns, specs])

  const layout = useMemo(() => {
    switch (preset) {
      case 'columns':
        return withFlags(columnsBase, flags, specs)
      case 'bento':
        return withFlags(options.packed ?? applyPacking(columnsBase, specs, packValue), flags, specs)
      case 'custom':
        return withFlags(hasCustom ? custom : (options.packed ?? columnsBase), flags, specs)
      case 'tabbed':
        return tabbedLayout(readingOrder(columnsBase), flags, focus)
      case 'zen':
        return zenLayout(specs, focus)
    }
  }, [preset, columnsBase, flags, specs, options.packed, packValue, hasCustom, custom, focus])

  const rememberPlaces = () => {
    before.current = rectsOf(root.current)
  }

  const reset = () => {
    const changes: Record<string, null> = {
      [keys.flags]: null,
      [keys.preset]: null,
      [keys.focus]: null,
      [`pack${page}`]: null,
    }
    for (const p of options.customPages ?? [page]) changes[p] = null
    storeMany(changes)
  }

  const commit = (next: Layout | null, message?: string) => {
    rememberPlaces()
    if (next === null) reset()
    else if (preset !== 'zen') {
      const sameTiles = visibleIds(next) === visibleIds(layout)
      if (!sameTiles || shape(next) === shape(layout)) {
        // A fold, a hide, a show, a tab: the preset stays.
        storeArrangement(keys.flags, flagsOf(next))
      } else {
        // A move or a new size: the page's own arrangement.
        storeMany({
          [page]: encodeLayout(next),
          [keys.flags]: encodeLayout(flagsOf(next)),
          [keys.preset]: 'custom',
        })
      }
    }
    if (message) announce(message)
  }

  const setPreset = (next: Preset) => {
    if (next === preset) return
    rememberPlaces()
    storeValue(keys.preset, next === 'zen' ? `zen${preset}` : next)
    announce(next === 'zen' ? `Zen: ${titleOf(specs, focus)} alone. Escape leaves Zen.` : `${labelOf(next)} layout.`)
  }

  const setFocus = (id: string) => {
    rememberPlaces()
    storeValue(keys.focus, id === main ? null : id)
    announce(`${titleOf(specs, id)}.`)
  }

  const tidy = () => {
    if (preset === 'tabbed' || preset === 'zen') return
    rememberPlaces()
    if (preset === 'custom') {
      const el = root.current
      if (!el) return
      const next = tidyLayout(layout, specs, measureNatural(el))
      if (encodeLayout(next) !== encodeLayout(layout)) storeMany({ [page]: encodeLayout(next) })
      announce('The tiles are packed again.')
      return
    }
    if (preset === 'columns') storeValue(keys.preset, 'bento')
    if (options.repack) options.repack()
    else repackNow(true)
    announce('The tiles are packed again.')
  }

  // Bento of a page without a packing of its own: the columns of each band get
  // their tiles by the heights measured in the browser. The result is stored,
  // so the server renders it the next time and nothing moves after the load.
  const repackNow = (force: boolean) => {
    const el = root.current
    if (!el || el.getBoundingClientRect().width < 48 * 16) return
    if (el.querySelector('[data-tile] [role="status"]')) return
    const heights = measureNatural(el)
    const best = packBands(withFlags(columnsBase, flags, specs), specs, heights)
    const value = encodePacking(best, specs)
    if (value === (packValue ?? encodePacking(columnsBase, specs))) return
    const gain = spreadOf(layout, heights, unitsOf) - spreadOf(best, heights, unitsOf)
    if (force || gain > (packValue ? REPACK_PX : GAP)) {
      rememberPlaces()
      storeValue(`pack${page}`, value)
    }
  }
  const genericBento = preset === 'bento' && !options.packed
  const encoded = encodeLayout(layout)
  useLayoutEffect(() => {
    const el = root.current
    if (!genericBento || !el) return
    let frame = 0
    const run = () => repackNow(false)
    run()
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(run)
    })
    el.querySelectorAll('[data-tile] > div').forEach((x) => observer.observe(x))
    observer.observe(el)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [genericBento, encoded, packValue])

  useZenShell(options.shell !== false, preset === 'zen', () => setPreset(zenFrom))

  const isDefault =
    !hasCustom && !stored && !flagsText && !focusValue && layout.hidden.length === 0 &&
    !readingOrder(layout).some((id) => {
      const at = locate(layout, id)!
      return layout.bands[at.band].columns[at.column].tiles[at.index].folded
    })

  return {
    page,
    specs,
    layout,
    isDefault,
    commit,
    announce,
    announcement,
    root,
    before,
    menuButton,
    preset,
    zenFrom,
    setPreset,
    hasCustom,
    focus,
    setFocus,
    tidy,
  }
}

/** The Zen shells on the page now. */
let zenShells = 0

/**
 * Zen folds the navigation to its rail while it lasts, and Escape leaves it.
 * The fold goes through the sidebar's own control (it is stored, so a reload
 * in Zen renders the rail on the server); the navigation opens again when
 * Zen ends or the page closes.
 */
function useZenShell(enabled: boolean, zen: boolean, leave: () => void) {
  let sidebar: ReturnType<typeof useSidebar> | null = null
  try {
    sidebar = useSidebar()
  } catch {
    sidebar = null
  }
  const leaveRef = useRef(leave)
  leaveRef.current = leave
  const sidebarRef = useRef(sidebar)
  sidebarRef.current = sidebar

  useEffect(() => {
    const s = sidebarRef.current
    if (!enabled || !s || s.isMobile) return
    if (zen) {
      zenShells++
      if (s.open) {
        storeValue('zennav', '1')
        s.setOpen(false)
      }
      return () => {
        zenShells--
        // A tick later: a Zen that mounts again at once (the next page in Zen) keeps the rail.
        setTimeout(() => {
          if (zenShells === 0 && storedValue('zennav')) {
            storeValue('zennav', null)
            sidebarRef.current?.setOpen(true)
          }
        }, 0)
      }
    }
    // Zen ended elsewhere (another page, a closed tab): the navigation opens again.
    if (zenShells === 0 && storedValue('zennav')) {
      storeValue('zennav', null)
      s.setOpen(true)
    }
  }, [enabled, zen])

  useEffect(() => {
    if (!enabled || !zen) return
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      const t = e.target instanceof Element ? e.target : null
      if (t?.closest('input, textarea, select, [contenteditable="true"], .xterm, [role="dialog"], [role="menu"]')) return
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"], [data-radix-popper-content-wrapper]')) return
      e.preventDefault()
      leaveRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [enabled, zen])
}

/**
 * A tile's content, inside `Tiles`. `action`: a short value at the right of
 * its head (the fold and "…" controls cover it while the head is pointed
 * at). `tools`: the tile's own controls (a range, "Publish port", Refresh),
 * always at the right of its head, before fold and "…", which then always
 * show.
 */
export function Tile(_: {
  id: string
  action?: ReactNode
  tools?: ReactNode
  children: ReactNode
}) {
  return null
}

// ---------------------------------------------------------------------------
// Where a moved tile lands: the geometry of the page, the target under the
// pointer or chosen with the arrow keys, and the words for it.

interface GeoGroup {
  rect: DOMRect
  ids: Array<string>
  shown: string
  /** The foot of its head row. */
  head: number
}
interface GeoRow {
  rect: DOMRect
  groups: Array<GeoGroup>
}
interface Geometry {
  root: DOMRect
  bands: Array<{
    rect: DOMRect
    /** The foot of the band's lowest tile. */
    bottom: number
    columns: Array<{ rect: DOMRect; rows: Array<GeoRow> }>
  }>
}

function groupGeo(card: HTMLElement): GeoGroup {
  const rect = card.getBoundingClientRect()
  const head = card.querySelector(':scope > header')?.getBoundingClientRect().bottom ?? rect.top
  return { rect, ids: (card.dataset.tiles ?? card.dataset.tile!).split(' '), shown: card.dataset.tile!, head }
}

function measure(root: HTMLElement): Geometry {
  const bands = [...root.querySelectorAll<HTMLElement>(':scope > [data-band]')].map((band) => {
    const rect = band.getBoundingClientRect()
    const columns = [...band.querySelectorAll<HTMLElement>(':scope > [data-column]')].map((column) => ({
      rect: column.getBoundingClientRect(),
      rows: [...column.querySelectorAll<HTMLElement>(':scope > [data-tile], :scope > [data-tile-row]')].map(
        (row): GeoRow =>
          row.dataset.tileRow !== undefined
            ? {
                rect: row.getBoundingClientRect(),
                groups: [...row.querySelectorAll<HTMLElement>(':scope > [data-tile-group] > [data-tile]')].map(groupGeo),
              }
            : { rect: row.getBoundingClientRect(), groups: [groupGeo(row)] },
      ),
    }))
    const bottom = Math.max(rect.top, ...columns.flatMap((c) => c.rows.map((r) => r.rect.bottom)))
    return { rect, bottom, columns }
  })
  return { root: root.getBoundingClientRect(), bands }
}

/** What is moved: the arrangement, the page's tiles, the tile. */
interface Move {
  layout: Layout
  specs: ReadonlyArray<TileSpec>
  id: string
}

/** The width a new column asks for: 8 of 12 for a `fill` tile (a table), 4 for a `fit` one. */
const spanFor = ({ specs, id }: Move) =>
  specs.find((s) => s.id === id)?.size === 'fill' ? 8 : 4

const moved = (m: Move, t: DropTarget) => moveTile(m.layout, m.id, t, spanFor(m))

/** Whether dropping the tile there leaves the arrangement as it is. */
const inPlace = (m: Move, t: DropTarget) =>
  encodeLayout(moved(m, t)) === encodeLayout(m.layout)

const same = (a: DropTarget | null, b: DropTarget | null) =>
  JSON.stringify(a) === JSON.stringify(b)

/** The part of a card, at its left and at its right, that puts the tile beside it. */
const BESIDE = 0.3

const isSolo = (row: GeoRow, id: string) =>
  row.groups.length === 1 && row.groups[0].ids.length === 1 && row.groups[0].ids[0] === id

/**
 * The target under the pointer; null where a drop changes nothing.
 * - Above the first band, under the last one, or in the gap between two: a new band.
 * - Over the outer edge of a column or the gap beside it: a new column at
 *   that side (while the band has room for one).
 * - Over a card: its left or right part puts the tile beside it; its top
 *   (the head and a little more) makes it a tab; the rest, a row above or
 *   under the card's row.
 * - Between rows, or under the last one: a row there.
 */
function targetAt(geo: Geometry, m: Move, x: number, y: number): DropTarget | null {
  const bands = geo.bands
  if (bands.length === 0) return null
  const find = (): DropTarget => {
    if (y < bands[0].rect.top + 4) return { kind: 'band', index: 0 }
    for (let b = 1; b < bands.length; b++)
      if (y >= bands[b - 1].bottom - 8 && y < bands[b].rect.top + 8)
        return { kind: 'band', index: b }
    if (y > bands[bands.length - 1].bottom - 4) return { kind: 'band', index: bands.length }
    let b = 0
    for (let i = 1; i < bands.length; i++) if (y >= bands[i].rect.top) b = i
    const band = bands[b]
    // The nearest column.
    let c = 0
    let best = Infinity
    band.columns.forEach((column, i) => {
      const d =
        x < column.rect.left ? column.rect.left - x : x > column.rect.right ? x - column.rect.right : 0
      if (d < best) {
        best = d
        c = i
      }
    })
    const col = band.columns[c]
    if (canAddColumn(m.layout, b, m.id)) {
      const edge = Math.min(48, Math.max(20, col.rect.width * 0.08))
      if (x < col.rect.left + edge) return { kind: 'column', band: b, at: c }
      if (x > col.rect.right - edge) return { kind: 'column', band: b, at: c + 1 }
    }
    const px = Math.min(col.rect.right - 1, Math.max(col.rect.left + 1, x))
    let index = 0
    for (const row of col.rows) {
      if (y < row.rect.top) return { kind: 'slot', band: b, column: c, index }
      if (y <= row.rect.bottom) {
        if (isSolo(row, m.id)) return { kind: 'slot', band: b, column: c, index }
        const below = y > (row.rect.top + row.rect.bottom) / 2
        // The card under the pointer.
        const g =
          row.groups.find((x) => px >= x.rect.left && px <= x.rect.right) ??
          row.groups.reduce((a, z) =>
            Math.abs((z.rect.left + z.rect.right) / 2 - px) < Math.abs((a.rect.left + a.rect.right) / 2 - px) ? z : a,
          )
        const others = g.ids.filter((id) => id !== m.id)
        if (!others.length) return { kind: 'slot', band: b, column: c, index: below ? index + 1 : index }
        const id = others.includes(g.shown) ? g.shown : others[0]
        const count = row.groups.filter((z) => z.ids.some((i) => i !== m.id)).length
        const wide = (col.rect.width - GAP * count) / (count + 1) >= MIN_BESIDE_PX
        const beside = wide && canBeside(m.layout, m.id, id)
        const rel = (px - g.rect.left) / g.rect.width
        if (beside && rel < BESIDE) return { kind: 'beside', id, side: 'left' }
        if (beside && rel > 1 - BESIDE) return { kind: 'beside', id, side: 'right' }
        const tabZone = Math.max(g.head - g.rect.top, Math.min(g.rect.height * 0.35, 128))
        if (y < g.rect.top + tabZone) return { kind: 'tab', id }
        return { kind: 'slot', band: b, column: c, index: below ? index + 1 : index }
      }
      if (!isSolo(row, m.id)) index++
    }
    return { kind: 'slot', band: b, column: c, index }
  }
  const target = find()
  return inPlace(m, target) ? null : target
}

/** Where the tile is now, as a target: the start of a move with the keyboard. */
function homeOf(m: Move): DropTarget {
  const found = groupOf(m.layout, m.id)!
  const row = found.rows[found.row]
  const g = row.groups[found.group]
  if (g.tiles.length > 1) {
    const other = g.tiles.find((t) => t.id !== m.id)!
    return { kind: 'tab', id: other.id }
  }
  if (row.groups.length > 1) {
    return found.group > 0
      ? { kind: 'beside', id: row.groups[found.group - 1].shown.id, side: 'right' }
      : { kind: 'beside', id: row.groups[1].shown.id, side: 'left' }
  }
  return { kind: 'slot', band: found.band, column: found.column, index: found.row }
}

/**
 * The next target from the arrow keys. Up and Down go through the rows of
 * a column (between them, and onto each row's first card as a tab) and the
 * new bands between the bands; Left and Right through the places in a row
 * (beside a card, a tab of it), the columns and the new columns between them.
 */
function stepTarget(m: Move, t: DropTarget, key: string): DropTarget {
  const { layout, id } = m
  const rest = without(layout, id)
  const bands = rest.bands
  const rowsAt = (b: number, c: number) => rowsOf(bands[b].columns[c].tiles)
  const slot = (b: number, c: number, index: number): DropTarget => ({
    kind: 'slot',
    band: b,
    column: c,
    index: Math.max(0, Math.min(index, rowsAt(b, c).length)),
  })
  const onRow = (b: number, c: number, r: number): DropTarget => ({
    kind: 'tab',
    id: rowsAt(b, c)[r].groups[0].shown.id,
  })
  const room = (b: number) => canAddColumn(layout, b, id)
  if (t.kind === 'slot') {
    const { band: b, column: c, index: i } = t
    const rows = rowsAt(b, c)
    const columns = bands[b].columns.length
    if (key === 'ArrowUp') return i > 0 ? onRow(b, c, i - 1) : { kind: 'band', index: b }
    if (key === 'ArrowDown') return i < rows.length ? onRow(b, c, i) : { kind: 'band', index: b + 1 }
    if (key === 'ArrowLeft')
      return room(b) ? { kind: 'column', band: b, at: c } : c > 0 ? slot(b, c - 1, i) : t
    if (key === 'ArrowRight')
      return room(b) ? { kind: 'column', band: b, at: c + 1 } : c < columns - 1 ? slot(b, c + 1, i) : t
    return t
  }
  if (t.kind === 'tab' || t.kind === 'beside') {
    const found = groupOf(rest, t.id)
    if (!found) return t
    const { band: b, column: c, row: r, groups } = found
    const can = groups.length < MAX_BESIDE
    const places: Array<DropTarget> = []
    groups.forEach((g, k) => {
      if (can && k === 0) places.push({ kind: 'beside', id: g.shown.id, side: 'left' })
      places.push({ kind: 'tab', id: g.shown.id })
      if (can) places.push({ kind: 'beside', id: g.shown.id, side: 'right' })
    })
    const k = groups.findIndex((g) => g.tiles.some((x) => x.id === t.id))
    const p = places.findIndex((x) =>
      t.kind === 'tab'
        ? x.kind === 'tab' && x.id === groups[k].shown.id
        : x.kind === 'beside' && x.id === groups[k].shown.id && x.side === t.side,
    )
    const columns = bands[b].columns.length
    if (key === 'ArrowUp') return slot(b, c, r)
    if (key === 'ArrowDown') return slot(b, c, r + 1)
    if (key === 'ArrowLeft')
      return p > 0 ? places[p - 1] : room(b) ? { kind: 'column', band: b, at: c } : c > 0 ? slot(b, c - 1, 0) : t
    if (key === 'ArrowRight')
      return p >= 0 && p < places.length - 1
        ? places[p + 1]
        : room(b)
          ? { kind: 'column', band: b, at: c + 1 }
          : c < columns - 1
            ? slot(b, c + 1, 0)
            : t
    return t
  }
  if (t.kind === 'column') {
    const { band: b, at } = t
    if (key === 'ArrowLeft') return at > 0 ? slot(b, at - 1, 0) : t
    if (key === 'ArrowRight') return at < bands[b].columns.length ? slot(b, at, 0) : t
    if (key === 'ArrowUp') return { kind: 'band', index: b }
    if (key === 'ArrowDown') return { kind: 'band', index: b + 1 }
    return t
  }
  const k = t.index
  if (key === 'ArrowUp' && k > 0) {
    const b = Math.min(k - 1, bands.length - 1)
    return b >= 0 && bands[b].columns.length ? slot(b, 0, rowsAt(b, 0).length) : t
  }
  if (key === 'ArrowDown' && k < bands.length && bands[k].columns.length) return slot(k, 0, 0)
  return t
}

/** The target in words, for a screen reader: "above Limits, in column 2 of row 1". */
function describe(m: Move, t: DropTarget) {
  const { specs } = m
  const rest = without(m.layout, m.id)
  const rows = rest.bands.length
  const title = (id: string) => titleOf(specs, id)
  if (t.kind === 'band')
    return t.index === 0
      ? 'a new row at the top'
      : t.index >= rows
        ? 'a new row at the bottom'
        : `a new row between row ${t.index} and row ${t.index + 1}`
  if (t.kind === 'beside') return `beside ${title(t.id)}, at its ${t.side}`
  if (t.kind === 'tab') {
    const found = groupOf(rest, t.id)
    const names = found ? found.groups[found.group].tiles.map((x) => title(x.id)).join(' and ') : title(t.id)
    return `a tab beside ${names}`
  }
  const columns = rest.bands[t.band].columns
  const rowName = (r: RowOf) => r.groups.map((g) => title(g.shown.id)).join(' and ')
  const name = (c: number) => {
    const list = rowsOf(columns[c].tiles)
    return list.length > 1 ? `the column of ${rowName(list[0])}` : list.length ? rowName(list[0]) : ''
  }
  if (t.kind === 'column') {
    const left = t.at > 0 ? name(t.at - 1) : ''
    const right = t.at < columns.length ? name(t.at) : ''
    const where =
      left && right ? `between ${left} and ${right}` : right ? `left of ${right}` : `right of ${left}`
    return `a new column ${where}, in row ${t.band + 1}`
  }
  const list = rowsOf(columns[t.column].tiles)
  const where =
    t.index < list.length
      ? `above ${rowName(list[t.index])}`
      : list.length
        ? `below ${rowName(list[list.length - 1])}`
        : 'alone'
  return `${where}, in column ${t.column + 1} of row ${t.band + 1}`
}

/**
 * What shows where the tile lands, in px from the top left of the tiles: a
 * green line between rows or bands, or an outline: the place of a new
 * column, the half of a card the tile takes beside it, or the card it joins
 * as a tab.
 */
interface Mark {
  left: number
  top: number
  width: number
  height: number
  box?: boolean
  label?: string
}

function markFor(geo: Geometry, m: Move, t: DropTarget): Mark | null {
  const o = geo.root
  if (t.kind === 'band') {
    const bands = geo.bands
    const y =
      t.index === 0
        ? bands[0].rect.top - 6
        : t.index >= bands.length
          ? bands[bands.length - 1].bottom + GAP / 2
          : (bands[t.index - 1].bottom + bands[t.index].rect.top) / 2
    return { left: 0, top: y - o.top - 1, width: o.width, height: 2, label: 'New row' }
  }
  if (t.kind === 'beside' || t.kind === 'tab') {
    const g = geo.bands
      .flatMap((b) => b.columns.flatMap((c) => c.rows.flatMap((r) => r.groups)))
      .find((x) => x.ids.includes(t.id))
    if (!g) return null
    const r = g.rect
    if (t.kind === 'tab')
      return {
        left: r.left - o.left,
        top: r.top - o.top,
        width: r.width,
        height: Math.max(g.head - r.top, 44),
        box: true,
        label: `Tab with ${titleOf(m.specs, t.id)}`,
      }
    const half = r.width / 2
    return {
      left: (t.side === 'left' ? r.left : r.left + half) - o.left,
      top: r.top - o.top,
      width: half,
      height: r.height,
      box: true,
      label: 'Beside',
    }
  }
  if (t.kind === 'column') {
    const band = geo.bands[t.band]
    const after = moved(m, t)
    const at = locate(after, m.id)
    if (!at) return null
    const spans = after.bands[at.band].columns.map((c) => c.span)
    const unit = (band.rect.width + GAP) / COLS
    const before = spans.slice(0, at.column).reduce((s, x) => s + x, 0)
    return {
      left: band.rect.left - o.left + before * unit,
      top: band.rect.top - o.top,
      width: spans[at.column] * unit - GAP,
      height: Math.max(band.bottom - band.rect.top, 44),
      box: true,
      label: 'New column',
    }
  }
  const column = geo.bands[t.band].columns[t.column]
  const rows = column.rows.filter((r) => !isSolo(r, m.id))
  const y =
    rows.length === 0
      ? column.rect.top - 6
      : t.index === 0
        ? rows[0].rect.top - 6
        : t.index >= rows.length
          ? rows[rows.length - 1].rect.bottom + 6
          : (rows[t.index - 1].rect.bottom + rows[t.index].rect.top) / 2
  return { left: column.rect.left - o.left, top: y - o.top - 1, width: column.rect.width, height: 2 }
}

// ---------------------------------------------------------------------------
// The layout.

/** True while the tiles stand in one column (a frame under 48rem: a phone, a narrow window). */
function useNarrow(root: RefObject<HTMLDivElement | null>) {
  const [narrow, setNarrow] = useState(false)
  useEffect(() => {
    const el = root.current
    if (!el) return
    const check = () => setNarrow(el.getBoundingClientRect().width < 48 * 16)
    check()
    const observer = new ResizeObserver(check)
    observer.observe(el)
    return () => observer.disconnect()
  }, [root])
  return narrow
}

const reducedMotion = () =>
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

interface Own {
  id: string
  action?: ReactNode
  tools?: ReactNode
  children: ReactNode
}

export function Tiles({ tiles, children }: { tiles: TilesHandle; children: ReactNode }) {
  const { specs, layout, root, before, commit, announce, preset } = tiles
  const instructions = useId()
  const narrow = useNarrow(root)

  // The tiles' content, by id.
  const content = useMemo(() => {
    const map = new Map<string, Own>()
    Children.forEach(children, (child) => {
      if (isValidElement<Own>(child)) map.set(child.props.id, child.props)
    })
    return map
  }, [children])

  // A size the user is dragging, before it is stored.
  const [draft, setDraft] = useState<Layout | null>(null)
  const shown = draft ?? layout
  /** One tile on the page: no head. */
  const bare = specs.length === 1
  /** Zen: one tile, with its head, that does not move. */
  const zen = preset === 'zen'
  /**
   * One card that takes the whole area: Tabbed (its height does not change
   * from tab to tab), and Zen on a table. Zen on a short tile keeps its height.
   */
  const whole =
    !bare && (preset === 'tabbed' || (zen && specs.find((s) => s.id === tiles.focus)?.size === 'fill'))
  const still = bare || zen

  // The move: by pointer (dnd-kit) or by keyboard.
  const [moving, setMoving] = useState<{ id: string; by: 'pointer' | 'keyboard' } | null>(null)
  // The target is read by the handlers; the mark is what the page shows.
  const target = useRef<DropTarget | null>(null)
  const [mark, setMark] = useState<Mark | null>(null)
  const moveOf = (id: string): Move => ({ layout, specs, id })

  const showTarget = (m: Move, t: DropTarget | null) => {
    target.current = t
    setMark(t && root.current && !inPlace(m, t) ? markFor(measure(root.current), m, t) : null)
  }

  // The tiles that moved glide from their old place to the new one.
  const encoded = encodeLayout(shown)
  useLayoutEffect(() => {
    const old = before.current
    before.current = null
    if (!old || reducedMotion()) return
    rectsOf(root.current).forEach((rect, id) => {
      const was = old.get(id)
      if (!was) return
      const dx = was.left - rect.left
      const dy = was.top - rect.top
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return
      root.current
        ?.querySelector<HTMLElement>(`[data-tile="${id}"]`)
        ?.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
          duration: MOTION_MS,
          easing: 'cubic-bezier(0.2, 0, 0, 1)',
        })
    })
  }, [encoded, preset, before, root])

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))

  useEffect(() => {
    if (moving?.by !== 'pointer') return
    const m: Move = { layout, specs, id: moving.id }
    const onMove = (e: globalThis.PointerEvent) => {
      if (!root.current) return
      const geo = measure(root.current)
      const t = targetAt(geo, m, e.clientX, e.clientY)
      if (same(target.current, t)) return
      target.current = t
      setMark(t ? markFor(geo, m, t) : null)
      if (t) announce(`${titleOf(specs, m.id)}: ${describe(m, t)}.`)
    }
    window.addEventListener('pointermove', onMove)
    return () => window.removeEventListener('pointermove', onMove)
  }, [moving, layout, specs, root, announce])

  const endMove = () => {
    setMoving(null)
    target.current = null
    setMark(null)
  }

  const focusHandle = (id: string) =>
    requestAnimationFrame(() =>
      root.current?.querySelector<HTMLElement>(`[data-handle="${id}"]`)?.focus(),
    )

  // The drop lands where the mark showed.
  const drop = (id: string) => {
    const m = moveOf(id)
    const t = target.current
    const title = titleOf(specs, id)
    if (t && !inPlace(m, t)) commit(moved(m, t), `${title} dropped: ${describe(m, t)}.`)
    else announce(`${title} is back in its place.`)
    // A tile that changed places is a new element: the keyboard stays on its head.
    if (moving?.by === 'keyboard') focusHandle(id)
    endMove()
  }

  const onDragStart = (e: DragStartEvent) => {
    const id = String(e.active.id)
    target.current = null
    setMoving({ id, by: 'pointer' })
    announce(`Picked up ${titleOf(specs, id)}.`)
  }
  const onDragEnd = (e: DragEndEvent) => drop(String(e.active.id))

  const onHandleKey = (id: string, e: KeyboardEvent) => {
    if (narrow || still) return
    const title = titleOf(specs, id)
    if (!locate(layout, id)) return
    if (moving?.by !== 'keyboard' || moving.id !== id) {
      if (e.key !== ' ' && e.key !== 'Enter') return
      e.preventDefault()
      setMoving({ id, by: 'keyboard' })
      showTarget(moveOf(id), homeOf(moveOf(id)))
      announce(
        `Picked up ${title}. Use the arrow keys to move it, Space to drop it, Escape to cancel.`,
      )
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      announce(`${title}: the move is canceled.`)
      endMove()
      return
    }
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault()
      drop(id)
      return
    }
    if (!e.key.startsWith('Arrow') || !target.current) return
    e.preventDefault()
    const m = moveOf(id)
    const next = stepTarget(m, target.current, e.key)
    showTarget(m, next)
    announce(inPlace(m, next) ? `${title}: in its place.` : `${title}: ${describe(m, next)}.`)
  }

  const fill = whole || shown.bands.some((band) => stretches(band, specs))
  const isFill = (id: string) => specs.find((s) => s.id === id)?.size === 'fill'
  const grows = (id: string) => !!specs.find((s) => s.id === id)?.grow
  const isRigid = (id: string) => !!specs.find((s) => s.id === id)?.rigid
  const isHalf = (id: string) => !!specs.find((s) => s.id === id)?.half

  const card = (group: GroupOf, grow: boolean, className?: string) => {
    const spec = specs.find((s) => s.id === group.shown.id)
    const own = content.get(group.shown.id)
    if (!spec || !own) return null
    return (
      <CardView
        key={group.shown.id}
        group={group}
        spec={spec}
        own={own}
        grow={grow}
        whole={whole}
        bare={bare}
        still={still}
        narrow={narrow}
        moving={moving?.id ?? null}
        instructions={instructions}
        tiles={tiles}
        className={className}
        onHandleKey={onHandleKey}
        onBlurHandle={(id) => {
          if (moving?.by === 'keyboard' && moving.id === id) {
            announce(`${titleOf(specs, id)}: the move is canceled.`)
            endMove()
          }
        }}
        focusHandle={focusHandle}
      />
    )
  }

  return (
    <DndContext
      sensors={sensors}
      // The page scrolls only when the pointer is at its very edge: a drop place
      // near the foot of the window stays where the pointer is.
      autoScroll={{ threshold: { x: 0, y: 0.05 }, acceleration: 6 }}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => {
        if (moving) announce(`${titleOf(specs, moving.id)} is back in its place.`)
        endMove()
      }}
      accessibility={{
        // The words come from the live region of the tiles.
        announcements: {
          onDragStart: () => undefined,
          onDragMove: () => undefined,
          onDragOver: () => undefined,
          onDragEnd: () => undefined,
          onDragCancel: () => undefined,
        },
        screenReaderInstructions: { draggable: '' },
      }}
    >
      <style href="tiles-measuring" precedence="default">
        {MEASURING}
      </style>
      <div
        ref={root}
        data-slot="tiles"
        data-preset={preset}
        data-fill={fill || undefined}
        className={cn(
          'relative mt-6 flex flex-col gap-6 [[data-slot=toolbar]+&]:mt-3',
          fill
            ? 'md:min-h-0 md:flex-1 @max-3xl/page:flex-none @max-3xl/page:pb-8'
            : 'flex-none',
          // Bands that are taller than the window (a band of a set height, a low
          // window) run over the page's foot space. So the tiles reach over that
          // space (32px) and end with it themselves: the gap and 8px.
          fill &&
            "@3xl/page:[[data-slot=page]>&]:-mb-8 @3xl/page:[[data-slot=page]>&]:after:h-2 @3xl/page:[[data-slot=page]>&]:after:flex-none @3xl/page:[[data-slot=page]>&]:after:content-['']",
        )}
      >
        {shown.bands.map((band, b) => {
          const stretch = stretches(band, specs)
          const fixed = band.height !== null
          const multi = band.columns.length > 1
          const style = fixed ? ({ '--band-h': `${band.height}px` } as CSSProperties) : undefined
          // The columns of the band end on one line: in each column the rows that
          // can use the room take it (a `fill` tile, else a `grow` tile), else its last row.
          const even = multi || fixed || whole
          return (
            <div
              key={b}
              data-band={b}
              style={style}
              className={cn(
                'relative grid flex-none grid-cols-12 items-start gap-6',
                even && '@3xl/page:items-stretch',
                (stretch || fixed || whole) &&
                  '@3xl/page:min-h-0 @3xl/page:grid-rows-[minmax(0,1fr)]',
                fixed
                  ? '@3xl/page:h-(--band-h)'
                  : whole
                    ? '@3xl/page:min-h-64 @3xl/page:flex-[1_1_0]'
                    : stretch && '@3xl/page:min-h-48 @3xl/page:flex-[0_1_auto]',
              )}
            >
              {band.columns.map((column, c) => {
                const rows = rowsOf(column.tiles)
                const has = (r: RowOf, test: (id: string) => boolean) =>
                  r.groups.some((g) => !g.shown.folded && test(g.shown.id))
                let growing = new Set<number>()
                if (even) {
                  const fills = rows.flatMap((r, i) => (has(r, isFill) ? [i] : []))
                  const marked = rows.flatMap((r, i) => (has(r, grows) ? [i] : []))
                  // No tile that can use the room: its cards share it, so that none shows a long empty foot.
                  const all = rows.flatMap((r, i) => (has(r, (id) => !isRigid(id)) ? [i] : []))
                  growing = new Set(fills.length ? fills : marked.length ? marked : all)
                }
                return (
                  <div
                    key={c}
                    data-column={c}
                    style={{ '--col': `span ${column.span} / span ${column.span}` } as CSSProperties}
                    className={cn(
                      'col-span-12 flex min-h-0 min-w-0 flex-col gap-6 @3xl/page:col-(--col) @3xl/page:max-h-full',
                      column.tiles.length === 1 && isHalf(column.tiles[0].id) && '@max-3xl/page:col-span-6',
                    )}
                  >
                    {rows.map((row, r) => {
                      const grow = growing.has(r)
                      if (row.groups.length === 1) return card(row.groups[0], grow)
                      const shares = sharesOf(row.groups)
                      return (
                        <div
                          key={row.groups[0].tiles[0].id}
                          data-tile-row=""
                          className={cn(
                            'flex min-w-0 flex-col gap-6 @3xl/page:flex-row',
                            grow ? '@3xl/page:min-h-0 @3xl/page:flex-auto' : 'flex-none',
                          )}
                        >
                          {row.groups.map((g, k) => (
                            <div
                              key={g.shown.id}
                              data-tile-group=""
                              style={{ '--share': shares[k] } as CSSProperties}
                              className="relative flex min-h-0 min-w-0 flex-col @3xl/page:flex-[var(--share)_1_0%]"
                            >
                              {card(g, true, 'flex-auto')}
                              {k > 0 && !still && (
                                <RowGutter
                                  tiles={tiles}
                                  layout={shown}
                                  id={row.groups[0].tiles[0].id}
                                  gutter={k - 1}
                                  onDraft={setDraft}
                                />
                              )}
                            </div>
                          ))}
                        </div>
                      )
                    })}
                  </div>
                )
              })}
              {!still &&
                band.columns.slice(0, -1).map((_, g) => (
                  <Gutter
                    key={`g${g}`}
                    tiles={tiles}
                    layout={shown}
                    band={b}
                    gutter={g}
                    at={band.columns.slice(0, g + 1).reduce((s, x) => s + x.span, 0)}
                    onDraft={setDraft}
                  />
                ))}
              {!still && !whole && stretch && (
                <BandEdge tiles={tiles} layout={shown} band={b} onDraft={setDraft} />
              )}
            </div>
          )
        })}
        {mark && (
          <div
            aria-hidden
            data-slot="tile-mark"
            className={cn(
              'pointer-events-none absolute z-30',
              mark.box
                ? 'rounded-lg border-2 border-brand bg-brand/10'
                : 'rounded-full bg-brand',
            )}
            style={{ left: mark.left, top: mark.top, width: mark.width, height: mark.height }}
          >
            {mark.label && (
              <span
                className={cn(
                  'absolute left-1/2 rounded-full bg-brand px-2 text-xs/5 font-medium whitespace-nowrap text-background',
                  mark.box ? 'top-1/2 -translate-1/2' : 'top-1/2 -translate-1/2',
                )}
              >
                {mark.label}
              </span>
            )}
          </div>
        )}
        <p id={instructions} hidden>
          Press Space to pick the tile up. Use the arrow keys to move it, Space to drop it,
          Escape to cancel.
        </p>
        <div aria-live="polite" aria-atomic className="sr-only">
          {tiles.announcement}
        </div>
      </div>
      <DragOverlay dropAnimation={null}>
        {moving?.by === 'pointer' ? <Lifted title={titleOf(specs, moving.id)} /> : null}
      </DragOverlay>
    </DndContext>
  )
}

/** Whether a band holds an open `fill` tile: it then takes the height that is left at most. */
function stretches(band: Layout['bands'][number], specs: ReadonlyArray<TileSpec>) {
  return band.columns.some((c) =>
    rowsOf(c.tiles).some((r) =>
      r.groups.some((g) => !g.shown.folded && specs.find((s) => s.id === g.shown.id)?.size === 'fill'),
    ),
  )
}

/** The head of a tile in the pointer's hand. */
function Lifted({ title }: { title: string }) {
  return (
    <div
      className={cn(
        CARD,
        // As wide as its title (at most 18rem), at the pointer, whatever the width of the tile.
        'flex h-(--row-h) w-fit max-w-72 min-w-48 cursor-grabbing items-center gap-2 px-(--pad) shadow-raised ring-1 ring-brand/60',
      )}
    >
      <GripVertical aria-hidden className="-ml-1 size-4 text-muted-foreground" />
      <span className="truncate font-medium">{title}</span>
    </div>
  )
}

// ---------------------------------------------------------------------------
// One card: the kit's card, with a head that moves it, for one tile or for
// several tiles as its tabs.

function CardView({
  group,
  spec,
  own,
  grow,
  whole,
  bare,
  still,
  narrow,
  moving,
  instructions,
  tiles,
  className,
  onHandleKey,
  onBlurHandle,
  focusHandle,
}: {
  group: GroupOf
  /** The tile that shows. */
  spec: TileSpec
  own: Own
  /** It takes the room left in its column (from 48rem of frame). */
  grow: boolean
  /** The one card of Tabbed or Zen: it takes the whole area and scrolls inside. */
  whole: boolean
  bare: boolean
  still: boolean
  narrow: boolean
  moving: string | null
  instructions: string
  tiles: TilesHandle
  className?: string
  onHandleKey: (id: string, e: KeyboardEvent) => void
  onBlurHandle: (id: string) => void
  focusHandle: (id: string) => void
}) {
  const tabbed = group.tiles.length > 1
  const folded = group.shown.folded
  // A card of tabs moves by its tabs (each its own tile); the card itself does not.
  const { setNodeRef, listeners } = useDraggable({
    id: tabbed ? `card-${spec.id}` : spec.id,
    disabled: still || narrow || tabbed,
  })
  const fill = (spec.size === 'fill' || whole) && !folded
  const panel = useId()
  const lifted = moving !== null && group.tiles.some((t) => t.id === moving)
  const { layout, specs, commit } = tiles

  const choose = (id: string, focus = false) => {
    commit(selectTab(layout, id), `${titleOf(specs, id)}.`)
    if (focus) focusHandle(id)
  }
  const onTabKey = (id: string, e: KeyboardEvent) => {
    if (moving !== id) {
      const i = group.tiles.findIndex((t) => t.id === id)
      const n = group.tiles.length
      const to =
        e.key === 'ArrowRight'
          ? (i + 1) % n
          : e.key === 'ArrowLeft'
            ? (i - 1 + n) % n
            : e.key === 'Home'
              ? 0
              : e.key === 'End'
                ? n - 1
                : -1
      if (to >= 0) {
        e.preventDefault()
        choose(group.tiles[to].id, true)
        return
      }
    }
    onHandleKey(id, e)
  }

  return (
    <section
      data-slot="panel"
      data-tile={spec.id}
      data-tiles={group.tiles.map((t) => t.id).join(' ')}
      aria-label={bare || tabbed ? undefined : spec.title}
      className={cn(
        CARD,
        'flex flex-col transition-[opacity,box-shadow] duration-150',
        fill ? 'min-h-0' : 'flex-none',
        grow && '@3xl/page:flex-auto',
        whole && 'flex-auto',
        lifted && !tabbed && 'opacity-40',
        className,
      )}
    >
      {!bare && (
        <header
          ref={tabbed ? undefined : setNodeRef}
          onPointerDown={
            tabbed
              ? undefined
              : (e: PointerEvent) => {
                  // A button in the head is a button, not the start of a move.
                  if ((e.target as Element).closest('button, a, input, [role="menuitem"]')) return
                  listeners?.onPointerDown?.(e)
                }
          }
          className={cn(
            CARD_HEAD,
            'group/head relative',
            spec.half && '@max-3xl/page:gap-1.5',
            !still && !tabbed && '@3xl/page:cursor-grab',
            folded && 'border-b-0',
          )}
        >
          {!still && !tabbed && (
            <GripVertical
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-0.5 hidden size-3.5 -translate-y-1/2 text-subtle-foreground opacity-0 transition-opacity group-hover/head:opacity-100 @3xl/page:block"
            />
          )}
          {tabbed ? (
            <div
              role="tablist"
              aria-label={group.tiles.map((t) => titleOf(specs, t.id)).join(', ')}
              className="-ml-2 flex min-w-0 flex-1 items-stretch gap-1 self-stretch overflow-x-auto [scrollbar-width:none]"
            >
              {group.tiles.map((t) => (
                <TabButton
                  key={t.id}
                  id={t.id}
                  title={titleOf(specs, t.id)}
                  selected={t.id === spec.id}
                  panel={panel}
                  disabled={still || narrow}
                  lifted={moving === t.id}
                  instructions={narrow || still ? undefined : instructions}
                  onSelect={() => choose(t.id)}
                  onKeyDown={(e) => onTabKey(t.id, e)}
                  onBlur={() => onBlurHandle(t.id)}
                />
              ))}
            </div>
          ) : (
            <h2 className="min-w-0 truncate font-medium">
              <span
                role={still ? undefined : 'button'}
                tabIndex={still ? undefined : 0}
                data-handle={spec.id}
                aria-roledescription={still ? undefined : 'movable tile'}
                aria-describedby={narrow || still ? undefined : instructions}
                aria-pressed={still ? undefined : lifted || undefined}
                onKeyDown={(e) => onHandleKey(spec.id, e)}
                onBlur={() => onBlurHandle(spec.id)}
                className="rounded-sm"
              >
                {spec.title}
              </span>
            </h2>
          )}
          <div className="flex flex-none items-center gap-2 text-muted-foreground">
            {own.action && (
              <div
                className={cn(
                  'flex min-w-0 items-center gap-2 transition-opacity',
                  // Beside tools the value stays; alone, the controls take its place while pointed at.
                  !own.tools &&
                    !still &&
                    !tabbed &&
                    '[@media(hover:hover)]:group-focus-within/head:opacity-0 [@media(hover:hover)]:group-hover/head:opacity-0',
                  folded && '[@media(hover:hover)]:opacity-0',
                )}
              >
                {own.action}
              </div>
            )}
            {own.tools && !folded && <div className="flex items-center gap-1">{own.tools}</div>}
            {!still && (
              <TileControls
                spec={spec}
                folded={folded}
                narrow={narrow}
                tabbed={tabbed}
                tiles={tiles}
                hasAction={Boolean(own.action) && !own.tools && !tabbed}
                shown={Boolean(own.tools) || tabbed}
              />
            )}
          </div>
        </header>
      )}
      {/* `@container/tile`: the content follows the tile's width, not the window's. */}
      <div
        id={tabbed ? panel : undefined}
        role={tabbed ? 'tabpanel' : undefined}
        aria-label={tabbed ? spec.title : undefined}
        hidden={folded}
        className={cn(
          '@container/tile flex min-h-0 flex-auto flex-col [&>[data-slot=table-container]]:min-h-0 [&>[data-slot=table-container]]:flex-auto',
          whole && spec.size !== 'fill' && 'overflow-y-auto',
        )}
      >
        {/* Only the tab that shows is mounted: the others read nothing. */}
        {own.children}
      </div>
    </section>
  )
}

/** One tab of a card: it shows its tile, and moves it like a tile's head. */
function TabButton({
  id,
  title,
  selected,
  panel,
  disabled,
  lifted,
  instructions,
  onSelect,
  onKeyDown,
  onBlur,
}: {
  id: string
  title: string
  selected: boolean
  panel: string
  disabled: boolean
  lifted: boolean
  instructions?: string
  onSelect: () => void
  onKeyDown: (e: KeyboardEvent) => void
  onBlur: () => void
}) {
  const { setNodeRef, listeners } = useDraggable({ id, disabled })
  return (
    <button
      ref={setNodeRef}
      type="button"
      role="tab"
      data-handle={id}
      aria-selected={selected}
      aria-controls={selected ? panel : undefined}
      aria-roledescription={disabled ? undefined : 'movable tab'}
      aria-describedby={instructions}
      aria-pressed={undefined}
      tabIndex={selected ? 0 : -1}
      onPointerDown={(e) => listeners?.onPointerDown?.(e)}
      onClick={onSelect}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
      className={cn(
        // The line under the tab that shows sits on the head's border.
        'relative -mb-px flex flex-none items-center rounded-sm border-b-2 px-2 font-medium whitespace-nowrap transition-colors focus-visible:-outline-offset-2',
        selected
          ? 'border-foreground text-foreground'
          : 'border-transparent text-muted-foreground hover:text-foreground',
        !disabled && '@3xl/page:cursor-grab',
        lifted && 'opacity-40',
      )}
    >
      {title}
    </button>
  )
}

/**
 * Fold and the "…" menu. With a pointer they show on the head's hover or
 * focus, over the head's value; on a touch screen, and while the tile is
 * folded, they are always there.
 */
function TileControls({
  spec,
  folded,
  narrow,
  tabbed,
  tiles,
  hasAction,
  shown = false,
}: {
  spec: TileSpec
  folded: boolean
  narrow: boolean
  /** The tile is a tab of a card of several. */
  tabbed: boolean
  tiles: TilesHandle
  hasAction: boolean
  /** Always in view: the tile has tools beside them. */
  shown?: boolean
}) {
  const { layout, commit, menuButton } = tiles
  const [menuOpen, setMenuOpen] = useState(false)
  const order = readingOrder(layout)
  const i = order.indexOf(spec.id)
  const shownCount = order.length
  const foldLabel = `${folded ? 'Unfold' : 'Fold'} ${spec.title}`
  const fold = () => commit(toggleFold(layout, spec.id), `${spec.title} ${folded ? 'unfolded' : 'folded'}.`)
  // Two tiles in a row of a phone: the title has no room beside two buttons, so Fold is in the menu.
  const foldInMenu = narrow && spec.half && !folded
  const takeOut = () => {
    const found = groupOf(layout, spec.id)
    if (!found) return
    commit(
      moveTile(layout, spec.id, { kind: 'slot', band: found.band, column: found.column, index: found.row + 1 }),
      `${spec.title} is a card of its own, under the tabs.`,
    )
  }
  return (
    <div
      className={cn(
        'flex items-center gap-0.5 transition-opacity',
        // With a pointer: over the value at the right end of the head, until the head is pointed at.
        hasAction && '[@media(hover:hover)]:absolute [@media(hover:hover)]:right-2.5',
        !hasAction && '-mr-1.5',
        !folded &&
          !menuOpen &&
          !shown &&
          '[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within/head:opacity-100 [@media(hover:hover)]:group-hover/head:opacity-100',
      )}
    >
      {!foldInMenu && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-expanded={!folded}
              aria-label={foldLabel}
              className="text-muted-foreground hover:text-foreground"
              onClick={fold}
            >
              {folded ? <ChevronRight aria-hidden /> : <ChevronDown aria-hidden />}
            </Button>
          </TooltipTrigger>
          <TooltipContent>{foldLabel}</TooltipContent>
        </Tooltip>
      )}
      <DropdownMenu modal={false} onOpenChange={setMenuOpen}>
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={`More for ${spec.title}`}
                className="text-muted-foreground hover:text-foreground"
              >
                <Ellipsis aria-hidden />
              </Button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent>More</TooltipContent>
        </Tooltip>
        <DropdownMenuContent align="end" className="min-w-44">
          {foldInMenu && (
            <DropdownMenuItem onSelect={fold}>
              <ChevronDown aria-hidden />
              Fold
            </DropdownMenuItem>
          )}
          {narrow && (
            <>
              <DropdownMenuItem
                disabled={i <= 0}
                onSelect={() =>
                  commit(stepTile(layout, spec.id, -1), `${spec.title} moved up, place ${i} of ${shownCount}.`)
                }
              >
                <ArrowUp aria-hidden />
                Move up
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={i < 0 || i >= shownCount - 1}
                onSelect={() =>
                  commit(
                    stepTile(layout, spec.id, 1),
                    `${spec.title} moved down, place ${i + 2} of ${shownCount}.`,
                  )
                }
              >
                <ArrowDown aria-hidden />
                Move down
              </DropdownMenuItem>
            </>
          )}
          {tabbed && tiles.preset !== 'tabbed' && (
            <DropdownMenuItem onSelect={takeOut}>
              <SquareArrowOutDownLeft aria-hidden />
              Take out of the tabs
            </DropdownMenuItem>
          )}
          {shownCount > 1 && (
            <DropdownMenuItem
              onSelect={() => {
                commit(hideTile(layout, spec.id), `${spec.title} hidden. Add it again from Layout in the toolbar.`)
                requestAnimationFrame(() => menuButton.current?.focus())
              }}
            >
              <EyeOff aria-hidden />
              Hide
            </DropdownMenuItem>
          )}
          {shownCount <= 1 && !narrow && (
            <DropdownMenuItem disabled>The only tile on the page</DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Sizes: the gutter between two columns, between two cards in a row, and the
// lower edge of a band.

const SEPARATOR =
  'group/edge absolute z-20 hidden touch-none outline-none @3xl/page:block focus-visible:[&>span]:bg-brand'

function Gutter({
  tiles,
  layout,
  band,
  gutter,
  at,
  onDraft,
}: {
  tiles: TilesHandle
  layout: Layout
  band: number
  gutter: number
  /** The columns left of the gutter. */
  at: number
  onDraft: (layout: Layout | null) => void
}) {
  const { specs, commit } = tiles
  const columns = layout.bands[band].columns
  const left = columns[gutter]
  const right = columns[gutter + 1]
  const before = at - left.span
  const names = (c: typeof left) => c.tiles.map((t) => titleOf(specs, t.id)).join(' and ')
  const [active, setActive] = useState(false)
  const base = useRef<Layout>(layout)
  const latest = useRef<Layout>(layout)

  const spanAt = (el: HTMLElement, x: number) => {
    const rect = el.parentElement!.getBoundingClientRect()
    const unit = (rect.width + GAP) / COLS
    return Math.round((x - rect.left + GAP / 2) / unit) - before
  }

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={`Width of ${names(left)}`}
      aria-valuemin={MIN_SPAN}
      aria-valuemax={left.span + right.span - MIN_SPAN}
      aria-valuenow={left.span}
      aria-valuetext={`${names(left)}: ${left.span} of 12 columns`}
      title="Drag to change the widths"
      className={cn(SEPARATOR, 'top-0 bottom-0 w-6 cursor-col-resize')}
      style={{ left: `calc((100% + ${GAP}px) * ${at} / ${COLS} - ${GAP}px)` }}
      onPointerDown={(e) => {
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        base.current = layout
        latest.current = layout
        setActive(true)
      }}
      onPointerMove={(e) => {
        if (!active) return
        const next = resizeGutter(base.current, band, gutter, spanAt(e.currentTarget, e.clientX))
        if (next !== latest.current) {
          latest.current = next
          onDraft(next)
        }
      }}
      onPointerUp={() => {
        if (!active) return
        setActive(false)
        onDraft(null)
        if (encodeLayout(latest.current) !== encodeLayout(base.current)) {
          const c = latest.current.bands[band].columns
          commit(latest.current, `${names(left)}: ${c[gutter].span} of 12 columns.`)
        }
      }}
      onPointerCancel={() => {
        setActive(false)
        onDraft(null)
      }}
      onKeyDown={(e) => {
        const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
        if (!step) return
        e.preventDefault()
        const next = resizeGutter(layout, band, gutter, left.span + step)
        if (next !== layout)
          commit(next, `${names(left)}: ${next.bands[band].columns[gutter].span} of 12 columns.`)
      }}
    >
      <span
        aria-hidden
        className={cn(
          'mx-auto block h-full w-0.5 rounded-full transition-colors group-hover/edge:bg-line-strong',
          active && 'bg-brand group-hover/edge:bg-brand',
        )}
      />
    </div>
  )
}

/** The gutter between two cards in a row: it shares the row between them. */
function RowGutter({
  tiles,
  layout,
  id,
  gutter,
  onDraft,
}: {
  tiles: TilesHandle
  layout: Layout
  /** A tile of the row. */
  id: string
  /** The gutter after this card of the row. */
  gutter: number
  onDraft: (layout: Layout | null) => void
}) {
  const { specs, commit } = tiles
  const found = groupOf(layout, id)
  const [active, setActive] = useState(false)
  const base = useRef<Layout>(layout)
  const latest = useRef<Layout>(layout)
  const start = useRef({ x: 0, width: 0, share: 0 })
  if (!found) return null
  const shares = sharesOf(found.groups)
  const leftName = titleOf(specs, found.groups[gutter].shown.id)
  const say = (l: Layout) => {
    const f = groupOf(l, id)
    return f ? `${leftName}: ${sharesOf(f.groups)[gutter]} percent of the row.` : ''
  }
  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={`Width of ${leftName} beside ${titleOf(specs, found.groups[gutter + 1].shown.id)}`}
      aria-valuemin={MIN_SHARE}
      aria-valuemax={MAX_SHARE}
      aria-valuenow={shares[gutter]}
      aria-valuetext={`${leftName}: ${shares[gutter]} percent`}
      title="Drag to change the widths"
      className={cn(SEPARATOR, 'top-0 bottom-0 -left-6 w-6 cursor-col-resize')}
      onPointerDown={(e) => {
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        const row = e.currentTarget.closest<HTMLElement>('[data-tile-row]')!
        start.current = { x: e.clientX, width: row.getBoundingClientRect().width, share: shares[gutter] }
        base.current = layout
        latest.current = layout
        setActive(true)
      }}
      onPointerMove={(e) => {
        if (!active || !start.current.width) return
        const delta = ((e.clientX - start.current.x) / start.current.width) * 100
        const next = resizeRow(base.current, id, gutter, start.current.share + delta)
        if (encodeLayout(next) !== encodeLayout(latest.current)) {
          latest.current = next
          onDraft(next)
        }
      }}
      onPointerUp={() => {
        if (!active) return
        setActive(false)
        onDraft(null)
        if (encodeLayout(latest.current) !== encodeLayout(base.current)) commit(latest.current, say(latest.current))
      }}
      onPointerCancel={() => {
        setActive(false)
        onDraft(null)
      }}
      onKeyDown={(e) => {
        const step = e.key === 'ArrowLeft' ? -5 : e.key === 'ArrowRight' ? 5 : 0
        if (!step) return
        e.preventDefault()
        const next = resizeRow(layout, id, gutter, shares[gutter] + step)
        if (next !== layout) commit(next, say(next))
      }}
    >
      <span
        aria-hidden
        className={cn(
          'mx-auto block h-full w-0.5 rounded-full transition-colors group-hover/edge:bg-line-strong',
          active && 'bg-brand group-hover/edge:bg-brand',
        )}
      />
    </div>
  )
}

function BandEdge({
  tiles,
  layout,
  band,
  onDraft,
}: {
  tiles: TilesHandle
  layout: Layout
  band: number
  onDraft: (layout: Layout | null) => void
}) {
  const { commit, specs } = tiles
  const height = layout.bands[band].height
  const [active, setActive] = useState(false)
  const start = useRef({ y: 0, h: 0, min: MIN_BAND })
  const base = useRef<Layout>(layout)
  const latest = useRef<Layout>(layout)
  const names = layout.bands[band].columns
    .flatMap((c) => c.tiles)
    .map((t) => titleOf(specs, t.id))
    .join(', ')

  // The band may not be lower than its columns of `fit` tiles, nor than a head and a few rows.
  const floor = (el: HTMLElement) => {
    const bandEl = el.parentElement!
    let min = MIN_BAND
    bandEl.querySelectorAll<HTMLElement>(':scope > [data-column]').forEach((col) => {
      const units = [...col.querySelectorAll<HTMLElement>(':scope > [data-tile], :scope > [data-tile-row]')]
      const fitHeight = units.reduce((s, u, i) => {
        const ids = [...u.querySelectorAll<HTMLElement>('[data-tile]'), u]
          .map((x) => x.dataset.tile)
          .filter(Boolean)
        const fills = ids.some((id) => specs.find((x) => x.id === id)?.size === 'fill')
        return s + (fills ? 160 : u.getBoundingClientRect().height) + (i ? GAP : 0)
      }, 0)
      min = Math.max(min, fitHeight)
    })
    return Math.min(MAX_BAND, Math.ceil(min))
  }

  const bandHeight = (el: HTMLElement) => el.parentElement!.getBoundingClientRect().height

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation="horizontal"
      aria-label={`Height of the row with ${names}`}
      aria-valuemin={MIN_BAND}
      aria-valuemax={MAX_BAND}
      aria-valuenow={height ?? undefined}
      aria-valuetext={height === null ? 'Fits the window' : `${height} pixels`}
      title="Drag to change the height. Double-click: fit the window again."
      className={cn(SEPARATOR, '-bottom-6 col-span-full h-6 w-full cursor-row-resize')}
      onPointerDown={(e) => {
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        start.current = { y: e.clientY, h: bandHeight(e.currentTarget), min: floor(e.currentTarget) }
        base.current = layout
        latest.current = layout
        setActive(true)
      }}
      onPointerMove={(e) => {
        if (!active) return
        const h = Math.max(start.current.min, start.current.h + e.clientY - start.current.y)
        const next = setBandHeight(base.current, band, Math.round(h / 4) * 4)
        latest.current = next
        onDraft(next)
      }}
      onPointerUp={() => {
        if (!active) return
        setActive(false)
        onDraft(null)
        const h = latest.current.bands[band]?.height
        if (encodeLayout(latest.current) !== encodeLayout(base.current))
          commit(latest.current, `Row height: ${h} pixels.`)
      }}
      onPointerCancel={() => {
        setActive(false)
        onDraft(null)
      }}
      onDoubleClick={() => commit(setBandHeight(layout, band, null), 'The row fits the window again.')}
      onKeyDown={(e) => {
        if (e.key === 'Home') {
          e.preventDefault()
          commit(setBandHeight(layout, band, null), 'The row fits the window again.')
          return
        }
        const step = e.key === 'ArrowUp' ? -GAP : e.key === 'ArrowDown' ? GAP : 0
        if (!step) return
        e.preventDefault()
        const now = height ?? bandHeight(e.currentTarget)
        const h = Math.max(floor(e.currentTarget), now + step)
        const next = setBandHeight(layout, band, h)
        commit(next, `Row height: ${next.bands[band].height} pixels.`)
      }}
    >
      <span
        aria-hidden
        className={cn(
          'absolute inset-x-0 top-1/2 block h-0.5 -translate-y-1/2 rounded-full transition-colors group-hover/edge:bg-line-strong',
          active && 'bg-brand group-hover/edge:bg-brand',
        )}
      />
    </div>
  )
}

// ---------------------------------------------------------------------------
// The toolbar's control: the presets, Tidy, the hidden tiles, and the reset.

export function TilesMenu({
  tiles,
  onZen,
  zenItems,
}: {
  tiles: TilesHandle
  /** Zen of the page, where it is not this handle's (the machine's views). */
  onZen?: () => void
  /** In Zen, what is one step away besides the tiles (the machine: Terminal, Desktop). */
  zenItems?: ReactNode
}) {
  const { layout, specs, commit, isDefault, menuButton, preset, setPreset, hasCustom, focus, setFocus, tidy } = tiles
  if (specs.length < 2) return null
  const hidden = layout.hidden.filter((id) => specs.some((s) => s.id === id))
  const zen = preset === 'zen'
  const choose = (value: string) => {
    if (value === 'zen' && onZen) onZen()
    else setPreset(value as Preset)
  }
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        {/* In a bar (`@container/bar`) under 32rem it is its icon: the words stay for a screen reader. */}
        <Button
          ref={menuButton}
          variant="outline"
          className="@max-lg/bar:w-10! @max-lg/bar:px-0"
          data-slot="tiles-menu"
        >
          <LayoutGrid aria-hidden />
          <span className="@max-lg/bar:sr-only">Layout</span>
          <span className="sr-only">: {labelOf(preset)}</span>
          {!zen && hidden.length > 0 && (
            <span className="text-xs text-muted-foreground @max-lg/bar:sr-only">{hidden.length} hidden</span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-60">
        <DropdownMenuLabel className="text-xs text-muted-foreground">Layout</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={preset} onValueChange={choose}>
          {PRESETS.map((p) => (
            <DropdownMenuRadioItem
              key={p.id}
              value={p.id}
              disabled={p.id === 'custom' && !hasCustom}
              onSelect={(e) => {
                // Zen from the menu: the menu closes, the focus stays on the page.
                if (p.id !== 'zen') e.preventDefault()
              }}
            >
              <span className="flex flex-col">
                <span>{p.label}</span>
                <span className="text-xs text-muted-foreground">
                  {p.id === 'custom' && !hasCustom ? 'Move a tile to make one' : p.hint}
                </span>
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        {zen ? (
          <>
            <DropdownMenuLabel className="text-xs text-muted-foreground">Show</DropdownMenuLabel>
            {zenItems}
            {!zenItems &&
              specs.map((s) => (
                <DropdownMenuItem key={s.id} disabled={s.id === focus} onSelect={() => setFocus(s.id)}>
                  {s.title}
                </DropdownMenuItem>
              ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => setPreset(tiles.zenFrom)}>
              <LogOut aria-hidden />
              Leave Zen
              <DropdownMenuShortcut>Esc</DropdownMenuShortcut>
            </DropdownMenuItem>
          </>
        ) : (
          <>
            <DropdownMenuItem disabled={preset === 'tabbed'} onSelect={() => tidy()}>
              <Sparkles aria-hidden />
              Tidy up
            </DropdownMenuItem>
            {hidden.length > 0 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-xs text-muted-foreground">Hidden tiles</DropdownMenuLabel>
                {hidden.map((id) => (
                  <DropdownMenuItem
                    key={id}
                    onSelect={() =>
                      commit(showTile(layout, id, specs), `${titleOf(specs, id)} is on the page again.`)
                    }
                  >
                    <Plus aria-hidden />
                    {titleOf(specs, id)}
                  </DropdownMenuItem>
                ))}
              </>
            )}
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={isDefault}
          onSelect={() => commit(null, 'The layout is back to its default.')}
        >
          <RotateCcw aria-hidden />
          Reset layout
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

