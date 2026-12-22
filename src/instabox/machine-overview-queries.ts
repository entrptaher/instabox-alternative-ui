// What the Overview of a machine reads beyond the machine itself (its
// processes, its disks, its SSH tokens, what is attached to it), the changes
// it makes there (a token, a fork), and the loader of the machine page.
import {
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { ApiError, api, idempotencyKey, retryRead, unwrap } from './client'
import { machinePortsQuery, metricsQuery } from './machine-data-queries'
import { logsQuery, machineQuery } from './machine-queries'
import { within } from './preload'
import { machineCostsQuery, machinesQuery } from './queries'
import { snapshotsQuery } from './snapshot-usage-queries'
import type { QueryClient } from '@tanstack/react-query'
import type { Schemas } from './client'
import type { Prefs } from '#/lib/prefs'

export type ProcessList = Schemas['ProcessList']
export type Process = Schemas['Process']
export type MachineDisk = Schemas['MachineDisk']
export type MachineFilesystem = Schemas['MachineFilesystem']
export type SSHTokenInfo = Schemas['SSHTokenInfo']
export type SSHToken = Schemas['SSHToken']
export type MachineSecrets = Schemas['MachineSecrets']
export type MachineVault = Schemas['MachineVault']
export type MachineIdentities = Schemas['MachineIdentities']

const missing = (error: Error) =>
  error instanceof ApiError && (error.status === 404 || error.status === 403)

// A read that is not there (404) or not the caller's (403) stays so.
const retry = (failures: number, error: Error) =>
  retryRead(failures, error) && !missing(error)

/**
 * The machine's processes. On a running machine the server runs `ps` in it,
 * which counts as activity (like a command), so this is read once when the
 * Overview opens and again only when the user asks: no interval, no read on
 * focus. On a stopped machine it is the list the server kept at the stop.
 * Never read for a paused machine: a machine that paused itself would wake.
 */
export const processesQuery = (id: string) =>
  queryOptions({
    queryKey: ['machine-processes', id],
    queryFn: () =>
      unwrap(
        api.GET('/v1/machines/{id}/processes', { params: { path: { id } } }),
      ),
    retry,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })

/** How full the running machine's disks are. It wakes nothing and is not activity. */
export const diskQuery = (id: string) =>
  queryOptions({
    queryKey: ['machine-disk', id],
    queryFn: () =>
      unwrap(api.GET('/v1/machines/{id}/disk', { params: { path: { id } } })),
    retry,
    staleTime: 60_000,
    refetchInterval: 120_000,
    refetchOnWindowFocus: false,
  })

/** The machine's SSH tokens: valid, revoked and recently expired. */
export const sshTokensQuery = (id: string) =>
  queryOptions({
    queryKey: ['machine-ssh-tokens', id],
    queryFn: () =>
      unwrap(
        api.GET('/v1/machines/{id}/ssh-tokens', { params: { path: { id } } }),
      ).then((r) => r.tokens),
    retry,
    staleTime: 60_000,
  })

export function useCreateSSHToken() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      id,
      body,
    }: {
      id: string
      body: Schemas['CreateSSHTokenRequest']
    }) =>
      unwrap(
        api.POST('/v1/machines/{id}/ssh-tokens', {
          params: { path: { id } },
          body,
        }),
      ),
    onSettled: (_d, _e, { id }) =>
      queryClient.invalidateQueries({ queryKey: ['machine-ssh-tokens', id] }),
  })
}

export function useRevokeSSHToken() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, tokenID }: { id: string; tokenID: string }) =>
      unwrap(
        api.DELETE('/v1/machines/{id}/ssh-tokens/{tokenID}', {
          params: { path: { id, tokenID } },
        }),
      ),
    onSettled: (_d, _e, { id }) =>
      queryClient.invalidateQueries({ queryKey: ['machine-ssh-tokens', id] }),
  })
}

