import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import { ArrowUpRight } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import {
  CONTROL,
  Empty,
  ErrorNote,
  Hint,
  Meter,
  Page,
  PageHeader,
  SEGMENTS,
  SettingRow,
  SettingsCard,
  SkeletonFields,
  Spinner,
} from '#/components/kit'
import { Sections, sectionOf } from '#/components/sections'
import { Button } from '#/components/ui/button'
import { Input } from '#/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import { OFFICIAL, topUpQuery, usePortal, useUpdateBilling } from '#/instabox/billing-queries'
import { errorMessage } from '#/instabox/client'
import { startForWorkspace } from '#/instabox/preload'
import { orgQuery, orgsQuery } from '#/instabox/queries'
import { manages } from '#/instabox/workspace-queries'
import { useDashboard } from '#/lib/dashboard'
import { capitalize, usd } from '#/lib/format'
import { BILLING } from '#/lib/settings-sections'
import { nearSpendLimit } from '#/lib/spend'
import type { FormEvent, ReactNode } from 'react'
import type { BillingChange } from '#/instabox/billing-queries'
import type { Me, Org, Schemas } from '#/instabox/client'

type SectionId = (typeof BILLING)[number]['id']

export const Route = createFileRoute('/_app/billing')({
  // The first section is the page's own address.
  validateSearch: (search: Record<string, unknown>): { section?: SectionId } => {
    const section = sectionOf(BILLING, search.section)
    return section === BILLING[0].id ? {} : { section }
  },
  // Started, not waited for. The credits wait for Payment: only the owner and admins of a paid plan get them.
  // The open section, so that a pointer on another one's link starts its read.
  loaderDeps: ({ search: { section } }) => ({ section }),
  loader: ({ context: { queryClient, prefs }, deps: { section } }) => {
    void startForWorkspace(queryClient, prefs, (orgId) => {
      const org = queryClient.getQueryData(orgsQuery.queryKey)?.find((o) => o.id === orgId)
      return [
        queryClient.prefetchQuery(orgQuery(orgId)),
        ...(section === 'payment' && org && paid(org) && manages(org)
          ? [queryClient.prefetchQuery(topUpQuery(orgId))]
          : []),
      ]
    })
  },
  head: () => ({ meta: [{ title: 'Billing · instabox' }] }),
  component: BillingPage,
})

type Starts = Schemas['StartQuota']

/** "Jan 1, 2027": a billing date, in UTC like the billing month. */
const dayLabel = (iso: string) =>
  new Date(iso).toLocaleDateString('en', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })

const monthLabel = (iso: string) =>
  new Date(iso).toLocaleString('en', { month: 'long', year: 'numeric', timeZone: 'UTC' })

/** "$20" for a set price; `usd` ("$20.00") is for an amount that was measured. */
const price = (amount: number) => usd(amount).replace(/\.00$/, '')

const count = (n: number) => n.toLocaleString('en')

const PLAN_NAME: Record<Org['tier'], string> = {
  free: 'Free',
  pro: 'Pro',
  builder: 'Builder',
  team: 'Team',
  enterprise: 'Enterprise',
}

const isOwner = (org: Org) => org.role === 'owner'
const paid = (org: Org) => org.tier !== 'free'

function BillingPage() {
  const { org: listed, me } = useDashboard()
  const detail = useQuery(orgQuery(listed.id))
  // The list's org until the detail with its billing, limits and month is in.
  const org = detail.data ?? listed
  const section = sectionOf(BILLING, Route.useSearch().section)

  return (
    <Page>
      <PageHeader title="Billing" />
      <Sections items={BILLING} value={section} label="Billing">
        {detail.isPending || (detail.isError && !detail.data) ? (
          <SettingsCard title={FIRST_CARD[section]}>
            {detail.isPending ? (
              <SkeletonFields rows={5} />
            ) : (
              <ErrorNote error={detail.error} onRetry={() => detail.refetch()} />
            )}
          </SettingsCard>
        ) : section === 'overview' ? (
          <>
            <Problem org={org} />
            <MonthCard org={org} me={me} />
            <PlanCard org={org} me={me} />
          </>
        ) : section === 'limits' ? (
          <>
            <SpendingCard org={org} />
            <StartsCard org={org} />
          </>
        ) : section === 'payment' ? (
          <>
            <CreditsCard org={org} />
            <InvoicesCard org={org} />
          </>
        ) : (
          <AlertsCard org={org} />
        )}
      </Sections>
    </Page>
  )
}

