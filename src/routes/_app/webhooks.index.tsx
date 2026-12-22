import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { Plus, Send } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import {
  Block,
  Blocks,
  Empty,
  ErrorNote,
  FilterInput,
  Loading,
  NoMatch,
  Page,
  PageHeader,
  Panel,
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
import { columnsOf, listSearch, useFilterText } from '#/lib/list-search'
import { cn } from '#/lib/utils'
import type { Webhook } from '#/instabox/webhooks-queries'
import type { ListSearch } from '#/lib/list-search'

const SORT = {
  url: (w: Webhook) => shortUrl(w.url),
  state: (w: Webhook) => endpointState(w).label,
  events: (w: Webhook) => w.events.length,
  description: (w: Webhook) => w.description || undefined,
  updated: (w: Webhook) => timeValue(w.updatedAt),
}
type Search = ListSearch<keyof typeof SORT>

export const Route = createFileRoute('/_app/webhooks/')({
  validateSearch: (search: Record<string, unknown>): Search => listSearch(search, columnsOf(SORT)),
  loader: loadWebhooks,
  head: () => ({ meta: [{ title: 'Webhooks · instabox' }] }),
  component: WebhooksPage,
})

// The columns a narrow table leaves out; the webhook's page has them.
const COL = {
  // The narrowest one has the state as a dot before the URL.
  state: 'hidden @[24rem]/block:table-cell',
  events: 'hidden @[41rem]/block:table-cell',
  updated: 'hidden @[48rem]/block:table-cell',
  description: 'hidden @[62rem]/block:table-cell',
}

function WebhooksPage() {
  const { org } = useDashboard()
  const list = useQuery(webhooksQuery(org.id))
  const search = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const setSearch = (patch: Partial<Search>) =>
    navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true, resetScroll: false })
  const [query, setQuery] = useFilterText(search.q, (q) => setSearch({ q }))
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
  const { sorted, ...sortProps } = useSort(
    filtered,
    SORT,
    { key: 'url', dir: 'asc' },
    { ...search, keep: setSearch },
  )

  const refused =
    list.error instanceof ApiError && (list.error.status === 403 || list.error.status === 404)
  const full = !!list.data && list.data.items.length >= list.data.maxEndpoints

  return (
    <Page>
      <PageHeader title="Webhooks">
        {!refused &&
          (full ? (
            <Tooltip>
              <TooltipTrigger asChild>
                {/* A disabled button gets no pointer events: the span holds the tooltip. */}
                <span tabIndex={0} className="rounded-full">
                  <Button disabled>
                    <Plus aria-hidden />
                    New webhook
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent>
                A workspace has at most {list.data?.maxEndpoints} webhooks. Delete one to add another.
              </TooltipContent>
            </Tooltip>
          ) : (
            <Button onClick={() => setEditing('new')}>
              <Plus aria-hidden />
              New webhook
            </Button>
          ))}
      </PageHeader>
      <Toolbar>
        <FilterInput
          aria-label="Filter webhooks"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </Toolbar>
      <Blocks fill>
        <Block>
          <Panel>
            {list.isPending ? (
              <Loading />
            ) : refused ? (
              (list.error as ApiError).status === 404 ? (
                <Empty title="Webhooks are off">This instabox server does not send them.</Empty>
              ) : (
                <Empty title="Webhooks are for admins">
                  Only an owner or admin of this workspace sees and changes them.
                </Empty>
              )
            ) : list.isError ? (
              <ErrorNote error={list.error} onRetry={() => list.refetch()} />
            ) : list.data.items.length === 0 ? (
              <Empty title="No webhooks">
                A webhook tells your server when a machine or a snapshot changes.
              </Empty>
            ) : !sorted || sorted.length === 0 ? (
              <NoMatch what="webhook" onClear={() => setQuery('')} />
            ) : (
              <Table className={TABLE.fixed}>
                <TableHeader>
                  <TableRow className={TABLE.headRow}>
                    <SortHead label="URL" column="url" style={share(110)} {...sortProps} />
                    <SortHead
                      label="State"
                      column="state"
                      className={COL.state}
                      style={share(45)}
                      {...sortProps}
                    />
                    <SortHead
                      label="Events"
                      column="events"
                      className={COL.events}
                      style={share(45)}
                      {...sortProps}
                    />
                    <SortHead
                      label="Description"
                      column="description"
                      className={COL.description}
                      style={share(70)}
                      {...sortProps}
                    />
                    <SortHead
                      label="Changed"
                      column="updated"
                      className={COL.updated}
                      style={share(44)}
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
                    <TableCell className={cn(TABLE.foot, 'whitespace-nowrap')}>
                      {sorted.length < list.data.items.length
                        ? countOf(sorted.length, list.data.items.length, 'webhook')
                        : `${list.data.items.length} of ${list.data.maxEndpoints} webhooks`}
                    </TableCell>
                    <TableCell className={cn(TABLE.foot, COL.state)} />
                    <TableCell className={cn(TABLE.foot, COL.events)} />
                    <TableCell className={cn(TABLE.foot, COL.description)} />
                    <TableCell className={cn(TABLE.foot, COL.updated)} />
                    <TableCell className={TABLE.foot} />
                  </TableRow>
                </TableFooter>
              </Table>
            )}
          </Panel>
        </Block>
      </Blocks>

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
  const [host] = name.split('/')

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
        // The delivery shows on the webhook's page, not here.
        onSuccess: () =>
          toast(`Sent a test event to ${name}`, {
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
      <TableCell className={cn(TABLE.cell, TABLE.clip, '@max-[24rem]/block:flex @max-[24rem]/block:items-center')}>
        <span
          role="img"
          aria-label={state.label}
          title={state.label}
          className="mr-2 inline-flex flex-none @[24rem]/block:hidden"
        >
          <StateText look={state.look} label="" className="[&>span:last-child]:hidden" />
        </span>
        <Link
          to="/webhooks/$id"
          params={{ id: w.id }}
          title={w.url}
          className="rounded-sm font-medium hover:underline @max-[33rem]/block:block @max-[33rem]/block:min-w-0"
        >
          {/* In a narrow table the path goes under the host. */}
          <span className="@max-[33rem]/block:block @max-[33rem]/block:truncate">{host}</span>
          <span className="@max-[33rem]/block:block @max-[33rem]/block:truncate @max-[33rem]/block:text-xs @max-[33rem]/block:font-normal @max-[33rem]/block:text-muted-foreground">
            {name.slice(host.length)}
          </span>
        </Link>
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, COL.state)}>
        <span
          title={
            w.failingSince
              ? `Every attempt failed since ${new Date(w.failingSince).toLocaleString('en')}`
              : undefined
          }
        >
          <StateText
            look={update.isPending ? 'changing' : state.look}
            label={update.isPending ? (update.variables?.body.enabled ? 'Enabling' : 'Disabling') : state.label}
          />
        </span>
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, COL.events)}>
        <span title={w.events.map(eventLabel).join(', ')}>{eventsSummary(w.events, allEvents)}</span>
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, COL.description, 'text-muted-foreground')}>
        {w.description && <span title={w.description}>{w.description}</span>}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, COL.updated, 'text-muted-foreground')}>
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
              Open webhook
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
