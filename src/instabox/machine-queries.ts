// What the machine page reads from the instabox API, and the changes it makes.
import {
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { ApiError, api, idempotencyKey, unwrap } from './client'
import { isBusy } from '#/lib/health'
import type { Schemas } from './client'

const retry = (failures: number, error: Error) =>
  failures < 2 &&
  (!(error instanceof ApiError) || error.retryable) &&
  // A deleted machine stays deleted.
  !(error instanceof ApiError && error.status === 404)

/** One machine; read often while an operation runs. */
export const machineQuery = (id: string) =>
  queryOptions({
    queryKey: ['machine', id],
    queryFn: () =>
      unwrap(api.GET('/v1/machines/{id}', { params: { path: { id } } })),
    retry,
    refetchInterval: (query) => {
      // A deleted machine stays deleted: stop asking.
      const error = query.state.error
      if (error instanceof ApiError && error.status === 404) return false
      return query.state.data && isBusy(query.state.data) ? 2_500 : 15_000
    },
  })

/** The end of a machine's console and its last operations; read again every 10 seconds while `live`. */
export const logsQuery = (id: string, live: boolean) =>
  queryOptions({
    queryKey: ['machine-logs', id],
    queryFn: () =>
      unwrap(
        api.GET('/v1/machines/{id}/logs', {
          params: { path: { id }, query: { tail: 500 } },
        }),
      ),
    retry,
    refetchInterval: live ? 10_000 : false,
  })

export function useUpdateMachine() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      id,
      body,
    }: {
      id: string
      body: Schemas['UpdateMachineRequest']
    }) =>
      unwrap(
        api.PATCH('/v1/machines/{id}', {
          params: {
            path: { id },
            header: { 'Idempotency-Key': idempotencyKey() },
          },
          body,
        }),
      ),
    onSuccess: (result, { id }) => {
      // A change that needs a restart answers with an operation, not the machine.
      if ('revision' in result) queryClient.setQueryData(['machine', id], result)
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: ['machines'] }),
        queryClient.invalidateQueries({ queryKey: ['machine', id] }),
      ])
    },
  })
}

export function useSaveSnapshot() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      unwrap(
        api.POST('/v1/machines/{id}/snapshots', {
          params: {
            path: { id },
            header: { 'Idempotency-Key': idempotencyKey() },
          },
          body: { name },
        }),
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ['snapshots'] }),
  })
}
