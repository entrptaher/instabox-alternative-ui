import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import { ArrowLeft, Paperclip } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import {
  CopyButton,
  Empty,
  ErrorNote,
  Field,
  Fields,
  Hint,
  Kbd,
  Loading,
  Page,
  PageHeader,
  Panel,
  SkeletonFields,
  Spinner,
  StateText,
  Time,
  Toolbar,
  ToolbarEnd,
} from '#/components/kit'
import { CloseTicketDialog, NewTicketDialog, TEXTAREA } from '#/components/ticket-dialog'
import { Tile, Tiles, TilesMenu, useTiles } from '#/components/tiles'
import { Button } from '#/components/ui/button'
import { ApiError, errorMessage } from '#/instabox/client'
import {
  authorOf,
  isOpen,
  loadTicket,
  nextTurn,
  sourceLabel,
  ticketQuery,
  ticketState,
  useAnswerTicket,
} from '#/instabox/support-queries'
import { cn } from '#/lib/utils'
import type { FormEvent, KeyboardEvent } from 'react'
import type { TileSpec } from '#/components/tiles'
import type { Ticket, TicketMessage } from '#/instabox/support-queries'

export const Route = createFileRoute('/_app/support/$id')({
  loader: loadTicket,
  head: () => ({ meta: [{ title: 'Ticket · Support · instabox' }] }),
  component: TicketPage,
})

// The conversation over 8 columns, with the answer under it; the ticket's facts beside it.
const TILES = [
  { id: 'messages', title: 'Messages', size: 'fill', span: 8 },
  { id: 'ticket', title: 'Ticket', size: 'fit', column: 1, span: 4 },
] as const satisfies ReadonlyArray<TileSpec>

function TicketPage() {
  const { id } = Route.useParams()
  const thread = useQuery(ticketQuery(id))
  const tiles = useTiles('ticket', TILES)
  const [closing, setClosing] = useState<Ticket | null>(null)
  const [creating, setCreating] = useState(false)
  const ticket = thread.data?.ticket

  const back = (
    <Button variant="ghost" asChild className="-ml-3 text-muted-foreground hover:text-foreground">
      <Link to="/support">
        <ArrowLeft aria-hidden />
        All tickets
      </Link>
    </Button>
  )

  if (thread.isError && thread.error instanceof ApiError && thread.error.status === 404)
    return (
      <Page>
        <PageHeader title="Ticket" />
        <Toolbar>{back}</Toolbar>
        <Panel>
          <Empty title="No such ticket">This account has no ticket with this ID.</Empty>
        </Panel>
      </Page>
    )

  return (
    <Page>
      <PageHeader title={ticket?.subject ?? 'Ticket'} />
      <Toolbar>
        {back}
        <ToolbarEnd>
          <TilesMenu tiles={tiles} />
        </ToolbarEnd>
      </Toolbar>
      <Tiles tiles={tiles}>
        <Tile id="messages">
          {thread.isPending ? (
            <Loading />
          ) : thread.isError ? (
            <ErrorNote error={thread.error} onRetry={() => thread.refetch()} />
          ) : (
            <Conversation
              ticket={thread.data.ticket}
              messages={thread.data.messages}
              onNew={() => setCreating(true)}
            />
          )}
        </Tile>
        <Tile id="ticket">
          {ticket ? (
            <TicketFields ticket={ticket} onClose={() => setClosing(ticket)} />
          ) : thread.isError ? (
            <ErrorNote error={thread.error} onRetry={() => thread.refetch()} />
          ) : (
            <SkeletonFields rows={6} />
          )}
        </Tile>
      </Tiles>
      <CloseTicketDialog ticket={closing} onClose={() => setClosing(null)} />
      <NewTicketDialog open={creating} onOpenChange={setCreating} />
    </Page>
  )
}

function Conversation({
  ticket,
  messages,
  onNew,
}: {
  ticket: Ticket
  messages: Array<TicketMessage>
  onNew: () => void
}) {
  const scroller = useRef<HTMLDivElement>(null)
  // The newest message is at the foot: the list starts there, and goes there when one comes.
  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length])

  return (
    <>
      <div ref={scroller} className="min-h-0 flex-auto divide-y divide-line-subtle overflow-y-auto">
        {messages.length === 0 ? (
          <Empty title="No messages">The team has not answered yet.</Empty>
        ) : (
          messages.map((m) => <Message key={m.id} message={m} />)
        )}
      </div>
      {isOpen(ticket) ? (
        <AnswerForm ticket={ticket} />
      ) : (
        <div className="flex flex-none flex-wrap items-center justify-between gap-3 border-t border-border px-(--pad) py-3">
          <Hint>This ticket is {ticket.status.toLowerCase()} and takes no answer. For something new, open a new ticket.</Hint>
          <Button variant="outline" size="sm" onClick={onNew}>
            New ticket
          </Button>
        </div>
      )}
    </>
  )
}

