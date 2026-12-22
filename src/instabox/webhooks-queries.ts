// The workspace's webhook endpoints, their deliveries, and the changes made
// to them. The owner and admins only; the server may have webhooks off.
import {
  infiniteQueryOptions,
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { ApiError, api, retryRead, unwrap } from './client'
import { startForWorkspace } from './preload'
import type { QueryClient } from '@tanstack/react-query'
import type { Schemas } from './client'
import type { Lifecycle } from '#/lib/health'
import type { Prefs } from '#/lib/prefs'

export type Webhook = Schemas['Webhook']
export type WebhookList = Schemas['WebhookList']
export type WebhookDelivery = Schemas['WebhookDelivery']
export type WebhookAttempt = Schemas['WebhookAttempt']
/** An event type. The server may offer more than the generated types know. */
export type EventType = Schemas['WebhookEventType']

// A read the role may not make (403), or a server with webhooks off (404),
// is not tried again: the page says why.
const retry = (failures: number, error: Error) =>
  !(error instanceof ApiError && (error.status === 403 || error.status === 404)) &&
  retryRead(failures, error)

export const webhooksQuery = (orgId: string) =>
  queryOptions({
    queryKey: ['webhooks', orgId],
    queryFn: () =>
      unwrap(api.GET('/v1/orgs/{id}/webhooks', { params: { path: { id: orgId } } })),
    retry,
  })

export const webhookQuery = (orgId: string, webhookId: string) =>
  queryOptions({
    queryKey: ['webhooks', orgId, webhookId],
    queryFn: () =>
      unwrap(
        api.GET('/v1/orgs/{id}/webhooks/{webhookId}', {
          params: { path: { id: orgId, webhookId } },
        }),
      ),
    retry,
  })

/** The deliveries a page: newest first. */
export const DELIVERY_PAGE = 50

export const deliveriesQuery = (orgId: string, webhookId: string) =>
  infiniteQueryOptions({
    queryKey: ['webhooks', orgId, webhookId, 'deliveries'],
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/v1/orgs/{id}/webhooks/{webhookId}/deliveries', {
          params: {
            path: { id: orgId, webhookId },
            query: { limit: DELIVERY_PAGE, cursor: pageParam ?? undefined },
          },
        }),
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    retry,
    // A pending delivery changes: the list follows while one is in view.
    refetchInterval: (query) =>
      query.state.data?.pages.some((p) => p.items.some((d) => d.state === 'pending'))
        ? 5_000
        : 60_000,
  })

// ---------------------------------------------------------------------------
// Changes. Each refreshes what it changed.

const invalidate = (queryClient: QueryClient, orgId: string, webhookId?: string) =>
  queryClient.invalidateQueries({
    queryKey: webhookId ? ['webhooks', orgId, webhookId] : ['webhooks', orgId],
  })

export function useCreateWebhook() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ orgId, body }: { orgId: string; body: Schemas['CreateWebhookRequest'] }) =>
      unwrap(api.POST('/v1/orgs/{id}/webhooks', { params: { path: { id: orgId } }, body })),
    onSettled: (_d, _e, { orgId }) => invalidate(queryClient, orgId),
  })
}

export function useUpdateWebhook() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      orgId,
      webhookId,
      body,
    }: {
      orgId: string
      webhookId: string
      body: Schemas['UpdateWebhookRequest']
    }) =>
      unwrap(
        api.PATCH('/v1/orgs/{id}/webhooks/{webhookId}', {
          params: { path: { id: orgId, webhookId } },
          body,
        }),
      ),
    onSuccess: (updated, { orgId, webhookId }) =>
      queryClient.setQueryData(webhookQuery(orgId, webhookId).queryKey, updated),
    onSettled: (_d, _e, { orgId }) => invalidate(queryClient, orgId),
  })
}

export function useDeleteWebhook() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ orgId, webhookId }: { orgId: string; webhookId: string }) =>
      unwrap(
        api.DELETE('/v1/orgs/{id}/webhooks/{webhookId}', {
          params: { path: { id: orgId, webhookId } },
        }),
      ),
    onSuccess: (_d, { orgId, webhookId }) =>
      queryClient.removeQueries({ queryKey: ['webhooks', orgId, webhookId] }),
    onSettled: (_d, _e, { orgId }) =>
      queryClient.invalidateQueries({ queryKey: ['webhooks', orgId], exact: true }),
  })
}