/** The workspace Secrets selected for the machine (names only). */
export const machineSecretsQuery = (id: string) =>
  queryOptions({
    queryKey: ['machine-secrets', id],
    queryFn: () =>
      unwrap(
        api.GET('/v1/machines/{id}/secrets', { params: { path: { id } } }),
      ),
    retry,
    staleTime: 60_000,
  })

/** What the per-user Vault writes into the machine. 403: not the creator's; 404: no Vault. */
export const machineVaultQuery = (id: string) =>
  queryOptions({
    queryKey: ['machine-vault', id],
    queryFn: () =>
      unwrap(api.GET('/v1/machines/{id}/vault', { params: { path: { id } } })),
    retry,
    staleTime: 60_000,
  })

/** The service identities the machine's requests carry. */
export const machineIdentitiesQuery = (id: string) =>
  queryOptions({
    queryKey: ['machine-identities', id],
    queryFn: () =>
      unwrap(
        api.GET('/v1/machines/{id}/identities', { params: { path: { id } } }),
      ),
    retry,
    staleTime: 60_000,
  })

/**
 * The machine's app (a portable release), or null when it has none. The API
 * documents no shape for it beyond a state and its services, so it is read
 * as loosely as that.
 */
export interface MachineApp {
  state?: string
  status?: string
  title?: string
  name?: string
  error?: string
  services?: Array<{ name?: string; title?: string; state?: string; status?: string }>
}

export const machineAppQuery = (id: string) =>
  queryOptions({
    queryKey: ['machine-app', id],
    queryFn: async (): Promise<MachineApp | null> => {
      const result = await api.GET('/v1/machines/{id}/app', {
        params: { path: { id } },
      })
      if (!result.response.ok)
        throw new ApiError(result.response.status, result.error)
      const data = (result.data ?? null) as unknown
      return data && typeof data === 'object' ? (data as MachineApp) : null
    },
    retry,
    staleTime: 60_000,
  })

/** A copy of the machine on its host, without a snapshot. The answer is the create operation. */
export function useForkMachine() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      id,
      body,
    }: {
      id: string
      body: Schemas['ForkMachineRequest']
    }) =>
      unwrap(
        api.POST('/v1/machines/{id}/fork', {
          params: {
            path: { id },
            header: { 'Idempotency-Key': idempotencyKey() },
          },
          body,
        }),
      ),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['machines'] }),
        queryClient.invalidateQueries({ queryKey: ['org'] }),
      ]),
  })
}

interface Context {
  context: { queryClient: QueryClient; prefs: Prefs }
  params: { id: string }
  location: { search: unknown }
  /** A preload on pointer intent: the user has not asked for the page yet. */
  preload?: boolean
}

/**
 * The machine page: waits for the machine (within the budget). Nothing
 * under /v1/machines/{id}/ is read for a preload on pointer intent. When the
 * user opened the page, the plain reads of the open view start for a
 * running machine only, and the console and operations (which never wake a
 * machine) for any. Files and processes are never read here: only on the
 * user's click in their tile.
 */
export function loadMachinePage({ context, params, location, preload }: Context) {
  const { queryClient } = context
  const id = params.id
  const { tab: view, section } = (location.search ?? {}) as { tab?: string; section?: string }
  const overview = !view || view === 'terminal' || view === 'overview'
  void queryClient.prefetchQuery(machinesQuery)
  const machine = queryClient.fetchQuery(machineQuery(id)).then(
    (m) => {
      if (!m.free) void queryClient.prefetchQuery(machineCostsQuery(m.orgId))
      if (preload) return
      if (overview || view === 'logs') void queryClient.prefetchQuery(logsQuery(id))
      if (overview) void queryClient.prefetchQuery(snapshotsQuery)
      if (overview && m.state === 'running') {
        void queryClient.prefetchQuery(metricsQuery(id, '1h'))
        void queryClient.prefetchQuery(machinePortsQuery(id))
      }
      if (view === 'settings' && section === 'access' && m.state === 'running')
        void queryClient.prefetchQuery(sshTokensQuery(id))
    },
    () => {
      // The page shows the error, from the query.
    },
  )
  return within(machine)
}
