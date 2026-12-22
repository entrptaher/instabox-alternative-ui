import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useEffect, useMemo, useRef } from 'react'
import {
  Empty,
  ErrorNote,
  FilterInput,
  Loading,
  StateDot,
} from '#/components/kit'
import { Button } from '#/components/ui/button'
import { machineCostsQuery, machinesQuery } from '#/instabox/queries'
import { applyView, toFleet } from '#/lib/fleet'
import { usd } from '#/lib/format'
import { saveMachinesView, useMachinesView } from '#/lib/machines-view'
import { renderNow } from '#/lib/now'
import { cn } from '#/lib/utils'
import type { KeyboardEvent } from 'react'
import type { MachineSection } from '#/components/machine/sections'
import type { FleetMachine } from '#/lib/fleet'
import type { MachineView } from '#/routes/_app/machines.$id'

/** The machines beside an open machine: the table's view (filter, sort, groups), one line each. */
export function MachineSwitcher({
  currentId,
  orgId,
  tab,
  section,
}: {
  currentId: string
  orgId: string
  tab: MachineView
  section?: MachineSection
}) {
  const machines = useQuery(machinesQuery)
  const costs = useQuery(machineCostsQuery(orgId))
  const view = useMachinesView()
  const list = useRef<HTMLDivElement>(null)

  const fleet = useMemo(
    () =>
      toFleet(
        (machines.data ?? []).filter(
          (m) => m.orgId === orgId && m.state !== 'deleted',
        ),
        costs.data?.byId,
        undefined,
        renderNow(),
      ),
    [machines.data, orgId, costs.data],
  )
  const { rows, groups } = useMemo(() => applyView(fleet, view), [fleet, view])

  // The open machine stays in reach when the filter hides it.
  const shown = rows.some((r) => r.machine.id === currentId)
  const pinned = shown
    ? undefined
    : fleet.find((r) => r.machine.id === currentId)
  // One row takes Tab: the open machine, or the first row.
  const tabbable = shown || pinned ? currentId : rows[0]?.machine.id

  useEffect(() => {
    list.current
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView({ block: 'nearest' })
  }, [currentId, machines.isSuccess])

  const rowLinks = () =>
    Array.from(list.current?.querySelectorAll<HTMLElement>('a[data-row]') ?? [])

  const onListKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    const all = rowLinks()
    const at = all.indexOf(document.activeElement as HTMLElement)
    if (at === -1) return
    e.preventDefault()
    const next = e.key === 'ArrowDown' ? at + 1 : at - 1
    all[Math.max(0, Math.min(all.length - 1, next))]?.focus()
  }

  const setQuery = (q: string) => saveMachinesView({ ...view, q })
  // Another machine opens on the same view and section (Overview is left out of the address).
  const search = tab === 'overview' ? {} : { tab, section }

  const row = (item: FleetMachine) => {
    const m = item.machine
    const current = m.id === currentId
    return (
      <Link
        key={m.id}
        data-row
        to="/machines/$id"
        params={{ id: m.id }}
        search={search}
        aria-current={current ? 'page' : undefined}
        tabIndex={m.id === tabbable ? 0 : -1}
        className={cn(
          // The focus outline is drawn inside: the scroll box would clip it outside.
          'flex h-8 items-center gap-2 rounded-md px-2 focus-visible:-outline-offset-2',
          current
            ? 'bg-accent font-medium text-foreground'
            : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
        )}
      >
        <StateDot machine={m} label={false} />
        <span title={m.name} className="min-w-0 flex-1 truncate">
          {m.name}
        </span>
        {item.cost !== undefined && !m.free && (
          <span className="flex-none text-xs font-normal text-subtle-foreground tabular-nums">
            {usd(item.cost)}
          </span>
        )}
      </Link>
    )
  }

  return (
    <aside
      aria-label="Machines"
      className="hidden w-72 flex-none flex-col border-r border-border lg:flex"
    >
      <div className="flex h-14 flex-none items-center border-b border-border px-2">
        <Link
          to="/machines"
          search={view}
          className="flex items-baseline gap-2 rounded-md px-2 py-1 font-medium hover:bg-accent/60"
        >
          Machines
          {machines.data && (
            <span className="text-xs font-normal text-subtle-foreground tabular-nums">
              {rows.length < fleet.length
                ? `${rows.length} of ${fleet.length}`
                : fleet.length}
            </span>
          )}
        </Link>
      </div>

      <div className="flex-none p-2">
        <FilterInput
          aria-label="Filter machines"
          value={view.q ?? ''}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && view.q) {
              e.preventDefault()
              setQuery('')
            } else if (e.key === 'ArrowDown') {
              e.preventDefault()
              rowLinks()[0]?.focus()
            }
          }}
          className="sm:w-full"
        />
      </div>

      <div
        ref={list}
        onKeyDown={onListKeyDown}
        className="relative min-h-0 flex-1 overflow-y-auto px-2 pb-2"
      >
        {pinned && (
          <div className="mb-1 border-b border-line-subtle pb-1">
            {row(pinned)}
          </div>
        )}
        {machines.isPending ? (
          <Loading />
        ) : machines.error && !machines.data ? (
          <ErrorNote error={machines.error} onRetry={() => machines.refetch()} />
        ) : fleet.length === 0 ? (
          <Empty title="No machines" />
        ) : rows.length === 0 ? (
          <Empty title="No machine matches">
            {/* The same button as in the table's empty state. */}
            <Button
              variant="outline"
              className="mt-3"
              onClick={() =>
                saveMachinesView({ ...view, q: undefined, state: undefined })
              }
            >
              Clear filters
            </Button>
          </Empty>
        ) : (
          groups.map((group) => (
            <div
              key={group.key}
              role="group"
              aria-label={group.label || 'Machines'}
            >
              {group.label && (
                <div className="flex items-baseline gap-2 px-2 pt-3 pb-1">
                  <span className="min-w-0 truncate text-xs text-muted-foreground">
                    {group.label}
                  </span>
                  <span className="text-xs text-subtle-foreground tabular-nums">
                    {group.machines.length}
                  </span>
                </div>
              )}
              {group.machines.map(row)}
            </div>
          ))
        )}
      </div>
    </aside>
  )
}
