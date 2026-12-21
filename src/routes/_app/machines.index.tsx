import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { loadMachines } from '#/instabox/loaders'
import { renderNow } from '#/lib/now'
import {
  ArrowDown,
  ArrowUp,
  Ellipsis,
  Pause,
  Play,
  Plus,
  Square,
} from 'lucide-react'
import {
  Fragment,
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { toast } from 'sonner'
import {
  Empty,
  ErrorNote,
  Figure,
  FilterInput,
  GroupToggle,
  Loading,
  Page,
  PageHeader,
  Panel,
  ProblemText,
  StateDot,
  TABLE,
  Time,
  Toolbar,
  ToolbarEnd,
} from '#/components/kit'
import {
  CreateMachineDialog,
  DeleteMachinesDialog,
} from '#/components/machine-dialogs'
import { Button } from '#/components/ui/button'
import { Checkbox } from '#/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#/components/ui/tooltip'
import { errorMessage } from '#/instabox/client'
import {
  actionsFor,
  machineCostsQuery,
  machinesQuery,
  orgQuery,
  useMachinesAction,
} from '#/instabox/queries'
import { useDashboard } from '#/lib/dashboard'
import {
  DEFAULT_DIR,
  SORT_KEYS,
  STATE_FILTERS,
  applyView,
  countFleet,
  groupOptions,
  matchesQuery,
  toFleet,
} from '#/lib/fleet'
import { memLabel, usd } from '#/lib/format'
import { saveMachinesView } from '#/lib/machines-view'
import { cn } from '#/lib/utils'
import type { ReactNode } from 'react'
import type { Machine } from '#/instabox/client'
import type { MachineAction } from '#/instabox/queries'
import type {
  FleetMachine,
  GroupBy,
  SortDir,
  SortKey,
  StateFilter,
} from '#/lib/fleet'

export interface MachinesSearch {
  q?: string
  state?: StateFilter
  sort?: SortKey
  dir?: SortDir
  /** `state`, `template` or `label:<key>`; absent: no groups. */
  group?: GroupBy
  new?: '1'
  template?: string
  snapshot?: string
}

const text = (v: unknown) => (typeof v === 'string' && v ? v : undefined)
const oneOf = <T extends string>(list: ReadonlyArray<T>, v: unknown) =>
  list.includes(v as T) ? (v as T) : undefined

const groupParam = (v: unknown) =>
  v === 'state' || v === 'template' || (typeof v === 'string' && /^label:./.test(v))
    ? v
    : undefined

function validateSearch(search: Record<string, unknown>): MachinesSearch {
  return {
    q: text(search.q),
    state: oneOf(STATE_FILTERS, search.state),
    sort: oneOf(SORT_KEYS, search.sort),
    dir: oneOf(['asc', 'desc'] as const, search.dir),
    group: groupParam(search.group),
    new: search.new === '1' || search.new === 1 ? '1' : undefined,
    template: text(search.template),
    snapshot: text(search.snapshot),
  }
}

export const Route = createFileRoute('/_app/machines/')({
  loader: loadMachines,
  validateSearch,
  head: () => ({ meta: [{ title: 'Machines · instabox' }] }),
  component: MachinesPage,
})

const ACTION_LABEL: Record<MachineAction, string> = {
  start: 'Start',
  resume: 'Resume',
  suspend: 'Pause',
  stop: 'Stop',
}

const ACTION_VERB: Record<MachineAction, string> = {
  start: 'Starting',
  resume: 'Resuming',
  suspend: 'Pausing',
  stop: 'Stopping',
}

const ACTION_ICON: Record<MachineAction, typeof Play> = {
  start: Play,
  resume: Play,
  suspend: Pause,
  stop: Square,
}

// The order of the buttons in the selection bar.
const BULK_ACTIONS: Array<MachineAction> = ['resume', 'start', 'suspend', 'stop']

const FILTERS: Array<{ value: StateFilter | 'all'; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'running', label: 'Running' },
  { value: 'paused', label: 'Paused' },
  { value: 'stopped', label: 'Stopped' },
  { value: 'problems', label: 'Problems' },
]

const REFRESH_TOAST = 'machines-refresh'

const EMPTY_SET: ReadonlySet<string> = new Set()

