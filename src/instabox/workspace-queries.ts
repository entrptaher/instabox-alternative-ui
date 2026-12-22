// The workspace's own settings and people: its name, the invite code, OAuth
// apps and the apps that have access, service identities, exports; and the
// changes to members and invitations. Who may call each route is in the API's
// description (schema.d.ts); in place of a control the role cannot use, the
// pages show the value and the reason.
import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { membersQuery } from './account-queries'
import { api, retryRead, unwrap } from './client'
import { startForWorkspace } from './preload'
import { orgQuery, orgsQuery } from './queries'
import type { QueryClient } from '@tanstack/react-query'
import type { Org, Schemas } from './client'
import type { Prefs } from '#/lib/prefs'

export type InviteCode = Schemas['OrgInviteCode']
export type OAuthApp = Schemas['OAuthApp']
export type OAuthGrant = Schemas['OAuthGrant']
export type Identity = Schemas['Identity']
export type ExportList = Schemas['ExportList']
export type ExportSource = Schemas['ExportSource']
export type Scope = Schemas['APIKeyScope']

/** Whether the signed-in user is the workspace's owner or an admin: they manage it. */
export const manages = (org: Pick<Org, 'role'>) => org.role === 'owner' || org.role === 'admin'

const path = (orgId: string) => ({ params: { path: { id: orgId } } })

// ---------------------------------------------------------------------------
// The name.

export function useRenameOrg() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ orgId, name }: { orgId: string; name: string }) =>
      unwrap(api.PATCH('/v1/orgs/{id}', { ...path(orgId), body: { name } })),
    onSettled: (_data, _error, { orgId }) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: orgsQuery.queryKey }),
        queryClient.invalidateQueries({ queryKey: orgQuery(orgId).queryKey }),
      ]),
  })
}

// ---------------------------------------------------------------------------
// The invite code (a paid workspace's code for people outside it).

/** The owner and admins of a paid workspace; 402 without a plan, 403 for a member. */
export const inviteCodeQuery = (orgId: string) =>
  queryOptions({
    queryKey: ['invite-code', orgId],
    queryFn: () => unwrap(api.GET('/v1/orgs/{id}/invite-code', path(orgId))),
    retry: false,
    staleTime: 60_000,
  })

export function useRegenerateInviteCode() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (orgId: string) =>
      unwrap(api.POST('/v1/orgs/{id}/invite-code/regenerate', path(orgId))),
    onSuccess: (code, orgId) =>
      queryClient.setQueryData(inviteCodeQuery(orgId).queryKey, code),
  })
}

// ---------------------------------------------------------------------------
// OAuth apps the workspace publishes, and the apps that have access to it.

/** The owner and admins, while publishing is open (`Me.oauthPublishing`); signed-in sessions only. */
export const oauthAppsQuery = (orgId: string) =>
  queryOptions({
    queryKey: ['oauth-apps', orgId],
    queryFn: () =>
      unwrap(api.GET('/v1/orgs/{id}/oauth/apps', path(orgId))).then((r) => r.apps),
    retry: false,
  })

const appsKey = (orgId: string) => oauthAppsQuery(orgId).queryKey

export function useCreateOAuthApp() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ orgId, body }: { orgId: string; body: Schemas['CreateOAuthAppRequest'] }) =>
      unwrap(api.POST('/v1/orgs/{id}/oauth/apps', { ...path(orgId), body })),
    onSettled: (_data, _error, { orgId }) =>
      queryClient.invalidateQueries({ queryKey: appsKey(orgId) }),
  })
}

export function useUpdateOAuthApp() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      orgId,
      appId,
      body,
    }: {
      orgId: string
      appId: string
      body: Schemas['UpdateOAuthAppRequest']
    }) =>
      unwrap(
        api.PATCH('/v1/orgs/{id}/oauth/apps/{appId}', {
          params: { path: { id: orgId, appId } },
          body,
        }),
      ),
    onSettled: (_data, _error, { orgId }) =>
      queryClient.invalidateQueries({ queryKey: appsKey(orgId) }),
  })
}

export function useRotateOAuthSecret() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ orgId, appId }: { orgId: string; appId: string }) =>
      unwrap(
        api.POST('/v1/orgs/{id}/oauth/apps/{appId}/secret', {
          params: { path: { id: orgId, appId } },
        }),
      ),
    onSettled: (_data, _error, { orgId }) =>
      queryClient.invalidateQueries({ queryKey: appsKey(orgId) }),
  })
}