/** The title of a section's first card, which stands there while the page loads. */
const FIRST_CARD: Record<SectionId, string> = {
  overview: 'This month',
  limits: 'Spending',
  payment: 'Credits',
  alerts: 'Alerts',
}

/** A link to a page of the official dashboard, in a new tab, as a pill. */
function Official({ path, children }: { path: string; children: ReactNode }) {
  return (
    <Button variant="outline" asChild>
      <a href={`${OFFICIAL}${path}`} target="_blank" rel="noreferrer">
        {children}
        <ArrowUpRight aria-hidden />
        <span className="sr-only">(opens the official dashboard)</span>
      </a>
    </Button>
  )
}

/** A reason in place of a control that this user or plan does not have. */
const Reason = ({ children }: { children: ReactNode }) => (
  <span className="text-muted-foreground">{children}</span>
)

/** What a free workspace has in place of a card of settings: the way to a plan. */
function WithAPlan({ org, title, children }: { org: Org; title: string; children: ReactNode }) {
  return (
    <Empty title={title}>
      {children}
      {isOwner(org) && (
        <div className="mt-3">
          <Official path="/billing/plans">Compare plans</Official>
        </div>
      )}
    </Empty>
  )
}

// ---------------------------------------------------------------------------
// Overview. What needs the user comes first, with its reason and the way out.

function Problem({ org }: { org: Org }) {
  const billing = org.billing
  const only = <Reason>Only the owner can do this</Reason>
  const managers = <Reason>Only the owner and admins can</Reason>
  if (org.disabledAt)
    return (
      <SettingsCard title="This workspace is disabled" destructive>
        <SettingRow
          label="Subscribe again"
          hint={`Its plan ended, so no machine can run.${org.purgeAt ? ` Its data is deleted on ${dayLabel(org.purgeAt)}.` : ''}`}
        >
          {isOwner(org) ? <Official path="/billing">Subscribe again</Official> : only}
        </SettingRow>
      </SettingsCard>
    )
  if (billing?.status === 'past_due')
    return (
      <SettingsCard title="A payment failed" destructive>
        <SettingRow
          label="Pay the open invoices"
          hint={`No machine can start until they are paid.${billing.graceUntil ? ` The plan ends on ${dayLabel(billing.graceUntil)}.` : ''}`}
        >
          {manages(org) ? <PortalButton org={org}>Pay invoices</PortalButton> : managers}
        </SettingRow>
      </SettingsCard>
    )
  if (org.cardMissingAt)
    return (
      <SettingsCard title="No card on file" destructive>
        <SettingRow label="Add a card" hint="The machines of this workspace cannot run without one.">
          {manages(org) ? <PortalButton org={org}>Add a card</PortalButton> : managers}
        </SettingRow>
      </SettingsCard>
    )
  if (paid(org) && billing?.cancelAtPeriodEnd && billing.periodEnd)
    return (
      <SettingsCard title={`The plan ends on ${dayLabel(billing.periodEnd)}`} destructive>
        <SettingRow label="Keep the plan" hint="It was canceled. Resume it to keep the workspace.">
          {isOwner(org) ? <Official path="/billing">Resume plan</Official> : only}
        </SettingRow>
      </SettingsCard>
    )
  return null
}

const feeOf = (org: Org, me: Me) => me.plans?.find((p) => p.tier === org.tier)?.monthlyFeeUSD

