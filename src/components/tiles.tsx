// The blocks of a page are tiles: a bento of cards that always fills the
// frame's width, as a tiling window manager fills a screen, and that the user
// arranges. The structure is the same on every page:
//
//   the frame holds bands, one under the other;
//   a band holds columns side by side on the 12-column grid;
//   a column holds tiles in a stack.
//
// A tile is `fit` (as tall as its content) or `fill` (it takes the height that
// is left and scrolls inside). A band that holds an open `fill` tile shares
// the height that is left in the window, so such a page does not scroll as a
// whole.
//
//   const TILES = [
//     { id: 'machines', title: 'Machines', size: 'fill', span: 8 },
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
// The server renders plain grid markup in the stored arrangement (the
// tables are in the HTML); the browser makes it move:
//   - Move: drag a tile by its head. Over the middle of a column it goes
//     before or after the tiles there; over the left or the right third of a
//     column it makes a new column at that side; above, between or under the
//     bands it makes a new band. A green line (or, for a new column, the
//     outline of its place) shows where it lands before the drop.
//   - Size: drag the gutter between two columns (it snaps to the grid, at
//     least 3 columns each), or the lower edge of a band with a `fill` tile.
//   - Fold, Hide (the tile's "…" menu), "Add a tile" and "Reset the layout"
//     (`TilesMenu` in the toolbar).
//   - Keyboard: the title is focusable; Space picks the tile up, the arrows
//     move it, Space drops it, Escape cancels. The arrows move a focused
//     gutter or band edge. A screen reader hears each step.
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
  Plus,
  RotateCcw,
} from 'lucide-react'
import {
  Children,
  isValidElement,
  useCallback,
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
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '#/components/ui/tooltip'
import {
  COLS,
  MAX_BAND,
  MIN_BAND,
  MIN_SPAN,
  canAddColumn,
  encodeLayout,
  hideTile,
  isDefaultLayout,
  locate,
  moveTile,
  readingOrder,
  resizeGutter,
  setBandHeight,
  showTile,
  stepTile,
  storeLayout,
  toggleFold,
  usePageLayout,
} from '#/lib/layouts'
import { cn } from '#/lib/utils'
import type { DragEndEvent, DragStartEvent } from '@dnd-kit/core'
import type { CSSProperties, KeyboardEvent, PointerEvent, ReactNode, RefObject } from 'react'
import type { DropTarget, Layout, TileSpec } from '#/lib/layouts'

export type { TileSpec } from '#/lib/layouts'

/** The gap of the grid, in px (`gap-6`). */
const GAP = 24
/** The motion of tiles that make room. */
const MOTION_MS = 150

// ---------------------------------------------------------------------------
// The state of a page's tiles, shared by `Tiles` and `TilesMenu`.

export interface TilesHandle {
  page: string
  specs: ReadonlyArray<TileSpec>
  layout: Layout
  isDefault: boolean
  /** Stores a new arrangement (null: the default) and says `message` to a screen reader. */
  commit: (next: Layout | null, message?: string) => void
  announce: (message: string) => void
  announcement: string
  root: RefObject<HTMLDivElement | null>
  /** The places of the tiles before the last change, for the motion. */
  before: RefObject<Map<string, DOMRect> | null>
  /** The toolbar's layout button: focus goes there after a tile is hidden. */
  menuButton: RefObject<HTMLButtonElement | null>
}

function rectsOf(root: HTMLElement | null) {
  const map = new Map<string, DOMRect>()
  root
    ?.querySelectorAll<HTMLElement>('[data-tile]')
    .forEach((el) => map.set(el.dataset.tile!, el.getBoundingClientRect()))
  return map
}

/** The arrangement of a page's tiles and the means to change it. `specs`: a constant of the module, or memoized. */
export function useTiles(page: string, specs: ReadonlyArray<TileSpec>): TilesHandle {
  const layout = usePageLayout(page, specs)
  const root = useRef<HTMLDivElement>(null)
  const before = useRef<Map<string, DOMRect> | null>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const [announcement, announce] = useState('')
  const commit = useCallback(
    (next: Layout | null, message?: string) => {
      before.current = rectsOf(root.current)
      storeLayout(page, next, specs)
      if (message) announce(message)
    },
    [page, specs],
  )
  return {
    page,
    specs,
    layout,
    isDefault: isDefaultLayout(layout, specs),
    commit,
    announce,
    announcement,
    root,
    before,
    menuButton,
  }
}

const titleOf = (specs: ReadonlyArray<TileSpec>, id: string) =>
  specs.find((s) => s.id === id)?.title ?? id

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

interface Geometry {
  root: DOMRect
  bands: Array<{
    rect: DOMRect
    /** The foot of the band's lowest tile. */
    bottom: number
    columns: Array<{ rect: DOMRect; tiles: Array<{ id: string; rect: DOMRect }> }>
  }>
}

function measure(root: HTMLElement): Geometry {
  const bands = [...root.querySelectorAll<HTMLElement>(':scope > [data-band]')].map((band) => {
    const rect = band.getBoundingClientRect()
    const columns = [...band.querySelectorAll<HTMLElement>(':scope > [data-column]')].map(
      (column) => ({
        rect: column.getBoundingClientRect(),
        tiles: [...column.querySelectorAll<HTMLElement>(':scope > [data-tile]')].map((t) => ({
          id: t.dataset.tile!,
          rect: t.getBoundingClientRect(),
        })),
      }),
    )
    const bottom = Math.max(rect.top, ...columns.flatMap((c) => c.tiles.map((t) => t.rect.bottom)))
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

/** The part of a column, at its left and at its right, that makes a new column at that side. */
const SIDE = 1 / 3

/**
 * The target under the pointer; null where a drop changes nothing.
 * - Above the first band, under the last one, or in the gap between two: a new band.
 * - Over the left or the right third of a column: a new column at that side
 *   (while the band has room for one).
 * - Over the middle of a column: before or after its tiles, by their middles.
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
    const rect = band.columns[c].rect
    const rel = (x - rect.left) / rect.width
    if (canAddColumn(m.layout, b, m.id)) {
      if (rel < SIDE) return { kind: 'column', band: b, at: c }
      if (rel > 1 - SIDE) return { kind: 'column', band: b, at: c + 1 }
    }
    const tiles = band.columns[c].tiles.filter((t) => t.id !== m.id)
    const index = tiles.filter((t) => (t.rect.top + t.rect.bottom) / 2 < y).length
    return { kind: 'slot', band: b, column: c, index }
  }
  const target = find()
  return inPlace(m, target) ? null : target
}

/**
 * The next target from the arrow keys; it starts at the tile's own place.
 * Up and Down go through the places of a column and the new bands between
 * the bands; Left and Right through the columns and the new columns between
 * them.
 */
function stepTarget(m: Move, t: DropTarget, key: string): DropTarget {
  const { layout, id } = m
  const bands = layout.bands
  const len = (b: number, c: number) =>
    bands[b].columns[c].tiles.filter((x) => x.id !== id).length
  const slot = (b: number, c: number, index: number): DropTarget => ({
    kind: 'slot',
    band: b,
    column: c,
    index: Math.min(index, len(b, c)),
  })
  if (t.kind === 'slot') {
    const { band: b, column: c, index: i } = t
    const columns = bands[b].columns.length
    const room = canAddColumn(layout, b, id)
    if (key === 'ArrowUp') return i > 0 ? slot(b, c, i - 1) : { kind: 'band', index: b }
    if (key === 'ArrowDown')
      return i < len(b, c) ? slot(b, c, i + 1) : { kind: 'band', index: b + 1 }
    if (key === 'ArrowLeft')
      return room ? { kind: 'column', band: b, at: c } : c > 0 ? slot(b, c - 1, i) : t
    if (key === 'ArrowRight')
      return room ? { kind: 'column', band: b, at: c + 1 } : c < columns - 1 ? slot(b, c + 1, i) : t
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
  if (key === 'ArrowUp' && k > 0) return slot(k - 1, 0, len(k - 1, 0))
  if (key === 'ArrowDown' && k < bands.length) return slot(k, 0, 0)
  return t
}

/** The target in words, for a screen reader: "above Limits, in column 2 of row 1". */
function describe(m: Move, t: DropTarget) {
  const { layout, specs, id } = m
  const rows = layout.bands.length
  if (t.kind === 'band')
    return t.index === 0
      ? 'a new row at the top'
      : t.index >= rows
        ? 'a new row at the bottom'
        : `a new row between row ${t.index} and row ${t.index + 1}`
  const columns = layout.bands[t.band].columns
  const name = (c: number) => {
    const tiles = columns[c].tiles.filter((x) => x.id !== id)
    return tiles.map((x) => titleOf(specs, x.id)).join(' and ')
  }
  if (t.kind === 'column') {
    const left = t.at > 0 ? name(t.at - 1) : ''
    const right = t.at < columns.length ? name(t.at) : ''
    const where =
      left && right ? `between ${left} and ${right}` : right ? `left of ${right}` : `right of ${left}`
    return `a new column ${where}, in row ${t.band + 1}`
  }
  const tiles = columns[t.column].tiles.filter((x) => x.id !== id)
  const where =
    t.index < tiles.length
      ? `above ${titleOf(specs, tiles[t.index].id)}`
      : tiles.length
        ? `below ${titleOf(specs, tiles[tiles.length - 1].id)}`
        : 'alone'
  return `${where}, in column ${t.column + 1} of row ${t.band + 1}`
}

/**
 * What shows where the tile lands, in px from the top left of the tiles: a
 * green line between tiles or bands, or, for a new column, the outline of
 * the place it takes, with the widths it will have.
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
  const tiles = column.tiles.filter((x) => x.id !== m.id)
  const y =
    tiles.length === 0
      ? column.rect.top - 6
      : t.index === 0
        ? tiles[0].rect.top - 6
        : t.index >= tiles.length
          ? tiles[tiles.length - 1].rect.bottom + 6
          : (tiles[t.index - 1].rect.bottom + tiles[t.index].rect.top) / 2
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

export function Tiles({ tiles, children }: { tiles: TilesHandle; children: ReactNode }) {
  const { specs, layout, root, before, commit, announce } = tiles
  const instructions = useId()
  const narrow = useNarrow(root)

  // The tiles' content, by id.
  const content = useMemo(() => {
    type Own = { id: string; action?: ReactNode; tools?: ReactNode; children: ReactNode }
    const map = new Map<string, Own>()
    Children.forEach(children, (child) => {
      if (isValidElement<Own>(child)) map.set(child.props.id, child.props)
    })
    return map
  }, [children])

  // A size the user is dragging, before it is stored.
  const [draft, setDraft] = useState<Layout | null>(null)
  const shown = draft ?? layout
  const lone = specs.length === 1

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
  }, [encoded, before, root])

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

  // The drop lands where the mark showed.
  const drop = (id: string) => {
    const m = moveOf(id)
    const t = target.current
    const title = titleOf(specs, id)
    if (t && !inPlace(m, t)) commit(moved(m, t), `${title} dropped: ${describe(m, t)}.`)
    else announce(`${title} is back in its place.`)
    // A tile that changed columns is a new element: the keyboard stays on its head.
    if (moving?.by === 'keyboard')
      requestAnimationFrame(() =>
        root.current
          ?.querySelector<HTMLElement>(`[data-tile="${id}"] > header [role="button"]`)
          ?.focus(),
      )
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
    if (narrow || lone) return
    const title = titleOf(specs, id)
    const at = locate(layout, id)
    if (!at) return
    if (moving?.by !== 'keyboard' || moving.id !== id) {
      if (e.key !== ' ' && e.key !== 'Enter') return
      e.preventDefault()
      setMoving({ id, by: 'keyboard' })
      const home: DropTarget = { kind: 'slot', band: at.band, column: at.column, index: at.index }
      showTarget(moveOf(id), home)
      announce(
        `Picked up ${title}. Use the arrow keys to move it, Space to drop it, Escape to cancel.`,
      )
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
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

  const fill = shown.bands.some((band) => stretches(band, specs))
  // The page says which tiles may grow: its bands of `fit` tiles end on one line.
  const evens = specs.some((s) => s.grow !== undefined)

  return (
    <DndContext
      sensors={sensors}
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
      <div
        ref={root}
        data-slot="tiles"
        data-fill={fill || undefined}
        className={cn(
          'relative mt-6 flex flex-col gap-6 [[data-slot=toolbar]+&]:mt-3',
          fill
            ? 'md:min-h-0 md:flex-1 @max-3xl/page:flex-none @max-3xl/page:pb-8'
            : 'flex-none',
        )}
      >
        {shown.bands.map((band, b) => {
          const stretch = fill && stretches(band, specs)
          const style = band.height === null ? undefined : ({ '--band-h': `${band.height}px` } as CSSProperties)
          // Even ends: on a page whose tiles say which may grow, the columns of a band of
          // `fit` tiles end on one line. In each column its growing tiles take the room
          // that is left, or its last open tile when it has none.
          const even = evens && !stretch && band.height === null && band.columns.length > 1
          const growing = (tiles: Array<{ id: string; folded: boolean }>) => {
            const open = tiles.filter((t) => !t.folded)
            const marked = open.filter((t) => specs.find((s) => s.id === t.id)?.grow)
            return new Set((marked.length ? marked : open.slice(-1)).map((t) => t.id))
          }
          return (
            <div
              key={b}
              data-band={b}
              style={style}
              className={cn(
                'relative grid flex-none grid-cols-12 items-start gap-6',
                even && '@3xl/page:items-stretch',
                (stretch || band.height !== null) &&
                  '@3xl/page:min-h-0 @3xl/page:grid-rows-[minmax(0,1fr)]',
                band.height !== null
                  ? '@3xl/page:h-(--band-h)'
                  : stretch && '@3xl/page:min-h-64 @3xl/page:flex-[1_1_0]',
              )}
            >
              {band.columns.map((column, c) => {
                  const grows = even ? growing(column.tiles) : null
                  return (
                  <div
                    key={c}
                    data-column={c}
                    style={{ '--col': `span ${column.span} / span ${column.span}` } as CSSProperties}
                    className="col-span-12 flex min-h-0 min-w-0 flex-col gap-6 @3xl/page:col-(--col) @3xl/page:max-h-full"
                  >
                    {column.tiles.map((place) => {
                      const spec = specs.find((s) => s.id === place.id)!
                      const own = content.get(place.id)
                      if (!own) return null
                      return (
                        <TileView
                          key={place.id}
                          spec={spec}
                          folded={place.folded}
                          grow={!!grows?.has(place.id)}
                          action={own.action}
                          tools={own.tools}
                          lone={lone}
                          narrow={narrow}
                          lifted={moving?.id === place.id}
                          instructions={instructions}
                          tiles={tiles}
                          onHandleKey={(e) => onHandleKey(place.id, e)}
                          onBlurHandle={() => {
                            if (moving?.by === 'keyboard' && moving.id === place.id) {
                              announce(`${spec.title}: the move is canceled.`)
                              endMove()
                            }
                          }}
                        >
                          {own.children}
                        </TileView>
                      )
                    })}
                  </div>
                  )
              })}
              {!lone &&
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
              {!lone && stretches(band, specs) && (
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
                  mark.box ? 'top-3 -translate-x-1/2' : 'top-1/2 -translate-1/2',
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

/** Whether a band holds an open `fill` tile: it then shares the height that is left. */
function stretches(band: Layout['bands'][number], specs: ReadonlyArray<TileSpec>) {
  return band.columns.some((c) =>
    c.tiles.some((t) => !t.folded && specs.find((s) => s.id === t.id)?.size === 'fill'),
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
// One tile: the kit's card, with a head that moves it.

function TileView({
  spec,
  folded,
  grow = false,
  action,
  tools,
  lone,
  narrow,
  lifted,
  instructions,
  tiles,
  onHandleKey,
  onBlurHandle,
  children,
}: {
  spec: TileSpec
  folded: boolean
  /** It takes the room left in its column (an even band, from 48rem of frame). */
  grow?: boolean
  action?: ReactNode
  tools?: ReactNode
  lone: boolean
  narrow: boolean
  lifted: boolean
  instructions: string
  tiles: TilesHandle
  onHandleKey: (e: KeyboardEvent) => void
  onBlurHandle: () => void
  children: ReactNode
}) {
  const { setNodeRef, listeners } = useDraggable({ id: spec.id, disabled: lone || narrow })
  const fill = spec.size === 'fill' && !folded
  return (
    <section
      data-slot="panel"
      data-tile={spec.id}
      aria-label={lone ? undefined : spec.title}
      className={cn(
        CARD,
        'flex flex-col transition-[opacity,box-shadow] duration-150',
        fill ? 'min-h-0' : 'flex-none',
        grow && '@3xl/page:flex-auto',
        lifted && 'opacity-40',
      )}
    >
      {!lone && (
        <header
          ref={setNodeRef}
          onPointerDown={(e: PointerEvent) => {
            // A button in the head is a button, not the start of a move.
            if ((e.target as Element).closest('button, a, input, [role="menuitem"]')) return
            listeners?.onPointerDown?.(e)
          }}
          className={cn(
            CARD_HEAD,
            'group/head relative @3xl/page:cursor-grab',
            folded && 'border-b-0',
          )}
        >
          <GripVertical
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-0.5 hidden size-3.5 -translate-y-1/2 text-subtle-foreground opacity-0 transition-opacity group-hover/head:opacity-100 @3xl/page:block"
          />
          <h2 className="min-w-0 truncate font-medium">
            <span
              role="button"
              tabIndex={0}
              aria-roledescription="movable tile"
              aria-describedby={narrow ? undefined : instructions}
              aria-pressed={lifted || undefined}
              onKeyDown={onHandleKey}
              onBlur={onBlurHandle}
              className="rounded-sm"
            >
              {spec.title}
            </span>
          </h2>
          <div className="flex flex-none items-center gap-2 text-muted-foreground">
            {action && (
              <div
                className={cn(
                  'flex min-w-0 items-center gap-2 transition-opacity',
                  // Beside tools the value stays; alone, the controls take its place while pointed at.
                  !tools &&
                    '[@media(hover:hover)]:group-focus-within/head:opacity-0 [@media(hover:hover)]:group-hover/head:opacity-0',
                  folded && '[@media(hover:hover)]:opacity-0',
                )}
              >
                {action}
              </div>
            )}
            {tools && !folded && <div className="flex items-center gap-1">{tools}</div>}
            <TileControls
              spec={spec}
              folded={folded}
              narrow={narrow}
              tiles={tiles}
              hasAction={Boolean(action) && !tools}
              shown={Boolean(tools)}
            />
          </div>
        </header>
      )}
      {/* `@container/tile`: the content follows the tile's width, not the window's. */}
      <div
        hidden={folded}
        className="@container/tile flex min-h-0 flex-auto flex-col [&>[data-slot=table-container]]:min-h-0 [&>[data-slot=table-container]]:flex-auto"
      >
        {children}
      </div>
    </section>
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
  tiles,
  hasAction,
  shown = false,
}: {
  spec: TileSpec
  folded: boolean
  narrow: boolean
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
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-expanded={!folded}
            aria-label={foldLabel}
            className="text-muted-foreground hover:text-foreground"
            onClick={() =>
              commit(toggleFold(layout, spec.id), `${spec.title} ${folded ? 'unfolded' : 'folded'}.`)
            }
          >
            {folded ? <ChevronRight aria-hidden /> : <ChevronDown aria-hidden />}
          </Button>
        </TooltipTrigger>
        <TooltipContent>{foldLabel}</TooltipContent>
      </Tooltip>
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
// Sizes: the gutter between two columns, and the lower edge of a band.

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
      const tilesIn = [...col.querySelectorAll<HTMLElement>(':scope > [data-tile]')]
      const fitHeight = tilesIn.reduce((s, t, i) => {
        const fills = specs.find((x) => x.id === t.dataset.tile)?.size === 'fill'
        return s + (fills ? 160 : t.getBoundingClientRect().height) + (i ? GAP : 0)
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
// The toolbar's control: the hidden tiles, and the default arrangement.

export function TilesMenu({ tiles }: { tiles: TilesHandle }) {
  const { layout, specs, commit, isDefault, menuButton } = tiles
  if (specs.length < 2) return null
  const hidden = layout.hidden.filter((id) => specs.some((s) => s.id === id))
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        {/* On a phone the toolbar's controls stand one under the other, each the full width. */}
        <Button ref={menuButton} variant="outline" className="max-sm:w-full">
          <LayoutGrid aria-hidden />
          Layout
          {hidden.length > 0 && (
            <span className="text-xs text-muted-foreground tabular-nums">
              {hidden.length} hidden
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52">
        <DropdownMenuLabel className="text-xs text-muted-foreground">Add a tile</DropdownMenuLabel>
        {hidden.length === 0 ? (
          <DropdownMenuItem disabled>Every tile is on the page</DropdownMenuItem>
        ) : (
          hidden.map((id) => (
            <DropdownMenuItem
              key={id}
              onSelect={() =>
                commit(showTile(layout, id, specs), `${titleOf(specs, id)} is on the page again.`)
              }
            >
              <Plus aria-hidden />
              {titleOf(specs, id)}
            </DropdownMenuItem>
          ))
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={isDefault}
          onSelect={() => commit(null, 'The layout is back to its default.')}
        >
          <RotateCcw aria-hidden />
          Reset the layout
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
