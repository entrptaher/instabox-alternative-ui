// The view model of the machine table: every machine of the workspace with its
// state, problems, cost and ports, and the pure steps that filter, sort and
// group them. The table and the list beside an open machine read the same view.
import { LIFECYCLE_LABELS, healthOf } from './health'
import { costOf } from '#/instabox/queries'
import type { Health, Lifecycle } from './health'
import type { Machine, Schemas } from '#/instabox/client'
import type { MachineUsage } from '#/instabox/queries'

export type PublicPort = Schemas['PublicPort']

export interface FleetMachine {
  machine: Machine
  health: Health
  /** This month's use; absent while it loads or when the API lists none. */
  usage?: MachineUsage
  /** This month's list price in USD, from `usage`. */
  cost?: number
  ports: Array<PublicPort>
}

export function toFleet(
  machines: Array<Machine>,
  usageById: ReadonlyMap<string, MachineUsage> | undefined,
  ports: Array<PublicPort> | undefined,
  now: number,
): Array<FleetMachine> {
  const portsById = new Map<string, Array<PublicPort>>()
  for (const p of ports ?? []) {
    const list = portsById.get(p.machineId)
    if (list) list.push(p)
    else portsById.set(p.machineId, [p])
  }
  return machines.map((machine) => {
    const usage = usageById?.get(machine.id)
    return {
      machine,
      health: healthOf(machine, now),
      usage,
      cost: usage && costOf(usage),
      ports: portsById.get(machine.id) ?? [],
    }
  })
}

/** What the state filter offers. `problems` is every machine with a problem. */
export const STATE_FILTERS = ['running', 'paused', 'stopped', 'problems'] as const
export type StateFilter = (typeof STATE_FILTERS)[number]

export const hasProblem = (item: FleetMachine) => item.health.severity > 0

export const matchesFilter = (item: FleetMachine, filter: StateFilter) =>
  filter === 'problems' ? hasProblem(item) : item.health.lifecycle === filter

export type FleetCounts = Record<StateFilter | 'all', number>

export function countFleet(items: Array<FleetMachine>): FleetCounts {
  const counts: FleetCounts = {
    all: items.length,
    running: 0,
    paused: 0,
    stopped: 0,
    problems: 0,
  }
  for (const item of items)
    for (const filter of STATE_FILTERS)
      if (matchesFilter(item, filter)) counts[filter]++
  return counts
}

/** Every word of the query is in the name, ID, template, user, state, a label key or value, or a problem. */
export function matchesQuery(item: FleetMachine, query: string) {
  const { machine: m, health } = item
  const text = [
    m.name,
    m.id,
    m.template.id,
    m.guestUser,
    LIFECYCLE_LABELS[health.lifecycle],
    ...Object.entries(m.metadata).flat(),
    ...health.findings.map((f) => f.label),
  ]
    .join('\n')
    .toLowerCase()
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => text.includes(word))
}

export const SORT_KEYS = ['name', 'state', 'problem', 'disk', 'cost', 'updated'] as const
export type SortKey = (typeof SORT_KEYS)[number]
export type SortDir = 'asc' | 'desc'

/** The direction a column sorts in first. */
export const DEFAULT_DIR: Record<SortKey, SortDir> = {
  name: 'asc',
  state: 'asc',
  problem: 'desc',
  disk: 'desc',
  cost: 'desc',
  updated: 'desc',
}

// Active machines before resting ones.
const LIFECYCLE_RANK: Record<Lifecycle, number> = {
  error: 0,
  changing: 1,
  running: 2,
  paused: 3,
  stopped: 4,
}

const byName = (a: FleetMachine, b: FleetMachine) =>
  a.machine.name.localeCompare(b.machine.name)

const byUpdated = (a: FleetMachine, b: FleetMachine) =>
  a.machine.updatedAt.localeCompare(b.machine.updatedAt)

const byState = (a: FleetMachine, b: FleetMachine) =>
  LIFECYCLE_RANK[a.health.lifecycle] - LIFECYCLE_RANK[b.health.lifecycle]

