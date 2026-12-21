// What the machine page reads from the instabox API, and the changes it makes.
import {
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { ApiError, api, retryRead, idempotencyKey, unwrap } from './client'
import { machinesQuery } from './queries'
import type { Schemas } from './client'

const retry = (failures: number, error: Error) =>
  retryRead(failures, error) &&
  // A deleted machine stays deleted.
  !(error instanceof ApiError && error.status === 404)

/**
 * One machine, from the machine list: no request of its own unless the list
 * does not hold it (then its own read says whether it was deleted). The live
 * stream (src/instabox/live.ts) keeps it current; the page never polls it.
 */
export const machineQuery = (id: string) =>
  queryOptions({
    queryKey: ['machine', id],
    queryFn: async ({ client }) =>
      (await client.ensureQueryData(machinesQuery)).find((m) => m.id === id) ??
      unwrap(api.GET('/v1/machines/{id}', { params: { path: { id } } })),
    retry,
  })

/**
 * The end of a machine's console and its last operations. Read when the
 * user opens them, presses Refresh, or acts on the machine; never on a timer
 * or on focus, so that an open tab costs the machine nothing. `_live` is
 * kept for the callers of the earlier form.
 */
export const logsQuery = (id: string, _live?: boolean) =>
  queryOptions({
    queryKey: ['machine-logs', id],
    queryFn: () =>
      unwrap(
        api.GET('/v1/machines/{id}/logs', {
          params: { path: { id }, query: { tail: 500 } },
        }),
      ),
    retry,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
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