/** The two answers of the page: what the user pays this month, and what is included. */
function MonthCard({ org, me }: { org: Org; me: Me }) {
  const u = org.usage
  if (!u)
    return (
      <SettingsCard title="This month">
        <Empty title="No usage yet" />
      </SettingsCard>
    )
  // The plan's fee is the usage it includes; the usage over it comes on top.
  const fee = paid(org) ? (feeOf(org, me) ?? u.allowanceUSD) : 0
  const over = u.overageUSD
  const hours = paid(org) ? 0 : (org.limits?.freeSandboxHours ?? 0)
  const freeMachines = org.limits?.freeSandboxes ?? 0
  const step = org.limits?.thresholdBillingUSD
  const charged = u.chargedUSD ?? 0
  const near = nearSpendLimit(org, u)

  const included =
    u.allowanceUSD > 0
      ? {
          value: price(u.allowanceUSD),
          context: u.creditRemainingUSD > 0 ? `${usd(u.creditRemainingUSD)} left this month` : 'All used',
          used: u.costUSD,
          max: u.allowanceUSD,
        }
      : hours > 0
        ? {
            value: `${count(hours)} h`,
            context: `${Math.round(u.freeSandboxHours)} h of machine time used`,
            used: u.freeSandboxHours,
            max: hours,
          }
        : !paid(org) && freeMachines > 0
          ? { value: `${freeMachines} machine${freeMachines === 1 ? '' : 's'}`, context: 'Free, not billed' }
          : null

  return (
    <SettingsCard
      title="This month"
      action={
        <span
          className="text-muted-foreground"
          title={`${dayLabel(u.periodStart)} to ${dayLabel(u.periodEnd)}`}
        >
          {monthLabel(u.periodStart)}
        </span>
      }
    >
      <div className="px-(--pad) py-4">
        <div className="grid grid-cols-2 gap-6">
          <Answer
            label="You pay, so far"
            value={usd(paid(org) ? fee + over : 0)}
            context={
              !paid(org)
                ? 'Free plan'
                : fee > 0
                  ? `${price(fee)} plan${over > 0 ? ` + ${usd(over)} over the included amount` : ''}`
                  : 'Usage of your machines'
            }
          />
          {included && (
            <Answer label="Included" value={included.value} context={included.context} />
          )}
        </div>
        {included?.max !== undefined && (
          <Meter
            className="mt-4"
            value={included.used}
            max={included.max}
            label={`Used of what the plan includes this month${near ? ', near a limit' : ''}`}
            urgent={near}
          />
        )}
      </div>
      {(charged > 0 || step !== undefined) && (
        <SettingRow label="Charged so far">
          <span className="tabular-nums">{usd(charged)}</span>
          {step !== undefined && (
            <span className="text-muted-foreground tabular-nums">billed each {price(step)}</span>
          )}
        </SettingRow>
      )}
      {u.creditsUsedUSD > 0 && (
        <SettingRow label="Paid from credits">
          <span className="tabular-nums">{usd(u.creditsUsedUSD)}</span>
        </SettingRow>
      )}
      <SettingRow label="Details">
        <Link to="/usage" className="rounded-sm text-brand hover:underline">
          Usage by machine
        </Link>
      </SettingRow>
    </SettingsCard>
  )
}

function Answer({ label, value, context }: { label: string; value: string; context: string }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl/8 font-normal tracking-[-0.035em] tabular-nums">{value}</p>
      <p className="mt-1 text-xs text-pretty text-muted-foreground tabular-nums">{context}</p>
    </div>
  )
}

