import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import { loadUsage } from '#/instabox/loaders'
import { Fragment, useMemo, useState } from 'react'
import {
  Empty,
  ErrorNote,
  Field,
  Fields,
  FilterInput,
  GroupSelect,
  GroupToggle,
  Loading,
  Page,
  PageHeader,
  SkeletonFields,
  SortHead,
  TABLE,
  Toolbar,
  ToolbarEnd,
  share,
  useSort,
} from '#/components/kit'
import { Tile, Tiles, TilesMenu, useTiles } from '#/components/tiles'
import { Button } from '#/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { costOf, machinesQuery } from '#/instabox/queries'
import {
  usageMachinesQuery,
  usageQuery,
} from '#/instabox/snapshot-usage-queries'
import { useDashboard } from '#/lib/dashboard'
import { renderNow } from '#/lib/now'
import { groupFleet, groupOptions, toFleet } from '#/lib/fleet'
import { duration, usd } from '#/lib/format'
import { cn } from '#/lib/utils'
import type { Schemas } from '#/instabox/client'
import type { MachineUsage } from '#/instabox/queries'
import type { FleetMachine } from '#/lib/fleet'
import type { TileSpec } from '#/components/tiles'

export const Route = createFileRoute('/_app/usage')({
  loader: loadUsage,
  head: () => ({ meta: [{ title: 'Usage · instabox' }] }),
  component: UsagePage,
})

type Usage = Schemas['Usage']
type Limit = NonNullable<Schemas['UsageLimits']['unlimited']>[number]

// The billing month starts on the 1st, UTC.
const monthOf = (iso: string) =>
  new Date(iso).toLocaleString('en', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })

// The machines over 8 columns, beside the month's cost and the limits over 4.
// Cost and Limits are a few rows each: they end where their rows end, and do
// not share the height of the table beside them.
const TILES = [
  { id: 'machines', title: 'Machines', size: 'fill', span: 8 },
  { id: 'cost', title: 'Cost', size: 'fit', column: 1, span: 4, rigid: true },
  { id: 'limits', title: 'Limits', size: 'fit', column: 1, span: 4, rigid: true },
] as const satisfies ReadonlyArray<TileSpec>

// Amounts under half a cent read as $0.00: they are left out.
const shows = (amount: number) => amount >= 0.005

function UsagePage() {
  const { org } = useDashboard()
  const usage = useQuery(usageQuery(org.id))
  const free = org.tier === 'free'
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState('none')

  const machines = useQuery(machinesQuery).data
  // The live machines, for the groupings: a usage row has no labels of its own.
  // Undefined until the list is there: a machine is not deleted because the list is late.
  const fleet = useMemo(
    () =>
      machines &&
      toFleet(
        machines.filter((m) => m.orgId === org.id && m.state !== 'deleted'),
        undefined,
        undefined,
        renderNow(),
      ),
    [machines, org.id],
  )
  const options = useMemo(() => groupOptions(fleet ?? []), [fleet])
  // A grouping by a label no machine has any more falls back to none.
  const groupBy = options.some((o) => o.value === group) ? group : 'none'
  const tiles = useTiles('usage', TILES)

  return (
    <Page>
      <PageHeader title="Usage" />
      <Toolbar>
        <FilterInput
          aria-label="Filter machines"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <GroupSelect options={options} value={groupBy} onChange={setGroup} />
        <ToolbarEnd>
          <TilesMenu tiles={tiles} />
        </ToolbarEnd>
      </Toolbar>
      <Tiles tiles={tiles}>
        <Tile id="machines">
          <MachinesPanel
            orgId={org.id}
            query={query}
            onClear={() => setQuery('')}
            fleet={fleet}
            groupBy={groupBy}
          />
        </Tile>
        <Tile
          id="cost"
          action={usage.data && !free && usage.data.cost && monthOf(usage.data.cost.periodStart)}
        >
          {usage.isPending ? (
            <SkeletonFields rows={4} />
          ) : usage.isError ? (
            <ErrorNote error={usage.error} onRetry={() => usage.refetch()} />
          ) : (
            <MonthFields usage={usage.data} free={free} />
          )}
        </Tile>
        <Tile id="limits">
          {usage.isPending ? (
            <SkeletonFields rows={3} />
          ) : usage.isError ? (
            <ErrorNote error={usage.error} onRetry={() => usage.refetch()} />
          ) : (
            <LimitFields usage={usage.data} />
          )}
        </Tile>
      </Tiles>
    </Page>
  )
}

