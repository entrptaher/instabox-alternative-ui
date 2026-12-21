import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import {
  CopyButton,
  FIELD,
  Field,
  Fields,
  Panel,
  Resources,
  SectionTitle,
  Time,
} from '#/components/kit'
import { costOf, machineCostsQuery, machinesQuery } from '#/instabox/queries'
import { autoPauseLabel, duration, usd } from '#/lib/format'
import { findingsOf } from '#/lib/health'
import { cn } from '#/lib/utils'
import type { ReactNode } from 'react'
import type { Machine } from '#/instabox/client'
import type { MachineUsage } from '#/instabox/queries'

// Facts whose value is a name the machine made (a process), set in mono; a
// size or a time is in the type of the other fields.
const MACHINE_MADE = new Set(['Process'])

// Two lists in one panel. Narrower than 64rem they read as one list, with a
// hairline between all rows; from 64rem they sit side by side with a hairline
// between them, and a narrower label column so that the values keep the room.
const TWO_LISTS = 'grid @5xl:grid-cols-2 @5xl:[--field-label:9rem]'
const SECOND_LIST = 'border-t border-line-subtle @5xl:border-t-0 @5xl:border-l'

// A 24px copy button in a 40px row: pulled in by 1px at the top and the bottom,
// so that its row is as tall as the rows without one and the two lists line up.
const IN_ROW = '-my-px'

// The first half of a list in the left column, the rest in the right one.
function halves<T>(items: Array<T>): Array<Array<T>> {
  const n = Math.ceil(items.length / 2)
  return items.length > 1 ? [items.slice(0, n), items.slice(n)] : [items]
}

// The label automation puts on a fork: its value is the ID of the machine it was made from.
const FORK_OF = 'instabox-fork-of'

export function DetailsTab({ machine }: { machine: Machine }) {
  const m = machine
  const findings = findingsOf(m)
  const labels = Object.entries(m.metadata)
  const ssh = `instabox ssh ${m.name}`

  return (
    <div className="@container">
      {findings.length > 0 && (
        <>
          <SectionTitle>Problems</SectionTitle>
          <Panel className="mb-6">
            <Fields>
              {findings.flatMap((f) => [
                <Field key={f.key} label={f.label}>
                  <span className="min-w-0 break-words">{f.detail}</span>
                </Field>,
                ...(f.facts ?? []).map((fact) => (
                  <Field key={`${f.key}-${fact.label}`} label={fact.label}>
                    <span
                      title={fact.value}
                      className={cn(
                        'truncate tabular-nums',
                        MACHINE_MADE.has(fact.label) && 'font-mono',
                      )}
                    >
                      {fact.value}
                    </span>
                  </Field>
                )),
              ])}
            </Fields>
          </Panel>
          <SectionTitle>Details</SectionTitle>
        </>
      )}

      {/* Two lists in one panel: what the machine is and how to get in, then
          how it runs. Side by side when the column is wide, else one list. */}
      <Panel className="mt-0">
        <div className={TWO_LISTS}>
          <Fields>
            <Field label="Name">
              <span title={m.name} className="truncate">
                {m.name}
              </span>
              <CopyButton text={m.name} label="Copy the name" className={IN_ROW} />
            </Field>
            <Field label="ID">
              <span title={m.id} className="truncate font-mono">
                {m.id}
              </span>
              <CopyButton text={m.id} label="Copy the ID" className={IN_ROW} />
            </Field>
            <Field label="Template">
              <span
                title={`${m.template.id}@${m.template.version}`}
                className="truncate font-mono"
              >
                {m.template.id}@{m.template.version}
              </span>
            </Field>
            <Field label="Resources">
              <Resources spec={m.spec} diskGiB={m.storage.sizeGiB} />
            </Field>
            <Field label="User">
              <span className="font-mono">{m.guestUser}</span>
            </Field>
            <Field label="SSH">
              <code title={ssh} className="min-w-0 truncate font-mono">
                {ssh}
              </code>
              <CopyButton text={ssh} label="Copy the SSH command" className={IN_ROW} />
            </Field>
          </Fields>
          <Fields className={SECOND_LIST}>
            <CostField machine={m} />
            <Field label="Auto-pause">
              {autoPauseLabel(m.autoSuspendAfterSeconds)}
            </Field>
            <Field label="Max runtime">
              {m.maxRunMinutes === -1
                ? 'No limit'
                : duration(m.maxRunMinutes * 60_000)}
            </Field>
            {m.state === 'running' && m.runStartedAt && (
              <Field label="Running since">
                <Time iso={m.runStartedAt} />
              </Field>
            )}
            <Field label="Created">
              <Time iso={m.createdAt} />
            </Field>
            <Field label="Updated">
              <Time iso={m.updatedAt} />
            </Field>
          </Fields>
        </div>
      </Panel>

      {labels.length > 0 && (
        <div className="mt-6">
          <SectionTitle>Labels</SectionTitle>
          <Panel>
            <div className={labels.length > 1 ? TWO_LISTS : undefined}>
              {halves(labels).map((half, i) => (
                <Fields key={i} className={i === 1 ? SECOND_LIST : undefined}>
                  {half.map(([key, value]) => (
                    <LabelField key={key} name={key}>
                      {key === FORK_OF ? <ForkOf id={value} /> : value}
                    </LabelField>
                  ))}
                </Fields>
              ))}
            </div>
          </Panel>
        </div>
      )}
    </div>
  )
}

// The month's list price and its parts; "Free" for a free machine; nothing while unknown.
function CostField({ machine }: { machine: Machine }) {
  const costs = useQuery({
    ...machineCostsQuery(machine.orgId),
    enabled: !machine.free,
  })
  if (machine.free) return <Field label="Cost">Free</Field>
  const u = costs.data?.byId.get(machine.id)
  if (!u) return null
  const parts = costParts(u)
  return (
    <Field label="Cost">
      <span className="tabular-nums">{usd(costOf(u))}</span>
      {parts && (
        <span
          title={parts}
          className="truncate text-muted-foreground tabular-nums"
        >
          {parts}
        </span>
      )}
    </Field>
  )
}

/** "$6.74 compute · $0.60 disk · $0.02 egress", without the parts that are zero. */
function costParts(u: MachineUsage) {
  return (
    [
      [u.computeUSD, 'compute'],
      [u.diskUSD, 'disk'],
      [u.egressUSD, 'egress'],
      [u.gpuUSD ?? 0, 'GPU'],
    ] as const
  )
    .filter(([amount]) => amount > 0)
    .map(([amount, part]) => `${usd(amount)} ${part}`)
    .join(' · ')
}

// The machine a fork was made from: its name as a link while it is in the list, else its ID.
function ForkOf({ id }: { id: string }) {
  // Reads the list the workspace already holds; it fetches nothing itself.
  const { data } = useQuery({ ...machinesQuery, enabled: false })
  const source = data?.find((x) => x.id === id)
  if (!source) return id
  return (
    <Link
      to="/machines/$id"
      params={{ id }}
      className="rounded-sm text-brand hover:underline"
    >
      {source.name}
    </Link>
  )
}

// A `Field` whose label is a key, so both sides are mono. The same columns as `Field`.
function LabelField({
  name,
  children,
}: {
  name: string
  children: ReactNode
}) {
  return (
    <div className={FIELD}>
      <dt className="font-mono break-all text-muted-foreground">{name}</dt>
      <dd className="min-w-0 font-mono break-all">{children}</dd>
    </div>
  )
}
