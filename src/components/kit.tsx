// The few parts every page is made of. A page uses these and nothing of its
// own for the same job, so that every page looks and behaves the same.
//
// One frame for every top-level page (Machines, Snapshots, Usage, API keys,
// Secrets, Members):
//
//   <Page>                                   80rem of content, centred; no cap with data-width="full"
//     <PageHeader title="API keys">          row 1: the title at the left edge,
//       <Button>New key</Button>             the page's one main action at the right edge
//     </PageHeader>
//     <Toolbar> <FilterInput /> … </Toolbar> row 2: the filter first, then the view controls
//     <Tiles>, <Steps>, <Sections> or <Blocks>  the content, by what the user does (below)
//   </Page>
//
// What the user does on a page decides its part:
//   1. Watches numbers and things that change: `Tiles`, with the Layout menu
//      (Machines, a machine's Overview, Usage, CI). Only these.
//   2. Does a task with an order: `Steps` (`#/components/steps`): New machine,
//      the first setup of CI.
//   3. Changes settings: `Sections` of `SettingsCard`s (`#/components/sections`):
//      Settings, Billing, Profile, Preferences, a machine's Settings. A
//      destructive card is the last one.
//   4. Reads a list: one table over the full width (`<Blocks fill>`).
//   5. Reads one thing (a webhook, a ticket, a job): `<Block span={8}>` for it,
//      `Card`s of facts and actions in `<Block span={4}>`.
//
// A card or a table asks its container for room, never the window: `Page` is
// `@container/page`, `Block` and the content of `Sections` `@container/block`,
// `Tile` `@container/tile`. The rows of settings are their own container
// (`@container/rows`), so they fit in a dialog and in a step too.
//
// A table fills its block: `TABLE.fixed` and a `share()` on each head cell, so
// that the spare width is shared between the columns. Row actions are
// `RowActions`: one direct icon action, then the "…" menu; what a narrow table
// hides is on the row's second line (`TABLE.under`). A filter by state is
// `FilterToggle`. Empty, no match, error and loading are `Empty`, `NoMatch`,
// `ErrorNote` and `Loading`, all one height.
//
// Each row of a settings card is a `SettingRow`, also a row that only shows a
// value; its field or menu is as wide as `CONTROL`, its toggle has `SEGMENTS`.
//
// The base type is 14px on a 22px line (compact: 13px on 20px); labels are 12px
// (`text-xs`).
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Ellipsis,
  LoaderCircle,
  Search,
} from 'lucide-react'
import { Fragment, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { OpenSection } from '#/components/sections'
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
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { Input } from '#/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { Skeleton } from '#/components/ui/skeleton'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#/components/ui/tooltip'
import { errorMessage } from '#/instabox/client'
import { fullTime, specLabel, stateLabel, timeAgo } from '#/lib/format'
import { lifecycleOf } from '#/lib/health'
import { usePref } from '#/lib/prefs'
import { cn } from '#/lib/utils'
import type { ComponentProps, MouseEvent, ReactNode, Ref } from 'react'
import type { Machine, MachineSpec } from '#/instabox/client'
import type { Finding, Lifecycle } from '#/lib/health'

/** The type of the workspace title and of every dialog title: 18px, 400. */
export const TITLE = 'text-lg/6 font-normal tracking-[-0.02em]'

/**
 * The frame of every top-level page: 80rem of content, centred in the area
 * beside the sidebar, so that the left and the right edge are the same on
 * every page. With `data-width="full"` on <html> it has no maximum.
 *
 * A list page (`<Blocks fill>`) is as tall as the window from md up: the
 * title and the toolbar stay in place, and a long list scrolls inside its
 * panel (R7). On a phone, where the blocks stack, and on the other page types
 * the page scrolls instead.
 */
export function Page({ children }: { children: ReactNode }) {
  return (
    <div
      data-slot="page"
      className="@container/page mx-auto w-full max-w-[84rem] px-4 py-6 md:flex md:flex-col md:px-8 md:py-8 md:has-[>[data-fill]]:h-full in-data-[width=full]:max-w-none"
    >
      {children}
    </div>
  )
}

/** Row 1 of a page: the title at the left edge; the page's one main action at the right edge. */
export function PageHeader({
  title,
  children,
}: {
  title: string
  /** The page's one main action ("New key"). Nothing else goes here. */
  children?: ReactNode
}) {
  return (
    <header
      data-slot="page-header"
      className="flex min-h-(--control-h) flex-none flex-wrap items-center justify-between gap-x-4 gap-y-2 max-md:min-h-10"
    >
      <h1 className="text-2xl/8 font-normal tracking-[-0.035em]">{title}</h1>
      {children && <div className="flex items-center gap-2">{children}</div>}
    </header>
  )
}

/** Row 2 of a page: the filter first, then the view controls. 24px under the header, 12px over the blocks. */
export function Toolbar({ children }: { children: ReactNode }) {
  return (
    <div
      data-slot="toolbar"
      className="mt-6 flex min-h-(--control-h) flex-none flex-wrap items-center gap-2"
    >
      {children}
    </div>
  )
}

/** Whether a key press is typing in a field, where `/` is a character and not a shortcut. */
function typing(target: EventTarget | null) {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  )
}

