import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { Plus, Send } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import {
  Empty,
  ErrorNote,
  FilterInput,
  Loading,
  Page,
  PageHeader,
  RowActions,
  RowButton,
  SortHead,
  StateText,
  TABLE,
  Time,
  Toolbar,
  countOf,
  share,
  timeValue,
  useSort,
} from '#/components/kit'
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
import { Tooltip, TooltipContent, TooltipTrigger } from '#/components/ui/tooltip'
import {
  DeleteEndpointDialog,
  EndpointDialog,
  RotateDialog,
} from '#/components/webhook-dialogs'
import { ApiError, errorMessage } from '#/instabox/client'
import {
  endpointState,
  eventLabel,
  eventsSummary,
  loadWebhooks,
  shortUrl,
  useTestWebhook,
  useUpdateWebhook,
  webhooksQuery,
} from '#/instabox/webhooks-queries'
import { useDashboard } from '#/lib/dashboard'
import { cn } from '#/lib/utils'
import type { TileSpec } from '#/components/tiles'
import type { Webhook } from '#/instabox/webhooks-queries'

export const Route = createFileRoute('/_app/webhooks/')({
  loader: loadWebhooks,
  head: () => ({ meta: [{ title: 'Webhooks · instabox' }] }),
  component: WebhooksPage,
})

// One tile: the endpoints over the frame's width.
const TILES = [
  { id: 'endpoints', title: 'Endpoints', size: 'fill' },
] as const satisfies ReadonlyArray<TileSpec>

const SORT = {
  url: (w: Webhook) => shortUrl(w.url),
  state: (w: Webhook) => endpointState(w).label,
  events: (w: Webhook) => w.events.length,
  description: (w: Webhook) => w.description || undefined,
  updated: (w: Webhook) => timeValue(w.updatedAt),
}

function WebhooksPage() {
  const { org } = useDashboard()
  const tiles = useTiles('webhooks', TILES)
  const list = useQuery(webhooksQuery(org.id))
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<Webhook | 'new' | null>(null)
  const [rotating, setRotating] = useState<Webhook | null>(null)
  const [deleting, setDeleting] = useState<Webhook | null>(null)

  const q = query.trim().toLowerCase()
  const filtered = list.data?.items.filter(
    (w) =>
      !q ||
      w.url.toLowerCase().includes(q) ||
      w.description.toLowerCase().includes(q) ||
      w.events.some((e) => e.includes(q) || eventLabel(e).toLowerCase().includes(q)),
  )
  const { sorted, ...sortProps } = useSort(filtered, SORT, { key: 'url', dir: 'asc' })

  const refused =
    list.error instanceof ApiError && (list.error.status === 403 || list.error.status === 404)
  const full = !!list.data && list.data.items.length >= list.data.maxEndpoints

  return (
    <Page>
      <PageHeader title="Webhooks">
        {list.data &&
          (full ? (
            <Tooltip>
              <TooltipTrigger asChild>
                {/* A disabled button gets no pointer events: the span holds the tooltip. */}
                <span tabIndex={0} className="rounded-full">
                  <Button disabled>
                    <Plus aria-hidden />
                    New endpoint
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent>
                This workspace has its {list.data.maxEndpoints} endpoints. Delete one to add another.
              </TooltipContent>
            </Tooltip>
          ) : (
            <Button onClick={() => setEditing('new')}>
              <Plus aria-hidden />
              New endpoint
            </Button>
          ))}
      </PageHeader>
      <Toolbar>
        <FilterInput
          aria-label="Filter endpoints"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </Toolbar>
      <Tiles tiles={tiles}>
        <Tile id="endpoints">
          {list.isPending ? (
            <Loading />
          ) : refused ? (
            (list.error as ApiError).status === 404 ? (
              <Empty title="Webhooks are off">The instabox server has webhooks turned off.</Empty>
            ) : (
              <Empty title="Webhooks are for admins">
                The owner and the admins of this workspace manage its webhooks.
              </Empty>
            )
          ) : list.isError ? (
            <ErrorNote error={list.error} onRetry={() => list.refetch()} />
          ) : list.data.items.length === 0 ? (
            <Empty title="No endpoints">
              An endpoint gets a signed POST for each machine or snapshot event you choose.
            </Empty>
          ) : !sorted || sorted.length === 0 ? (
            <Empty title="No endpoint matches">
              <Button variant="outline" className="mt-3" onClick={() => setQuery('')}>
                Clear filter
              </Button>
            </Empty>
          ) : (
            <Table className={TABLE.fixed}>
              <TableHeader>
                <TableRow className={TABLE.headRow}>
                  <SortHead label="Endpoint" column="url" style={share(110)} {...sortProps} />
                  <SortHead label="State" column="state" style={share(45)} {...sortProps} />
                  <SortHead
                    label="Events"
                    column="events"
                    className="hidden md:table-cell"
                    style={share(45)}
                    {...sortProps}
                  />
                  <SortHead
                    label="Description"
                    column="description"
                    className="hidden lg:table-cell"
                    style={share(70)}
                    {...sortProps}
                  />
                  <SortHead
                    label="Changed"
                    column="updated"
                    className="hidden sm:table-cell"
                    style={share(35)}
                    {...sortProps}
                  />
                  <TableHead className={cn(TABLE.head, TABLE.actions)}>
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sorted.map((w) => (
                  <EndpointRow
                    key={w.id}
                    orgId={org.id}
                    endpoint={w}
                    allEvents={list.data.eventTypes.length}
                    onEdit={() => setEditing(w)}
                    onRotate={() => setRotating(w)}
                    onDelete={() => setDeleting(w)}
                  />
                ))}
              </TableBody>
              <TableFooter>
                <TableRow className={TABLE.headRow}>
                  <TableCell className={TABLE.foot} colSpan={2}>
                    {sorted.length < list.data.items.length
                      ? countOf(sorted.length, list.data.items.length, 'endpoint')
                      : `${list.data.items.length} of ${list.data.maxEndpoints} endpoints`}
                  </TableCell>
                  <TableCell className={cn(TABLE.foot, 'hidden md:table-cell')} />
                  <TableCell className={cn(TABLE.foot, 'hidden lg:table-cell')} />
                  <TableCell className={cn(TABLE.foot, 'hidden sm:table-cell')} />
                  <TableCell className={TABLE.foot} />
                </TableRow>
              </TableFooter>
            </Table>
          )}
        </Tile>
      </Tiles>

      <EndpointDialog
        orgId={org.id}
        eventTypes={list.data?.eventTypes ?? []}
        endpoint={editing === 'new' ? null : editing}
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
      />
      <RotateDialog orgId={org.id} endpoint={rotating} onClose={() => setRotating(null)} />
      <DeleteEndpointDialog orgId={org.id} endpoint={deleting} onClose={() => setDeleting(null)} />
    </Page>
  )
}

