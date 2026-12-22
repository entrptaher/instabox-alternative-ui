// The Details tile: what the machine is, how to get in, what it costs. What
// one can change of it (name, labels, access) is in the Settings tab.
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { CopyButton, Field, Fields, Resources, Skeleton, Time } from '#/components/kit'
import { SettingsLink } from '#/components/machine/parts'
import { costOf, machineCostsQuery, machinesQuery } from '#/instabox/queries'
import { snapshotsQuery } from '#/instabox/snapshot-usage-queries'
import { usd } from '#/lib/format'
import { renderNow } from '#/lib/now'
import type { ReactNode } from 'react'
import type { Machine } from '#/instabox/client'
import type { MachineUsage } from '#/instabox/queries'

/** The label automation puts on a fork: its value is the ID of the machine it was made from. */
export const FORK_OF = 'instabox-fork-of'

// A narrower label column than a page's: a tile is a third of the pane.
const TILE_FIELDS = '[--field-label:7.5rem]'
// A 24px button in a row of text: pulled in so that the row keeps its height.
const IN_ROW = '-my-1 flex-none'
const LINK = 'rounded-sm text-brand hover:underline'

/** The labels a row of the tile shows; the rest is in Settings. */
const MAX_LABELS = 4

export function DetailsBody({ machine }: { machine: Machine }) {
  const m = machine
  const ssh = `instabox ssh ${m.name}`
  return (
    <Fields className={TILE_FIELDS}>
      <Field label="ID">
        <span title={m.id} className="truncate font-mono">
          {m.id}
        </span>
        <CopyButton text={m.id} label="Copy the ID" className={IN_ROW} />
      </Field>
      <Field label="Made from">
        <MadeFrom machine={m} />
      </Field>
      <Field label="Size">
        <Resources spec={m.spec} diskGiB={m.storage.sizeGiB} />
      </Field>
      <Field label="SSH">
        <code title={ssh} className="min-w-0 truncate font-mono">
          {ssh}
        </code>
        <CopyButton text={ssh} label="Copy the SSH command" className={IN_ROW} />
      </Field>
      <LabelsField machine={m} />
      <CostField machine={m} />
      {m.state === 'running' && m.runStartedAt && (
        <Field label="Running since">
          <Time iso={m.runStartedAt} />
        </Field>
      )}
      {m.archiveAt && Date.parse(m.archiveAt) > renderNow() && (
        <Field label="Stops">
          <Time iso={m.archiveAt} />
        </Field>
      )}
      <Field label="Created">
        <Time iso={m.createdAt} />
      </Field>
      <Field label="Updated">
        <Time iso={m.updatedAt} />
      </Field>
    </Fields>
  )
}

/** The template, and the snapshot or the machine it was made from, each a link where it can be one. */
function MadeFrom({ machine }: { machine: Machine }) {
  // Lists the workspace already holds; nothing is fetched for this.
  const snapshots = useQuery({ ...snapshotsQuery, enabled: false })
  const template = `${machine.template.id}@${machine.template.version}`
  const forkOf = machine.metadata[FORK_OF]
  const snapshot = machine.snapshot
    ? snapshots.data?.find((s) => s.id === machine.snapshot!.id)
    : undefined
  let from: ReactNode = null
  if (forkOf)
    from = (
      <>
        fork of <ForkOf id={forkOf} />
      </>
    )
  else if (machine.snapshot)
    from = (
      <Link to="/snapshots" title={machine.snapshot.id} className={LINK}>
        {snapshot?.name ?? 'A snapshot'}
      </Link>
    )
  return (
    // The second name goes under the first where the two have no room side by side.
    <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
      <span title={template} className="max-w-full truncate font-mono">
        {machine.template.id}
      </span>
      {from && <span className="max-w-full truncate text-muted-foreground">{from}</span>}
    </span>
  )
}

/** The machine a fork was made from: its name as a link while it is in the list, else its ID. */
export function ForkOf({ id }: { id: string }) {
  const { data } = useQuery({ ...machinesQuery, enabled: false })
  const source = data?.find((x) => x.id === id)
  if (!source) return <span className="font-mono">{id}</span>
  return (
    <Link to="/machines/$id" params={{ id }} className={LINK}>
      {source.name}
    </Link>
  )
}

/** The labels, a line each, and the way to change them. The label of a fork is "Made from". */
function LabelsField({ machine }: { machine: Machine }) {
  const labels = Object.entries(machine.metadata)
    .filter(([key]) => key !== FORK_OF)
    .sort(([a], [b]) => a.localeCompare(b))
  const more = labels.length - MAX_LABELS
  return (
    <Field label="Labels">
      {/* Without room for both, the link goes under the labels. */}
      <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
        {labels.length > 0 && (
          <span className="grid max-w-full">
            {labels.slice(0, MAX_LABELS).map(([key, value]) => (
              <span key={key} title={`${key}: ${value}`} className="truncate font-mono">
                <span className="text-muted-foreground">{key}</span> {value}
              </span>
            ))}
            {more > 0 && <span className="text-muted-foreground">and {more} more</span>}
          </span>
        )}
        <SettingsLink
          machine={machine}
          section="general"
          hash="labels"
          className={`${LINK} ml-auto flex-none self-start`}
        >
          {labels.length > 0 ? 'Edit labels' : 'Add labels'}
        </SettingsLink>
      </span>
    </Field>
  )
}

// The month's list price and its parts; "Free" for a free machine.
function CostField({ machine }: { machine: Machine }) {
  const costs = useQuery({ ...machineCostsQuery(machine.orgId), enabled: !machine.free })
  if (machine.free) return <Field label="Cost">Free</Field>
  const u = costs.data?.byId.get(machine.id)
  return (
    <Field label="This month">
      {costs.isPending ? (
        <Skeleton className="h-3 w-24" />
      ) : u ? (
        <span title={costParts(u)} className="tabular-nums">
          {usd(costOf(u))}
        </span>
      ) : (
        <span className="text-muted-foreground">No cost yet</span>
      )}
      {u && (
        <span className="hidden min-w-0 truncate text-muted-foreground tabular-nums @md/tile:inline">
          {costParts(u)}
        </span>
      )}
      <Link to="/usage" className={`${LINK} ml-auto flex-none`}>
        Usage
      </Link>
    </Field>
  )
}

/** "$6.74 compute · $0.60 disk · $0.02 traffic", without the parts that are zero. */
function costParts(u: MachineUsage) {
  return (
    [
      [u.computeUSD, 'compute'],
      [u.diskUSD, 'disk'],
      [u.egressUSD, 'traffic'],
      [u.gpuUSD ?? 0, 'GPU'],
    ] as const
  )
    .filter(([amount]) => amount >= 0.005)
    .map(([amount, part]) => `${usd(amount)} ${part}`)
    .join(' · ')
}