/**
 * The filter field of a list: the same icon and inset on every page. Up to
 * 16rem wide in a toolbar, over the full width in a narrow page and in every
 * other place. `/` focuses it.
 */
export function FilterInput({
  className,
  ref,
  ...props
}: Omit<ComponentProps<typeof Input>, 'type' | 'placeholder'>) {
  const own = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return
      if (typing(document.activeElement) || !own.current) return
      e.preventDefault()
      own.current.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const setRef = (el: HTMLInputElement | null) => {
    own.current = el
    if (typeof ref === 'function') ref(el)
    else if (ref) (ref as { current: HTMLInputElement | null }).current = el
  }
  return (
    <div
      className={cn(
        'relative w-full @md/page:in-data-[slot=toolbar]:w-auto @md/page:in-data-[slot=toolbar]:max-w-64 @md/page:in-data-[slot=toolbar]:flex-[1_1_10rem]',
        className,
      )}
    >
      <Search
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        placeholder="Filter"
        autoComplete="off"
        spellCheck={false}
        aria-keyshortcuts="/"
        {...props}
        ref={setRef as Ref<HTMLInputElement>}
        className="pl-9"
      />
    </div>
  )
}

/**
 * The "Group" control of a toolbar, after the filter: the rows of the table
 * in groups. In a narrow page it shares its row with "Layout". `none` first,
 * then the fixed groupings, then label keys after a line (`groupOptions` in
 * `#/lib/fleet` makes the list for machines).
 */
export function GroupSelect({
  options,
  value,
  onChange,
  fixed = 3,
}: {
  options: Array<{ value: string; label: string; short: string }>
  value: string
  onChange: (value: string) => void
  /** How many options come before the line. */
  fixed?: number
}) {
  const short = options.find((o) => o.value === value)?.short
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label="Group" className="min-w-0 flex-[1_1_8rem] @md/page:flex-none">
        <SelectValue>
          {value !== 'none' && short ? `Group: ${short}` : 'Group'}
        </SelectValue>
      </SelectTrigger>
      <SelectContent align="start">
        {options.map((o, i) => (
          <Fragment key={o.value}>
            {i === fixed && <SelectSeparator />}
            <SelectItem value={o.value}>{o.label}</SelectItem>
          </Fragment>
        ))}
      </SelectContent>
    </Select>
  )
}

/**
 * A filter of a toolbar with a few choices ("All, Running, Paused"), after the
 * filter field. In a narrow page it is one row over the full width, without
 * the counts.
 */