/** Ends every token of the app; the app stays. */
export function useInvalidateOAuthApp() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ orgId, appId }: { orgId: string; appId: string }) =>
      unwrap(
        api.POST('/v1/orgs/{id}/oauth/apps/{appId}/invalidate', {
          params: { path: { id: orgId, appId } },
        }),
      ),
    onSettled: (_data, _error, { orgId }) =>
      queryClient.invalidateQueries({ queryKey: grantsQuery(orgId).queryKey }),
  })
}

export function useDeleteOAuthApp() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ orgId, appId }: { orgId: string; appId: string }) =>
      unwrap(
        api.DELETE('/v1/orgs/{id}/oauth/apps/{appId}', {
          params: { path: { id: orgId, appId } },
        }),
      ),
    onSettled: (_data, _error, { orgId }) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: appsKey(orgId) }),
        queryClient.invalidateQueries({ queryKey: grantsQuery(orgId).queryKey }),
      ]),
  })
}

/** Every member; signed-in sessions only. */
export const grantsQuery = (orgId: string) =>
  queryOptions({
    queryKey: ['oauth-grants', orgId],
    queryFn: () =>
      unwrap(api.GET('/v1/orgs/{id}/oauth/grants', path(orgId))).then((r) => r.grants),
    retry: retryRead,
  })

/** The owner, the admins and the person who approved it. */
export function useRevokeGrant() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ orgId, grantId }: { orgId: string; grantId: string }) =>
      unwrap(
        api.DELETE('/v1/orgs/{id}/oauth/grants/{grantId}', {
          params: { path: { id: orgId, grantId } },
        }),
      ),
    onSettled: (_data, _error, { orgId }) =>
      queryClient.invalidateQueries({ queryKey: grantsQuery(orgId).queryKey }),
  })
}

// ---------------------------------------------------------------------------
// Service identities: tokens that the proxy of a machine adds to requests to
// a service's own API, so the service knows which machine calls.

/** Every member lists; 400 `feature_disabled` when identities are off for the workspace. */
export const identitiesQuery = (orgId: string) =>
  queryOptions({
    queryKey: ['identities', orgId],
    queryFn: () =>
      unwrap(api.GET('/v1/orgs/{id}/identities', path(orgId))).then((r) => r.items),
    retry: false,
  })

/** Creates or replaces one (the owner and admins). */
export function usePutIdentity() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      orgId,
      name,
      body,
    }: {
      orgId: string
      name: string
      body: Schemas['PutIdentityRequest']
    }) =>
      unwrap(
        api.PUT('/v1/orgs/{id}/identities/{name}', {
          params: { path: { id: orgId, name } },
          body,
        }),
      ),
    onSettled: (_data, _error, { orgId }) =>
      queryClient.invalidateQueries({ queryKey: identitiesQuery(orgId).queryKey }),
  })
}

export function useDeleteIdentity() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ orgId, name }: { orgId: string; name: string }) =>
      unwrap(
        api.DELETE('/v1/orgs/{id}/identities/{name}', {
          params: { path: { id: orgId, name } },
        }),
      ),
    onSettled: (_data, _error, { orgId }) =>
      queryClient.invalidateQueries({ queryKey: identitiesQuery(orgId).queryKey }),
  })
}

// ---------------------------------------------------------------------------
// Exports of a machine's or a snapshot's /data: only while the workspace is
// paused for a failed payment or disabled.

export const exportsQuery = (orgId: string) =>
  queryOptions({
    queryKey: ['exports', orgId],
    queryFn: () => unwrap(api.GET('/v1/orgs/{id}/exports', path(orgId))),
    retry: retryRead,
    // A queued or building export is read again until it is ready.
    refetchInterval: (query) =>
      query.state.data?.sources.some(
        (s) => s.export?.status === 'queued' || s.export?.status === 'building',
      )
        ? 5_000
        : false,
  })

