// The workspace's billing: what a top-up would charge and the card on file,
// the spending settings, and the Stripe portal. Actions that spend money or
// end a plan (top-up, checkout, plan change, cancel, resume) are not sent
// from this app: the Billing page links to the official billing page for them.
import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { api, unwrap } from './client'
import { startForWorkspace } from './preload'
import { orgQuery } from './queries'
import type { QueryClient } from '@tanstack/react-query'
import type { Schemas } from './client'
import type { Prefs } from '#/lib/prefs'

export type TopUpOptions = Schemas['TopUpOptions']
export type BillingChange = Schemas['UpdateOrgBillingRequest']

/** The official dashboard, where the actions that spend money or end a plan are made. */
export const OFFICIAL = 'https://dashboard.instabox.sh'

/**
 * The credits and the card on file (the owner and admins, a paid plan). A free
 * workspace answers 409 and a member 403: the page says why, so no retry.
 */
export const topUpQuery = (orgId: string) =>
  queryOptions({
    queryKey: ['billing-topup', orgId],
    queryFn: () =>
      unwrap(
        api.GET('/v1/orgs/{id}/billing/topup', { params: { path: { id: orgId } } }),
      ),
    retry: false,
    staleTime: 60_000,
  })

/** The spend cap, the usage alerts and extra starts (the owner and admins, a paid plan). */
export function useUpdateBilling() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ orgId, body }: { orgId: string; body: BillingChange }) =>
      unwrap(
        api.PATCH('/v1/orgs/{id}/billing', { params: { path: { id: orgId } }, body }),
      ),
    onSuccess: (org, { orgId }) =>
      // The answer is the org with its new limits; its usage is kept from the read.
      queryClient.setQueryData(orgQuery(orgId).queryKey, (prev) =>
        prev ? { ...prev, ...org, usage: org.usage ?? prev.usage } : org,
      ),
    onSettled: (_data, _error, { orgId }) =>
      queryClient.invalidateQueries({ queryKey: orgQuery(orgId).queryKey }),
  })
}

/** A short-lived link to the Stripe customer portal (invoices, the card). */
export function usePortal() {
  return useMutation({
    mutationFn: (orgId: string) =>
      unwrap(
        api.POST('/v1/orgs/{id}/billing/portal', { params: { path: { id: orgId } } }),
      ).then((r) => r.url),
  })
}

interface Context {
  context: { queryClient: QueryClient; prefs: Prefs }
}

/** Billing: the org with its plan, limits and month, and the card. Started, not waited for. */
export function loadBilling({ context: { queryClient, prefs } }: Context) {
  void startForWorkspace(queryClient, prefs, (orgId) => [
    queryClient.prefetchQuery(orgQuery(orgId)),
    queryClient.prefetchQuery(topUpQuery(orgId)),
  ])
}