export function FilterToggle<V extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: Array<{ value: V; label: string; count?: number }>
  value: V
  onChange: (value: V) => void
}) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      aria-label={label}
      className="w-full @xl/page:w-auto [&>*]:flex-auto [&>*]:px-2 @xl/page:[&>*]:flex-none @xl/page:[&>*]:px-3"
      value={value}
      // A click on the chosen item would clear it; one stays chosen.
      onValueChange={(v) => v && onChange(v as V)}
    >
      {options.map((o) => (
        <ToggleGroupItem key={o.value} value={o.value}>
          {o.label}
          {o.count !== undefined && (
            <span className="hidden text-xs font-normal text-subtle-foreground tabular-nums @xl/page:inline">
              {o.count.toLocaleString('en')}
            </span>
          )}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}

/** The right end of a toolbar: a control that belongs at the toolbar's end ("Clear selection"). */
export function ToolbarEnd({ children }: { children: ReactNode }) {
  return <div className="ml-auto flex items-center gap-2">{children}</div>
}

/**
 * The grid of a page's content: 12 columns, one 24px gap, under the toolbar
 * (12px) or under the header (24px). The last block in a row ends at the
 * frame's right edge. Where the frame is narrower than 48rem, every block
 * spans 12.
 *
 * `fill`, for a list page (type 4): the blocks share one row that ends
 * at the window's foot, and each block's panel scrolls inside itself, the
 * head row of its table in view. Without it (type 5) the blocks flow
 * in rows and the page scrolls.
 */
export function Blocks({
  fill = false,
  children,
}: {
  fill?: boolean
  children: ReactNode
}) {
  return (
    <div
      data-slot="blocks"
      data-fill={fill || undefined}
      className={cn(
        'mt-6 grid grid-cols-12 items-start gap-6 [[data-slot=toolbar]+&]:mt-3',
        fill
          ? 'md:min-h-0 md:flex-1 @3xl/page:grid-rows-[minmax(0,1fr)] @max-3xl/page:flex-none @max-3xl/page:pb-8'
          : 'flex-none',
      )}
    >
      {children}
    </div>
  )
}

const SPAN = {
  12: 'col-span-12',
  8: 'col-span-12 @3xl/page:col-span-8',
  4: 'col-span-12 @3xl/page:col-span-4',
} as const

// A panel in a block shrinks to the block's height, and its table scrolls
// under the head row, which stays in view.
const BLOCK_PANEL =
  '*:data-[slot=panel]:mt-0 *:data-[slot=panel]:flex *:data-[slot=panel]:min-h-0 *:data-[slot=panel]:flex-col ' +
  '[&>[data-slot=panel]>[data-slot=table-container]]:min-h-0 [&>[data-slot=panel]>[data-slot=table-container]]:flex-auto'

/**
 * One block of `Blocks`: 12 columns, or 8 beside a related block of 4. The
 * panels in a block stack with the grid's gap.
 */
export function Block({
  span = 12,
  className,
  children,
}: {
  span?: keyof typeof SPAN
  className?: string
  children: ReactNode
}) {
  return (
    <div
      data-slot="block"
      className={cn(
        '@container/block flex min-w-0 flex-col gap-6 @3xl/page:max-h-full',
        BLOCK_PANEL,
        SPAN[span],
        className,
      )}
    >
      {children}
    </div>
  )
}

/** The surface of every card, panel and tile: one corner, one ring and shadow. */
export const CARD = 'overflow-hidden rounded-lg bg-card shadow-card'

/** The head row of a card or a tile: the title at the left, a value or a control at the right. */
export const CARD_HEAD =
  'flex h-(--row-h) flex-none items-center justify-between gap-3 border-b border-border px-(--pad)'

/** The one container of a page's content: a table, a list of fields, a message. */
export function Panel({
  className,
  children,
}: {
  className?: string
  children: ReactNode
}) {
  return (
    <div
      data-slot="panel"
      className={cn('mt-3', CARD, className)}
    >
      {children}
    </div>
  )
}

/**
 * A panel with its title inside, at the left of a 44px head row, and an
 * optional control or short value at the right. Its top is at the same place
 * as a `Panel` beside it.
 */
export function Card({
  title,
  action,
  className,
  children,
}: {
  title: string
  action?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <section data-slot="panel" className={cn(CARD, className)}>
      <header className={CARD_HEAD}>
        <h2 className="truncate font-medium">{title}</h2>
        {action && (
          <div className="flex flex-none items-center gap-2 text-muted-foreground">
            {action}
          </div>
        )}
      </header>
      {children}
    </section>
  )
}

/** Classes for the shadcn table parts, the same in every table. One line for each row. */
export const TABLE = {
  /**
   * A table that fills its block: each head cell has a `share()`, so the
   * spare width becomes even gutters between the columns.
   */
  fixed: 'table-fixed',
  headRow: 'border-b-0 hover:bg-transparent',
  /** The head height (36px). It stays in view while the rows scroll under it; its line is drawn inside it, so it moves with it. */
  head: 'sticky top-0 z-10 h-(--head-h) bg-card px-3 text-xs font-medium text-muted-foreground shadow-[inset_0_-1px_0_var(--color-border)] first:pl-(--pad) last:pr-(--pad)',
  row: 'border-b border-line-subtle last:border-b-0 hover:bg-accent/60',
  /** The row height of the density: 44px, 36px compact. */
  cell: 'h-(--row-h) px-3 py-0 first:pl-(--pad) last:pr-(--pad)',
  /** A cell of a fixed table whose text ends in "…" when the column is narrow. */
  clip: 'truncate',
  /** The second line of a first cell: the facts of the columns that a narrow table hides. */
  under: 'flex flex-wrap gap-x-3 text-xs font-normal whitespace-normal text-muted-foreground',
  /** In a table that is not fixed: the first text column takes the spare width. */
  main: 'w-full max-w-0',
  /** A number column: right-aligned, the digits in columns. */
  num: 'text-right tabular-nums',
  /** The checkbox column. */
  check: 'w-11',
  /** The actions column: one width on every page, so that "…" is at the same place. */
  actions: 'w-24',
  /** A cell of the foot row (`TableFooter`): the count, and the totals of the number columns. It stays in view. */
  foot: 'sticky bottom-0 z-10 h-(--head-h) bg-card px-3 py-0 text-xs text-muted-foreground shadow-[inset_0_1px_0_var(--color-border)] first:pl-(--pad) last:pr-(--pad)',
  /** The row that heads a group; it holds a `GroupToggle`. */
  groupRow: 'border-b border-line-subtle bg-background/50 hover:bg-background/50',
  groupCell: 'h-(--head-h) px-3 py-0 first:pl-(--pad) last:pr-(--pad) text-xs',
} as const

/**
 * The share of a column in a `TABLE.fixed` table, as a style for its head
 * cell. The name column is 100; the others are set against it. The browser
 * scales the shares of the columns in view so that they fill the table, so a
 * column hidden at a narrow width gives its share to the others.
 */
export const share = (weight: number) => ({ width: `${weight}%` })

export type SortDir = 'asc' | 'desc'

/**
 * A head cell that sorts its table: a click sorts by its column, a second
 * click turns the order round. It shows the direction. A number column is
 * right-aligned and has its arrow before the label.
 */
export function SortHead<K extends string>({
  label,
  column,
  sort,
  dir,
  onSort,
  numeric = false,
  title,
  className,
  style,
}: {
  label: string
  column: K
  sort: K
  dir: SortDir
  onSort: (column: K) => void
  numeric?: boolean
  title?: string
  className?: string
  style?: ComponentProps<'th'>['style']
}) {
  const active = column === sort
  const Arrow = dir === 'asc' ? ArrowUp : ArrowDown
  const arrow = active && <Arrow aria-hidden className="size-3.5 flex-none" />
  return (
    <th
      data-slot="table-head"
      scope="col"
      style={style}
      className={cn(
        'text-left align-middle whitespace-nowrap',
        TABLE.head,
        numeric && TABLE.num,
        className,
      )}
      aria-sort={active ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}
    >
      <button
        type="button"
        title={title}
        onClick={() => onSort(column)}
        className={cn(
          '-mx-1 inline-flex h-7 max-w-full items-center gap-1 rounded-md px-1 hover:text-foreground',
          active && 'text-foreground',
        )}
      >
        {numeric && arrow}
        <span className="truncate">{label}</span>
        {!numeric && arrow}
      </button>
    </th>
  )
}

type SortValue = string | number | null | undefined

/**
 * The rows in the order the user chose by a click on a head cell. `by` gives
 * the value of each column (keep it outside the component, so it is stable).
 * A column of numbers or times starts with the largest; text starts at A.
 * `address`: the sort of a list whose address keeps it (`src/lib/list-search.ts`),
 * and the function that writes a new one there (absent: the first sort).
 */
export function useSort<T, K extends string>(
  rows: Array<T> | undefined,
  by: Record<K, (row: T) => SortValue>,
  initial: { key: NoInfer<K>; dir: SortDir },
  address?: {
    sort?: NoInfer<K>
    dir?: SortDir
    keep: (sort: { sort?: K; dir?: SortDir }) => void
  },
) {
  const [own, setOwn] = useState(initial)
  const key = address ? (address.sort ?? initial.key) : own.key
  const dir = address ? (address.dir ?? initial.dir) : own.dir
  const sorted = useMemo(() => {
    if (!rows) return rows
    const get = by[key]
    const sign = dir === 'asc' ? 1 : -1
    return [...rows].sort((a, b) => {
      const x = get(a)
      const y = get(b)
      // Rows without a value go last in both directions.
      if (x == null || y == null) return Number(x == null) - Number(y == null)
      return (
        sign *
        (typeof x === 'number' && typeof y === 'number'
          ? x - y
          : String(x).localeCompare(String(y), undefined, {
              numeric: true,
              sensitivity: 'base',
            }))
      )
    })
  }, [rows, by, key, dir])
  const onSort = (next: K) => {
    const first = (): SortDir =>
      typeof rows?.map(by[next]).find((v) => v != null) === 'number' ? 'desc' : 'asc'
    const nextDir = next !== key ? first() : dir === 'asc' ? 'desc' : 'asc'
    if (!address) setOwn({ key: next, dir: nextDir })
    else if (next === initial.key && nextDir === initial.dir)
      address.keep({ sort: undefined, dir: undefined })
    else address.keep({ sort: next, dir: nextDir })
  }
  return { sorted, sort: key, dir, onSort }
}

/** The count in a foot row: "12 keys", or "3 of 12 keys" while the filter hides some. */
export function countOf(shown: number, all: number, noun: string) {
  const plural = all === 1 ? noun : `${noun}s`
  return shown === all ? `${all} ${plural}` : `${shown} of ${all} ${plural}`
}

/** A time as a number to sort by; absent: no value. */
export const timeValue = (iso: string | null | undefined) =>
  iso ? Date.parse(iso) : undefined

// Icon buttons in a row are quiet until pointed at, on every page.
const ROW_ICON = 'text-muted-foreground hover:text-foreground'

/** The one direct icon action of a row, with its name as a tooltip. A link with `href`. */
export function RowButton({
  label,
  onClick,
  href,
  children,
}: {
  label: string
  onClick?: () => void
  /** An external page: it opens in a new tab. */
  href?: string
  children: ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {href ? (
          <Button variant="ghost" size="icon-sm" className={ROW_ICON} asChild>
            <a href={href} target="_blank" rel="noreferrer" aria-label={label}>
              {children}
            </a>
          </Button>
        ) : (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={label}
            className={ROW_ICON}
            onClick={onClick}
          >
            {children}
          </Button>
        )}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

/**
 * The actions of a row, in the actions column: at most one direct icon action
 * (the one used most, a `RowButton`), then the "…" menu with the rest. A
 * destructive item goes in the menu and opens a confirmation. An empty slot
 * keeps its place, so the buttons are at the same place in every row.
 */
export function RowActions({
  name,
  primary,
  children,
}: {
  /** The row's thing, for the menu's label: "More for <name>". */
  name: string
  primary?: ReactNode
  /** `DropdownMenuItem`s. */
  children?: ReactNode
}) {
  const hole = <span aria-hidden className="size-8 flex-none max-md:size-10" />
  return (
    <div className="flex items-center justify-end gap-1">
      {primary || hole}
      {children ? (
        // Not modal: an item that opens a dialog closes the menu first.
        <DropdownMenu modal={false}>
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`More for ${name}`}
                  className={ROW_ICON}
                >
                  <Ellipsis aria-hidden />
                </Button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent>More</TooltipContent>
          </Tooltip>
          <DropdownMenuContent align="end" className="min-w-44">
            {children}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        hole
      )}
    </div>
  )
}

/** The content of a group row: fold or unfold, the group's name, its count. */
export function GroupToggle({
  open,
  onToggle,
  label,
  count,
}: {
  open: boolean
  onToggle: () => void
  label: string
  count: number
}) {
  const action = `${open ? 'Fold' : 'Unfold'} ${label}`
  return (
    <span className="flex min-w-0 items-center gap-2 whitespace-nowrap">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-expanded={open}
            aria-label={action}
            className="-ml-1 text-muted-foreground hover:text-foreground"
            onClick={onToggle}
          >
            {open ? <ChevronDown aria-hidden /> : <ChevronRight aria-hidden />}
          </Button>
        </TooltipTrigger>
        <TooltipContent>{action}</TooltipContent>
      </Tooltip>
      <span className="truncate text-xs font-medium text-muted-foreground">
        {label}
      </span>
      <span className="text-xs text-subtle-foreground tabular-nums">{count}</span>
    </span>
  )
}

/** A machine's first problem as plain text, " +N" for the others; nothing when it has none. */
export function ProblemText({ findings }: { findings: Array<Finding> }) {
  if (findings.length === 0) return null
  const [first] = findings
  const more = findings.length - 1
  return (
    <span
      title={findings.map((f) => f.label).join(', ')}
      className="block truncate"
    >
      <span
        className={first.severity >= 2 ? 'text-foreground' : 'text-muted-foreground'}
      >
        {first.label}
      </span>
      {more > 0 && (
        <span className="text-subtle-foreground tabular-nums"> +{more}</span>
      )}
    </span>
  )
}

/**
 * The one form of a state inside a panel (empty, no match, error): 176px
 * high, the text centred, as tall as four rows and as `Loading`.
 */
const STATE = 'flex min-h-44 flex-col items-center justify-center px-6 py-8 text-center'

/** A message in place of content: nothing here, nothing matches. One short sentence, one action at most. */
export function Empty({
  title,
  children,
}: {
  title: string
  children?: ReactNode
}) {
  return (
    <div className={STATE}>
      <p className="font-medium">{title}</p>
      {children && (
        <div className="mt-1 max-w-sm text-balance text-muted-foreground">
          {children}
        </div>
      )}
    </div>
  )
}

/** The filters hide every row: say so, and give the way back. `what`: "key". */
export function NoMatch({ what, onClear }: { what: string; onClear: () => void }) {
  return (
    <Empty title={`No ${what} matches`}>
      <Button variant="outline" className="mt-3" onClick={onClear}>
        Clear filters
      </Button>
    </Empty>
  )
}

/** A request failed: what the API said, and a way to send it again. */
export function ErrorNote({
  error,
  onRetry,
}: {
  error: unknown
  onRetry?: () => void
}) {
  return (
    <div role="alert" className={STATE}>
      <p className="max-w-sm text-balance text-muted-foreground">
        {errorMessage(error)}
      </p>
      {onRetry && (
        <Button variant="outline" size="sm" className="mt-3" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  )
}

export function Spinner({ className = 'size-4' }: { className?: string }) {
  return <LoaderCircle aria-hidden className={cn('animate-spin', className)} />
}

// The widths of the bars in skeleton rows, so that they read as text of
// different lengths and stay the same between renders.
const BARS = ['w-2/5', 'w-1/3', 'w-1/2', 'w-1/4', 'w-2/5', 'w-1/3']

/** Grey rows in the size of table rows, while the rows load. */
export function SkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div aria-hidden className="divide-y divide-line-subtle">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex h-(--row-h) items-center gap-6 px-(--pad)">
          <Skeleton className={cn('h-3', BARS[i % BARS.length])} />
          <Skeleton className="ml-auto h-3 w-16" />
        </div>
      ))}
    </div>
  )
}