function MonthFields({ usage, free }: { usage: Usage; free: boolean }) {
  if (free)
    return (
      <Fields>
        <Field label="Plan" numeric>
          Free
        </Field>
      </Fields>
    )
  const cost = usage.cost
  if (!cost) return <Empty title="No cost yet" />
  // What the cost holds beyond the named parts (a volume, for example), so that the rows add up to it.
  const other =
    cost.costUSD -
    (cost.runtimeUSD +
      cost.storageUSD +
      cost.egressUSD +
      (cost.gpuUSD ?? 0) +
      (cost.extraStartsUSD ?? 0))
  const parts: Array<[string, number]> = [
    ['Compute', cost.runtimeUSD],
    ['Disk', cost.storageUSD],
    ['Traffic', cost.egressUSD],
    ['GPU', cost.gpuUSD ?? 0],
    ['Extra starts', cost.extraStartsUSD ?? 0],
    ['Other', other],
  ]
  return (
    <Fields>
      {parts
        .filter(([, amount]) => shows(amount))
        .map(([label, amount]) => (
          <Field key={label} label={label} numeric>
            {usd(amount)}
          </Field>
        ))}
      <div className="flex min-h-(--row-h) items-center justify-between gap-6 px-(--pad) py-2 font-medium">
        <dt>This month</dt>
        <dd className="text-right whitespace-nowrap tabular-nums">{usd(cost.costUSD)}</dd>
      </div>
      <Field label="Included" numeric>
        {usd(cost.allowanceUSD)}
      </Field>
      {shows(cost.overageUSD) && (
        <Field label="Over the included amount" numeric>
          {usd(cost.overageUSD)}
        </Field>
      )}
    </Fields>
  )
}

function LimitFields({ usage }: { usage: Usage }) {
  const { limits } = usage
  const limited = (name: Limit, max: number) =>
    max > 0 && !(limits.unlimited ?? []).includes(name)
  const ofMax = (used: number, name: Limit, max: number) =>
    limited(name, max) ? `${used} of ${max}` : String(used)
  const disk = usage.allocatedDiskGiB ?? usage.cost?.allocatedDiskGiB ?? 0

  return (
    <Fields>
      <Field label="Machines" numeric>
        {ofMax(usage.machines, 'maxMachines', limits.maxMachines)}
      </Field>
      <Field label="Snapshots" numeric>
        {ofMax(usage.snapshots, 'maxSnapshots', limits.maxSnapshots)}
      </Field>
      <Field label="Disk" numeric>
        {ofMax(disk, 'maxStoredGiB', limits.maxStoredGiB)} GB
      </Field>
    </Fields>
  )
}

const USAGE_SORT = {
  name: (m: MachineUsage) => m.name ?? m.id,
  runtime: (m: MachineUsage) => m.runningSeconds,
  compute: (m: MachineUsage) => m.computeUSD,
  disk: (m: MachineUsage) => m.diskUSD,
  egress: (m: MachineUsage) => m.egressUSD,
  cost: costOf,
}

// The number columns, in their order: the sums of a group and of the foot row.
const SUMS: Array<[keyof typeof USAGE_SORT, (n: number) => string]> = [
  ['runtime', (s) => duration(s * 1000)],
  ['compute', usd],
  ['disk', usd],
  ['egress', usd],
  ['cost', usd],
]

// Where the table is narrow it shows the machine and its cost, then the run
// time, then what the cost is made of (a machine's page has the same parts).
const RUNTIME = 'hidden @[27rem]/tile:table-cell'
const PART = 'hidden @[40rem]/tile:table-cell'
const COL: Record<keyof typeof USAGE_SORT, string> = {
  name: '',
  runtime: RUNTIME,
  compute: PART,
  disk: PART,
  egress: PART,
  cost: '',
}

const DELETED = 'deleted'

interface UsageGroup {
  key: string
  label: string
  rows: Array<MachineUsage>
}

