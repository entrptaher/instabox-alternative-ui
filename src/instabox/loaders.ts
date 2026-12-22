// The loaders of the dashboard's pages. Each one waits (within the budget of
// `within`) only for what its first paint needs, and starts the rest.
import {
  invitesQuery,
  keysQuery,
  membersQuery,
  secretsQuery,
} from './account-queries'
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