/** Grey label and value rows in the size of `Fields`, while they load. */
export function SkeletonFields({ rows = 3 }: { rows?: number }) {
  return (
    <div aria-hidden className="divide-y divide-line-subtle">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex min-h-(--row-h) items-center justify-between gap-6 px-(--pad) py-2">
          <Skeleton className={cn('h-3', BARS[(i + 2) % BARS.length])} />
          <Skeleton className="h-3 w-14" />
        </div>
      ))}
    </div>
  )
}

/** Content loads: grey rows in the content's place, as high as the other states. */
export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <div role="status" aria-label={label} className="min-h-44">
      <SkeletonRows rows={4} />
    </div>
  )
}

const DOT: Record<Lifecycle, string> = {
  running: 'bg-brand',
  paused: 'bg-subtle-foreground',
  // Hollow: the machine is off.
  stopped: 'border border-subtle-foreground',
  changing: 'animate-pulse bg-foreground',
  error: 'bg-urgent',
}

/** A machine's state: one dot and one word. `pending`: an action was just sent. `label={false}`: the dot alone, for a narrow list. */
export function StateDot({
  machine,
  pending = false,
  label = true,
  labelClass,
  className,
}: {
  machine: Machine
  pending?: boolean
  label?: boolean
  /** For a place that keeps only the dot when it is narrow: "@max-sm/head:sr-only". */
  labelClass?: string
  className?: string
}) {
  const lifecycle = pending ? 'changing' : lifecycleOf(machine)
  return (
    <span className={cn('inline-flex items-center gap-2 whitespace-nowrap', className)}>
      <span aria-hidden className={cn('size-2 flex-none rounded-full', DOT[lifecycle])} />
      <span className={label ? labelClass : 'sr-only'}>{stateLabel(machine.state)}</span>
    </span>
  )
}