/** The plan and what it includes; a change opens the official page. */
function PlanCard({ org, me }: { org: Org; me: Me }) {
  const billing = org.billing
  const limits = org.limits
  const fee = feeOf(org, me)
  const subscribed = paid(org) && billing && billing.status !== 'incomplete'
  const disk = org.usage?.includedDiskGiB ?? 0

  return (
    <SettingsCard title={`${PLAN_NAME[org.tier]} plan`}>
      {fee !== undefined && paid(org) && (
        <SettingRow label="Price">
          <span className="tabular-nums">{price(fee)} a month</span>
        </SettingRow>
      )}
      {subscribed && billing.periodEnd && (
        <SettingRow label={billing.cancelAtPeriodEnd ? 'Ends' : 'Renews'}>
          <span className="tabular-nums">{dayLabel(billing.periodEnd)}</span>
          {billing.funding && (
            <span className="text-muted-foreground">
              paid {billing.funding === 'credits' ? 'from credits' : 'by card'}
            </span>
          )}
        </SettingRow>
      )}
      {subscribed && billing.scheduledTier && billing.periodEnd && (
        <SettingRow label="Next plan">
          {PLAN_NAME[billing.scheduledTier]} from {dayLabel(billing.periodEnd)}
        </SettingRow>
      )}
      {limits && (
        <>
          <SettingRow label="Machines">
            <span className="tabular-nums">
              {limits.maxMachines ? count(limits.maxMachines) : 'No limit'}
              {limits.maxRunning > 0 &&
                limits.maxRunning !== limits.maxMachines &&
                `, ${count(limits.maxRunning)} running at once`}
            </span>
          </SettingRow>
          <SettingRow label="Largest machine">
            <span className="tabular-nums">
              {limits.maxVCPUs} vCPU
              {limits.maxDiskGiB ? `, ${count(limits.maxDiskGiB)} GB disk` : ''}
            </span>
          </SettingRow>
          {disk > 0 && (
            <SettingRow label="Disk included">
              <span className="tabular-nums">{count(disk)} GB</span>
            </SettingRow>
          )}
          {!org.personal && (
            <SettingRow label="Members">
              <span className="tabular-nums">
                {limits.maxMembers ? count(limits.maxMembers) : 'No limit'}
              </span>
            </SettingRow>
          )}
        </>
      )}
      {paid(org) ? (
        <SettingRow label="Change or cancel">
          {isOwner(org) ? (
            <Official path="/billing">Change plan</Official>
          ) : (
            <Reason>Only the owner can</Reason>
          )}
        </SettingRow>
      ) : (
        <SettingRow label="Upgrade" hint="A paid plan includes its price as usage each month.">
          {isOwner(org) ? (
            <Official path="/billing/plans">Compare plans</Official>
          ) : (
            <Reason>Only the owner can</Reason>
          )}
        </SettingRow>
      )}
    </SettingsCard>
  )
}

// ---------------------------------------------------------------------------
// Payment: credits, the card on file and the invoices.

function CreditsCard({ org }: { org: Org }) {
  const u = org.usage
  const topUp = useQuery({ ...topUpQuery(org.id), enabled: paid(org) && manages(org) })
  const credits = topUp.data?.creditsUSD ?? u?.creditsUSD ?? 0
  return (
    <SettingsCard title="Credits">
      <SettingRow label="Balance" hint="Pays usage over the included amount before the card does.">
        <span className="tabular-nums">{usd(credits)}</span>
      </SettingRow>
      {u?.creditsExpireAt && (
        <SettingRow label="First to expire">
          <span className="tabular-nums">{dayLabel(u.creditsExpireAt)}</span>
        </SettingRow>
      )}
      <SettingRow
        label="Buy credits"
        hint={
          paid(org) &&
          manages(org) &&
          `From ${price(topUp.data?.minUSD ?? 25)} to ${price(topUp.data?.maxUSD ?? 10000)}. Credits you buy never expire.`
        }
      >
        {!paid(org) ? (
          <Reason>With a paid plan</Reason>
        ) : !manages(org) ? (
          <Reason>Only the owner and admins can</Reason>
        ) : (
          <Official path="/billing">Buy credits</Official>
        )}
      </SettingRow>
    </SettingsCard>
  )
}

