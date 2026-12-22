import { useInfiniteQuery } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import {
  Empty,
  ErrorNote,
  FilterInput,
  Loading,
  Page,
  PageHeader,
  RowActions,
  SortHead,
  Spinner,
  StateText,
  TABLE,
  Time,
  Toolbar,
  countOf,
  timeValue,
  useSort,
} from '#/components/kit'
import { CloseTicketDialog, NewTicketDialog } from '#/components/ticket-dialog'
import { Tile, Tiles, useTiles } from '#/components/tiles'
import { Button } from '#/components/ui/button'
import { DropdownMenuItem, DropdownMenuSeparator } from '#/components/ui/dropdown-menu'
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
  isOpen,
  loadTickets,
  nextTurn,
  sourceLabel,
  ticketState,
  ticketsQuery,
} from '#/instabox/support-queries'
import { cn } from '#/lib/utils'
import type { TileSpec } from '#/components/tiles'
import type { Ticket } from '#/instabox/support-queries'

export const Route = createFileRoute('/_app/support/')({
  loader: loadTickets,
  head: () => ({ meta: [{ title: 'Support · instabox' }] }),
  component: SupportPage,
})

// One tile: the tickets over the frame's width.
const TILES = [
  { id: 'tickets', title: 'Tickets', size: 'fill' },
] as const satisfies ReadonlyArray<TileSpec>

// The subject is a sentence: it takes the room that is left, on two lines when
// it must. The columns a narrow table leaves out are on the ticket's page.
const COL = {
  state: 'w-16 @[24rem]/tile:w-27',
  last: 'hidden w-32 @[34rem]/tile:table-cell',
  next: 'hidden w-28 @[42rem]/tile:table-cell',
  source: 'hidden w-24 @[58rem]/tile:table-cell',
  opened: 'hidden w-24 @[58rem]/tile:table-cell',
  messages: 'hidden w-24 @[74rem]/tile:table-cell',
}

type Filter = 'all' | 'open' | 'done'

const FILTERS: Array<{ value: Filter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'open', label: 'Open' },
  { value: 'done', label: 'Done' },
]

const SORT = {
  subject: (t: Ticket) => t.subject,
  state: (t: Ticket) => ticketState(t).label,
  next: (t: Ticket) => nextTurn(t),
  messages: (t: Ticket) => t.message_count,
  source: (t: Ticket) => sourceLabel(t.source),
  opened: (t: Ticket) => timeValue(t.created_at),
  last: (t: Ticket) => timeValue(t.last_message_at ?? t.created_at),
}

