import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute, redirect, useNavigate } from '@tanstack/react-router'
import { loadMachines } from '#/instabox/loaders'
import { renderNow } from '#/lib/now'
import {
  Columns3,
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
  FilterInput,
  GroupSelect,
  GroupToggle,
  Loading,
  Page,
  PageHeader,
  ProblemText,
  RowActions,
  RowButton,
  SortHead,
  StateDot,
  TABLE,
  Time,
  Toolbar,
  ToolbarEnd,
  share,
} from '#/components/kit'
import { Tile, Tiles, TilesMenu, useTiles } from '#/components/tiles'
import type { TileSpec } from '#/components/tiles'
import { DeleteMachinesDialog } from '#/components/machine-dialogs'
import { Button } from '#/components/ui/button'
import { Checkbox } from '#/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import { errorMessage } from '#/instabox/client'
import {
  actionsFor,
  machineCostsQuery,
  machinesQuery,
  templatesQuery,
  useMachinesAction,
} from '#/instabox/queries'
import { useDashboard } from '#/lib/dashboard'
import {
  DEFAULT_DIR,
  SORT_KEYS,
  STATE_FILTERS,
  applyView,
  countFleet,
  groupFleet,
  groupOptions,
  matchesQuery,
  toFleet,
} from '#/lib/fleet'
import { memLabel, usd } from '#/lib/format'
import { saveMachinesView } from '#/lib/machines-view'
import { setPrefs, usePref } from '#/lib/prefs'
import { SYSTEM_LABEL, systemOfMachine, templatesById } from '#/lib/systems'
import { cn } from '#/lib/utils'
import type { ReactNode } from 'react'
import type { Finding } from '#/lib/health'
import type { System } from '#/lib/systems'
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
  // An old link to the "New machine" dialog opens the page that took its place.
  beforeLoad: ({ search }) => {
    if (search.new === '1')
      throw redirect({
        to: '/machines/new',
        search: { template: search.template, snapshot: search.snapshot },
        replace: true,
      })
  },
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

// The machines over 9 columns; beside them what a user acts on: the
// machines with a problem, and where the month's cost goes ("Cost by team").
const tilesFor = (cost: string): Array<TileSpec> => [
  { id: 'machines', title: 'Machines', size: 'fill', span: 9 },
  { id: 'problems', title: 'Problems', size: 'fill', column: 1, span: 3 },
  { id: 'cost', title: cost, size: 'fill', column: 1, span: 3 },
]