function InvoicesCard({ org }: { org: Org }) {
  const topUp = useQuery({ ...topUpQuery(org.id), enabled: paid(org) && manages(org) })
  const card = topUp.data?.card
  return (
    <SettingsCard title="Card and invoices">
      {org.personal && !paid(org) ? (
        <Empty title="No card and no invoices on a free plan" />
      ) : !manages(org) ? (
        <Empty title="Only the owner and admins see the card and the invoices" />
      ) : (
        <>
          {paid(org) && (
            <SettingRow label="Card">
              {topUp.isPending ? (
                <span className="text-subtle-foreground">Loading</span>
              ) : topUp.isError ? (
                <Reason>{errorMessage(topUp.error)}</Reason>
              ) : card ? (
                <span className="tabular-nums">
                  {capitalize(card.brand)} ending {card.last4}
                </span>
              ) : (
                <Reason>None</Reason>
              )}
            </SettingRow>
          )}
          <SettingRow label="Invoices and receipts" hint="Stripe keeps them. You change the card there too.">
            <PortalButton org={org}>Open Stripe</PortalButton>
          </SettingRow>
        </>
      )}
    </SettingsCard>
  )
}

/**
 * Opens the Stripe customer portal in a new tab. The tab opens at the click
 * (a browser blocks one opened later), and goes to the portal once the API
 * has given its short-lived link.
 */
function PortalButton({ org, children }: { org: Org; children: ReactNode }) {
  const portal = usePortal()
  const open = () => {
    const tab = window.open('', '_blank')
    if (tab) tab.opener = null
    portal.mutate(org.id, {
      onSuccess: (url) => {
        if (tab) tab.location.href = url
        else window.location.href = url
      },
      onError: (error) => {
        tab?.close()
        toast.error('Could not open Stripe', { description: errorMessage(error) })
      },
    })
  }
  return (
    <Button variant="outline" disabled={portal.isPending} aria-busy={portal.isPending} onClick={open}>
      {portal.isPending && <Spinner />}
      {children}
      {!portal.isPending && <ArrowUpRight aria-hidden />}
    </Button>
  )
}

// ---------------------------------------------------------------------------
// What the user sets: the spend cap, extra starts, the alerts. The owner and
// admins of a paid workspace; each change is sent at once.

function useChange(org: Org) {
  const update = useUpdateBilling()
  const [field, setField] = useState<keyof BillingChange | null>(null)
  const change = (body: BillingChange, what: string) => {
    setField(Object.keys(body)[0] as keyof BillingChange)
    update.mutate(
      { orgId: org.id, body },
      {
        onError: (error) =>
          toast.error(`Could not change ${what}`, { description: errorMessage(error) }),
        onSettled: () => setField(null),
      },
    )
  }
  return { change, pending: (key: keyof BillingChange) => update.isPending && field === key }
}

/** The last line of a card whose values this user only sees. */
const OnlyManagers = () => (
  <div className="px-(--pad) py-3">
    <Hint>Only the owner and admins change this.</Hint>
  </div>
)

function SpendingCard({ org }: { org: Org }) {
  const limits = org.limits
  const { change, pending } = useChange(org)
  if (!limits) return null
  return (
    <SettingsCard title="Spending">
      {!paid(org) ? (
        <WithAPlan org={org} title="A spend cap comes with a paid plan">
          A free workspace does not pay for usage.
        </WithAPlan>
      ) : (
        <>
          <AmountSetting
            id="spend-cap"
            label="Spend cap"
            hint="Machines stop until next month at this much over the included amount."
            value={limits.spendCapUSD}
            empty="No cap"
            locked={!manages(org)}
            pending={pending('spendCapUSD')}
            onSave={(v) => change({ spendCapUSD: v ?? -1 }, 'the spend cap')}
          />
          {!manages(org) && <OnlyManagers />}
        </>
      )}
    </SettingsCard>
  )
}

const WINDOW: Record<Schemas['StartQuotaWindow']['window'], string> = {
  day: 'Today',
  hour: 'Last hour',
  minute: 'Last minute',
}