export function useTestWebhook() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ orgId, webhookId }: { orgId: string; webhookId: string }) =>
      unwrap(
        api.POST('/v1/orgs/{id}/webhooks/{webhookId}/test', {
          params: { path: { id: orgId, webhookId } },
        }),
      ),
    onSettled: (_d, _e, { orgId, webhookId }) => invalidate(queryClient, orgId, webhookId),
  })
}

export function useRetryDelivery() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      orgId,
      webhookId,
      deliveryId,
    }: {
      orgId: string
      webhookId: string
      deliveryId: string
    }) =>
      unwrap(
        api.POST('/v1/orgs/{id}/webhooks/{webhookId}/deliveries/{deliveryId}/retry', {
          params: { path: { id: orgId, webhookId, deliveryId } },
        }),
      ),
    onSettled: (_d, _e, { orgId, webhookId }) => invalidate(queryClient, orgId, webhookId),
  })
}

/** A new signing secret: the answer holds it, shown once. */
export function useRotateSecret() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ orgId, webhookId }: { orgId: string; webhookId: string }) =>
      unwrap(
        api.POST('/v1/orgs/{id}/webhooks/{webhookId}/rotate', {
          params: { path: { id: orgId, webhookId } },
        }),
      ),
    onSettled: (_d, _e, { orgId, webhookId }) => invalidate(queryClient, orgId, webhookId),
  })
}

// ---------------------------------------------------------------------------
// The loaders.

interface LoaderContext {
  context: { queryClient: QueryClient; prefs: Prefs }
}

export function loadWebhooks({ context: { queryClient, prefs } }: LoaderContext) {
  void startForWorkspace(queryClient, prefs, (orgId) => [
    queryClient.prefetchQuery(webhooksQuery(orgId)),
  ])
}

export function loadWebhook({
  context: { queryClient, prefs },
  params: { id },
}: LoaderContext & { params: { id: string } }) {
  void startForWorkspace(queryClient, prefs, (orgId) => [
    queryClient.prefetchQuery(webhooksQuery(orgId)),
    queryClient.prefetchQuery(webhookQuery(orgId, id)),
    queryClient.prefetchInfiniteQuery(deliveriesQuery(orgId, id)),
  ])
}

// ---------------------------------------------------------------------------
// Words.

/** "Machine created" for `sandbox.created`: the product's words; the raw name is the row's title. */
export function eventLabel(type: string) {
  const [kind, what = ''] = type.split('.')
  const noun =
    kind === 'sandbox' ? 'Machine' : kind === 'snapshot' ? 'Snapshot' : kind === 'webhook' ? 'Webhook' : kind
  const verb: Record<string, string> = {
    suspended: 'paused',
    queued: 'queued',
    queue_ended: 'left the queue',
    test: 'test',
  }
  return `${noun} ${verb[what] ?? what.replace(/_/g, ' ')}`
}

/** "All 11 events", "3 events", "Machine created". */
export function eventsSummary(events: Array<string>, all: number) {
  if (events.length === all) return `All ${all} events`
  if (events.length === 1) return eventLabel(events[0])
  return `${events.length} events`
}

/** The kinds of events, for the groups of the event list: "Machine", "Snapshot". */
export const eventKind = (type: string) => eventLabel(type).split(' ')[0]

/** A webhook's state: on, off by an admin, off by the server after 5 days of failures, or failing. */
export function endpointState(w: Webhook): { label: string; look: Lifecycle } {
  if (!w.enabled)
    return w.disabledReason === 'failing'
      ? { label: 'Disabled after failures', look: 'error' }
      : { label: 'Disabled', look: 'stopped' }
  return w.failingSince ? { label: 'Failing', look: 'error' } : { label: 'Enabled', look: 'running' }
}

export const deliveryState: Record<WebhookDelivery['state'], { label: string; look: Lifecycle }> = {
  succeeded: { label: 'Delivered', look: 'paused' },
  failed: { label: 'Failed', look: 'error' },
  pending: { label: 'Pending', look: 'changing' },
}

/** "example.com/hooks/instabox": the URL without its scheme, for a title. */
export const shortUrl = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '')
