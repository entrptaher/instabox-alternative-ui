// What the machine page's metrics, ports and files read and change.
import {
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { api, retryRead, unwrap } from './client'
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

const retry = retryRead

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
    // Samples the host takes every 30 s: reading them is not activity in the
    // machine. Read again only while the chart is on screen and the tab visible.
    refetchInterval: 30_000,
    refetchOnWindowFocus: false,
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

/**
 * A directory's entries or a file's content, read live from a running
 * machine. The read runs in the machine like a command, so it counts as
 * activity: it is made when the user opens the path or presses Refresh, never
 * on a timer or on focus. Never for a paused machine: one paused for
 * idleness would be resumed.
 */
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
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
