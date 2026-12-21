// What the pages read from the instabox API, and the changes they make.
import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { createIsomorphicFn } from '@tanstack/react-start'
import { ApiError, api, retryRead, idempotencyKey, unwrap } from './client'
import { LIVE_MACHINES, startLive } from './live'
import { isBusy } from '#/lib/health'
import type { QueryClient } from '@tanstack/react-query'
import type { Machine, Operation, Schemas } from './client'

const retry = retryRead

export const meQuery = queryOptions({
  queryKey: ['me'],
  queryFn: () => unwrap(api.GET('/v1/me')),
  retry,
  // An error the server rendered stays on the page (the signed-out page, or
  // the error with its "Try again"); the browser does not hide it behind a
  // new attempt at once.
  retryOnMount: false,
  // Signed out: look again, so that `instabox login` in a terminal is noticed.
  refetchInterval: (query) =>
    query.state.error instanceof ApiError && query.state.error.status === 401
      ? 3_000
      : false,
})

export const orgsQuery = queryOptions({
  queryKey: ['orgs'],
  queryFn: () => unwrap(api.GET('/v1/orgs')).then((r) => r.orgs),
  retry,
  staleTime: 60_000,
})

/** One org with its limits and this month's usage. */
export const orgQuery = (orgId: string) =>
  queryOptions({
    queryKey: ['org', orgId],
    queryFn: () =>
      unwrap(api.GET('/v1/orgs/{id}', { params: { path: { id: orgId } } })),
    retry,
    staleTime: 30_000,
  })

// The machine list comes from this app's live hub (src/server/live.server.ts),
// the one reader of the API for every tab: in process while the server
// renders, else from `/api/live/machines`. `fresh`: the cache asked again
// after a change, so the hub reads the API again.
const readMachines = createIsomorphicFn()
  .server((_fresh: boolean) =>
    import('#/server/live.server').then((m) => m.machinesForRender()),
  )
  .client(async (fresh: boolean) => {
    const response = await fetch(`${LIVE_MACHINES}${fresh ? '?fresh=1' : ''}`, {
      cache: 'no-store',
    })
    return { status: response.status, body: (await response.json().catch(() => null)) as unknown }
  })

async function listAllMachines(client: QueryClient): Promise<Array<Machine>> {
  // In the browser, the stream that keeps this list current (and the rest).
  startLive(client)
  const fresh = client.getQueryData(['machines']) !== undefined
  let answer: { status: number; body: unknown }
  try {
    answer = await readMachines(fresh)
  } catch (e) {
    throw new ApiError(0, {
      error: {
        code: 'network',
        message: `network error: ${e instanceof Error ? e.message : String(e)}`,
        retryable: true,
      },
    })
  }
  const machines = (answer.body as { machines?: unknown } | null)?.machines
  if (answer.status !== 200 || !Array.isArray(machines))
    throw new ApiError(answer.status || 502, answer.body)
  return machines as Array<Machine>
}

/**
 * Every machine of every org of the account; pages filter by org. The page
 * never polls it: the live stream (src/instabox/live.ts) sets it whenever
 * the hub sees a change, and a change the user makes reads it again.
 */
export const machinesQuery = queryOptions({
  queryKey: ['machines'],
  queryFn: ({ client }) => listAllMachines(client),
  retry,
  staleTime: Infinity,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
})

/** The public and private port URLs of every machine of the account. */
export const portsQuery = queryOptions({
  queryKey: ['ports'],
  queryFn: () => unwrap(api.GET('/v1/ports')).then((r) => r.ports),
  retry,
  staleTime: 30_000,
})

export type MachineUsage = Schemas['OrgMachineUsage']

/** What a machine cost in the window, at list prices: compute, disk, egress and GPU. */
export const costOf = (u: MachineUsage) =>
  u.computeUSD + u.diskUSD + u.egressUSD + (u.gpuUSD ?? 0)

