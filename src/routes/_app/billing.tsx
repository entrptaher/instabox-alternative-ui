import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import { ArrowUpRight } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import {
  ErrorNote,
  Field,
  Fields,
  Hint,
  Meter,
  Page,
  PageHeader,
  SettingRow,
  SettingRows,
  SkeletonFields,
  Spinner,
  Toolbar,
  ToolbarEnd,
} from '#/components/kit'
import { Tile, Tiles, TilesMenu, useTiles } from '#/components/tiles'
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
import {
  OFFICIAL,
  loadBilling,
  topUpQuery,
  usePortal,
  useUpdateBilling,
} from '#/instabox/billing-queries'
import { errorMessage } from '#/instabox/client'
import { orgQuery } from '#/instabox/queries'
import { useDashboard } from '#/lib/dashboard'
import { capitalize, usd } from '#/lib/format'
import type { FormEvent, ReactNode } from 'react'
import type { BillingChange } from '#/instabox/billing-queries'
import type { Me, Org, Schemas } from '#/instabox/client'
import type { TileSpec } from '#/components/tiles'

export const Route = createFileRoute('/_app/billing')({
  loader: loadBilling,
  head: () => ({ meta: [{ title: 'Billing · instabox' }] }),
  component: BillingPage,
})

type Starts = Schemas['StartQuota']

// Type 4: the plan, what pays it and the starts it includes at the left;
// the month and what guards its spending at the right.
const TILES = [
  { id: 'plan', title: 'Plan', size: 'fit', span: 6 },
  { id: 'credits', title: 'Credits and card', size: 'fit', span: 6 },
  { id: 'starts', title: 'Starts', size: 'fit', span: 6 },
  { id: 'month', title: 'This month', size: 'fit', column: 1, span: 6, main: true },
  { id: 'spending', title: 'Spending', size: 'fit', column: 1, span: 6 },
  { id: 'alerts', title: 'Alerts', size: 'fit', column: 1, span: 6 },
] as const satisfies ReadonlyArray<TileSpec>

/** "Jan 1, 2027": a billing date, in UTC like the billing month. */
const dayLabel = (iso: string) =>
  new Date(iso).toLocaleDateString('en', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })

const PLAN_NAME: Record<Org['tier'], string> = {
  free: 'Free',
  pro: 'Pro',
  builder: 'Builder',
  team: 'Team',
  enterprise: 'Enterprise',
}

const isOwner = (org: Org) => org.role === 'owner'
const manages = (org: Org) => org.role === 'owner' || org.role === 'admin'
const paid = (org: Org) => org.tier !== 'free'

function BillingPage() {
  const { org: listed, me } = useDashboard()
  const detail = useQuery(orgQuery(listed.id))
  // The list's org until the detail with its billing, limits and month is in.
  const org = detail.data ?? listed
  const loading = detail.isPending
  const failed = detail.isError && !detail.data
  // The starts tile only where the plan has a start quota.
  const withStarts = loading || Boolean(org.usage?.starts)
  const specs = useMemo(() => (withStarts ? TILES : TILES.filter((t) => t.id !== 'starts')), [withStarts])
  const tiles = useTiles('billing', specs)

  const state = (rows: number, body: () => ReactNode) =>
    loading ? (
      <SkeletonFields rows={rows} />
    ) : failed ? (
      <ErrorNote error={detail.error} onRetry={() => detail.refetch()} />
    ) : (
      body()
    )

  return (
    <Page>
      <PageHeader title="Billing" />
      <Toolbar>
        <ToolbarEnd>
          <TilesMenu tiles={tiles} />
        </ToolbarEnd>
      </Toolbar>
      <Tiles tiles={tiles}>
        <Tile id="plan">
          {state(8, () => <PlanTile org={org} me={me} />)}
        </Tile>
        <Tile id="month" action={!loading && org.usage && monthLabel(org.usage.periodStart)}>
          {state(8, () => <MonthTile org={org} />)}
        </Tile>
        <Tile id="credits">{state(7, () => <CreditsTile org={org} />)}</Tile>
        <Tile id="spending">{state(5, () => <SpendingTile org={org} />)}</Tile>
        <Tile id="alerts">{state(3, () => <AlertsTile org={org} />)}</Tile>
        <Tile id="starts">
          {state(6, () => (org.usage?.starts ? <StartsTile starts={org.usage.starts} /> : null))}
        </Tile>
      </Tiles>
    </Page>
  )
}

