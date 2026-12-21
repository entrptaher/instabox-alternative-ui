// What the machine page's Metrics, Ports and Files tabs read and change.
import {
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { ApiError, api, unwrap } from './client'
import type { Schemas } from './client'

export type MachineMetric = Schemas['MachineMetric']
export type PublicPort = Schemas['PublicPort']
export type FileEntry = Schemas['FileEntry']
export type Files = Schemas['Files']

export type MetricsRange = '1h' | '24h'

export const RANGE_MS: Record<MetricsRange, number> = {
  '1h': 3_600_000,
  // The API refuses a `since` older than 24 hours; a clock a little behind
  // the server's must not push it over.
  '24h': 24 * 3_600_000 - 2 * 60_000,
}

const retry = (failures: number, error: Error) =>
  failures < 2 && (!(error instanceof ApiError) || error.retryable)

/**
 * The samples of the last hour or day. `since` is taken at each fetch, so the
 * window moves forward with every refetch.
 */
export const metricsQuery = (id: string, range: MetricsRange) =>
  queryOptions({
    queryKey: ['machine-metrics', id, range],
    queryFn: () =>
      unwrap(
        api.GET('/v1/machines/{id}/metrics', {
          params: {
            path: { id },
            query: { since: new Date(Date.now() - RANGE_MS[range]).toISOString() },
          },
        }),
      ),
    retry,
    refetchInterval: 30_000,
  })

export const machinePortsQuery = (id: string) =>
  queryOptions({
    queryKey: ['machine-ports', id],
    queryFn: () =>
      unwrap(
        api.GET('/v1/machines/{id}/ports', { params: { path: { id } } }),
      ).then((r) => r.ports),
    retry,
  })

function useRefreshPorts() {
  const queryClient = useQueryClient()
  return (id: string) =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['machine-ports', id] }),
      queryClient.invalidateQueries({ queryKey: ['ports'] }),
    ])
}

export function usePublishPort() {
  const refresh = useRefreshPorts()
  return useMutation({
    mutationFn: ({
      id,
      body,
    }: {
      id: string
      body: Schemas['PublishPortRequest']
    }) =>
      unwrap(
        api.POST('/v1/machines/{id}/ports', { params: { path: { id } }, body }),
      ),
    onSettled: (_data, _error, { id }) => refresh(id),
  })
}

export function useUnpublishPort() {
  const refresh = useRefreshPorts()
  return useMutation({
    mutationFn: ({ id, port }: { id: string; port: number }) =>
      unwrap(
        api.DELETE('/v1/machines/{id}/ports/{port}', {
          params: { path: { id, port } },
        }),
      ),
    onSettled: (_data, _error, { id }) => refresh(id),
  })
}

/** A directory's entries or a file's content, read live from a running machine. */
export const filesQuery = (id: string, path: string) =>
  queryOptions({
    queryKey: ['machine-files', id, path],
    queryFn: () =>
      unwrap(
        api.GET('/v1/machines/{id}/files', {
          params: { path: { id }, query: { path } },
        }),
      ),
    retry: false,
  })