/** The starts the plan includes, those used, and what a start over them does. */
function StartsCard({ org }: { org: Org }) {
  const limits = org.limits
  const starts = org.usage?.starts
  const { change, pending } = useChange(org)
  const extra = paid(org) ? limits?.extraStarts : undefined
  if (!limits || (!starts && !extra)) return null
  const can = manages(org)
  const each = starts ? `${usd(starts.extraStartUSD)} each` : ''
  return (
    <SettingsCard
      title="Machine starts"
      hint={`Each new machine is one start; a resume is not.${starts?.enforced === false ? ' These limits are not in effect yet.' : ''}`}
    >
      {starts && <StartsUsed starts={starts} />}
      {extra && (
        <SettingRow label="Extra starts" htmlFor="extra-starts" hint="For a new machine past the included starts.">
          {!can ? (
            <span className="tabular-nums">{extra === 'pay' ? `Paid, ${each}` : 'Refused'}</span>
          ) : (
            <>
              {pending('extraStarts') && <Spinner />}
              <ToggleGroup
                id="extra-starts"
                type="single"
                variant="outline"
                className={SEGMENTS}
                aria-label="Extra starts"
                aria-describedby="extra-starts-hint"
                value={extra}
                disabled={pending('extraStarts')}
                onValueChange={(next) =>
                  next && change({ extraStarts: next as 'pay' | 'fail' }, 'extra starts')
                }
              >
                <ToggleGroupItem value="pay">Pay {each}</ToggleGroupItem>
                <ToggleGroupItem value="fail">Refuse</ToggleGroupItem>
              </ToggleGroup>
            </>
          )}
        </SettingRow>
      )}
      {extra === 'pay' && (
        <AmountSetting
          id="extra-starts-cap"
          label="Daily limit"
          hint="At this much in extra starts, no new machine until 00:00 UTC."
          value={limits.extraStartsDailyCapUSD ?? null}
          empty="No limit"
          min={0.01}
          locked={!can}
          pending={pending('extraStartsDailyCapUSD')}
          onSave={(v) =>
            change({ extraStartsDailyCapUSD: v ?? -1 }, 'the daily limit on extra starts')
          }
        />
      )}
      {extra && !can && <OnlyManagers />}
    </SettingsCard>
  )
}

function StartsUsed({ starts }: { starts: Starts }) {
  const next =
    starts.nextStartUSD === null
      ? 'Refused'
      : starts.nextStartUSD === 0
        ? 'Included'
        : usd(starts.nextStartUSD)
  return (
    <>
      {starts.windows.map((w) => (
        <SettingRow key={w.window} label={WINDOW[w.window]}>
          <span className="tabular-nums" title={w.window === 'day' ? 'From 00:00 UTC' : undefined}>
            {count(w.used)}
            {!starts.unlimited && ` of ${count(w.included)} included`}
          </span>
          {w.max !== undefined && w.max > w.included && (
            <span className="text-muted-foreground tabular-nums">at most {count(w.max)}</span>
          )}
        </SettingRow>
      ))}
      <SettingRow label="Next start">
        <span className="tabular-nums">{next}</span>
      </SettingRow>
      {(starts.extraMonth > 0 || starts.extraStarts === 'pay') && (
        <SettingRow label="Extra this month">
          <span className="tabular-nums">
            {count(starts.extraMonth)} · {usd(starts.extraMonthUSD)}
          </span>
        </SettingRow>
      )}
      {starts.extraDay > 0 && (
        <SettingRow label="Extra today">
          <span className="tabular-nums">
            {count(starts.extraDay)} · {usd(starts.extraDayUSD)}
          </span>
        </SettingRow>
      )}
    </>
  )
}

/**
 * An amount in dollars with its Save button, which is on only when the value
 * changed. Empty means none (no cap, no limit). Locked: the amount as text.
 */