function EndpointRow({
  orgId,
  endpoint: w,
  allEvents,
  onEdit,
  onRotate,
  onDelete,
}: {
  orgId: string
  endpoint: Webhook
  allEvents: number
  onEdit: () => void
  onRotate: () => void
  onDelete: () => void
}) {
  const navigate = useNavigate()
  const update = useUpdateWebhook()
  const test = useTestWebhook()
  const state = endpointState(w)
  const name = shortUrl(w.url)

  const setEnabled = (enabled: boolean) =>
    update.mutate(
      { orgId, webhookId: w.id, body: { enabled } },
      {
        onError: (error) =>
          toast.error(`Could not ${enabled ? 'enable' : 'disable'} ${name}`, {
            description: errorMessage(error),
          }),
      },
    )

  const sendTest = () =>
    test.mutate(
      { orgId, webhookId: w.id },
      {
        // The delivery shows on the endpoint's page, not here.
        onSuccess: () =>
          toast(`Queued a test event for ${name}`, {
            action: {
              label: 'Open',
              onClick: () => void navigate({ to: '/webhooks/$id', params: { id: w.id } }),
            },
          }),
        onError: (error) =>
          toast.error(`Could not send a test event to ${name}`, { description: errorMessage(error) }),
      },
    )

  return (
    <TableRow className={TABLE.row}>
      <TableCell className={cn(TABLE.cell, TABLE.clip)}>
        <Link
          to="/webhooks/$id"
          params={{ id: w.id }}
          title={w.url}
          className="rounded-sm font-medium hover:underline"
        >
          {name}
        </Link>
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip)}>
        <span
          title={
            w.failingSince
              ? `Every attempt failed since ${new Date(w.failingSince).toLocaleString('en')}`
              : undefined
          }
        >
          <StateText
            dot="narrow"
            look={update.isPending ? 'changing' : state.look}
            label={update.isPending ? (update.variables?.body.enabled ? 'Enabling' : 'Disabling') : state.label}
          />
        </span>
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, 'hidden md:table-cell')}>
        <span title={w.events.join(', ')}>{eventsSummary(w.events, allEvents)}</span>
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground lg:table-cell')}>
        {w.description ? <span title={w.description}>{w.description}</span> : <span className="text-subtle-foreground">–</span>}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground sm:table-cell')}>
        <Time iso={w.updatedAt} />
      </TableCell>
      <TableCell className={TABLE.cell}>
        <RowActions
          name={name}
          primary={
            w.enabled && (
              <RowButton label={test.isPending ? 'Sending a test event' : 'Send a test event'} onClick={sendTest}>
                <Send aria-hidden />
              </RowButton>
            )
          }
        >
          <DropdownMenuItem asChild>
            <Link to="/webhooks/$id" params={{ id: w.id }}>
              Open deliveries
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onEdit}>Edit…</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setEnabled(!w.enabled)}>
            {w.enabled ? 'Disable' : 'Enable'}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onRotate}>New signing secret…</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={onDelete}>
            Delete…
          </DropdownMenuItem>
        </RowActions>
      </TableCell>
    </TableRow>
  )
}
