// The signed-in account's support tickets, a ticket's messages, and the
// changes: a new ticket (the same report as `instabox feedback`), an answer,
// close. The support service's answers are not in the generated types; their
// shape is written here as the API returns it.
import {
  infiniteQueryOptions,
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { ApiError, api, retryRead, unwrap } from './client'
import type { QueryClient } from '@tanstack/react-query'
import type { Schemas } from './client'
import type { Lifecycle } from '#/lib/health'

export interface Ticket {
  id: string
  subject: string
  /** `open`, `resolved`, `closed`, … as the support service names it. */
  status: string
  /** Where it was opened: `cli` (`instabox feedback`), `agent`, `discord`, `dashboard`, … */
  source: string
  created_at: string
  last_message_at?: string | null
  message_count: number
  /** The support team answers next. */
  awaiting_us: boolean
}

export interface TicketMessage {
  id: string
  created_at: string
  /** `user` (this account), `team`, `agent` (the support service's assistant). */
  author_kind: string
  author_name: string | null
  body: string
  attachment_count: number
  attachment_names: Array<string>
}

export interface TicketThread {
  ticket: Ticket
  messages: Array<TicketMessage>
}

export type FeedbackReport = Schemas['FeedbackReport']

/** The tickets a page, from the API. */
const PAGE = 50

// 404 (not the account's ticket) is not tried again.
const retry = (failures: number, error: Error) =>
  !(error instanceof ApiError && error.status === 404) && retryRead(failures, error)

export const ticketsQuery = infiniteQueryOptions({
  queryKey: ['support', 'tickets'],
  queryFn: ({ pageParam }) =>
    unwrap(
      api.GET('/v1/support/tickets', { params: { query: { offset: pageParam } } }),
    ).then((r) => ((r as unknown as { tickets?: Array<Ticket> }).tickets ?? []) as Array<Ticket>),
  initialPageParam: 0,
  getNextPageParam: (last, pages) => (last.length < PAGE ? undefined : pages.length * PAGE),
  retry,
  staleTime: 30_000,
})

export const ticketQuery = (id: string) =>
  queryOptions({
    queryKey: ['support', 'ticket', id],
    queryFn: () =>
      unwrap(
        api.GET('/v1/support/tickets/{id}', { params: { path: { id } } }),
      ) as unknown as Promise<TicketThread>,
    retry,
    // The team may answer while the page is open.
    refetchInterval: (query) => (isOpen(query.state.data?.ticket) ? 30_000 : false),
  })

const refresh = (queryClient: QueryClient, id?: string) =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: ['support', 'tickets'] }),
    id && queryClient.invalidateQueries({ queryKey: ['support', 'ticket', id] }),
  ])

export function useAnswerTicket() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: string }) =>
      unwrap(
        api.POST('/v1/support/tickets/{id}/messages', {
          params: { path: { id } },
          body: { body },
        }),
      ),
    onSettled: (_d, _e, { id }) => refresh(queryClient, id),
  })
}

export function useCloseTicket() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id }: { id: string }) =>
      unwrap(api.POST('/v1/support/tickets/{id}/close', { params: { path: { id } } })),
    onSettled: (_d, _e, { id }) => refresh(queryClient, id),
  })
}

/** A new ticket: the report `instabox feedback` files. */
export function useNewTicket() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: FeedbackReport) => unwrap(api.POST('/v1/feedback', { body })),
    onSettled: () => refresh(queryClient),
  })
}

// ---------------------------------------------------------------------------
// The loaders.

interface LoaderContext {
  context: { queryClient: QueryClient }
}

export function loadTickets({ context: { queryClient } }: LoaderContext) {
  void queryClient.prefetchInfiniteQuery(ticketsQuery)
}

export function loadTicket({
  context: { queryClient },
  params: { id },
}: LoaderContext & { params: { id: string } }) {
  void queryClient.prefetchQuery(ticketQuery(id))
}

// ---------------------------------------------------------------------------
// Words.

const CLOSED = new Set(['resolved', 'closed', 'done', 'archived'])

/** Whether the ticket takes an answer: the API refuses one once it is resolved or closed. */
export const isOpen = (t: Ticket | undefined) => !!t && !CLOSED.has(t.status.toLowerCase())

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1).replace(/_/g, ' ') : s)

/** A ticket's state and its dot: open (live), or done (hollow). */
export function ticketState(t: Ticket): { label: string; look: Lifecycle } {
  return isOpen(t) ? { label: cap(t.status), look: 'running' } : { label: cap(t.status), look: 'stopped' }
}

/** Who writes next on an open ticket. */
export const nextTurn = (t: Ticket) => (!isOpen(t) ? undefined : t.awaiting_us ? 'Support' : 'You')

const SOURCES: Record<string, string> = {
  cli: 'CLI',
  agent: 'Agent',
  discord: 'Discord',
  dashboard: 'Dashboard',
  api: 'API',
  email: 'Email',
}
export const sourceLabel = (source: string) => SOURCES[source] ?? cap(source)

/** Who wrote a message, in the product's words. */
export function authorOf(m: TicketMessage) {
  if (m.author_kind === 'user') return 'You'
  if (m.author_kind === 'team') return m.author_name ? `${m.author_name} (support)` : 'Support'
  if (m.author_kind === 'agent') return 'Support assistant'
  return m.author_name ?? cap(m.author_kind)
}