/** The columns the user can hide; the name and the actions always show. */
const COLUMNS = [
  ['state', 'State'],
  ['problem', 'Problem'],
  ['system', 'System'],
  ['template', 'Template'],
  ['vcpu', 'vCPU'],
  ['memory', 'Memory'],
  ['disk', 'Disk'],
  ['cost', 'Cost'],
  ['updated', 'Updated'],
] as const
type Column = (typeof COLUMNS)[number][0]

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
  const costs = useQuery(machineCostsQuery(org.id))
  const templates = useQuery(templatesQuery(org.id))
  const byTemplate = useMemo(() => templatesById(templates.data), [templates.data])
  const hidden = usePref('machines').hidden
  const show = (c: Column) => !hidden.includes(c)
  const toggleColumn = (c: Column, on: boolean) =>
    setPrefs((p) => ({
      ...p,
      machines: {
        ...p.machines,
        hidden: on ? p.machines.hidden.filter((h) => h !== c) : [...p.machines.hidden, c],
      },
    }))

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
  const costTitle = costTitleOf(options, group)
  const specs = useMemo(() => tilesFor(costTitle), [costTitle])
  const tiles = useTiles('machines', specs)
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

  const toggleSort = (key: SortKey) => {
    if (key === sort) setSearch({ sort: key, dir: dir === 'asc' ? 'desc' : 'asc' })
    else setSearch({ sort: key, dir: DEFAULT_DIR[key] })
  }

  const clearFilters = () => {
    changeQuery('')
    setSearch({ q: undefined, state: undefined })
  }

  const openCreate = () => navigate({ to: '/machines/new' })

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
  else {
    const sum = (list: Array<FleetMachine>, of: (f: FleetMachine) => number) =>
      list.reduce((total, f) => total + of(f), 0)
    // The number columns of a group row and of the foot row: vCPU, memory, disk, cost.
    const sums = (list: Array<FleetMachine>, cell: string) => (
      <>
        {show('vcpu') && (
          <TableCell className={cn(cell, TABLE.num, 'hidden @3xl/tile:table-cell')}>
            {sum(list, (f) => f.machine.spec.vcpus)}
          </TableCell>
        )}
        {show('memory') && (
          <TableCell className={cn(cell, TABLE.num, 'hidden @3xl/tile:table-cell')}>
            {memLabel(sum(list, (f) => f.machine.spec.memMiB))}
          </TableCell>
        )}
        {show('disk') && (
          <TableCell className={cn(cell, TABLE.num, 'hidden @lg/tile:table-cell')}>
            {sum(list, (f) => f.machine.storage.sizeGiB)} GB
          </TableCell>
        )}
        {show('cost') && (
          <TableCell className={cn(cell, TABLE.num, COST)}>
            {usd(sum(list, (f) => f.cost ?? 0))}
          </TableCell>
        )}
      </>
    )
    // The last cell of a group row and of the foot row: the cost, where its column is hidden.
    const end = (list: Array<FleetMachine>, cell: string) => (
      <TableCell className={cn(cell, TABLE.num)}>
        {show('cost') && (
          <span className={COST_IN_ROW}>{usd(sum(list, (f) => f.cost ?? 0))}</span>
        )}
      </TableCell>
    )
    // The empty cells of a group row and of the foot row, before the sums and after them.
    const lead = (cell: string) => (
      <>
        {show('state') && <TableCell className={cn(cell, 'hidden @lg/tile:table-cell')} />}
        {show('problem') && <TableCell className={cn(cell, 'hidden @2xl/tile:table-cell')} />}
        {show('system') && <TableCell className={cn(cell, 'hidden @5xl/tile:table-cell')} />}
        {show('template') && <TableCell className={cn(cell, 'hidden @6xl/tile:table-cell')} />}
      </>
    )
    const shown = grouped ? groups.flatMap((g) => g.machines) : rows
    content = (
      <Table className={TABLE.fixed}>
        <TableHeader>
          <TableRow className={TABLE.headRow}>
            <TableHead className={cn(TABLE.head, TABLE.check)}>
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
            <SortHead label="Name" column="name" style={share(85)} {...sortProps} />
            {show('state') && (
              <SortHead
                label="State"
                column="state"
                className="hidden @lg/tile:table-cell"
                style={share(42)}
                {...sortProps}
              />
            )}
            {show('problem') && (
              <SortHead
                label="Problem"
                column="problem"
                className="hidden @2xl/tile:table-cell"
                style={share(85)}
                {...sortProps}
              />
            )}
            {show('system') && (
              <TableHead
                className={cn(TABLE.head, 'hidden @5xl/tile:table-cell')}
                style={share(30)}
              >
                System
              </TableHead>
            )}
            {show('template') && (
              <TableHead
                className={cn(TABLE.head, 'hidden @6xl/tile:table-cell')}
                style={share(55)}
              >
                Template
              </TableHead>
            )}
            {show('vcpu') && (
              <TableHead
                className={cn(TABLE.head, TABLE.num, 'hidden @3xl/tile:table-cell')}
                style={share(26)}
              >
                vCPU
              </TableHead>
            )}
            {show('memory') && (
              <TableHead
                className={cn(TABLE.head, TABLE.num, 'hidden @3xl/tile:table-cell')}
                style={share(34)}
              >
                Memory
              </TableHead>
            )}
            {show('disk') && (
              <SortHead
                label="Disk"
                column="disk"
                numeric
                className="hidden @lg/tile:table-cell"
                style={share(32)}
                {...sortProps}
              />
            )}
            {show('cost') && (
              <SortHead
                label="Cost"
                column="cost"
                numeric
                title="This month, at list prices"
                className={COST}
                style={share(35)}
                {...sortProps}
              />
            )}
            {show('updated') && (
              <SortHead
                label="Updated"
                column="updated"
                className="hidden @4xl/tile:table-cell"
                style={share(44)}
                {...sortProps}
              />
            )}
            <TableHead className={cn(TABLE.head, TABLE.actions)}>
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
                          at some widths get their own cells, so each sum stays in
                          its column at every width. */}
                      <TableCell className={TABLE.groupCell}>
                        <GroupToggle
                          open={open}
                          onToggle={() => toggleFold(g.key)}
                          label={g.label}
                          count={g.machines.length}
                        />
                      </TableCell>
                      {lead(TABLE.groupCell)}
                      {sums(g.machines, cn(TABLE.groupCell, 'text-muted-foreground'))}
                      {show('updated') && (
                        <TableCell className={cn(TABLE.groupCell, 'hidden @4xl/tile:table-cell')} />
                      )}
                      {end(g.machines, cn(TABLE.groupCell, 'text-muted-foreground'))}
                    </TableRow>
                    {open &&
                      g.machines.map((item) => (
                        <MachineRow
                          key={item.machine.id}
                          item={item}
                          hidden={hidden}
                          system={systemOfMachine(item.machine, byTemplate)}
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
                  hidden={hidden}
                  system={systemOfMachine(item.machine, byTemplate)}
                  selected={selectedIds.has(item.machine.id)}
                  pending={pending.has(item.machine.id)}
                  onSelect={selectOne}
                  onAction={runOne}
                  onDelete={deleteOne}
                />
              ))}
        </TableBody>
        <TableFooter>
          <TableRow className={TABLE.headRow}>
            <TableCell className={TABLE.foot} />
            <TableCell className={cn(TABLE.foot, TABLE.clip)}>
              {/* The State filter has the count of each choice. */}
              {shown.length === own.length ? 'Total' : `Total of ${shown.length}`}
            </TableCell>
            {lead(TABLE.foot)}
            {sums(shown, TABLE.foot)}
            {show('updated') && (
              <TableCell className={cn(TABLE.foot, 'hidden @4xl/tile:table-cell')} />
            )}
            {end(shown, TABLE.foot)}
          </TableRow>
        </TableFooter>
      </Table>
    )
  }

  return (
    <Page>
      <PageHeader title="Machines">
        <Button onClick={openCreate}>
          <Plus aria-hidden />
          New machine
        </Button>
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
              Delete…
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
              className="w-full @xl/page:w-auto [&>*]:flex-auto [&>*]:px-2 @xl/page:[&>*]:flex-none @xl/page:[&>*]:px-3"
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
                  {/* In a narrow page the five states fill the width without their counts. */}
                  <span className="hidden text-xs font-normal text-subtle-foreground tabular-nums @xl/page:inline">
                    {counts[f.value]}
                  </span>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            {/* In a narrow page these two share one row; in a wide one they are the toolbar's own. */}
            <div className="flex w-full items-center gap-2 @xl/page:contents">
              <div className="min-w-0 flex-1 @xl/page:contents">
                <GroupSelect
                  options={options}
                  value={group}
                  onChange={(v) => setSearch({ group: v === 'none' ? undefined : v })}
                />
              </div>
              <ToolbarEnd>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    {/* A narrow page shows the name and the cost: no columns to choose. */}
                    <Button variant="outline" className="hidden @xl/page:inline-flex">
                      <Columns3 aria-hidden />
                      Columns
                      {hidden.length > 0 && (
                        <span className="text-xs font-normal text-subtle-foreground tabular-nums">
                          {COLUMNS.length - COLUMNS.filter(([c]) => hidden.includes(c)).length}/{COLUMNS.length}
                        </span>
                      )}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="min-w-44">
                    <DropdownMenuLabel>Columns</DropdownMenuLabel>
                    {COLUMNS.map(([c, label]) => (
                      <DropdownMenuCheckboxItem
                        key={c}
                        checked={show(c)}
                        // The menu stays open: the user often changes more than one column.
                        onSelect={(e) => e.preventDefault()}
                        onCheckedChange={(on) => toggleColumn(c, on === true)}
                      >
                        {label}
                      </DropdownMenuCheckboxItem>
                    ))}
                    {hidden.length > 0 && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          onSelect={() =>
                            setPrefs((p) => ({ ...p, machines: { ...p.machines, hidden: [] } }))
                          }
                        >
                          Show all columns
                        </DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
                <TilesMenu tiles={tiles} />
              </ToolbarEnd>
            </div>
          </>
        )}
      </Toolbar>

      <Tiles tiles={tiles}>
        <Tile id="machines">{content}</Tile>
        <Tile id="problems">
          <ProblemsTile fleet={fleet} loading={machines.isPending} />
        </Tile>
        <Tile id="cost">
          <CostTile
            fleet={fleet}
            groupBy={costGroupOf(options, group)}
            loading={machines.isPending || costs.isPending}
          />
        </Tile>
      </Tiles>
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