const monthLabel = (iso: string) =>
  new Date(iso).toLocaleString('en', { month: 'long', year: 'numeric', timeZone: 'UTC' })

/** A link to a page of the official dashboard, in a new tab, as a pill. */
function Official({
  path,
  children,
  disabled = false,
}: {
  path: string
  children: ReactNode
  disabled?: boolean
}) {
  if (disabled)
    return (
      <Button variant="outline" disabled>
        {children}
      </Button>
    )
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

// ---------------------------------------------------------------------------
// The plan: what it is, its state, what it includes; a change opens the official page.

function PlanTile({ org, me }: { org: Org; me: Me }) {
  const billing = org.billing
  const limits = org.limits
  const fee = me.plans?.find((p) => p.tier === org.tier)?.monthlyFeeUSD
  const subscribed = paid(org) && billing && billing.status !== 'incomplete'
  const noLimit = (n: number | undefined, unit = '') =>
    !n ? 'No limit' : `${n}${unit}`

  return (
    <SettingRows>
      <Problem org={org} />
      <Fields>
        <Field label="Plan">
          {PLAN_NAME[org.tier]}
          {fee !== undefined && paid(org) && (
            <span className="text-muted-foreground tabular-nums">{usd(fee)} a month</span>
          )}
        </Field>
        {subscribed && billing.periodEnd && (
          <Field label={billing.cancelAtPeriodEnd ? 'Ends' : 'Renews'}>
            <span className="tabular-nums">{dayLabel(billing.periodEnd)}</span>
          </Field>
        )}
        {subscribed && billing.funding && (
          <Field label="Paid by">{billing.funding === 'credits' ? 'Credits' : 'Card'}</Field>
        )}
        {subscribed && billing.scheduledTier && billing.periodEnd && (
          <Field label="Next plan">
            {PLAN_NAME[billing.scheduledTier]} from {dayLabel(billing.periodEnd)}
          </Field>
        )}
        {limits && (
          <>
            <Field label="Machines">
              <span className="tabular-nums">
                {noLimit(limits.maxMachines)}
                {limits.maxRunning > 0 && `, ${limits.maxRunning} running at once`}
              </span>
            </Field>
            <Field label="Largest machine">
              <span className="tabular-nums">
                {limits.maxVCPUs} vCPU
                {limits.maxDiskGiB ? `, disk up to ${limits.maxDiskGiB} GB` : ''}
              </span>
            </Field>
            {org.usage?.includedDiskGiB !== undefined && org.usage.includedDiskGiB > 0 && (
              <Field label="Disk included">
                <span className="tabular-nums">{org.usage.includedDiskGiB} GB</span>
              </Field>
            )}
            {!org.personal && (
              <Field label="Members">
                <span className="tabular-nums">{noLimit(limits.maxMembers)}</span>
              </Field>
            )}
          </>
        )}
      </Fields>
      {!paid(org) ? (
        <SettingRow
          label="Choose a plan"
          hint="A paid plan includes its fee as usage each month. Subscribing charges a card, so it opens on the official billing page."
        >
          <Official path="/billing/plans" disabled={!isOwner(org)}>
            Compare plans
          </Official>
        </SettingRow>
      ) : (
        <SettingRow
          label="Change or cancel the plan"
          hint={
            isOwner(org)
              ? 'A change charges the card or ends the plan, so it opens on the official billing page.'
              : 'Only the owner changes or cancels the plan.'
          }
        >
          <Official path="/billing" disabled={!isOwner(org)}>
            Change plan
          </Official>
        </SettingRow>
      )}
    </SettingRows>
  )
}

/** A state of the plan that needs the user, with its reason and the way out (U3). */
function Problem({ org }: { org: Org }) {
  const billing = org.billing
  if (org.disabledAt)
    return (
      <SettingRow
        label="This workspace is disabled"
        hint={`Its plan ended, so no machine can run.${org.purgeAt ? ` Its machines and snapshots are deleted on ${dayLabel(org.purgeAt)} unless it subscribes again.` : ''}`}
      >
        <Official path="/billing" disabled={!isOwner(org)}>
          Subscribe again
        </Official>
      </SettingRow>
    )
  if (billing?.status === 'past_due')
    return (
      <SettingRow
        label="A payment failed"
        hint={`No machine can start until the open invoices are paid.${billing.graceUntil ? ` Unpaid on ${dayLabel(billing.graceUntil)}, the plan ends.` : ''}`}
      >
        <PortalButton org={org}>Pay the invoices</PortalButton>
      </SettingRow>
    )
  if (org.cardMissingAt)
    return (
      <SettingRow
        label="No card on file"
        hint="The machines of this workspace cannot run until a card is added."
      >
        <PortalButton org={org}>Add a card</PortalButton>
      </SettingRow>
    )
  if (paid(org) && billing?.cancelAtPeriodEnd && billing.periodEnd)
    return (
      <SettingRow
        label={`The plan ends on ${dayLabel(billing.periodEnd)}`}
        hint="It was canceled. Resume it on the official billing page to keep the workspace."
      >
        <Official path="/billing" disabled={!isOwner(org)}>
          Resume the plan
        </Official>
      </SettingRow>
    )
  return null
}

// ---------------------------------------------------------------------------
// The month against what it includes.

function MonthTile({ org }: { org: Org }) {
  const u = org.usage
  if (!u) return <Fields><Field label="Used">No usage yet</Field></Fields>
  const over = u.costUSD > u.allowanceUSD
  return (
    <SettingRows>
      {u.allowanceUSD > 0 && (
        <div className="px-(--pad) py-3">
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-2xl/8 font-normal tracking-[-0.035em] tabular-nums">
              {usd(u.costUSD)}
            </span>
            <span className="text-xs text-muted-foreground tabular-nums">
              of {usd(u.allowanceUSD)} included
            </span>
          </div>
          <Meter
            className="mt-2"
            value={u.costUSD}
            max={u.allowanceUSD}
            label="This month's usage against what the plan includes"
          />
        </div>
      )}
      <Fields>
        {u.allowanceUSD === 0 && (
          <Field label="Used" numeric>
            {usd(u.costUSD)}
          </Field>
        )}
        {u.allowanceUSD > 0 && (
          <Field label="Included, left" numeric>
            {usd(u.creditRemainingUSD)}
          </Field>
        )}
        {(over || u.overageUSD > 0) && (
          <Field label="Beyond the allowance" numeric>
            {usd(u.overageUSD)}
          </Field>
        )}
        {u.chargedUSD !== undefined && u.chargedUSD > 0 && (
          <Field label="Charged so far" numeric>
            {usd(u.chargedUSD)}
          </Field>
        )}
        {org.limits?.thresholdBillingUSD !== undefined && (
          <Field label="Charged in steps of" numeric>
            {usd(org.limits.thresholdBillingUSD)}
          </Field>
        )}
        {!paid(org) && org.limits && org.limits.freeSandboxHours > 0 && (
          <Field label="Free machine hours" numeric>
            {Math.round(u.freeSandboxHours)} of {org.limits.freeSandboxHours} h
          </Field>
        )}
        <Field label="Billing month" numeric>
          {dayLabel(u.periodStart)} to {dayLabel(u.periodEnd)}
        </Field>
      </Fields>
      <div className="flex min-h-(--row-h) items-center px-(--pad) py-2">
        <Link to="/usage" className="rounded-sm text-brand hover:underline">
          Usage by machine
        </Link>
      </div>
    </SettingRows>
  )
}

// ---------------------------------------------------------------------------
// Credits, the card on file, top-ups and invoices.

function CreditsTile({ org }: { org: Org }) {
  const u = org.usage
  const topUp = useQuery({ ...topUpQuery(org.id), enabled: paid(org) && manages(org) })
  const card = topUp.data?.card
  const credits = topUp.data?.creditsUSD ?? u?.creditsUSD ?? 0

  const cardValue = !paid(org) ? (
    <span className="text-muted-foreground">None</span>
  ) : !manages(org) ? (
    <span className="text-muted-foreground">Seen by the owner and admins</span>
  ) : topUp.isPending ? (
    <span className="text-subtle-foreground">Loading</span>
  ) : topUp.isError ? (
    <span className="text-muted-foreground">{errorMessage(topUp.error)}</span>
  ) : card ? (
    <span className="tabular-nums">
      {capitalize(card.brand)} ending {card.last4}
    </span>
  ) : (
    <span className="text-muted-foreground">None</span>
  )

  const topUpHint = !paid(org)
    ? 'Top-ups are for a workspace on a paid plan.'
    : !manages(org)
      ? 'Only the owner and admins buy credits.'
      : `Credits pay usage beyond the allowance first and never expire. A top-up of ${usd(topUp.data?.minUSD ?? 25)} to ${usd(topUp.data?.maxUSD ?? 10000)} charges the card, so it opens on the official billing page.`

  return (
    <SettingRows>
      <Fields>
        <Field label="Credits" numeric>
          {usd(credits)}
        </Field>
        {u?.creditsExpireAt && (
          <Field label="First credits expire" numeric>
            {dayLabel(u.creditsExpireAt)}
          </Field>
        )}
        {u && u.creditsUsedUSD > 0 && (
          <Field label="Credits used this month" numeric>
            {usd(u.creditsUsedUSD)}
          </Field>
        )}
        <Field label="Card">{cardValue}</Field>
      </Fields>
      <SettingRow label="Buy credits" hint={topUpHint}>
        <Official path="/billing" disabled={!paid(org) || !manages(org)}>
          Buy credits
        </Official>
      </SettingRow>
      <SettingRow
        label="Invoices and card"
        hint={
          org.personal && !paid(org)
            ? 'A free personal workspace has no invoices.'
            : manages(org)
              ? 'Invoices, receipts and the card are in the Stripe customer portal.'
              : 'Only the owner and admins open the invoices and the card.'
        }
      >
        <PortalButton org={org} disabled={(org.personal && !paid(org)) || !manages(org)}>
          Open the Stripe portal
        </PortalButton>
      </SettingRow>
    </SettingRows>
  )
}

/**
 * Opens the Stripe customer portal in a new tab. The tab opens at the click
 * (a browser blocks one opened later), and goes to the portal once the API
 * has given its short-lived link.
 */
function PortalButton({
  org,
  disabled = false,
  children,
}: {
  org: Org
  disabled?: boolean
  children: ReactNode
}) {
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
        toast.error('Could not open the Stripe portal', { description: errorMessage(error) })
      },
    })
  }
  return (
    <Button
      variant="outline"
      disabled={disabled || portal.isPending}
      aria-busy={portal.isPending}
      onClick={open}
    >
      {portal.isPending && <Spinner />}
      {children}
      {!portal.isPending && <ArrowUpRight aria-hidden />}
    </Button>
  )
}

