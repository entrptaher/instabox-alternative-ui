import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { ArrowLeft, RotateCw, Send } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import {
  CopyButton,
  Empty,
  ErrorNote,
  Field,
  Fields,
  FilterInput,
  Hint,
  Loading,
  Page,
  PageHeader,
  Panel,
  RowActions,
  RowButton,
  SkeletonFields,
  SortHead,
  Spinner,
  StateText,
  StatBody,
  StatBodySkeleton,
  TABLE,
  Time,
  Toolbar,
  ToolbarEnd,
  share,
  timeValue,
  useSort,
} from '#/components/kit'
import { Tile, Tiles, TilesMenu, useTiles } from '#/components/tiles'
import { Button } from '#/components/ui/button'
import { DropdownMenuItem } from '#/components/ui/dropdown-menu'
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
  DeleteEndpointDialog,
  EndpointDialog,
  RotateDialog,
} from '#/components/webhook-dialogs'
import { ApiError, errorMessage } from '#/instabox/client'
import {
  deliveriesQuery,
  deliveryState,
  endpointState,
  eventLabel,
  eventsSummary,
  loadWebhook,
  shortUrl,
  useRetryDelivery,
  useTestWebhook,
  useUpdateWebhook,
  webhookQuery,
  webhooksQuery,
} from '#/instabox/webhooks-queries'
import { useDashboard } from '#/lib/dashboard'
import { cn } from '#/lib/utils'
import type { InfiniteData, UseInfiniteQueryResult } from '@tanstack/react-query'
import type { TileSpec } from '#/components/tiles'
import type { Schemas } from '#/instabox/client'
import type { Webhook, WebhookDelivery } from '#/instabox/webhooks-queries'

export const Route = createFileRoute('/_app/webhooks/$id')({
  loader: loadWebhook,
  head: () => ({ meta: [{ title: 'Endpoint · Webhooks · instabox' }] }),
  component: EndpointPage,
})

// The numbers of the last deliveries in a row; the deliveries beside the
// endpoint and the delivery chosen in the list.
const TILES = [
  { id: 'delivered', title: 'Delivered', size: 'fit', band: 0, column: 0, span: 3 },
  { id: 'failed', title: 'Failed', size: 'fit', band: 0, column: 1, span: 3 },
  { id: 'last', title: 'Last delivery', size: 'fit', band: 0, column: 2, span: 3 },
  { id: 'response', title: 'Median response', size: 'fit', band: 0, column: 3, span: 3 },
  { id: 'deliveries', title: 'Deliveries', size: 'fill', band: 1, column: 0, span: 8 },
  { id: 'endpoint', title: 'Endpoint', size: 'fit', band: 1, column: 1, span: 4 },
  { id: 'delivery', title: 'Delivery', size: 'fill', band: 1, column: 1, span: 4 },
] as const satisfies ReadonlyArray<TileSpec>

type StateFilter = 'all' | WebhookDelivery['state']

const FILTERS: Array<{ value: StateFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'succeeded', label: 'Delivered' },
  { value: 'failed', label: 'Failed' },
  { value: 'pending', label: 'Pending' },
]