/**
 * The state of a thing that is not a machine (a CI job, a webhook endpoint, a
 * delivery, a ticket): the same dots, chosen by the look of a machine state
 * that means the same ("running": it is live; "changing": under way;
 * "paused": done and well; "stopped": off; "error": failed), and its own word.
 */
export function StateText({
  look,
  label,
  className,
}: {
  look: Lifecycle
  label: string
  className?: string
}) {
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-2 whitespace-nowrap', className)}>
      <span aria-hidden className={cn('size-2 flex-none rounded-full', DOT[look])} />
      <span className="truncate">{label}</span>
    </span>
  )
}

/** "4 vCPU · 8 GB · 20 GB": vCPUs, memory, disk. */
export function Resources({
  spec,
  diskGiB,
}: {
  spec: Pick<MachineSpec, 'vcpus' | 'memMiB'>
  diskGiB?: number
}) {
  return (
    <span className="whitespace-nowrap tabular-nums">
      {specLabel(spec)}
      {diskGiB !== undefined && ` · ${diskGiB} GB`}
    </span>
  )
}

/** "3d ago" or "Dec 18, 2026, 2:03 PM", as the user chose (`prefs.time`); the other form is its title. */
export function Time({ iso }: { iso: string }) {
  const absolute = usePref('time') === 'absolute'
  return (
    <time
      dateTime={iso}
      title={absolute ? timeAgo(iso) : fullTime(iso)}
      className="whitespace-nowrap"
    >
      {absolute ? fullTime(iso) : timeAgo(iso)}
    </time>
  )
}