// ---------------------------------------------------------------------------
// What the user sets: the spend cap, extra starts, the alerts. The owner and
// admins of a paid workspace; each change is sent at once.

/** Why the spending settings cannot be changed, or null when they can. */
function lockReason(org: Org) {
  if (!paid(org)) return 'A free workspace has its monthly allowance instead.'
  if (!manages(org)) return 'Only the owner and admins change these settings.'
  return null
}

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

function SpendingTile({ org }: { org: Org }) {
  const limits = org.limits
  const reason = lockReason(org)
  const { change, pending } = useChange(org)
  const starts = org.usage?.starts
  if (!limits) return null
  return (
    <SettingRows>
      {reason && !paid(org) ? (
        <SettingRow label="Spending limits" hint={reason}>
          <Official path="/billing/plans" disabled={!isOwner(org)}>
            Compare plans
          </Official>
        </SettingRow>
      ) : (
        <>
          <AmountSetting
            id="spend-cap"
            label="Spend cap"
            hint={
              reason ??
              'Past this amount beyond the allowance, the machines stop until next month. Empty: no cap.'
            }
            value={limits.spendCapUSD}
            empty="No cap"
            disabled={Boolean(reason)}
            pending={pending('spendCapUSD')}
            onSave={(v) => change({ spendCapUSD: v ?? -1 }, 'the spend cap')}
          />
          {limits.extraStarts && (
            <SettingRow
              label="Extra starts"
              htmlFor="extra-starts"
              hint={
                reason ??
                `A machine created past the plan's included starts is charged${starts ? ` ${usd(starts.extraStartUSD)}` : ''}, or refused.`
              }
            >
              {pending('extraStarts') && <Spinner />}
              <ToggleGroup
                id="extra-starts"
                type="single"
                variant="outline"
                aria-label="Extra starts"
                value={limits.extraStarts}
                disabled={Boolean(reason) || pending('extraStarts')}
                onValueChange={(next) =>
                  next && change({ extraStarts: next as 'pay' | 'fail' }, 'extra starts')
                }
              >
                <ToggleGroupItem value="pay">Pay</ToggleGroupItem>
                <ToggleGroupItem value="fail">Refuse</ToggleGroupItem>
              </ToggleGroup>
            </SettingRow>
          )}
          {limits.extraStarts && (
            <AmountSetting
              id="extra-starts-cap"
              label="Daily limit on extra starts"
              hint={
                reason ??
                'Past this amount in a day, a new machine is refused until 00:00 UTC. Empty: no limit.'
              }
              value={limits.extraStartsDailyCapUSD ?? null}
              empty="No limit"
              min={0.01}
              disabled={Boolean(reason) || limits.extraStarts !== 'pay'}
              pending={pending('extraStartsDailyCapUSD')}
              onSave={(v) =>
                change({ extraStartsDailyCapUSD: v ?? -1 }, 'the daily limit on extra starts')
              }
            />
          )}
        </>
      )}
    </SettingRows>
  )
}