/**
 * The first problem and the count of the others. The column is narrow, so the
 * time in "Out of memory 41×, 6h ago" shows only in a wide table; the Problems
 * tile and the title always have it.
 */
function ProblemCell({ findings }: { findings: Array<Finding> }) {
  if (findings.length === 0) return null
  const [first] = findings
  const comma = first.label.indexOf(', ')
  const what = comma < 0 ? first.label : first.label.slice(0, comma)
  return (
    <span title={findings.map((f) => f.label).join(', ')} className="flex min-w-0 gap-1">
      <span
        className={cn('truncate', first.severity >= 2 ? 'text-foreground' : 'text-muted-foreground')}
      >
        {what}
        {comma >= 0 && (
          <span className="hidden @7xl/tile:inline">{first.label.slice(comma)}</span>
        )}
      </span>
      {findings.length > 1 && (
        <span className="flex-none text-subtle-foreground tabular-nums">
          +{findings.length - 1}
        </span>
      )}
    </span>
  )
}

// A tile as narrow as a phone gives the Cost column's width to the name: the
// cost is then under the name, and a sum is at the row's end.
const COST = 'hidden @md/tile:table-cell'
const COST_IN_ROW = '@md/tile:hidden'

// A click on these does its own job, not open the machine.
const CONTROLS = 'a, button, input, label, [role="checkbox"], [data-no-open]'