/** A small button that copies `text`; it shows a check for a moment. Inside the app shell (it needs the tooltip provider). */
export function CopyButton({
  text,
  label,
  size = 'icon-xs',
  className,
}: {
  text: string
  /** What it copies: "Copy the ID". */
  label: string
  /** `icon-sm` as the direct action of a table's row. */
  size?: 'icon-xs' | 'icon-sm'
  className?: string
}) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size={size}
          aria-label={label}
          className={cn('text-muted-foreground hover:text-foreground', className)}
          onClick={async () => {
            await navigator.clipboard.writeText(text)
            setCopied(true)
            clearTimeout(timer.current)
            timer.current = setTimeout(() => setCopied(false), 1500)
          }}
        >
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{copied ? 'Copied' : label}</TooltipContent>
    </Tooltip>
  )
}

/** A list of label and value rows: the details of one thing. */
export function Fields({
  className,
  children,
}: {
  className?: string
  children: ReactNode
}) {
  return (
    <dl className={cn('divide-y divide-line-subtle', className)}>{children}</dl>
  )
}

/**
 * One row of `Fields`: the label column (`--field-label` sets its width), then
 * the value beside it. Where the card has no room for the label and 9rem of
 * value, the value goes under the label, in every row of the list.
 */
const FIELD = 'flex min-h-(--row-h) flex-wrap items-center gap-x-6 gap-y-1 px-(--pad) py-2'

