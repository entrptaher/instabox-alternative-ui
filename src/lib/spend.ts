// The month's usage against its limits, for the bar in the sidebar and on Billing.
import type { Org, Schemas } from '#/instabox/client'

/** The part of a spend cap from which the bar is red. */
const NEAR = 0.9

/**
 * Whether the usage is near a real limit: 90% of the spend cap, a failed
 * payment, or a free plan at its limit. Usage over the included amount alone
 * is the normal use of a paid plan.
 */
export function nearSpendLimit(org: Org, usage: Schemas['OrgUsage']): boolean {
  if (org.billing?.status === 'past_due') return true
  if (org.tier === 'free') {
    const hours = org.limits?.freeSandboxHours ?? 0
    return (
      (hours > 0 && usage.freeSandboxHours >= hours) ||
      (usage.allowanceUSD > 0 && usage.costUSD >= usage.allowanceUSD)
    )
  }
  const cap = org.limits?.spendCapUSD
  if (cap === undefined || cap === null) return false
  // The cap counts what is over the included amount; a cap of $0 makes that amount the limit.
  return cap > 0 ? usage.overageUSD >= NEAR * cap : usage.costUSD >= NEAR * usage.allowanceUSD
}