const MachineRow = memo(function MachineRow({
  item,
  hidden,
  system,
  selected,
  pending,
  onSelect,
  onAction,
  onDelete,
}: {
  item: FleetMachine
  hidden: ReadonlyArray<string>
  system: System
  selected: boolean
  pending: boolean
  onSelect: (id: string, on: boolean) => void
  onAction: (machine: Machine, action: MachineAction) => void
  onDelete: (machine: Machine) => void
}) {
  const navigate = useNavigate()
  const { machine, health, cost } = item
  const show = (c: Column) => !hidden.includes(c)
  const [first, ...rest] = pending ? [] : actionsFor(machine)
  const FirstIcon = first ? ACTION_ICON[first] : null
  const costText = machine.free ? 'Free' : cost !== undefined && usd(cost)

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
      <TableCell className={TABLE.cell}>
        <div className="flex min-w-0 items-center gap-2">
          {/* Below md the State column gives its width to the name: the dot comes first. */}
          <StateDot
            machine={machine}
            pending={pending}
            label={false}
            className="flex-none @lg/tile:hidden"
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
        {show('cost') && (
          // In line with the name, after the state dot.
          <span className={cn('block pl-4 text-xs text-muted-foreground tabular-nums', COST_IN_ROW)}>
            {costText}
          </span>
        )}
      </TableCell>
      {show('state') && (
        <TableCell className={cn(TABLE.cell, 'hidden @lg/tile:table-cell')}>
          <StateDot machine={machine} pending={pending} />
        </TableCell>
      )}
      {show('problem') && (
        <TableCell className={cn(TABLE.cell, 'hidden @2xl/tile:table-cell')}>
          <ProblemCell findings={health.findings} />
        </TableCell>
      )}
      {show('system') && (
        <TableCell className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @5xl/tile:table-cell')}>
          {SYSTEM_LABEL[system]}
          {system === 'gpu' && machine.spec.gpuType && (
            <span className="text-subtle-foreground">
              {' '}
              {machine.spec.gpus ?? 1} × {machine.spec.gpuType.toUpperCase()}
            </span>
          )}
        </TableCell>
      )}
      {show('template') && (
        <TableCell
          className={cn(
            TABLE.cell,
            TABLE.clip,
            'hidden text-muted-foreground @6xl/tile:table-cell',
          )}
        >
          {machine.template.id}
        </TableCell>
      )}
      {show('vcpu') && (
        <TableCell className={cn(TABLE.cell, TABLE.num, 'hidden @3xl/tile:table-cell')}>
          {machine.spec.vcpus}
        </TableCell>
      )}
      {show('memory') && (
        <TableCell className={cn(TABLE.cell, TABLE.num, 'hidden @3xl/tile:table-cell')}>
          {memLabel(machine.spec.memMiB)}
        </TableCell>
      )}
      {show('disk') && (
        <TableCell className={cn(TABLE.cell, TABLE.num, 'hidden @lg/tile:table-cell')}>
          {machine.storage.sizeGiB} GB
        </TableCell>
      )}
      {show('cost') && (
        <TableCell className={cn(TABLE.cell, TABLE.num, COST)}>
          {machine.free ? <span className="text-muted-foreground">{costText}</span> : costText}
        </TableCell>
      )}
      {show('updated') && (
        <TableCell
          className={cn(
            TABLE.cell,
            TABLE.clip,
            'hidden text-muted-foreground @4xl/tile:table-cell',
          )}
        >
          <Time iso={machine.updatedAt} />
        </TableCell>
      )}
      <TableCell className={TABLE.cell} data-no-open>
        <RowActions
          name={machine.name}
          primary={
            first &&
            FirstIcon && (
              <RowButton
                label={`${ACTION_LABEL[first]} ${machine.name}`}
                onClick={() => onAction(machine, first)}
              >
                <FirstIcon aria-hidden />
              </RowButton>
            )
          }
        >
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
        </RowActions>
      </TableCell>
    </TableRow>
  )
})