/**
 * One label and its value.
 * `numeric`: a short amount at the right edge, on the label's line, so that the
 * digits line up down the panel. For a narrow panel only: in a wide one the
 * amount is far from its label.
 */
export function Field({
  label,
  numeric = false,
  children,
}: {
  label: string
  numeric?: boolean
  children: ReactNode
}) {
  if (numeric)
    return (
      <div className="flex min-h-(--row-h) items-center justify-between gap-6 px-(--pad) py-2">
        <dt className="text-muted-foreground">{label}</dt>
        <dd className="text-right whitespace-nowrap tabular-nums">{children}</dd>
      </div>
    )
  return (
    <div className={FIELD}>
      <dt className="w-(--field-label,12rem) max-w-full flex-none text-muted-foreground">{label}</dt>
      <dd className="flex min-w-0 flex-[1_1_9rem] items-center gap-2">{children}</dd>
    </div>
  )
}

export { Kbd } from '#/components/ui/kbd'
export { Skeleton }

/**
 * The one sentence where the user decides, or where a state needs a reason
 * (U4): beside a setting, in an empty state, on a blocked action. Plain
 * words, never decoration on data.
 */
export function Hint({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p id={id} className="max-w-prose text-xs text-pretty text-muted-foreground">
      {children}
    </p>
  )
}

/**
 * A thin bar: an amount against its maximum (the month's cost against the
 * included amount). It is grey, and red where `urgent` says that a limit is
 * near (a disk that is almost full). The text beside it is the caller's;
 * `label` names the bar for a screen reader.
 */
export function Meter({
  value,
  max,
  label,
  urgent = false,
  className,
}: {
  value: number
  max: number
  label: string
  urgent?: boolean
  className?: string
}) {
  const share = max > 0 ? Math.min(value / max, 1) : value > 0 ? 1 : 0
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      className={cn('h-1 w-full overflow-hidden rounded-full bg-accent-strong', className)}
    >
      <div
        className={cn('h-full rounded-full', urgent ? 'bg-urgent' : 'bg-muted-foreground')}
        style={{ width: `${share * 100}%` }}
      />
    </div>
  )
}

/**
 * The body of a stat: the value in the title's type and one line of context.
 * In a `Tile`: the tile is the card, with the label as its title.
 */
export function StatBody({
  value,
  context,
}: {
  value: ReactNode
  context?: ReactNode
}) {
  return (
    <div className="px-(--pad) py-4">
      <p className="truncate text-2xl/8 font-normal tracking-[-0.035em] tabular-nums">
        {value}
      </p>
      <p className="mt-1 truncate text-xs text-muted-foreground">
        {context ?? '\u00a0'}
      </p>
    </div>
  )
}

/** `StatBody` while its value loads: the same size. */
export function StatBodySkeleton() {
  return (
    <div aria-hidden className="px-(--pad) py-4">
      <Skeleton className="h-8 w-24" />
      {/* The context line is 16px high. */}
      <div className="mt-1 flex h-4 items-center">
        <Skeleton className="h-3 w-32" />
      </div>
    </div>
  )
}

/**
 * A card of settings (type 3): `SettingRow`s under a title. In `Sections` the
 * list at the left already names the open section: a card with the same title
 * does not show it again (a screen reader still gets it), and has a head row
 * only for an action. A destructive card (delete the workspace) is the last
 * card of its section and has its title in red.
 */