/**
 * An amount in dollars with its Save button, which is on only when the value
 * changed. Empty means none (no cap, no limit).
 */
function AmountSetting({
  id,
  label,
  hint,
  value,
  empty,
  min = 0,
  disabled,
  pending,
  onSave,
}: {
  id: string
  label: string
  hint: string
  value: number | null
  empty: string
  min?: number
  disabled: boolean
  pending: boolean
  onSave: (value: number | null) => void
}) {
  const shown = value === null || value < 0 ? '' : String(value)
  const [draft, setDraft] = useState<string | null>(null)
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
      <form onSubmit={submit} className="flex items-center gap-2">
        <div className="relative">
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
            disabled={disabled || pending}
            aria-invalid={!valid || undefined}
            aria-describedby={`${id}-hint`}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setDraft(null)}
            className="w-32 pl-7 text-right tabular-nums"
          />
        </div>
        <Button
          type="submit"
          variant="outline"
          disabled={disabled || !dirty || !valid || pending}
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

function AlertsTile({ org }: { org: Org }) {
  const limits = org.limits
  const reason = lockReason(org)
  const { change, pending } = useChange(org)
  if (!limits) return null
  if (!paid(org))
    return (
      <SettingRows>
        <SettingRow
          label="Usage alerts"
          hint="Alerts come with a paid plan: a free workspace stops at its allowance."
        >
          <span className="text-muted-foreground">Off</span>
        </SettingRow>
      </SettingRows>
    )
  const percent = limits.usageAlertPercent ?? 0
  const steps = [0, ...new Set([...ALERT_STEPS, percent].filter((p) => p > 0))].sort(
    (a, b) => a - b,
  )
  return (
    <SettingRows>
      <SettingRow
        label="Usage alert"
        htmlFor="usage-alert"
        hint={
          reason ??
          'The owner and admins get an email when usage reaches this share of what the month includes.'
        }
      >
        {pending('usageAlertPercent') && <Spinner />}
        <Select
          value={String(percent)}
          disabled={Boolean(reason) || pending('usageAlertPercent')}
          onValueChange={(v) => change({ usageAlertPercent: Number(v) }, 'the usage alert')}
        >
          <SelectTrigger id="usage-alert" className="w-32" aria-describedby="usage-alert-hint">
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="end">
            {steps.map((p) => (
              <SelectItem key={p} value={String(p)}>
                {p === 0 ? 'Off' : `At ${p}%`}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </SettingRow>
      <SettingRow
        label="Email beyond the allowance"
        htmlFor="overage-alert"
        hint={
          reason ??
          'The owner and admins get an email once a month when usage goes beyond the allowance.'
        }
      >
        {pending('overageAlert') && <Spinner />}
        <ToggleGroup
          id="overage-alert"
          type="single"
          variant="outline"
          aria-label="Email beyond the allowance"
          value={limits.overageAlert ? 'on' : 'off'}
          disabled={Boolean(reason) || pending('overageAlert')}
          onValueChange={(next) =>
            next && change({ overageAlert: next === 'on' }, 'the email beyond the allowance')
          }
        >
          <ToggleGroupItem value="on">On</ToggleGroupItem>
          <ToggleGroupItem value="off">Off</ToggleGroupItem>
        </ToggleGroup>
      </SettingRow>
    </SettingRows>
  )
}

// ---------------------------------------------------------------------------
// The start quota: the creates the plan includes, and the extra starts.

const WINDOW: Record<Schemas['StartQuotaWindow']['window'], string> = {
  day: 'Today (UTC)',
  hour: 'Last hour',
  minute: 'Last minute',
}

function StartsTile({ starts }: { starts: Starts }) {
  const next =
    starts.nextStartUSD === null
      ? 'Refused'
      : starts.nextStartUSD === 0
        ? 'Included'
        : usd(starts.nextStartUSD)
  return (
    <SettingRows>
      {starts.enforced === false && (
        <div className="px-(--pad) py-3">
          <Hint>The quota is shown before it takes effect: no create is refused or charged by it yet.</Hint>
        </div>
      )}
      <Fields>
        {starts.windows.map((w) => (
          <Field key={w.window} label={WINDOW[w.window]} numeric>
            {w.used} of {w.included} included
            {w.max !== undefined && w.max > w.included && `, ${w.max} at most`}
          </Field>
        ))}
        <Field label="Next new machine" numeric>
          {next}
        </Field>
        {(starts.extraMonth > 0 || starts.extraStarts === 'pay') && (
          <Field label="Extra starts this month" numeric>
            {starts.extraMonth} · {usd(starts.extraMonthUSD)}
          </Field>
        )}
        {starts.extraDay > 0 && (
          <Field label="Extra starts today" numeric>
            {starts.extraDay} · {usd(starts.extraDayUSD)}
          </Field>
        )}
      </Fields>
    </SettingRows>
  )
}

