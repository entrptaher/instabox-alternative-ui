// The workspace's API keys, Secrets and members, and the changes made to them.
import {
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { api, retryRead, unwrap } from './client'
import type { Schemas } from './client'

export type ApiKey = Schemas['APIKey']
export type Secret = Schemas['Secret']
export type OrgMember = Schemas['OrgMember']

const retry = retryRead

/** What a key or an app may do, in words. The raw scope is what the CLI and the API use. */
export const SCOPE_WORDS: Record<Schemas['APIKeyScope'], string> = {
  'machines:read': 'View machines',
  'machines:write': 'Manage machines',
  'machines:delete': 'Delete machines',
  'images:read': 'View snapshots',
  'images:write': 'Save snapshots',
  'images:delete': 'Delete snapshots',
}

/** Every scope, in the order the forms show them. */
export const ALL_SCOPES = Object.keys(SCOPE_WORDS) as Array<Schemas['APIKeyScope']>

/**
 * "View machines, Manage machines", or "Full access". A personal workspace has
 * no admin scope: there every scope together is the full access.
 */
export function accessWords(scopes: ReadonlyArray<string>, personal = false) {
  if (scopes.includes('workspace:admin')) return 'Full access'
  if (personal && ALL_SCOPES.every((s) => scopes.includes(s))) return 'Full access'
  return scopes.map((s) => (SCOPE_WORDS as Record<string, string>)[s] ?? s).join(', ')
}

export const keysQuery = (orgId: string) =>
  queryOptions({
    queryKey: ['keys', orgId],
    queryFn: () =>
      unwrap(
        api.GET('/v1/orgs/{id}/keys', { params: { path: { id: orgId } } }),
      ).then((r) => r.keys),
    retry,
  })

export function useCreateKey() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      orgId,
      body,
    }: {
      orgId: string
      body: Schemas['CreateWorkspaceAPIKeyRequest']
    }) =>
      unwrap(
        api.POST('/v1/orgs/{id}/keys', {
          params: { path: { id: orgId } },
          body,
        }),
      ),
    onSettled: (_data, _error, { orgId }) =>
      queryClient.invalidateQueries({ queryKey: ['keys', orgId] }),
  })
}

export function useRevokeKey() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ orgId, keyId }: { orgId: string; keyId: string }) =>
      unwrap(
        api.DELETE('/v1/orgs/{id}/keys/{keyId}', {
          params: { path: { id: orgId, keyId } },
        }),
      ),
    onSettled: (_data, _error, { orgId }) =>
      queryClient.invalidateQueries({ queryKey: ['keys', orgId] }),
  })
}

export const secretsQuery = (orgId: string) =>
  queryOptions({
    queryKey: ['secrets', orgId],
    queryFn: () =>
      unwrap(
        api.GET('/v1/orgs/{id}/secrets', { params: { path: { id: orgId } } }),
      ).then((r) => r.items),
    retry,
  })

export function usePutSecret() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      orgId,
      name,
      body,
    }: {
      orgId: string
      name: string
      body: Schemas['PutSecretRequest']
    }) =>
      unwrap(
        api.PUT('/v1/orgs/{id}/secrets/{name}', {
          params: { path: { id: orgId, name } },
          body,
        }),
      ),
    onSettled: (_data, _error, { orgId }) =>
      queryClient.invalidateQueries({ queryKey: ['secrets', orgId] }),
  })
}

export function useDeleteSecret() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ orgId, name }: { orgId: string; name: string }) =>
      unwrap(
        api.DELETE('/v1/orgs/{id}/secrets/{name}', {
          params: { path: { id: orgId, name } },
        }),
      ),
    onSettled: (_data, _error, { orgId }) =>
      queryClient.invalidateQueries({ queryKey: ['secrets', orgId] }),
  })
}

export const membersQuery = (orgId: string) =>
  queryOptions({
    queryKey: ['members', orgId],
    queryFn: () =>
      unwrap(
        api.GET('/v1/orgs/{id}/members', { params: { path: { id: orgId } } }),
      ).then((r) => r.members),
    retry,
    staleTime: 60_000,
  })

export type Invite = Schemas['OrgInvite']

/** The workspace's invitations (owner and admins only); the same key as the Members page's own query. */
export const invitesQuery = (orgId: string) =>
  queryOptions({
    queryKey: ['invites', orgId],
    queryFn: () =>
      unwrap(
        api.GET('/v1/orgs/{id}/invites', { params: { path: { id: orgId } } }),
      ).then((r) => r.invites),
    retry: false,
  })
