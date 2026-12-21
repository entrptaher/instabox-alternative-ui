// The loaders of the dashboard's pages. Each one waits (within the budget of
// `within`) only for what its first paint needs, and starts the rest.
import {
  invitesQuery,
  keysQuery,
  membersQuery,
  secretsQuery,
} from './account-queries'
import {
  filesQuery,
  machinePortsQuery,
  metricsQuery,
} from './machine-data-queries'
import { logsQuery, machineQuery } from './machine-queries'
import { startForWorkspace, within } from './preload'
import {
  machineCostsQuery,
  machinesQuery,
  orgQuery,
  orgsQuery,
  portsQuery,
  templatesQuery,
} from './queries'
import {
  snapshotsQuery,
  usageMachinesQuery,
  usageQuery,
} from './snapshot-usage-queries'
import type { QueryClient } from '@tanstack/react-query'
import type { Prefs } from '#/lib/prefs'

interface Context {
  context: { queryClient: QueryClient; prefs: Prefs }
}

/** Machines: waits for the list; the workspace's limits and costs follow. */
export function loadMachines({ context: { queryClient, prefs } }: Context) {
  void startForWorkspace(queryClient, prefs, (orgId) => [
    queryClient.prefetchQuery(orgQuery(orgId)),
    queryClient.prefetchQuery(machineCostsQuery(orgId)),
    // The System column: a template's `os` and GPUs.
    queryClient.prefetchQuery(templatesQuery(orgId)),
  ])
  return within(queryClient.prefetchQuery(machinesQuery))
}

/** One machine: waits for it; the list beside it, its costs and the open tab's data follow. */
export function loadMachine({
  context: { queryClient },
  params: { id },
  location,
}: Context & { params: { id: string }; location: { search: unknown } }) {
  void queryClient.prefetchQuery(machinesQuery)
  const tab = (location.search as { tab?: string } | undefined)?.tab
  if (tab === 'metrics') void queryClient.prefetchQuery(metricsQuery(id, '1h'))
  if (tab === 'logs') void queryClient.prefetchQuery(logsQuery(id, false))
  if (tab === 'ports') void queryClient.prefetchQuery(machinePortsQuery(id))
  const machine = queryClient.fetchQuery(machineQuery(id)).then(
    (m) => {
      if (!m.free) void queryClient.prefetchQuery(machineCostsQuery(m.orgId))
      if (tab === 'files' && m.state === 'running')
        void queryClient.prefetchQuery(filesQuery(id, '/'))
    },
    () => {
      // The page shows the error, from the query.
    },
  )
  return within(machine)
}

// The other pages: started, not waited for. Their skeletons render, and the
// data streams in when it is ready.
const start =
  (reads: (queryClient: QueryClient, orgId: string) => Array<Promise<unknown>>) =>
  ({ context: { queryClient, prefs } }: Context) => {
    void startForWorkspace(queryClient, prefs, (orgId) => reads(queryClient, orgId))
  }

export const loadKeys = start((q, orgId) => [q.prefetchQuery(keysQuery(orgId))])
export const loadSecrets = start((q, orgId) => [q.prefetchQuery(secretsQuery(orgId))])
export const loadMembers = start((q, orgId) => [
  q.prefetchQuery(membersQuery(orgId)),
  // A personal workspace takes no invitations: the API answers 400 there.
  ...(q.getQueryData(orgsQuery.queryKey)?.find((o) => o.id === orgId)?.personal === false
    ? [q.prefetchQuery(invitesQuery(orgId))]
    : []),
])
export const loadUsage = start((q, orgId) => [
  q.prefetchQuery(usageQuery(orgId)),
  q.prefetchQuery(usageMachinesQuery(orgId)),
])

/** Snapshots: the snapshots and the templates (both views are tiles), and the machines they came from. */
export function loadSnapshots({ context: { queryClient, prefs } }: Context) {
  void queryClient.prefetchQuery(snapshotsQuery)
  void queryClient.prefetchQuery(machinesQuery)
  void startForWorkspace(queryClient, prefs, (orgId) => [
    queryClient.prefetchQuery(templatesQuery(orgId)),
  ])
}

/** Ports: every published port of the account, and the machines they belong to. */
export function loadPorts({ context: { queryClient } }: Context) {
  void queryClient.prefetchQuery(machinesQuery)
  return within(queryClient.prefetchQuery(portsQuery))
}