function MachinesPage() {
  const { org } = useDashboard()
  const search = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const setSearch = useCallback(
    (patch: Partial<MachinesSearch>) =>
      navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true }),
    [navigate],
  )

  const machines = useQuery(machinesQuery)
  const orgDetail = useQuery(orgQuery(org.id))
  const costs = useQuery(machineCostsQuery(org.id))

  const own = useMemo(
    () =>
      (machines.data ?? []).filter(
        (m) => m.orgId === org.id && m.state !== 'deleted',
      ),
    [machines.data, org.id],
  )
  const fleet = useMemo(
    () => toFleet(own, costs.data?.byId, undefined, renderNow()),
    [own, costs.data],
  )

  // A failed background refresh keeps the last list on screen and says so once.
  useEffect(() => {
    if (machines.status === 'error' && machines.data)
      toast.error('Machines did not refresh', {
        id: REFRESH_TOAST,
        description: errorMessage(machines.error),
      })
    else if (machines.status === 'success') toast.dismiss(REFRESH_TOAST)
  }, [machines.status, machines.data, machines.error, machines.errorUpdatedAt])

  // The filter field answers at once; the URL follows it. A change of the URL
  // from elsewhere (back, a link) sets the field.
  const [query, setQuery] = useState(search.q ?? '')
  const written = useRef(search.q ?? '')
  useEffect(() => {
    if ((search.q ?? '') === written.current) return
    written.current = search.q ?? ''
    setQuery(written.current)
  }, [search.q])
  const changeQuery = (value: string) => {
    setQuery(value)
    written.current = value
    setSearch({ q: value || undefined })
  }
  // The table follows the typing a moment later, so the field never waits for it.
  const tableQuery = useDeferredValue(query)

  const { rows, groups, group, sort, dir } = useMemo(
    () =>
      applyView(fleet, {
        q: tableQuery,
        state: search.state,
        sort: search.sort,
        dir: search.dir,
        group: search.group,
      }),
    [fleet, tableQuery, search.state, search.sort, search.dir, search.group],
  )
  const counts = useMemo(
    () =>
      countFleet(
        tableQuery.trim()
          ? fleet.filter((f) => matchesQuery(f, tableQuery))
          : fleet,
      ),
    [fleet, tableQuery],
  )
  const options = useMemo(() => groupOptions(fleet), [fleet])
  const grouped = group !== 'none'

  // The list beside an open machine shows this same view.
  useEffect(() => {
    saveMachinesView({
      q: search.q,
      state: search.state,
      sort: search.sort,
      dir: search.dir,
      group: search.group,
    })
  }, [search.q, search.state, search.sort, search.dir, search.group])

  // Folded groups belong to one grouping; another grouping starts unfolded.
  const [fold, setFold] = useState<{ group: GroupBy; keys: ReadonlySet<string> }>(
    { group: 'none', keys: EMPTY_SET },
  )
  const folded = fold.group === group ? fold.keys : EMPTY_SET
  const toggleFold = (key: string) => {
    const keys = new Set(folded)
    if (keys.has(key)) keys.delete(key)
    else keys.add(key)
    setFold({ group, keys })
  }

  // The rows on screen: a folded group's rows are out of view.
  const visible = useMemo(
    () =>
      grouped
        ? groups.flatMap((g) => (folded.has(g.key) ? [] : g.machines))
        : rows,
    [grouped, groups, folded, rows],
  )

  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(EMPTY_SET)
  // Only rows in view count as selected, so an action never reaches a hidden machine.
  const selected = useMemo(
    () => visible.filter((f) => selectedIds.has(f.machine.id)).map((f) => f.machine),
    [visible, selectedIds],
  )
  const allSelected = visible.length > 0 && selected.length === visible.length

  const setMany = useCallback((ids: Array<string>, on: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      for (const id of ids) {
        if (on) next.add(id)
        else next.delete(id)
      }
      return next
    })
  }, [])
  const selectOne = useCallback(
    (id: string, on: boolean) => setMany([id], on),
    [setMany],
  )
  const toggleAll = () =>
    setMany(
      visible.map((f) => f.machine.id),
      !allSelected,
    )

  const [pending, setPending] = useState<ReadonlySet<string>>(EMPTY_SET)
  const [toDelete, setToDelete] = useState<Array<Machine> | null>(null)

  const { mutateAsync } = useMachinesAction()
  const run = useCallback(
    async (list: Array<Machine>, action: MachineAction) => {
      if (list.length === 0) return
      const verb = ACTION_LABEL[action].toLowerCase()
      const listIds = list.map((m) => m.id)
      setPending((prev) => new Set([...prev, ...listIds]))
      try {
        const { failed } = await mutateAsync({ machines: list, action })
        const failedIds = new Set(failed.map((f) => f.machine.id))
        const accepted = list.filter((m) => !failedIds.has(m.id))
        if (accepted.length === 1)
          toast(`${ACTION_VERB[action]} ${accepted[0].name}`)
        else if (accepted.length > 1)
          toast(`${ACTION_VERB[action]} ${accepted.length} machines`)
        for (const f of failed)
          toast.error(`Could not ${verb} ${f.machine.name}`, {
            description: errorMessage(f.error),
          })
      } catch (error) {
        const what = list.length === 1 ? list[0].name : `${list.length} machines`
        toast.error(`Could not ${verb} ${what}`, {
          description: errorMessage(error),
        })
      } finally {
        setPending((prev) => {
          const next = new Set(prev)
          for (const id of listIds) next.delete(id)
          return next
        })
      }
    },
    [mutateAsync],
  )
  const runOne = useCallback(
    (machine: Machine, action: MachineAction) => run([machine], action),
    [run],
  )
  const deleteOne = useCallback((machine: Machine) => setToDelete([machine]), [])

  const filterRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return
      const el = document.activeElement
      if (
        el instanceof HTMLInputElement ||
        el instanceof HTMLTextAreaElement ||
        el instanceof HTMLSelectElement ||
        (el instanceof HTMLElement && el.isContentEditable)
      )
        return
      if (!filterRef.current) return
      e.preventDefault()
      filterRef.current.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const toggleSort = (key: SortKey) => {
    if (key === sort) setSearch({ sort: key, dir: dir === 'asc' ? 'desc' : 'asc' })
    else setSearch({ sort: key, dir: DEFAULT_DIR[key] })
  }

  const clearFilters = () => {
    changeQuery('')
    setSearch({ q: undefined, state: undefined })
  }

  const openCreate = () => setSearch({ new: '1' })

  const monthCost =
    org.tier !== 'free' ? orgDetail.data?.usage?.costUSD : undefined

  const sortProps = { sort, dir, onSort: toggleSort }

  let content: ReactNode
  if (machines.isPending) content = <Loading />
  else if (machines.isError && !machines.data)
    content = (
      <ErrorNote error={machines.error} onRetry={() => machines.refetch()} />
    )
  else if (own.length === 0)
    content = (
      <Empty title="No machines">
        <p>
          Create one here, or run{' '}
          <code className="font-mono text-foreground">instabox create</code> in
          a terminal.
        </p>
        <Button variant="outline" className="mt-4" onClick={openCreate}>
          New machine
        </Button>
      </Empty>
    )
  else if (rows.length === 0)
    content = (
      <Empty title="No machine matches">
        <Button variant="outline" className="mt-3" onClick={clearFilters}>
          Clear filters
        </Button>
      </Empty>
    )
  else
    content = (
      <Table className={TABLE.table}>
        <TableHeader>
          <TableRow className={TABLE.headRow}>
            <TableHead className={cn(TABLE.head, 'w-4')}>
              <div className="flex items-center">
                <Checkbox
                  aria-label="Select all"
                  checked={
                    allSelected ? true : selected.length > 0 ? 'indeterminate' : false
                  }
                  onCheckedChange={toggleAll}
                />
              </div>
            </TableHead>
            <SortHead label="Name" column="name" className={TABLE.main} {...sortProps} />
            <SortHead
              label="State"
              column="state"
              className="hidden md:table-cell"
              {...sortProps}
            />
            <SortHead
              label="Problem"
              column="problem"
              className="hidden lg:table-cell"
              {...sortProps}
            />
            <TableHead className={cn(TABLE.head, 'hidden min-[1200px]:table-cell')}>
              Template
            </TableHead>
            <TableHead className={cn(TABLE.head, TABLE.num, 'hidden lg:table-cell')}>
              vCPU
            </TableHead>
            <TableHead className={cn(TABLE.head, TABLE.num, 'hidden lg:table-cell')}>
              Memory
            </TableHead>
            <SortHead
              label="Disk"
              column="disk"
              numeric
              className="hidden md:table-cell"
              {...sortProps}
            />
            <SortHead
              label="Cost"
              column="cost"
              numeric
              title="This month, at list prices"
              {...sortProps}
            />
            <SortHead
              label="Updated"
              column="updated"
              className="hidden min-[1200px]:table-cell"
              {...sortProps}
            />
            <TableHead className={TABLE.head}>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {grouped
            ? groups.map((g) => {
                const open = !folded.has(g.key)
                const ids = open ? g.machines.map((f) => f.machine.id) : []
                const on = ids.filter((id) => selectedIds.has(id)).length
                const cost = g.machines.reduce((sum, f) => sum + (f.cost ?? 0), 0)
                return (
                  <Fragment key={g.key}>
                    <TableRow className={TABLE.groupRow}>
                      <TableCell className={TABLE.groupCell}>
                        <div className="flex items-center">
                          <Checkbox
                            aria-label={`Select ${g.label}`}
                            disabled={!open}
                            checked={
                              on > 0 && on === ids.length
                                ? true
                                : on > 0
                                  ? 'indeterminate'
                                  : false
                            }
                            onCheckedChange={() => setMany(ids, on < ids.length)}
                          />
                        </div>
                      </TableCell>
                      {/* The label is in the Name column, and the columns that hide
                          at some widths get their own empty cells, so the sum stays
                          in the Cost column at every width. */}
                      <TableCell className={cn(TABLE.groupCell, 'max-w-0')}>
                        <GroupToggle
                          open={open}
                          onToggle={() => toggleFold(g.key)}
                          label={g.label}
                          count={g.machines.length}
                        />
                      </TableCell>
                      <TableCell className={cn(TABLE.groupCell, 'hidden md:table-cell')} />
                      <TableCell className={cn(TABLE.groupCell, 'hidden lg:table-cell')} />
                      <TableCell className={cn(TABLE.groupCell, 'hidden min-[1200px]:table-cell')} />
                      <TableCell className={cn(TABLE.groupCell, 'hidden lg:table-cell')} />
                      <TableCell className={cn(TABLE.groupCell, 'hidden lg:table-cell')} />
                      <TableCell className={cn(TABLE.groupCell, 'hidden md:table-cell')} />
                      <TableCell
                        className={cn(TABLE.groupCell, TABLE.num, 'text-muted-foreground')}
                      >
                        {cost > 0 && usd(cost)}
                      </TableCell>
                      <TableCell className={cn(TABLE.groupCell, 'hidden min-[1200px]:table-cell')} />
                      <TableCell className={TABLE.groupCell} />
                    </TableRow>
                    {open &&
                      g.machines.map((item) => (
                        <MachineRow
                          key={item.machine.id}
                          item={item}
                          selected={selectedIds.has(item.machine.id)}
                          pending={pending.has(item.machine.id)}
                          onSelect={selectOne}
                          onAction={runOne}
                          onDelete={deleteOne}
                        />
                      ))}
                  </Fragment>
                )
              })
            : rows.map((item) => (
                <MachineRow
                  key={item.machine.id}
                  item={item}
                  selected={selectedIds.has(item.machine.id)}
                  pending={pending.has(item.machine.id)}
                  onSelect={selectOne}
                  onAction={runOne}
                  onDelete={deleteOne}
                />
              ))}
        </TableBody>
      </Table>
    )

  const groupShort = options.find((o) => o.value === group)?.short

  return (
    <Page>
      {/* As wide as the table needs: wider, the eye crosses an empty gap after
          each name. The figure and the toolbar's action sit at its right edge. */}
      <div className="max-w-[72rem]">
        <PageHeader title="Machines">
          {monthCost !== undefined && (
            <Link
              to="/usage"
              className="rounded-md hover:opacity-80"
            >
              <Figure value={usd(monthCost)} label="this month" />
            </Link>
          )}
        </PageHeader>

        <Toolbar>
          {selected.length > 0 ? (
            <>
              <span className="pr-2 tabular-nums">{selected.length} selected</span>
              {BULK_ACTIONS.map((action) => {
                const targets = selected.filter(
                  (m) => !pending.has(m.id) && actionsFor(m).includes(action),
                )
                if (targets.length === 0) return null
                return (
                  <Button
                    key={action}
                    variant="outline"
                    onClick={() => run(targets, action)}
                  >
                    {ACTION_LABEL[action]}
                  </Button>
                )
              })}
              <Button
                variant="outline"
                className="text-destructive-text hover:text-destructive-text"
                onClick={() => setToDelete(selected)}
              >
                Delete
              </Button>
              <ToolbarEnd>
                <Button variant="ghost" onClick={() => setSelectedIds(EMPTY_SET)}>
                  Clear selection
                </Button>
              </ToolbarEnd>
            </>
          ) : (
            <>
              <FilterInput
                ref={filterRef}
                aria-label="Filter machines"
                value={query}
                onChange={(e) => changeQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Escape') return
                  if (query) changeQuery('')
                  else e.currentTarget.blur()
                }}
              />
              <ToggleGroup
                type="single"
                variant="outline"
                aria-label="State"
                className="w-full sm:w-auto [&>*]:flex-auto max-sm:[&>*]:px-2 sm:[&>*]:flex-none"
                value={search.state ?? 'all'}
                onValueChange={(v) => {
                  // A click on the active item would clear it; keep one chosen.
                  if (!v) return
                  setSearch({ state: v === 'all' ? undefined : (v as StateFilter) })
                }}
              >
                {FILTERS.map((f) => (
                  <ToggleGroupItem key={f.value} value={f.value}>
                    {f.label}
                    {/* On a phone the five states fill the width without their counts. */}
                    <span className="hidden text-xs font-normal text-subtle-foreground tabular-nums sm:inline">
                      {counts[f.value]}
                    </span>
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <Select
                value={group}
                onValueChange={(v) =>
                  setSearch({ group: v === 'none' ? undefined : v })
                }
              >
                <SelectTrigger aria-label="Group" className="w-full sm:w-auto">
                  <SelectValue>
                    {grouped && groupShort ? `Group: ${groupShort}` : 'Group'}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent align="start">
                  {options.map((o, i) => (
                    <Fragment key={o.value}>
                      {/* The label keys after the three fixed groupings. */}
                      {i === 3 && <SelectSeparator />}
                      <SelectItem value={o.value}>{o.label}</SelectItem>
                    </Fragment>
                  ))}
                </SelectContent>
              </Select>
              <ToolbarEnd>
                <Button onClick={openCreate}>
                  <Plus aria-hidden />
                  New machine
                </Button>
              </ToolbarEnd>
            </>
          )}
        </Toolbar>

        <Panel>{content}</Panel>
      </div>

      <CreateMachineDialog
        org={org}
        open={search.new === '1'}
        onOpenChange={(open) =>
          open
            ? openCreate()
            : setSearch({ new: undefined, template: undefined, snapshot: undefined })
        }
        initial={{ templateId: search.template, snapshotId: search.snapshot }}
      />
      <DeleteMachinesDialog
        machines={toDelete}
        onClose={() => setToDelete(null)}
        onDeleted={(deleted) =>
          setMany(
            deleted.map((m) => m.id),
            false,
          )
        }
      />
    </Page>
  )
}

function SortHead({
  label,
  column,
  sort,
  dir,
  onSort,
  numeric = false,
  title,
  className,
}: {
  label: string
  column: SortKey
  sort: SortKey
  dir: SortDir
  onSort: (column: SortKey) => void
  /** A right-aligned number column: the arrow goes before the label. */
  numeric?: boolean
  title?: string
  className?: string
}) {
  const active = column === sort
  const Arrow = dir === 'asc' ? ArrowUp : ArrowDown
  const arrow = active && <Arrow aria-hidden className="size-3.5" />
  return (
    <TableHead
      className={cn(TABLE.head, numeric && TABLE.num, className)}
      aria-sort={active ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}
    >
      <button
        type="button"
        title={title}
        onClick={() => onSort(column)}
        className={cn(
          '-mx-1 inline-flex h-7 items-center gap-1 rounded-md px-1 hover:text-foreground',
          active && 'text-foreground',
        )}
      >
        {numeric && arrow}
        {label}
        {!numeric && arrow}
      </button>
    </TableHead>
  )
}

// A click on these does its own job, not open the machine.
const CONTROLS = 'a, button, input, label, [role="checkbox"], [data-no-open]'

const MachineRow = memo(function MachineRow({
  item,
  selected,
  pending,
  onSelect,
  onAction,
  onDelete,
}: {
  item: FleetMachine
  selected: boolean
  pending: boolean
  onSelect: (id: string, on: boolean) => void
  onAction: (machine: Machine, action: MachineAction) => void
  onDelete: (machine: Machine) => void
}) {
  const navigate = useNavigate()
  const { machine, health, cost } = item
  const [first, ...rest] = pending ? [] : actionsFor(machine)
  const FirstIcon = first ? ACTION_ICON[first] : null

  const copy = (value: string, what: string) =>
    navigator.clipboard.writeText(value).then(
      () => toast(`Copied the ${what}`),
      (error: unknown) =>
        toast.error(`Could not copy the ${what}`, {
          description: errorMessage(error),
        }),
    )

  return (
    <TableRow
      data-state={selected ? 'selected' : undefined}
      className={cn(TABLE.row, 'cursor-pointer')}
      onClick={(e) => {
        const target = e.target as HTMLElement
        // Clicks in a menu or tooltip of the row come through React portals.
        if (!e.currentTarget.contains(target)) return
        if (target.closest(CONTROLS)) return
        if (window.getSelection()?.toString()) return
        navigate({ to: '/machines/$id', params: { id: machine.id } })
      }}
    >
      <TableCell className={TABLE.cell} data-no-open>
        <div className="flex items-center">
          <Checkbox
            aria-label={`Select ${machine.name}`}
            checked={selected}
            onCheckedChange={(v) => onSelect(machine.id, v === true)}
          />
        </div>
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.main)}>
        <div className="flex min-w-0 items-center gap-2">
          {/* Below md the State column gives its width to the name: the dot comes first. */}
          <StateDot
            machine={machine}
            pending={pending}
            label={false}
            className="flex-none md:hidden"
          />
          <Link
            to="/machines/$id"
            params={{ id: machine.id }}
            title={machine.name}
            className="min-w-0 truncate rounded-sm font-medium hover:underline"
          >
            {machine.name}
          </Link>
        </div>
      </TableCell>
      <TableCell className={cn(TABLE.cell, 'hidden md:table-cell')}>
        <StateDot machine={machine} pending={pending} />
      </TableCell>
      <TableCell className={cn(TABLE.cell, 'hidden lg:table-cell')}>
        <div className="max-w-56">
          <ProblemText findings={health.findings} />
        </div>
      </TableCell>
      <TableCell
        className={cn(TABLE.cell, 'hidden text-muted-foreground min-[1200px]:table-cell')}
      >
        {machine.template.id}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.num, 'hidden lg:table-cell')}>
        {machine.spec.vcpus}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.num, 'hidden lg:table-cell')}>
        {memLabel(machine.spec.memMiB)}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.num, 'hidden md:table-cell')}>
        {machine.storage.sizeGiB} GB
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.num)}>
        {machine.free ? (
          <span className="text-muted-foreground">Free</span>
        ) : (
          cost !== undefined && usd(cost)
        )}
      </TableCell>
      <TableCell
        className={cn(TABLE.cell, 'hidden text-muted-foreground min-[1200px]:table-cell')}
      >
        <Time iso={machine.updatedAt} />
      </TableCell>
      <TableCell className={TABLE.cell} data-no-open>
        <div className="flex items-center justify-end gap-1">
          {first && FirstIcon ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`${ACTION_LABEL[first]} ${machine.name}`}
                  className="text-muted-foreground hover:text-foreground"
                  onClick={() => onAction(machine, first)}
                >
                  <FirstIcon />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{ACTION_LABEL[first]}</TooltipContent>
            </Tooltip>
          ) : (
            // Holds the place, so the menu button does not move.
            <span aria-hidden className="size-8 max-md:size-10" />
          )}
          {/* Not modal: "Delete…" opens a dialog while the menu closes. */}
          <DropdownMenu modal={false}>
            <Tooltip>
              <TooltipTrigger asChild>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`More for ${machine.name}`}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <Ellipsis />
                  </Button>
                </DropdownMenuTrigger>
              </TooltipTrigger>
              <TooltipContent>More</TooltipContent>
            </Tooltip>
            <DropdownMenuContent align="end" className="min-w-44">
              {rest.map((action) => (
                <DropdownMenuItem key={action} onSelect={() => onAction(machine, action)}>
                  {ACTION_LABEL[action]}
                </DropdownMenuItem>
              ))}
              <DropdownMenuItem
                onSelect={() => copy(`instabox ssh ${machine.name}`, 'SSH command')}
              >
                Copy SSH command
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => copy(machine.id, 'ID')}>
                Copy ID
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => onDelete(machine)}>
                Delete…
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </TableCell>
    </TableRow>
  )
})