function MachinesPanel({
  orgId,
  query,
  onClear,
  fleet,
  groupBy,
}: {
  orgId: string
  query: string
  onClear: () => void
  /** Undefined: the machine list is not there yet. */
  fleet: Array<FleetMachine> | undefined
  groupBy: string
}) {
  const usage = useQuery(usageMachinesQuery(orgId))
  // "Deleted" starts folded; another grouping starts with only it folded.
  const [fold, setFold] = useState({ groupBy, keys: new Set([DELETED]) })
  const folded = fold.groupBy === groupBy ? fold.keys : new Set([DELETED])
  const toggle = (key: string) => {
    const keys = new Set(folded)
    if (keys.has(key)) keys.delete(key)
    else keys.add(key)
    setFold({ groupBy, keys })
  }

  const q = query.trim().toLowerCase()
  const filtered = usage.data?.machines.filter((m) =>
    (m.name ?? m.id).toLowerCase().includes(q),
  )
  const { sorted, ...sortProps } = useSort(filtered, USAGE_SORT, {
    key: 'cost',
    dir: 'desc',
  })

  const groups = useMemo((): Array<UsageGroup> => {
    if (!sorted) return []
    const byId = new Map(fleet?.map((f) => [f.machine.id, f]))
    // A machine that the list no longer has was deleted a moment ago.
    const gone = (m: MachineUsage) => !!m.deletedAt || (!!fleet && !byId.has(m.id))
    const live = sorted.filter((m) => !gone(m))
    const deleted = sorted.filter(gone)
    const usageById = new Map(sorted.map((m) => [m.id, m]))
    const liveGroups: Array<UsageGroup> =
      groupBy === 'none'
        ? [{ key: 'all', label: '', rows: live }]
        : groupFleet(
            live.map((m) => byId.get(m.id)!),
            groupBy,
          ).map((g) => ({
            key: g.key,
            label: g.label,
            rows: g.machines.map((f) => usageById.get(f.machine.id)!),
          }))
    return deleted.length > 0
      ? [...liveGroups, { key: DELETED, label: 'Deleted', rows: deleted }]
      : liveGroups
  }, [sorted, fleet, groupBy])

  if (usage.isPending)
    return <Loading />
  if (usage.isError)
    return <ErrorNote error={usage.error} onRetry={() => usage.refetch()} />

  const { machines, total } = usage.data
  if (machines.length === 0)
    return <Empty title="No machines">No machine has run this month.</Empty>
  if (!sorted || sorted.length === 0)
    return (
      <Empty title="No machine matches">
        <Button variant="outline" className="mt-3" onClick={onClear}>
          Clear filters
        </Button>
      </Empty>
    )

  const sum = (rows: Array<MachineUsage>, key: keyof typeof USAGE_SORT) =>
    rows.reduce((s, m) => s + Number(USAGE_SORT[key](m)), 0)
  // The answer holds the 100 machines with the most compute; the foot says when there are more.
  const count =
    sorted.length < machines.length
      ? `${sorted.length} of ${machines.length} machines`
      : total > machines.length
        ? `The ${machines.length} most used of ${total} machines`
        : `${machines.length} machines`

  return (
    <Table className={TABLE.fixed}>
      <TableHeader>
        <TableRow className={TABLE.headRow}>
          <SortHead label="Machine" column="name" style={share(70)} {...sortProps} />
          <SortHead
            label="Run time"
            column="runtime"
            numeric
            className={RUNTIME}
            style={share(40)}
            {...sortProps}
          />
          <SortHead
            label="Compute"
            column="compute"
            numeric
            className={PART}
            style={share(40)}
            {...sortProps}
          />
          <SortHead
            label="Disk"
            column="disk"
            numeric
            className={PART}
            style={share(40)}
            {...sortProps}
          />
          <SortHead
            label="Traffic"
            column="egress"
            numeric
            className={PART}
            style={share(40)}
            {...sortProps}
          />
          <SortHead label="Cost" column="cost" numeric style={share(40)} {...sortProps} />
        </TableRow>
      </TableHeader>
      <TableBody>
        {groups.map((g) => {
          const open = !folded.has(g.key)
          // Without a grouping the live machines need no group row.
          const headed = g.key !== 'all'
          return (
            <Fragment key={g.key}>
              {headed && (
                <TableRow className={TABLE.groupRow}>
                  <TableCell className={TABLE.groupCell}>
                    <GroupToggle
                      open={open}
                      onToggle={() => toggle(g.key)}
                      label={g.label}
                      count={g.rows.length}
                    />
                  </TableCell>
                  {SUMS.map(([key, format]) => (
                    <TableCell
                      key={key}
                      className={cn(
                        TABLE.groupCell,
                        TABLE.num,
                        'text-muted-foreground',
                        COL[key],
                      )}
                    >
                      {format(sum(g.rows, key))}
                    </TableCell>
                  ))}
                </TableRow>
              )}
              {open && g.rows.map((m) => <MachineRow key={m.id} usage={m} />)}
            </Fragment>
          )
        })}
      </TableBody>
      <TableFooter>
        <TableRow className={TABLE.headRow}>
          <TableCell className={cn(TABLE.foot, TABLE.clip)}>{count}</TableCell>
          {SUMS.map(([key, format]) => (
            <TableCell
              key={key}
              className={cn(TABLE.foot, TABLE.num, COL[key])}
            >
              {format(sum(sorted, key))}
            </TableCell>
          ))}
        </TableRow>
      </TableFooter>
    </Table>
  )
}

function MachineRow({ usage: m }: { usage: MachineUsage }) {
  const name = m.name ?? <span className="font-mono">{m.id}</span>
  return (
    <TableRow className={TABLE.row}>
      <TableCell className={cn(TABLE.cell, TABLE.clip)}>
        {m.deletedAt ? (
          <span title={m.name ?? m.id} className="font-medium text-muted-foreground">
            {name}
          </span>
        ) : (
          <Link
            to="/machines/$id"
            params={{ id: m.id }}
            title={m.name ?? m.id}
            className="rounded-sm font-medium hover:underline"
          >
            {name}
          </Link>
        )}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.num, RUNTIME, 'text-muted-foreground')}>
        {duration(m.runningSeconds * 1000)}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.num, PART)}>
        {usd(m.computeUSD)}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.num, PART)}>{usd(m.diskUSD)}</TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.num, PART)}>
        {usd(m.egressUSD)}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.num, 'font-medium')}>
        {usd(costOf(m))}
      </TableCell>
    </TableRow>
  )
}