// ---------------------------------------------------------------------------
// The side tiles: from the data the page already has, nothing read for them.

/** The machines with a problem, the worst first: each name opens the machine. */
function ProblemsTile({ fleet, loading }: { fleet: Array<FleetMachine>; loading: boolean }) {
  const list = useMemo(
    () =>
      fleet
        .filter((f) => f.health.severity > 0)
        .sort(
          (a, b) =>
            b.health.severity - a.health.severity || a.machine.name.localeCompare(b.machine.name),
        ),
    [fleet],
  )
  if (loading) return <Loading />
  if (list.length === 0) return <Empty title="No problems" />
  return (
    <ul className="min-h-0 flex-1 divide-y divide-line-subtle overflow-y-auto">
      {list.map(({ machine, health }) => (
        <li key={machine.id}>
          <Link
            to="/machines/$id"
            params={{ id: machine.id }}
            className="flex min-h-(--row-h) flex-col justify-center gap-0.5 px-(--pad) py-2 hover:bg-accent/60 focus-visible:-outline-offset-2"
          >
            <span className="flex min-w-0 items-center gap-2">
              <StateDot machine={machine} label={false} className="flex-none" />
              <span className="truncate font-medium">{machine.name}</span>
            </span>
            <span className="pl-4 text-xs">
              <ProblemText findings={health.findings} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

/** The grouping of the cost tile: the table's, else the first label shared by machines, else the template. */
function costGroupOf(options: Array<{ value: string }>, group: string) {
  if (group !== 'none') return group
  return options.find((o) => o.value.startsWith('label:'))?.value ?? 'template'
}

/** "Cost by team": the title of the cost tile. */
function costTitleOf(options: Array<{ value: string }>, group: string) {
  const by = costGroupOf(options, group)
  // A label's name stays as the user wrote it.
  return `Cost by ${by.startsWith('label:') ? by.slice('label:'.length) : by}`
}

/** This month's cost of the workspace's machines by group, the largest first, with a way to Usage. */
function CostTile({
  fleet,
  groupBy,
  loading,
}: {
  fleet: Array<FleetMachine>
  groupBy: string
  loading: boolean
}) {
  const groups = useMemo(
    () =>
      groupFleet(fleet, groupBy)
        .map((g) => ({
          ...g,
          cost: g.machines.reduce((s, f) => s + (f.cost ?? 0), 0),
        }))
        .sort((a, b) => b.cost - a.cost),
    [fleet, groupBy],
  )
  if (loading) return <Loading />
  const total = groups.reduce((s, g) => s + g.cost, 0)
  if (groups.length === 0) return <Empty title="No machines" />
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ul className="min-h-0 flex-1 divide-y divide-line-subtle overflow-y-auto">
        {groups.map((g) => (
          <li key={g.key} className="grid min-h-(--row-h) grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-(--pad) py-2">
            <span className="min-w-0">
              <span className="block truncate">{g.label}</span>
              <span
                aria-hidden
                className="mt-1.5 block h-1 rounded-full bg-accent-strong"
              >
                <span
                  className="block h-full rounded-full bg-muted-foreground/60"
                  style={{ width: `${total > 0 ? (g.cost / total) * 100 : 0}%` }}
                />
              </span>
            </span>
            <span className="text-right tabular-nums">
              {usd(g.cost)}
              <span className="block text-xs text-muted-foreground">
                {g.machines.length} {g.machines.length === 1 ? 'machine' : 'machines'}
              </span>
            </span>
          </li>
        ))}
      </ul>
      <Link
        to="/usage"
        className="flex h-(--head-h) flex-none items-center justify-between gap-3 border-t border-border px-(--pad) text-xs whitespace-nowrap text-muted-foreground hover:text-foreground"
      >
        <span className="truncate">This month</span>
        <span>Open Usage</span>
      </Link>
    </div>
  )
}