const ms = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)} s` : `${Math.round(n)} ms`)

const quantile = (values: Array<number>, q: number) => {
  if (values.length === 0) return undefined
  const v = [...values].sort((a, b) => a - b)
  return v[Math.min(v.length - 1, Math.floor(q * v.length))]
}

function EndpointPage() {
  const { org } = useDashboard()
  const { id } = Route.useParams()
  const navigate = useNavigate()
  const tiles = useTiles('webhook', TILES)
  const list = useQuery(webhooksQuery(org.id))
  const endpoint = useQuery(webhookQuery(org.id, id))
  const deliveries = useInfiniteQuery(deliveriesQuery(org.id, id))
  const test = useTestWebhook()
  const update = useUpdateWebhook()
  const [query, setQuery] = useState('')
  const [state, setState] = useState<StateFilter>('all')
  const [chosen, setChosen] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [rotating, setRotating] = useState<Webhook | null>(null)
  const [deleting, setDeleting] = useState<Webhook | null>(null)

  const all = useMemo(() => deliveries.data?.pages.flatMap((p) => p.items) ?? [], [deliveries.data])
  const w = endpoint.data
  const name = w ? shortUrl(w.url) : 'Endpoint'
  const selected = all.find((d) => d.id === chosen) ?? all[0]

  const sendTest = () =>
    w &&
    test.mutate(
      { orgId: org.id, webhookId: w.id },
      {
        // The new delivery shows in the list, chosen.
        onSuccess: (d) => setChosen(d.id),
        onError: (error) =>
          toast.error(`Could not send a test event to ${name}`, { description: errorMessage(error) }),
      },
    )
  const setEnabled = (enabled: boolean) =>
    w &&
    update.mutate(
      { orgId: org.id, webhookId: w.id, body: { enabled } },
      {
        onError: (error) =>
          toast.error(`Could not ${enabled ? 'enable' : 'disable'} ${name}`, {
            description: errorMessage(error),
          }),
      },
    )

  const back = (
    <Button variant="ghost" asChild className="-ml-3 text-muted-foreground hover:text-foreground">
      <Link to="/webhooks">
        <ArrowLeft aria-hidden />
        All endpoints
      </Link>
    </Button>
  )

  if (endpoint.isError && endpoint.error instanceof ApiError && endpoint.error.status === 404)
    return (
      <Page>
        <PageHeader title="Endpoint" />
        <Toolbar>{back}</Toolbar>
        <Panel>
          <Empty title="No such endpoint">This workspace has no webhook endpoint with this ID.</Empty>
        </Panel>
      </Page>
    )

  // The main action: send a test event; while the endpoint is off, the way to turn it on.
  const main = w ? (
    w.enabled ? (
      <Button onClick={sendTest} disabled={test.isPending} aria-busy={test.isPending}>
        {test.isPending ? <Spinner /> : <Send aria-hidden />}
        Send a test event
      </Button>
    ) : (
      <Button onClick={() => setEnabled(true)} disabled={update.isPending} aria-busy={update.isPending}>
        {update.isPending && <Spinner />}
        Enable endpoint
      </Button>
    )
  ) : null

  const finished = all.filter((d) => d.state !== 'pending')
  const delivered = finished.filter((d) => d.state === 'succeeded').length
  const durations = all.flatMap((d) => d.attemptLog.map((a) => a.durationMs))
  const last = all.find((d) => d.lastAttemptAt)
  const loaded = `of the last ${all.length} ${all.length === 1 ? 'delivery' : 'deliveries'}`
  const stat = (body: { value: string; context: string }) =>
    deliveries.isPending ? <StatBodySkeleton /> : <StatBody {...body} />

  return (
    <Page>
      {/* An address has no spaces: it may break after a "/" or a "." on a narrow window. */}
      <PageHeader title={name.replace(/([/.])/g, '$1\u200b')}>{main}</PageHeader>
      <Toolbar>
        {back}
        <FilterInput
          aria-label="Filter deliveries"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <ToggleGroup
          type="single"
          variant="outline"
          aria-label="State"
          className="w-full sm:w-auto [&>*]:flex-auto max-sm:[&>*]:px-2 sm:[&>*]:flex-none"
          value={state}
          onValueChange={(v) => v && setState(v as StateFilter)}
        >
          {FILTERS.map((f) => (
            <ToggleGroupItem key={f.value} value={f.value}>
              {f.label}
              <span className="hidden text-xs font-normal text-subtle-foreground tabular-nums sm:inline">
                {deliveries.data ? (f.value === 'all' ? all.length : all.filter((d) => d.state === f.value).length) : ''}
              </span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <ToolbarEnd>
          <TilesMenu tiles={tiles} />
        </ToolbarEnd>
      </Toolbar>
      <Tiles tiles={tiles}>
        <Tile id="delivered">
          {stat(
            finished.length
              ? { value: `${Math.round((delivered / finished.length) * 100)}%`, context: loaded }
              : { value: '–', context: 'No delivery has ended' },
          )}
        </Tile>
        <Tile id="failed">
          {stat({ value: String(all.filter((d) => d.state === 'failed').length), context: loaded })}
        </Tile>
        <Tile id="last">
          {deliveries.isPending ? (
            <StatBodySkeleton />
          ) : last?.lastAttemptAt ? (
            <StatBody
              value={<Time iso={last.lastAttemptAt} />}
              context={
                last.lastStatus
                  ? `HTTP ${last.lastStatus} · ${eventLabel(last.eventType)}`
                  : `${last.lastError ?? 'No answer'} · ${eventLabel(last.eventType)}`
              }
            />
          ) : (
            <StatBody value="–" context="No attempt yet" />
          )}
        </Tile>
        <Tile id="response">
          {stat(
            durations.length
              ? { value: ms(quantile(durations, 0.5)!), context: `p90 ${ms(quantile(durations, 0.9)!)} · ${durations.length} attempts` }
              : { value: '–', context: 'No attempt yet' },
          )}
        </Tile>
        <Tile id="deliveries">
          <DeliveriesTable
            orgId={org.id}
            webhookId={id}
            deliveries={deliveries}
            rows={all}
            query={query}
            state={state}
            selected={selected?.id}
            onSelect={setChosen}
            onClear={() => {
              setQuery('')
              setState('all')
            }}
            onTest={w?.enabled ? sendTest : undefined}
          />
        </Tile>
        <Tile id="endpoint">
          {endpoint.isPending ? (
            <SkeletonFields rows={7} />
          ) : endpoint.isError ? (
            <ErrorNote error={endpoint.error} onRetry={() => endpoint.refetch()} />
          ) : (
            <EndpointFields
              endpoint={endpoint.data}
              allEvents={list.data?.eventTypes.length ?? endpoint.data.events.length}
              pending={update.isPending}
              onEnabled={setEnabled}
              onEdit={() => setEditing(true)}
              onRotate={() => setRotating(endpoint.data)}
              onDelete={() => setDeleting(endpoint.data)}
            />
          )}
        </Tile>
        <Tile id="delivery" action={selected && <Time iso={selected.createdAt} />}>
          {deliveries.isPending ? (
            <SkeletonFields rows={6} />
          ) : deliveries.isError ? (
            <Empty title="No delivery to show" />
          ) : selected ? (
            <DeliveryDetail orgId={org.id} webhookId={id} delivery={selected} />
          ) : (
            <Empty title="No delivery">Choose a delivery in the list to see its attempts and its payload.</Empty>
          )}
        </Tile>
      </Tiles>

      {w && (
        <EndpointDialog
          orgId={org.id}
          eventTypes={list.data?.eventTypes ?? w.events}
          endpoint={w}
          open={editing}
          onOpenChange={setEditing}
        />
      )}
      <RotateDialog orgId={org.id} endpoint={rotating} onClose={() => setRotating(null)} />
      <DeleteEndpointDialog
        orgId={org.id}
        endpoint={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={() => void navigate({ to: '/webhooks' })}
      />
    </Page>
  )
}

function EndpointFields({
  endpoint: w,
  allEvents,
  pending,
  onEnabled,
  onEdit,
  onRotate,
  onDelete,
}: {
  endpoint: Webhook
  allEvents: number
  pending: boolean
  onEnabled: (enabled: boolean) => void
  onEdit: () => void
  onRotate: () => void
  onDelete: () => void
}) {
  const state = endpointState(w)
  return (
    <>
    <Fields className="[--field-label:7rem]">
      <Field label="URL">
        <span className="min-w-0 truncate font-mono" title={w.url}>
          {w.url}
        </span>
        <CopyButton text={w.url} label="Copy the URL" />
      </Field>
      <Field label="State">
        <StateText look={pending ? 'changing' : state.look} label={state.label} className="flex-1" />
        <Button variant="outline" size="xs" disabled={pending} onClick={() => onEnabled(!w.enabled)}>
          {w.enabled ? 'Disable' : 'Enable'}
        </Button>
      </Field>
      {w.failingSince && (
        <Field label="Failing since">
          <Time iso={w.failingSince} />
        </Field>
      )}
      <Field label="Events">
        <span className="truncate" title={w.events.join(', ')}>
          {eventsSummary(w.events, allEvents)}
        </span>
      </Field>
      <Field label="Description">
        {w.description ? (
          <span className="min-w-0 text-pretty">{w.description}</span>
        ) : (
          <span className="text-subtle-foreground">–</span>
        )}
      </Field>
      <Field label="Created">
        <Time iso={w.createdAt} />
      </Field>
      <Field label="Signing secret">
        <span className="flex-1 text-muted-foreground">Shown once</span>
        <Button variant="outline" size="xs" onClick={onRotate}>
          New secret…
        </Button>
      </Field>
    </Fields>
      <div className="flex items-center gap-2 border-t border-line-subtle px-(--pad) py-3">
        <Button variant="outline" size="sm" onClick={onEdit}>
          Edit…
        </Button>
        <Button variant="outline" size="sm" className="text-destructive-text" onClick={onDelete}>
          Delete…
        </Button>
      </div>
    </>
  )
}

const SORT = {
  event: (d: WebhookDelivery) => eventLabel(d.eventType),
  state: (d: WebhookDelivery) => deliveryState[d.state].label,
  attempts: (d: WebhookDelivery) => d.attempts,
  status: (d: WebhookDelivery) => d.lastStatus,
  attempted: (d: WebhookDelivery) => timeValue(d.lastAttemptAt),
  created: (d: WebhookDelivery) => timeValue(d.createdAt),
}

function DeliveriesTable({
  orgId,
  webhookId,
  deliveries,
  rows,
  query,
  state,
  selected,
  onSelect,
  onClear,
  onTest,
}: {
  orgId: string
  webhookId: string
  deliveries: UseInfiniteQueryResult<InfiniteData<Schemas['WebhookDeliveryList']>>
  rows: Array<WebhookDelivery>
  query: string
  state: StateFilter
  selected?: string
  onSelect: (id: string) => void
  onClear: () => void
  onTest?: () => void
}) {
  const q = query.trim().toLowerCase()
  const filtered = rows.filter(
    (d) =>
      (state === 'all' || d.state === state) &&
      (!q ||
        d.eventType.includes(q) ||
        eventLabel(d.eventType).toLowerCase().includes(q) ||
        d.id.includes(q) ||
        d.eventId.includes(q) ||
        (d.lastError ?? '').toLowerCase().includes(q)),
  )
  const { sorted, ...sortProps } = useSort(filtered, SORT, { key: 'created', dir: 'desc' })

  if (deliveries.isPending) return <Loading />
  if (deliveries.isError) return <ErrorNote error={deliveries.error} onRetry={() => deliveries.refetch()} />
  if (rows.length === 0)
    return (
      <Empty title="No deliveries">
        <p>A delivery appears for each event this endpoint takes. They are kept 30 days.</p>
        {onTest && (
          <Button variant="outline" className="mt-3" onClick={onTest}>
            Send a test event
          </Button>
        )}
      </Empty>
    )
  if (!sorted || sorted.length === 0)
    return (
      <Empty title="No delivery matches">
        <Button variant="outline" className="mt-3" onClick={onClear}>
          Clear filters
        </Button>
      </Empty>
    )

  return (
    <Table className={TABLE.fixed}>
      <TableHeader>
        <TableRow className={TABLE.headRow}>
          <SortHead label="Event" column="event" style={share(80)} {...sortProps} />
          <SortHead label="State" column="state" style={share(50)} {...sortProps} />
          <SortHead label="Attempts" column="attempts" numeric className="hidden xl:table-cell" style={share(45)} {...sortProps} />
          <SortHead label="HTTP" column="status" numeric className="hidden md:table-cell" style={share(36)} {...sortProps} />
          <SortHead label="Last attempt" column="attempted" className="hidden 2xl:table-cell" style={share(55)} {...sortProps} />
          <SortHead label="Created" column="created" className="hidden sm:table-cell" style={share(50)} {...sortProps} />
          <TableHead className={cn(TABLE.head, TABLE.actions)}>
            <span className="sr-only">Actions</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {sorted.map((d) => (
          <DeliveryRow
            key={d.id}
            orgId={orgId}
            webhookId={webhookId}
            delivery={d}
            selected={d.id === selected}
            onSelect={() => onSelect(d.id)}
          />
        ))}
      </TableBody>
      <TableFooter>
        <TableRow className={TABLE.headRow}>
          <TableCell className={TABLE.foot} colSpan={2}>
            <span className="flex items-center gap-3 whitespace-nowrap">
              <span className="truncate">{deliveriesCount(sorted.length, rows.length)}</span>
              {deliveries.hasNextPage && (
                <Button
                  variant="ghost"
                  size="xs"
                  className="-my-1 text-muted-foreground hover:text-foreground"
                  disabled={deliveries.isFetchingNextPage}
                  aria-busy={deliveries.isFetchingNextPage}
                  onClick={() => deliveries.fetchNextPage()}
                >
                  {deliveries.isFetchingNextPage && <Spinner className="size-3" />}
                  Load older
                </Button>
              )}
            </span>
          </TableCell>
          <TableCell className={cn(TABLE.foot, 'hidden xl:table-cell')} />
          <TableCell className={cn(TABLE.foot, 'hidden md:table-cell')} />
          <TableCell className={cn(TABLE.foot, 'hidden 2xl:table-cell')} />
          <TableCell className={cn(TABLE.foot, 'hidden sm:table-cell')} />
          <TableCell className={TABLE.foot} />
        </TableRow>
      </TableFooter>
    </Table>
  )
}

/** "12 deliveries", "3 of 12 deliveries". */
const deliveriesCount = (shown: number, all: number) => {
  const noun = all === 1 ? 'delivery' : 'deliveries'
  return shown === all ? `${all} ${noun}` : `${shown} of ${all} ${noun}`
}

const copy = async (value: string, what: string) => {
  await navigator.clipboard.writeText(value)
  toast(`Copied ${what}`)
}

function useRetry(orgId: string, webhookId: string, delivery: WebhookDelivery) {
  const retry = useRetryDelivery()
  const run = () =>
    retry.mutate(
      { orgId, webhookId, deliveryId: delivery.id },
      {
        onError: (error) =>
          toast.error(`Could not send ${eventLabel(delivery.eventType).toLowerCase()} again`, {
            description: errorMessage(error),
          }),
      },
    )
  return { run, pending: retry.isPending }
}

function DeliveryRow({
  orgId,
  webhookId,
  delivery: d,
  selected,
  onSelect,
}: {
  orgId: string
  webhookId: string
  delivery: WebhookDelivery
  selected: boolean
  onSelect: () => void
}) {
  const retry = useRetry(orgId, webhookId, d)
  const state = deliveryState[d.state]
  const label = eventLabel(d.eventType)
  return (
    <TableRow
      aria-selected={selected}
      onClick={(e) => {
        if ((e.target as Element).closest('button, a, [role="menuitem"]')) return
        onSelect()
      }}
      className={cn(TABLE.row, 'cursor-default', selected && 'bg-accent hover:bg-accent')}
    >
      <TableCell className={cn(TABLE.cell, TABLE.clip)}>
        <button
          type="button"
          onClick={onSelect}
          title={d.eventType}
          className="max-w-full truncate rounded-sm text-left font-medium hover:underline"
        >
          {label}
        </button>
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip)}>
        <span title={d.lastError}>
          <StateText
            dot="narrow"
            look={retry.pending ? 'changing' : state.look}
            label={retry.pending ? 'Queuing' : state.label}
          />
        </span>
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.num, 'hidden xl:table-cell')}>{d.attempts}</TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.num, 'hidden md:table-cell')}>
        {d.lastStatus ?? <span className="text-subtle-foreground">–</span>}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground 2xl:table-cell')}>
        {d.lastAttemptAt ? <Time iso={d.lastAttemptAt} /> : <span className="text-subtle-foreground">–</span>}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground sm:table-cell')}>
        <Time iso={d.createdAt} />
      </TableCell>
      <TableCell className={TABLE.cell}>
        <RowActions
          name={label}
          primary={
            d.retryable && (
              <RowButton label="Send again" onClick={retry.run}>
                {retry.pending ? <Spinner /> : <RotateCw aria-hidden />}
              </RowButton>
            )
          }
        >
          <DropdownMenuItem onSelect={onSelect}>Show attempts and payload</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => copy(d.eventId, 'the event ID')}>Copy event ID</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => copy(d.id, 'the delivery ID')}>Copy delivery ID</DropdownMenuItem>
        </RowActions>
      </TableCell>
    </TableRow>
  )
}

/** One delivery: its state, why it cannot be sent again, its attempts, the payload. */
function DeliveryDetail({
  orgId,
  webhookId,
  delivery: d,
}: {
  orgId: string
  webhookId: string
  delivery: WebhookDelivery
}) {
  const retry = useRetry(orgId, webhookId, d)
  const state = deliveryState[d.state]
  const payload = JSON.stringify(d.payload, null, 2)
  const lastResponse = [...d.attemptLog].reverse().find((a) => a.response)?.response
  return (
    <div className="min-h-0 flex-auto overflow-y-auto">
      <Fields className="[--field-label:7rem]">
        <Field label="Event">
          <span className="truncate">{eventLabel(d.eventType)}</span>
          <span className="truncate font-mono text-xs text-subtle-foreground">{d.eventType}</span>
        </Field>
        <Field label="State">
          <StateText look={state.look} label={state.label} className="flex-1" />
          {d.retryable ? (
            <Button variant="outline" size="xs" disabled={retry.pending} aria-busy={retry.pending} onClick={retry.run}>
              {retry.pending && <Spinner className="size-3" />}
              Send again
            </Button>
          ) : null}
        </Field>
        {d.lastError && (
          <Field label="Last error">
            <span className="min-w-0 text-pretty">{d.lastError}</span>
          </Field>
        )}
        {d.nextAttemptAt && (
          <Field label="Next attempt">
            <Time iso={d.nextAttemptAt} />
          </Field>
        )}
        <Field label="Event ID">
          <span className="truncate font-mono text-xs">{d.eventId}</span>
          <CopyButton text={d.eventId} label="Copy the event ID" />
        </Field>
      </Fields>
        {!d.retryable && d.state !== 'succeeded' && (
          <div className="border-t border-line-subtle px-(--pad) py-2">
            <Hint>
              {d.state === 'pending'
                ? 'It is still being sent. Send again is possible once it ends.'
                : 'Its event is too old to send again.'}
            </Hint>
          </div>
        )}
      {d.attemptLog.length > 0 && (
        <Table className={TABLE.fixed}>
          <TableHeader>
            <TableRow className={TABLE.headRow}>
              <TableHead className={cn(TABLE.head, 'static')} style={share(30)}>
                Attempt
              </TableHead>
              <TableHead className={cn(TABLE.head, 'static')} style={share(45)}>
                At
              </TableHead>
              <TableHead className={cn(TABLE.head, TABLE.num, 'static')} style={share(30)}>
                HTTP
              </TableHead>
              <TableHead className={cn(TABLE.head, TABLE.num, 'static')} style={share(35)}>
                Took
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {d.attemptLog.map((a) => (
              <TableRow key={a.attempt} className={TABLE.row}>
                <TableCell className={cn(TABLE.cell, 'tabular-nums')}>{a.attempt}</TableCell>
                <TableCell className={cn(TABLE.cell, TABLE.clip, 'text-muted-foreground')}>
                  <Time iso={a.at} />
                </TableCell>
                <TableCell className={cn(TABLE.cell, TABLE.num, a.error && 'text-destructive-text')} title={a.error}>
                  {a.status ?? (a.error ? 'Error' : '–')}
                </TableCell>
                <TableCell className={cn(TABLE.cell, TABLE.num, 'text-muted-foreground')}>{ms(a.durationMs)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {lastResponse && <Code title="Last response" text={lastResponse} />}
      <Code title="Payload" text={payload} />
    </div>
  )
}

/** A block of text as the receiver sees it, with copy. */
function Code({ title, text }: { title: string; text: string }) {
  return (
    <section className="border-t border-line-subtle px-(--pad) py-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
        <CopyButton text={text} label={`Copy the ${title.toLowerCase()}`} />
      </div>
      <pre className="max-h-80 overflow-auto rounded-lg bg-background p-3 font-mono text-xs/5 whitespace-pre-wrap break-all">
        {text}
      </pre>
    </section>
  )
}
