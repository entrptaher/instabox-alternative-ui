// What the Snapshots and Usage pages read from the instabox API, and the one
// change they make.
import {
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { ApiError, api, idempotencyKey, unwrap } from './client'
import type { Schemas } from './client'

export type Snapshot = Schemas['Snapshot']

const retry = (failures: number, error: Error) =>
  failures < 2 && (!(error instanceof ApiError) || error.retryable)

/** Every snapshot of every org of the account; pages filter by `orgId`. */
export const snapshotsQuery = queryOptions({
  queryKey: ['snapshots'],
  queryFn: () => unwrap(api.GET('/v1/snapshots')).then((r) => r.snapshots),
  retry,
  // A new snapshot is `pending` for a while: look again until it is ready.
  refetchInterval: (query) =>
    query.state.data?.some((s) => s.status === 'pending') ? 5_000 : 60_000,
})

export function useDeleteSnapshot() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (snapshot: Snapshot) =>
      unwrap(
        api.DELETE('/v1/snapshots/{id}', {
          params: {
            path: { id: snapshot.id },
            header: {
              'Idempotency-Key': idempotencyKey(),
              // The API deletes only when this names the snapshot.
              'X-Confirm-Delete': snapshot.id,
            },
          },
        }),
      ),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['snapshots'] }),
        queryClient.invalidateQueries({ queryKey: ['usage'] }),
      ]),
  })
}

/** An org's counts, limits and this month's cost. */
export const usageQuery = (orgId: string) =>
  queryOptions({
    queryKey: ['usage', orgId],
    queryFn: () =>
      unwrap(api.GET('/v1/usage', { params: { query: { org: orgId } } })),
    retry,
    staleTime: 60_000,
  })

/** This month's cost of each machine of an org, the most compute first. */
export const usageMachinesQuery = (orgId: string) =>
  queryOptions({
    queryKey: ['usage', orgId, 'machines'],
    queryFn: () =>
      unwrap(
        api.GET('/v1/usage/machines', {
          params: { query: { org: orgId, limit: 100 } },
        }),
      ),
    retry,
    staleTime: 60_000,
  })