function SupportPage() {
  const tiles = useTiles('support', TILES)
  const tickets = useInfiniteQuery(ticketsQuery)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [creating, setCreating] = useState(false)
  const [closing, setClosing] = useState<Ticket | null>(null)

  const all = useMemo(() => tickets.data?.pages.flat() ?? [], [tickets.data])
  const counts = {
    all: all.length,
    open: all.filter(isOpen).length,
    done: all.filter((t) => !isOpen(t)).length,
  }
  const q = query.trim().toLowerCase()
  const filtered = tickets.data
    ? all.filter(
        (t) =>
          (filter === 'all' || (filter === 'open') === isOpen(t)) &&
          (!q || t.subject.toLowerCase().includes(q) || t.id.includes(q)),
      )
    : undefined
  const { sorted, ...sortProps } = useSort(filtered, SORT, { key: 'last', dir: 'desc' })

  return (
    <Page>
      <PageHeader title="Support">
        <Button onClick={() => setCreating(true)}>
          <Plus aria-hidden />
          New ticket
        </Button>
      </PageHeader>
      <Toolbar>
        <FilterInput
          aria-label="Filter tickets"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <ToggleGroup
          type="single"
          variant="outline"
          aria-label="State"
          className="w-full sm:w-auto [&>*]:flex-auto sm:[&>*]:flex-none"
          value={filter}
          onValueChange={(v) => v && setFilter(v as Filter)}
        >
          {FILTERS.map((f) => (
            <ToggleGroupItem key={f.value} value={f.value}>
              {f.label}
              <span className="hidden text-xs font-normal text-subtle-foreground tabular-nums sm:inline">
                {tickets.data ? counts[f.value] : ''}
              </span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Toolbar>
      <Tiles tiles={tiles}>
        <Tile id="tickets">
          {tickets.isPending ? (
            <Loading />
          ) : tickets.isError ? (
            <ErrorNote error={tickets.error} onRetry={() => tickets.refetch()} />
          ) : all.length === 0 ? (
            <Empty title="No tickets">
              Open one here, with instabox feedback, or in the instabox Discord.
            </Empty>
          ) : !sorted || sorted.length === 0 ? (
            <Empty title="No ticket matches">
              <Button
                variant="outline"
                className="mt-3"
                onClick={() => {
                  setQuery('')
                  setFilter('all')
                }}
              >
                Clear filters
              </Button>
            </Empty>
          ) : (
            <Table className={TABLE.fixed}>
              <TableHeader>
                <TableRow className={TABLE.headRow}>
                  <SortHead label="Subject" column="subject" {...sortProps} />
                  <SortHead label="State" column="state" className={COL.state} {...sortProps} />
                  <SortHead
                    label="Waiting for"
                    column="next"
                    className={COL.next}
                    {...sortProps}
                  />
                  <SortHead
                    label="Messages"
                    column="messages"
                    numeric
                    className={COL.messages}
                    {...sortProps}
                  />
                  <SortHead
                    label="From"
                    column="source"
                    className={COL.source}
                    {...sortProps}
                  />
                  <SortHead
                    label="Opened"
                    column="opened"
                    className={COL.opened}
                    {...sortProps}
                  />
                  <SortHead label="Last message" column="last" className={COL.last} {...sortProps} />
                  <TableHead className={cn(TABLE.head, TABLE.actions)}>
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sorted.map((t) => (
                  <TicketRow key={t.id} ticket={t} onClose={() => setClosing(t)} />
                ))}
              </TableBody>
              <TableFooter>
                <TableRow className={TABLE.headRow}>
                  <TableCell className={TABLE.foot} colSpan={2}>
                    <span className="flex items-center gap-3 whitespace-nowrap">
                      <span className="truncate">{countOf(sorted.length, all.length, 'ticket')}</span>
                      {tickets.hasNextPage && (
                        <Button
                          variant="ghost"
                          size="xs"
                          className="-my-1 text-muted-foreground hover:text-foreground"
                          disabled={tickets.isFetchingNextPage}
                          aria-busy={tickets.isFetchingNextPage}
                          onClick={() => tickets.fetchNextPage()}
                        >
                          {tickets.isFetchingNextPage && <Spinner className="size-3" />}
                          Load older
                        </Button>
                      )}
                    </span>
                  </TableCell>
                  <TableCell className={cn(TABLE.foot, COL.next)} />
                  <TableCell className={cn(TABLE.foot, COL.messages)} />
                  <TableCell className={cn(TABLE.foot, COL.source)} />
                  <TableCell className={cn(TABLE.foot, COL.opened)} />
                  <TableCell className={cn(TABLE.foot, COL.last)} />
                  <TableCell className={TABLE.foot} />
                </TableRow>
              </TableFooter>
            </Table>
          )}
        </Tile>
      </Tiles>

      <NewTicketDialog open={creating} onOpenChange={setCreating} />
      <CloseTicketDialog ticket={closing} onClose={() => setClosing(null)} />
    </Page>
  )
}

const copy = async (value: string, what: string) => {
  await navigator.clipboard.writeText(value)
  toast(`Copied ${what}`)
}

function TicketRow({ ticket: t, onClose }: { ticket: Ticket; onClose: () => void }) {
  const state = ticketState(t)
  const next = nextTurn(t)
  return (
    <TableRow className={TABLE.row}>
      <TableCell className={cn(TABLE.cell, 'py-2 whitespace-normal')}>
        <Link
          to="/support/$id"
          params={{ id: t.id }}
          title={t.subject}
          className="line-clamp-2 rounded-sm font-medium hover:underline @max-[34rem]/tile:line-clamp-3"
        >
          {t.subject}
        </Link>
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip)}>
        <StateText look={state.look} label={state.label} className="@max-[24rem]/tile:[&>span:last-child]:sr-only" />
      </TableCell>
      <TableCell
        className={cn(
          TABLE.cell,
          TABLE.clip,
          COL.next,
          next === 'You' ? 'font-medium' : 'text-muted-foreground',
        )}
      >
        {next}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.num, COL.messages)}>
        {t.message_count}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, COL.source, 'text-muted-foreground')}>
        {sourceLabel(t.source)}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, COL.opened, 'text-muted-foreground')}>
        <Time iso={t.created_at} />
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, COL.last, 'text-muted-foreground')}>
        <Time iso={t.last_message_at ?? t.created_at} />
      </TableCell>
      <TableCell className={TABLE.cell}>
        <RowActions name={t.subject}>
          <DropdownMenuItem asChild>
            <Link to="/support/$id" params={{ id: t.id }}>
              Open ticket
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => copy(t.id, 'the ticket ID')}>Copy ticket ID</DropdownMenuItem>
          {isOpen(t) && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={onClose}>
                Close ticket…
              </DropdownMenuItem>
            </>
          )}
        </RowActions>
      </TableCell>
    </TableRow>
  )
}