function AmountSetting({
  id,
  label,
  hint,
  value,
  empty,
  min = 0,
  locked,
  pending,
  onSave,
}: {
  id: string
  label: string
  hint: string
  value: number | null
  empty: string
  min?: number
  locked: boolean
  pending: boolean
  onSave: (value: number | null) => void
}) {
  const shown = value === null || value < 0 ? '' : String(value)
  const [draft, setDraft] = useState<string | null>(null)
  if (locked)
    return (
      <SettingRow label={label} hint={hint}>
        <span className="tabular-nums">{shown === '' ? empty : usd(Number(shown))}</span>
      </SettingRow>
    )
  const text = draft ?? shown
  const parsed = text.trim() === '' ? null : Number(text)
  const valid = parsed === null || (Number.isFinite(parsed) && parsed >= min)
  const dirty = text.trim() !== shown
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!dirty || !valid) return
    onSave(parsed === null ? null : Math.round(parsed * 100) / 100)
    setDraft(null)
  }
  return (
    <SettingRow label={label} hint={hint} htmlFor={id}>
      <form onSubmit={submit} className="flex min-w-0 flex-1 items-center gap-2">
        <div className="relative min-w-0 flex-1 @lg/rows:w-32 @lg/rows:flex-none">
          <span
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
          >
            $
          </span>
          <Input
            id={id}
            inputMode="decimal"
            autoComplete="off"
            placeholder={empty}
            value={text}
            disabled={pending}
            aria-invalid={!valid || undefined}
            aria-describedby={`${id}-hint`}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setDraft(null)}
            className="pl-7 text-right tabular-nums"
          />
        </div>
        <Button
          type="submit"
          variant="outline"
          disabled={!dirty || !valid || pending}
          aria-busy={pending}
        >
          {pending && <Spinner />}
          Save
        </Button>
      </form>
    </SettingRow>
  )
}

const ALERT_STEPS = [50, 75, 80, 90, 100]
const alertLabel = (percent: number) => (percent === 0 ? 'Off' : `At ${percent}%`)

function AlertsCard({ org }: { org: Org }) {
  const limits = org.limits
  const { change, pending } = useChange(org)
  if (!limits) return null
  const can = manages(org)
  const percent = limits.usageAlertPercent ?? 0
  const steps = [0, ...new Set([...ALERT_STEPS, percent].filter((p) => p > 0))].sort(
    (a, b) => a - b,
  )
  return (
    <SettingsCard title="Alerts">
      {!paid(org) ? (
        <WithAPlan org={org} title="Alerts come with a paid plan">
          A free workspace does not pay for usage.
        </WithAPlan>
      ) : (
        <>
          <SettingRow
            label="Included amount used"
            htmlFor="usage-alert"
            hint="Emails the owner and admins when usage reaches this share."
          >
            {!can ? (
              alertLabel(percent)
            ) : (
              <>
                {pending('usageAlertPercent') && <Spinner />}
                <Select
                  value={String(percent)}
                  disabled={pending('usageAlertPercent')}
                  onValueChange={(v) => change({ usageAlertPercent: Number(v) }, 'the usage alert')}
                >
                  <SelectTrigger id="usage-alert" className={CONTROL} aria-describedby="usage-alert-hint">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent align="end">
                    {steps.map((p) => (
                      <SelectItem key={p} value={String(p)}>
                        {alertLabel(p)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </>
            )}
          </SettingRow>
          <SettingRow
            label="Over the included amount"
            htmlFor="overage-alert"
            hint="Emails them once a month when usage goes over it."
          >
            {!can ? (
              limits.overageAlert ? 'On' : 'Off'
            ) : (
              <>
                {pending('overageAlert') && <Spinner />}
                <ToggleGroup
                  id="overage-alert"
                  type="single"
                  variant="outline"
                  className={SEGMENTS}
                  aria-label="Over the included amount"
                  aria-describedby="overage-alert-hint"
                  value={limits.overageAlert ? 'on' : 'off'}
                  disabled={pending('overageAlert')}
                  onValueChange={(next) =>
                    next && change({ overageAlert: next === 'on' }, 'the alert')
                  }
                >
                  <ToggleGroupItem value="on">On</ToggleGroupItem>
                  <ToggleGroupItem value="off">Off</ToggleGroupItem>
                </ToggleGroup>
              </>
            )}
          </SettingRow>
          {!can && <OnlyManagers />}
        </>
      )}
    </SettingsCard>
  )
}
