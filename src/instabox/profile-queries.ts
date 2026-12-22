// The signed-in account: its sign-in sessions and its linked Discord account.
// The account itself is `meQuery` (queries.ts), which every page already has.
import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { ApiError, api, retryRead, unwrap } from './client'
import type { QueryClient } from '@tanstack/react-query'
import type { Schemas } from './client'

export type Session = Schemas['Session']
export type DiscordStatus = Schemas['DiscordStatus']

export const sessionsQuery = queryOptions({
  queryKey: ['sessions'],
  queryFn: () => unwrap(api.GET('/v1/sessions')).then((r) => r.sessions),
  retry: retryRead,
})

/** Signs one session out (every token of it). The session this app uses is never offered. */
export function useRevokeSession() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      unwrap(api.DELETE('/v1/sessions/{id}', { params: { path: { id } } })),
    onSettled: () => queryClient.invalidateQueries({ queryKey: sessionsQuery.queryKey }),
  })
}

/** Signed-in sessions only. A server without Discord links answers 404: the same as "not offered". */
export const discordQuery = queryOptions({
  queryKey: ['discord'],
  queryFn: (): Promise<DiscordStatus> =>
    unwrap(api.GET('/v1/me/discord')).catch((e: unknown) => {
      if (e instanceof ApiError && e.status === 404) return { configured: false, link: null }
      throw e
    }),
  retry: retryRead,
})

export function useUnlinkDiscord() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => unwrap(api.DELETE('/v1/me/discord')),
    onSettled: () => queryClient.invalidateQueries({ queryKey: discordQuery.queryKey }),
  })
}

/** Profile: the read of the open section starts; the account is in the shell already. */
export function loadProfile({
  context: { queryClient },
  deps: { section },
}: {
  context: { queryClient: QueryClient }
  deps: { section?: string }
}) {
  if (section === 'signins') void queryClient.prefetchQuery(sessionsQuery)
  if (section === 'discord') void queryClient.prefetchQuery(discordQuery)
}
