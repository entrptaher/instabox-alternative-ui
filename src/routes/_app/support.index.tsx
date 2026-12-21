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
  share,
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
              A ticket opens when you send one here, run instabox feedback, or post in the instabox
              Discord.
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
                  <SortHead label="Subject" column="subject" style={share(110)} {...sortProps} />
                  <SortHead label="State" column="state" style={share(45)} {...sortProps} />
                  <SortHead
                    label="Answers next"
                    column="next"
                    className="hidden sm:table-cell"
                    style={share(50)}
                    {...sortProps}
                  />
                  <SortHead
                    label="Messages"
                    column="messages"
                    numeric
                    className="hidden xl:table-cell"
                    style={share(40)}
                    {...sortProps}
                  />
                  <SortHead
                    label="From"
                    column="source"
                    className="hidden xl:table-cell"
                    style={share(40)}
                    {...sortProps}
                  />
                  <SortHead
                    label="Opened"
                    column="opened"
                    className="hidden xl:table-cell"
                    style={share(40)}
                    {...sortProps}
                  />
                  <SortHead label="Last message" column="last" className="hidden sm:table-cell" style={share(56)} {...sortProps} />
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
                  <TableCell className={cn(TABLE.foot, 'hidden sm:table-cell')} />
                  <TableCell className={cn(TABLE.foot, 'hidden xl:table-cell')} />
                  <TableCell className={cn(TABLE.foot, 'hidden xl:table-cell')} />
                  <TableCell className={cn(TABLE.foot, 'hidden xl:table-cell')} />
                  <TableCell className={cn(TABLE.foot, 'hidden sm:table-cell')} />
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
      <TableCell className={cn(TABLE.cell, TABLE.clip)}>
        <Link
          to="/support/$id"
          params={{ id: t.id }}
          title={t.subject}
          className="rounded-sm font-medium hover:underline"
        >
          {t.subject}
        </Link>
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip)}>
        <StateText look={state.look} label={state.label} dot="narrow" />
      </TableCell>
      <TableCell
        className={cn(
          TABLE.cell,
          TABLE.clip,
          'hidden sm:table-cell',
          next === 'You' ? 'font-medium' : 'text-muted-foreground',
        )}
      >
        {next ?? <span className="text-subtle-foreground">–</span>}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.num, 'hidden xl:table-cell')}>
        {t.message_count}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground xl:table-cell')}>
        {sourceLabel(t.source)}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground xl:table-cell')}>
        <Time iso={t.created_at} />
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground sm:table-cell')}>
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
                Close…
              </DropdownMenuItem>
            </>
          )}
        </RowActions>
      </TableCell>
    </TableRow>
  )
}