export function useCreateExport() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      orgId,
      source,
    }: {
      orgId: string
      source: Pick<ExportSource, 'id' | 'kind'>
    }) =>
      unwrap(
        api.POST('/v1/orgs/{id}/exports', {
          ...path(orgId),
          body:
            source.kind === 'machine' ? { machineId: source.id } : { snapshotId: source.id },
        }),
      ),
    onSettled: (_data, _error, { orgId }) =>
      queryClient.invalidateQueries({ queryKey: exportsQuery(orgId).queryKey }),
  })
}

/** The download of a ready export, through this app's proxy (a GET). */
export const exportDownload = (exportId: string) =>
  `/api/instabox/v1/exports/${encodeURIComponent(exportId)}/download`

// ---------------------------------------------------------------------------
// Members and invitations (the owner and admins; a member may leave).

const invitesKey = (orgId: string) => ['invites', orgId] as const

export function useInvite() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      orgId,
      body,
    }: {
      orgId: string
      body: Schemas['CreateOrgInviteRequest']
    }) => unwrap(api.POST('/v1/orgs/{id}/invites', { ...path(orgId), body })),
    onSettled: (_data, _error, { orgId }) =>
      queryClient.invalidateQueries({ queryKey: invitesKey(orgId) }),
  })
}

/** Revokes the invite and emails a new one to the same address. */
export function useResendInvite() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ orgId, inviteId }: { orgId: string; inviteId: string }) =>
      unwrap(
        api.POST('/v1/orgs/{id}/invites/{inviteId}/resend', {
          params: { path: { id: orgId, inviteId } },
        }),
      ),
    onSettled: (_data, _error, { orgId }) =>
      queryClient.invalidateQueries({ queryKey: invitesKey(orgId) }),
  })
}

export function useRevokeInvite() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ orgId, inviteId }: { orgId: string; inviteId: string }) =>
      unwrap(
        api.DELETE('/v1/orgs/{id}/invites/{inviteId}', {
          params: { path: { id: orgId, inviteId } },
        }),
      ),
    onSettled: (_data, _error, { orgId }) =>
      queryClient.invalidateQueries({ queryKey: invitesKey(orgId) }),
  })
}

/** Between `admin` and `member`; the owner never changes. */
export function useSetRole() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      orgId,
      userId,
      role,
    }: {
      orgId: string
      userId: number
      role: 'admin' | 'member'
    }) =>
      unwrap(
        api.PATCH('/v1/orgs/{id}/members/{userId}', {
          params: { path: { id: orgId, userId } },
          body: { role },
        }),
      ),
    onSettled: (_data, _error, { orgId }) =>
      queryClient.invalidateQueries({ queryKey: membersQuery(orgId).queryKey }),
  })
}

/** Removes a member, or leaves (the user's own ID). */
export function useRemoveMember() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ orgId, userId }: { orgId: string; userId: number }) =>
      unwrap(
        api.DELETE('/v1/orgs/{id}/members/{userId}', {
          params: { path: { id: orgId, userId } },
        }),
      ),
    onSettled: (_data, _error, { orgId }) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: membersQuery(orgId).queryKey }),
        queryClient.invalidateQueries({ queryKey: orgsQuery.queryKey }),
      ]),
  })
}

interface Context {
  context: { queryClient: QueryClient; prefs: Prefs }
  deps: { section?: string }
}

/**
 * Workspace settings: the reads of the open section start; none is waited for.
 * Not those of every section: a browser has six connections to a server, and
 * the page's own code would wait for a free one.
 */
export function loadSettings({ context: { queryClient, prefs }, deps: { section } }: Context) {
  void startForWorkspace(queryClient, prefs, (orgId) => {
    const reads = [queryClient.prefetchQuery(orgQuery(orgId))]
    const org = queryClient.getQueryData(orgsQuery.queryKey)?.find((o) => o.id === orgId)
    // Only a paid workspace has a code; the others answer 402.
    if (section === 'invite' && org?.tier !== 'free')
      reads.push(queryClient.prefetchQuery(inviteCodeQuery(orgId)))
    if (section === 'apps')
      reads.push(
        queryClient.prefetchQuery(oauthAppsQuery(orgId)),
        queryClient.prefetchQuery(grantsQuery(orgId)),
      )
    if (section === 'identities') reads.push(queryClient.prefetchQuery(identitiesQuery(orgId)))
    if (section === 'export') reads.push(queryClient.prefetchQuery(exportsQuery(orgId)))
    return reads
  })
}
