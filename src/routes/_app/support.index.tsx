import { useInfiniteQuery } from '@tanstack/react-query'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import {
  Block,
  Blocks,
  Empty,
  ErrorNote,
  FilterInput,
  FilterToggle,
  Loading,
  NoMatch,
  Page,
  PageHeader,
  Panel,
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
import {
  isOpen,
  loadTickets,
  nextTurn,
  sourceLabel,
  ticketState,
  ticketsQuery,
} from '#/instabox/support-queries'
import { columnsOf, listSearch, oneOf, useFilterText } from '#/lib/list-search'
import { cn } from '#/lib/utils'
import type { Ticket } from '#/instabox/support-queries'
import type { ListSearch } from '#/lib/list-search'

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

interface Search extends ListSearch<keyof typeof SORT> {
  state?: Exclude<Filter, 'all'>
}

export const Route = createFileRoute('/_app/support/')({
  validateSearch: (search: Record<string, unknown>): Search => ({
    ...listSearch(search, columnsOf(SORT)),
    state: oneOf(['open', 'done'], search.state),
  }),
  loader: loadTickets,
  head: () => ({ meta: [{ title: 'Support · instabox' }] }),
  component: SupportPage,
})

// The subject is a sentence: it takes the room that is left, on two lines when
// it must. The columns a narrow table leaves out are on the ticket's page.
const COL = {
  state: 'hidden w-27 @[24rem]/block:table-cell',
  last: 'hidden w-32 @[34rem]/block:table-cell',
  next: 'hidden w-28 @[42rem]/block:table-cell',
  source: 'hidden w-24 @[58rem]/block:table-cell',
  opened: 'hidden w-24 @[58rem]/block:table-cell',
  messages: 'hidden w-24 @[74rem]/block:table-cell',
}

function SupportPage() {
  const tickets = useInfiniteQuery(ticketsQuery)
  const search = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const setSearch = (patch: Partial<Search>) =>
    navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true, resetScroll: false })
  const [query, setQuery] = useFilterText(search.q, (q) => setSearch({ q }))
  const filter = search.state ?? 'all'
  const setFilter = (v: Filter) => setSearch({ state: v === 'all' ? undefined : v })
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
  const { sorted, ...sortProps } = useSort(
    filtered,
    SORT,
    { key: 'last', dir: 'desc' },
    { ...search, keep: setSearch },
  )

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
        <FilterToggle
          label="State"
          options={FILTERS.map((f) => ({ ...f, count: tickets.data && counts[f.value] }))}
          value={filter}
          onChange={setFilter}
        />
      </Toolbar>
      <Blocks fill>
        <Block>
          <Panel>
            {tickets.isPending ? (
              <Loading />
            ) : tickets.isError ? (
              <ErrorNote error={tickets.error} onRetry={() => tickets.refetch()} />
            ) : all.length === 0 ? (
              <Empty title="No tickets">
                Open one here, with instabox feedback, or in the instabox Discord.
              </Empty>
            ) : !sorted || sorted.length === 0 ? (
              <NoMatch what="ticket" onClear={() => {
                    setQuery('')
                    setFilter('all')
                  }} />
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
                    <TableCell className={TABLE.foot}>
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
                    <TableCell className={cn(TABLE.foot, COL.state)} />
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
          </Panel>
        </Block>
      </Blocks>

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
          className="line-clamp-2 rounded-sm font-medium hover:underline @max-[34rem]/block:line-clamp-3"
        >
          {t.subject}
        </Link>
        <span className={cn(TABLE.under, 'mt-0.5 @[34rem]/block:hidden')}>
          <StateText look={state.look} label={state.label} className="@[24rem]/block:hidden" />
          {isOpen(t) && next === 'You' && <span>Waiting for you</span>}
          <Time iso={t.last_message_at ?? t.created_at} />
        </span>
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, COL.state)}>
        <StateText look={state.look} label={state.label} />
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