// Each compares ascending; `sortFleet` turns it for `desc`.
const COMPARE: Record<SortKey, (a: FleetMachine, b: FleetMachine) => number> = {
  name: byName,
  state: (a, b) => byState(a, b) || byName(a, b),
  // `desc` puts first the most severe, then the active, then the recently updated.
  problem: (a, b) =>
    a.health.severity - b.health.severity || byState(b, a) || byUpdated(a, b),
  disk: (a, b) =>
    a.machine.storage.sizeGiB - b.machine.storage.sizeGiB || byName(b, a),
  // A machine with no known cost sorts as zero.
  cost: (a, b) => (a.cost ?? 0) - (b.cost ?? 0) || byUpdated(a, b),
  updated: byUpdated,
}

export function sortFleet(
  items: Array<FleetMachine>,
  key: SortKey,
  dir: SortDir,
): Array<FleetMachine> {
  const compare = COMPARE[key]
  return [...items].sort(dir === 'asc' ? compare : (a, b) => compare(b, a))
}

/** `none`, `state`, `template`, or `label:<label key>`. */
export type GroupBy = string

export interface GroupOption {
  value: GroupBy
  /** For the menu: "None", "State", "Template" or the label key. */
  label: string
  /** For the button: "Group: app". */
  short: string
}

/** The groupings worth offering: a label key qualifies when two machines share one of its values. */
export function groupOptions(items: Array<FleetMachine>): Array<GroupOption> {
  const seen = new Map<string, Map<string, number>>()
  for (const { machine } of items)
    for (const [key, value] of Object.entries(machine.metadata)) {
      const values = seen.get(key) ?? new Map<string, number>()
      values.set(value, (values.get(value) ?? 0) + 1)
      seen.set(key, values)
    }
  const keys = [...seen]
    .filter(([, values]) => [...values.values()].some((n) => n > 1))
    .map(([key]) => key)
    .sort()
  return [
    { value: 'none', label: 'None', short: 'None' },
    { value: 'state', label: 'State', short: 'State' },
    { value: 'template', label: 'Template', short: 'Template' },
    ...keys.map((key) => ({ value: `label:${key}`, label: key, short: key })),
  ]
}

export interface FleetGroup {
  key: string
  label: string
  machines: Array<FleetMachine>
}

function groupOf(item: FleetMachine, groupBy: GroupBy): [string, string] {
  if (groupBy === 'state')
    return [item.health.lifecycle, LIFECYCLE_LABELS[item.health.lifecycle]]
  if (groupBy === 'template')
    return [item.machine.template.id, item.machine.template.id]
  const key = groupBy.slice('label:'.length)
  const value = item.machine.metadata[key]
  return value === undefined ? ['', `No ${key}`] : [value, value]
}

/** The items in groups, each group in the order the items came in. */
export function groupFleet(
  items: Array<FleetMachine>,
  groupBy: GroupBy,
): Array<FleetGroup> {
  if (groupBy === 'none' || !groupBy)
    return [{ key: 'all', label: '', machines: items }]
  const groups = new Map<string, FleetGroup>()
  for (const item of items) {
    const [key, label] = groupOf(item, groupBy)
    const group = groups.get(key)
    if (group) group.machines.push(item)
    else groups.set(key, { key, label, machines: [item] })
  }
  const rank = (g: FleetGroup) =>
    groupBy === 'state' ? LIFECYCLE_RANK[g.key as Lifecycle] : 0
  // The group of machines without the label is last.
  return [...groups.values()].sort(
    (a, b) =>
      Number(a.key === '') - Number(b.key === '') ||
      rank(a) - rank(b) ||
      a.label.localeCompare(b.label),
  )
}

/** The table's view: filter text, state filter, sort and grouping. Absent: the default. */
export interface MachinesView {
  q?: string
  state?: StateFilter
  sort?: SortKey
  dir?: SortDir
  group?: GroupBy
}

/** The fleet as a view shows it: filtered, sorted and grouped. */
export function applyView(fleet: Array<FleetMachine>, view: MachinesView) {
  const q = view.q?.trim() ?? ''
  const state = view.state
  const sort: SortKey = view.sort ?? 'state'
  const dir: SortDir = view.dir ?? DEFAULT_DIR[sort]
  // A grouping by a label no machine shares any more falls back to none.
  const group: GroupBy =
    view.group && groupOptions(fleet).some((o) => o.value === view.group)
      ? view.group
      : 'none'
  const filtered = fleet.filter(
    (item) =>
      (!state || matchesFilter(item, state)) && (!q || matchesQuery(item, q)),
  )
  const rows = sortFleet(filtered, sort, dir)
  return { rows, groups: groupFleet(rows, group), group, sort, dir }
}