export function SettingsCard({
  title,
  hint,
  action,
  destructive = false,
  children,
}: {
  title: string
  /** One sentence for the whole card, over its rows. */
  hint?: ReactNode
  action?: ReactNode
  destructive?: boolean
  children: ReactNode
}) {
  const named = useContext(OpenSection) === title
  const heading = (
    <h2
      className={cn(
        named ? 'sr-only' : 'truncate font-medium',
        destructive && 'text-destructive-text',
      )}
    >
      {title}
    </h2>
  )
  // Without a title in view, the sentence takes its place beside the action.
  const inHead = named && Boolean(action)
  return (
    <section data-slot="panel" className={cn('relative', CARD)}>
      {named && !action ? (
        heading
      ) : (
        <header className={cn(CARD_HEAD, inHead && 'h-auto min-h-(--row-h) py-1.5')}>
          {heading}
          {inHead && hint && <Hint>{hint}</Hint>}
          {action && <div className="ml-auto flex flex-none items-center gap-2">{action}</div>}
        </header>
      )}
      <SettingRows>
        {hint && !inHead && (
          <div className="px-(--pad) py-3">
            <Hint>{hint}</Hint>
          </div>
        )}
        {children}
      </SettingRows>
    </section>
  )
}

/** The width of a select in a `SettingRow`: one width at the right edge; the full width under the label. */
export const CONTROL = 'w-full @lg/rows:w-48'

/** The same for a segmented control: its own width at the right edge. */
export const SEGMENTS =
  '@max-lg/rows:w-full @max-lg/rows:[&>*]:flex-auto @max-lg/rows:[&>*]:px-1'

/**
 * One row of a card of settings: its label and its `Hint` at the left, the
 * control or the value at the right edge. In a card under 32rem a control, or
 * a row with a hint, goes under the label; a short value stays on the label's
 * line. It needs `SettingRows` around it (a `SettingsCard` has them).
 */
export function SettingRow({
  label,
  hint,
  htmlFor,
  children,
}: {
  label: string
  hint?: ReactNode
  /** The id of the control, so that a click on the label focuses it. */
  htmlFor?: string
  children: ReactNode
}) {
  const hintId = htmlFor && hint ? `${htmlFor}-hint` : undefined
  const under = Boolean(hint || htmlFor)
  const Label = htmlFor ? 'label' : 'p'
  return (
    <div className="flex min-h-(--row-h) flex-wrap items-center gap-x-6 gap-y-2 px-(--pad) py-2.5 @lg/rows:flex-nowrap">
      <div className={cn('min-w-0 grow @lg/rows:flex-[1_0_10rem]', under ? 'basis-full' : 'basis-28')}>
        <Label htmlFor={htmlFor} className="block font-medium">
          {label}
        </Label>
        {hint && (
          <div className="mt-0.5">
            <Hint id={hintId}>{hint}</Hint>
          </div>
        )}
      </div>
      <div
        className={cn(
          'flex min-w-0 items-center gap-2 @lg/rows:justify-end',
          under && 'basis-full @lg/rows:basis-auto',
        )}
      >
        {children}
      </div>
    </div>
  )
}

/**
 * The rows of a card, a step or a dialog of settings: `SettingRow`s, and a
 * table or a form between them, divided by the faint rule. This is what
 * `SettingsCard` holds under its head.
 */
export function SettingRows({ children }: { children: ReactNode }) {
  return <div className="@container/rows divide-y divide-line-subtle">{children}</div>
}

/**
 * The confirmation of an action that cannot be taken back: the title asks
 * ("Revoke access of Acme?"), one sentence says what happens, the button
 * repeats the verb and the object ("Revoke access"). It is open while
 * `subject` is set, keeps the last subject while it fades out, and stays open
 * until `onConfirm` has settled; `onConfirm` shows its own result and failure.
 */
export function ConfirmDialog<T>({
  subject,
  title,
  description,
  action,
  destructive = true,
  onConfirm,
  onClose,
}: {
  subject: T | null
  title: (subject: T) => string
  description: (subject: T) => ReactNode
  action: string
  destructive?: boolean
  onConfirm: (subject: T) => Promise<unknown>
  onClose: () => void
}) {
  const [shown, setShown] = useState<T | null>(null)
  const [pending, setPending] = useState(false)
  if (subject !== null && subject !== shown) setShown(subject)
  const confirm = async (e: MouseEvent) => {
    // The dialog stays open until the API has answered.
    e.preventDefault()
    if (shown === null) return
    setPending(true)
    try {
      await onConfirm(shown)
    } finally {
      setPending(false)
      onClose()
    }
  }
  return (
    <AlertDialog open={subject !== null} onOpenChange={(next) => !next && !pending && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">
            {shown !== null && title(shown)}
          </AlertDialogTitle>
          <AlertDialogDescription>{shown !== null && description(shown)}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant={destructive ? 'destructive' : 'default'}
            disabled={pending}
            aria-busy={pending}
            onClick={confirm}
          >
            {pending && <Spinner />}
            {action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
