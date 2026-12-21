// What the "New machine" page reads and sends: the operation of a create,
// followed with the API's long poll; the creates themselves; and the prices
// of a size, from what the API says.
import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { api, idempotencyKey, retryRead, unwrap } from './client'
import { orgQuery, machinesQuery, templatesQuery } from './queries'
import { secretsQuery } from './account-queries'
import { snapshotsQuery } from './snapshot-usage-queries'
import { startForWorkspace, within } from './preload'
import type { QueryClient } from '@tanstack/react-query'
import type { Operation, Schemas } from './client'
import type { Prefs } from '#/lib/prefs'

/**
 * An operation, read with the API's long poll: each answer comes when its
 * state or phase changes (or after 25 s), and the next request follows at
 * once, until it is done. It reads the control plane only: nothing in the
 * machine runs for it.
 */
export const operationQuery = (id: string) =>
  queryOptions({
    queryKey: ['operation', id],
    queryFn: ({ signal }) =>
      unwrap(
        api.GET('/v1/operations/{id}', {
          params: { path: { id }, query: { wait: '25' } },
          signal,
        }),
      ),
    retry: retryRead,
    staleTime: 0,
    refetchOnWindowFocus: false,
    refetchInterval: (query) => {
      const state = query.state.data?.state
      return state === 'succeeded' || state === 'failed' ? false : 50
    },
    // The long poll goes on while the tab is hidden: the create's end must not wait for a look.
    refetchIntervalInBackground: true,
  })

export interface CreateResult {
  name: string
  operation?: Operation
  error?: unknown
}

/**
 * One or more creates. The API makes one machine per request: each one
 * succeeds or fails by itself, in order, so that a plan limit stops the
 * rest with its reason.
 */
export function useCreateMachines() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (requests: Array<Schemas['CreateMachineRequest']>) => {
      const results: Array<CreateResult> = []
      for (const body of requests) {
        try {
          const operation = await unwrap(
            api.POST('/v1/machines', {
              params: { header: { 'Idempotency-Key': idempotencyKey() } },
              body,
            }),
          )
          results.push({ name: body.name ?? operation.machineId, operation })
        } catch (error) {
          results.push({ name: body.name ?? '', error })
          // A refusal (a limit, a size, a name) would refuse the others too.
          break
        }
      }
      return results
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['machines'] }),
        queryClient.invalidateQueries({ queryKey: ['org'] }),
        queryClient.invalidateQueries({ queryKey: ['usage'] }),
      ]),
  })
}

/** Grows a new machine's disk (`/data`) to the size the user chose: the API creates it at its size's. */
export const growDisk = (id: string, persistentDiskGiB: number) =>
  unwrap(
    api.PATCH('/v1/machines/{id}', {
      params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
      body: { persistentDiskGiB },
    }),
  )

// ---------------------------------------------------------------------------
// Prices. The API has no price list for the sizes of Linux machines. It rates
// each month's use by size, and `GET /v1/orgs/{id}` gives the month's vCPU
// hours and their cost, memory GiB-hours and theirs, disk GiB-hours and
// theirs: their quotients are the rates in force. GPU types, the Mac lease
// and the Windows license carry their own price per hour.

export interface Rates {
  vcpuHour: number
  memGiBHour: number
  /** Per GiB-hour of disk beyond what the plan includes; null: no disk was billed this month. */
  diskGiBHour: number | null
  includedDiskGiB?: number
}

/** The month's rates, or null while the workspace has no rated compute this month. */
export function ratesOf(usage: Schemas['OrgUsage'] | undefined): Rates | null {
  if (!usage || !(usage.vcpuHours > 0) || !(usage.memGiBHours > 0)) return null
  return {
    vcpuHour: usage.vcpuUSD / usage.vcpuHours,
    memGiBHour: usage.memUSD / usage.memGiBHours,
    diskGiBHour: usage.storageGiBHours > 0 ? usage.storageUSD / usage.storageGiBHours : null,
    includedDiskGiB: usage.includedDiskGiB,
  }
}

/** "$0.034", "$1.89", "$0.0045": enough digits for a price per hour. */
export function hourly(amount: number) {
  if (amount === 0) return '$0'
  const digits = amount >= 1 ? 2 : amount >= 0.01 ? 3 : 4
  return `$${amount.toFixed(digits)}`
}

/** The page's loader: the workspace with its usage, its templates, snapshots, secrets and machines. */
export function loadNewMachine({
  context: { queryClient, prefs },
}: {
  context: { queryClient: QueryClient; prefs: Prefs }
}) {
  void queryClient.prefetchQuery(snapshotsQuery)
  void queryClient.prefetchQuery(machinesQuery)
  return within(
    startForWorkspace(queryClient, prefs, (orgId) => [
      queryClient.prefetchQuery(templatesQuery(orgId)),
      queryClient.prefetchQuery(orgQuery(orgId)),
      queryClient.prefetchQuery(secretsQuery(orgId)),
    ]),
  )
}