async function machineCosts(orgId: string, client: QueryClient) {
  const byId = new Map<string, MachineUsage>()
  const usage = (query: { q?: string; limit: number }) =>
    unwrap(
      api.GET('/v1/usage/machines', {
        params: { query: { org: orgId, ...query } },
      }),
    )
  // The first page: the 100 machines with the most compute. It also holds the
  // deleted machines of the month, so a live machine that ran little is not in it.
  const first = await usage({ limit: 100 })
  for (const u of first.machines) byId.set(u.id, u)
  // Ask for those by ID, a few at a time.
  const machines = await client.ensureQueryData(machinesQuery)
  const missing = machines
    .filter((m) => m.orgId === orgId && !m.free && !byId.has(m.id))
    .slice(0, 120)
  for (let i = 0; i < missing.length; i += 8) {
    const answers = await Promise.all(
      missing.slice(i, i + 8).map((m) => usage({ q: m.id, limit: 1 })),
    )
    for (const a of answers) for (const u of a.machines) byId.set(u.id, u)
  }
  return { from: first.from, to: first.to, byId }
}

/**
 * This month's use and list price of the machines of an org, by machine ID.
 * The key does not hold the machine IDs, so a machine that comes or goes does
 * not start the requests again; the answer is good for five minutes.
 */
export const machineCostsQuery = (orgId: string) =>
  queryOptions({
    queryKey: ['machine-costs', orgId],
    queryFn: ({ client }) => machineCosts(orgId, client),
    retry,
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
  })

/** The templates a new machine can start from in an org, one version each. */
export const templatesQuery = (orgId: string) =>
  queryOptions({
    queryKey: ['templates', orgId],
    queryFn: () =>
      unwrap(api.GET('/v1/templates', { params: { query: { orgId } } })).then(
        (r) =>
          r.templates.filter(
            (t) => t.latest && t.creatable !== false && !t.hidden,
          ),
      ),
    retry,
    staleTime: 5 * 60_000,
  })

export type MachineAction = 'start' | 'resume' | 'suspend' | 'stop'

// What a machine can be told to do from each state.
export function actionsFor(m: Machine): Array<MachineAction> {
  if (isBusy(m)) return []
  switch (m.state) {
    case 'running':
      // A macOS machine cannot be paused.
      return m.suspendable === false ? ['stop'] : ['suspend', 'stop']
    case 'suspended':
      return ['resume']
    case 'stopped':
    case 'error':
      return ['start']
    default:
      return []
  }
}

function runAction(id: string, action: MachineAction): Promise<Operation> {
  const init = {
    params: {
      path: { id },
      header: { 'Idempotency-Key': idempotencyKey() },
    },
  }
  switch (action) {
    case 'start':
      return unwrap(api.POST('/v1/machines/{id}/start', init))
    case 'resume':
      return unwrap(api.POST('/v1/machines/{id}/resume', init))
    case 'suspend':
      return unwrap(api.POST('/v1/machines/{id}/suspend', init))
    case 'stop':
      return unwrap(api.POST('/v1/machines/{id}/stop', init))
  }
}

const deleteMachine = (id: string) =>
  unwrap(
    api.DELETE('/v1/machines/{id}', {
      params: {
        path: { id },
        header: {
          'Idempotency-Key': idempotencyKey(),
          // The API deletes only when this names the machine.
          'X-Confirm-Delete': id,
        },
      },
    }),
  )

// A change answers `202` with an operation; the list then shows its progress.
function useRefreshMachines() {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['machines'] }),
      queryClient.invalidateQueries({ queryKey: ['org'] }),
      // The open machine's own query, for its workspace.
      queryClient.invalidateQueries({ queryKey: ['machine'] }),
    ])
}

export interface BulkResult {
  done: number
  failed: Array<{ machine: Machine; error: unknown }>
}

/** One action on several machines; each machine succeeds or fails by itself. */
export function useMachinesAction() {
  const refresh = useRefreshMachines()
  return useMutation({
    mutationFn: async ({
      machines,
      action,
    }: {
      machines: Array<Machine>
      action: MachineAction | 'delete'
    }): Promise<BulkResult> => {
      const results = await Promise.allSettled(
        machines.map((m) =>
          action === 'delete' ? deleteMachine(m.id) : runAction(m.id, action),
        ),
      )
      const failed = results.flatMap((r, i) =>
        r.status === 'rejected'
          ? [{ machine: machines[i], error: r.reason as unknown }]
          : [],
      )
      return { done: machines.length - failed.length, failed }
    },
    onSettled: refresh,
  })
}

export function useCreateMachine() {
  const refresh = useRefreshMachines()
  return useMutation({
    mutationFn: (body: Schemas['CreateMachineRequest']) =>
      unwrap(
        api.POST('/v1/machines', {
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body,
        }),
      ),
    onSettled: refresh,
  })
}