function Message({ message: m }: { message: TicketMessage }) {
  const own = m.author_kind === 'user'
  return (
    <article className="px-(--pad) py-4">
      <header className="flex items-baseline gap-2">
        <h3 className={cn('font-medium', own && 'text-muted-foreground')}>{authorOf(m)}</h3>
        <span className="text-xs text-subtle-foreground">
          <Time iso={m.created_at} />
        </span>
      </header>
      <div className="mt-1.5 max-w-[72ch] text-pretty break-words whitespace-pre-wrap">{m.body}</div>
      {m.attachment_count > 0 && (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Paperclip aria-hidden className="size-3.5" />
          <span className="truncate">
            {m.attachment_names.length ? m.attachment_names.join(', ') : `${m.attachment_count} attachments`}
          </span>
        </p>
      )}
    </article>
  )
}

function AnswerForm({ ticket }: { ticket: Ticket }) {
  const answer = useAnswerTicket()
  const [body, setBody] = useState('')
  const valid = body.trim() !== ''

  const send = (e?: FormEvent) => {
    e?.preventDefault()
    if (!valid || answer.isPending) return
    answer.mutate({ id: ticket.id, body: body.trim() }, { onSuccess: () => setBody('') })
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send()
  }
  const refused =
    answer.error instanceof ApiError && answer.error.status === 409
      ? 'This ticket was resolved or closed meanwhile. Open a new ticket for something new.'
      : null

  return (
    <form onSubmit={send} className="grid flex-none gap-2 border-t border-border px-(--pad) py-3">
      <label htmlFor="ticket-answer" className="sr-only">
        Your answer
      </label>
      <textarea
        id="ticket-answer"
        rows={3}
        placeholder="Write an answer"
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={onKey}
        className={TEXTAREA}
        aria-describedby={answer.error ? 'ticket-answer-error' : undefined}
      />
      <div className="flex items-center justify-between gap-3">
        {answer.error ? (
          <p id="ticket-answer-error" role="alert" className="text-xs text-destructive-text">
            {refused ?? errorMessage(answer.error)}
          </p>
        ) : (
          <p className="hidden items-center gap-1 text-xs text-subtle-foreground sm:flex">
            <Kbd>⌘</Kbd>
            <Kbd>↩</Kbd>
            sends
          </p>
        )}
        <Button type="submit" disabled={!valid || answer.isPending} aria-busy={answer.isPending}>
          {answer.isPending && <Spinner />}
          Send answer
        </Button>
      </div>
    </form>
  )
}

function TicketFields({ ticket: t, onClose }: { ticket: Ticket; onClose: () => void }) {
  const state = ticketState(t)
  const next = nextTurn(t)
  return (
    <>
    <Fields className="[--field-label:7.5rem]">
      <Field label="State">
        <StateText look={state.look} label={state.label} />
      </Field>
      {next && (
        <Field label="Answers next">
          <span className={next === 'You' ? 'font-medium' : undefined}>{next}</span>
        </Field>
      )}
      <Field label="From">{sourceLabel(t.source)}</Field>
      <Field label="Opened">
        <Time iso={t.created_at} />
      </Field>
      {t.last_message_at && (
        <Field label="Last message">
          <Time iso={t.last_message_at} />
        </Field>
      )}
      <Field label="Messages">
        <span className="tabular-nums">{t.message_count}</span>
      </Field>
      <Field label="Ticket ID">
        <span className="truncate font-mono text-xs">{t.id}</span>
        <CopyButton text={t.id} label="Copy the ticket ID" />
      </Field>
    </Fields>
    {isOpen(t) && (
      <div className="border-t border-line-subtle px-(--pad) py-3">
        <Button variant="outline" size="sm" className="text-destructive-text" onClick={onClose}>
          Close ticket…
        </Button>
      </div>
    )}
    </>
  )
}
