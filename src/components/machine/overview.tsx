// The Overview of a machine: what one watches, in tiles the user arranges
// (what one changes is the Settings tab, `#/components/machine/settings`).
// A tile that would be empty only because the machine sleeps is put away; one
// line on top says so and loads what can be loaded without a resume.
// Its default arrangement is packed from the heights of its tiles at the
// pane's width (see `overview-layout`): three columns in a wide pane, two in
// a middle one, one under 48rem.
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { SettingsLink, asleepText, useReads } from '#/components/machine/parts'
import { Tile, Tiles, measureNatural, useTiles } from '#/components/tiles'
import {
  LifecycleButton,
  SaveSnapshotDialog,
  blockedStart,
  wakeOf,
} from '#/components/machine/actions'
import { DetailsBody } from '#/components/machine/details'
import {
  ActivityBody,
  DiskBody,
  LogsReadAt,
  LogsRefresh,
  ProcessesBody,
  ProcessesTools,
  processesReadable,
} from '#/components/machine/health'
import { MetricsBody, MetricsTools } from '#/components/machine/metrics'
import { PortsBody, PortsTools } from '#/components/machine/ports'
import { SnapshotsBody, SnapshotsTools } from '#/components/machine/snapshots'
import { Button } from '#/components/ui/button'
import { machinePortsQuery, metricsQuery } from '#/instabox/machine-data-queries'
import { diskQuery, processesQuery } from '#/instabox/machine-overview-queries'
import { actionsFor } from '#/instabox/queries'
import { findingsOf, isBusy } from '#/lib/health'
import {
  FLAGS_PAGE,
  ORDER,
  SLEEPERS,
  TITLES,
  assign,
  ratioKey,
  estimate,
  imbalance,
  keepAsleep,
  layoutOf,
  packedIds,
  pageOf,
  specsFor,
  topicLayout,
} from '#/components/machine/overview-layout'
import {
  flagSpecs,
  locate,
  selectTab,
  shape,
  showTile,
  storeMany,
  storeValue,
  storedValue,
  toggleFold,
  usePageLayout,
  useStoredValue,
} from '#/lib/layouts'
import { usePref } from '#/lib/prefs'
import type { Heights, PaneColumns, TileId } from '#/components/machine/overview-layout'
import type { TilesHandle } from '#/components/tiles'
import type { Machine } from '#/instabox/client'
import type { MetricsRange } from '#/instabox/machine-data-queries'
import type { Finding } from '#/lib/health'
import type { Layout } from '#/lib/layouts'

/** The places of the tiles now, for the motion of a new packing. */
function rectsOf(root: HTMLElement | null) {
  const map = new Map<string, DOMRect>()
  root
    ?.querySelectorAll<HTMLElement>('[data-tile]')
    .forEach((el) => map.set(el.dataset.tile!, el.getBoundingClientRect()))
  return map
}

/** All the counts of columns, each with its own arrangement made by hand. */
const CUSTOM_PAGES = [pageOf(1), pageOf(2), pageOf(3)]

/**
 * The Overview's tiles at the pane's columns, in the preset of the machine
 * page (`overview`): Bento is the packing from their heights (see
 * `overview-layout`), Columns the tiles by topic, Custom the arrangement the
 * user made by hand at this width. `allowed`: the user asked for the data of
 * a machine that does not run (see `useReads`).
 */
export function useOverviewTiles(machine: Machine, columns: PaneColumns, allowed: boolean): TilesHandle {
  const { id: machineId } = machine
  const compact = usePref('density') === 'compact'
  const problems = findingsOf(machine).length > 0
  const running = machine.state === 'running'
  // While it sleeps a tile stays for the data the page already holds; nothing is requested here.
  const held = {
    metrics: useQuery({ ...metricsQuery(machineId, '1h'), enabled: false }).data !== undefined,
    ports: useQuery({ ...machinePortsQuery(machineId), enabled: false }).data !== undefined,
    disk: useQuery({ ...diskQuery(machineId), enabled: false }).data !== undefined,
    processes: useQuery({ ...processesQuery(machineId), enabled: false }).data !== undefined,
  }
  const metrics = running || allowed || held.metrics
  const ports = running || allowed || held.ports
  const disk = running || held.disk
  const processes = running || (processesReadable(machine) && (allowed || held.processes))
  const specs = useMemo(
    () => specsFor(columns, { problems, metrics, processes, ports, disk }),
    [columns, problems, metrics, processes, ports, disk],
  )
  const page = pageOf(columns)
  const fspecs = useMemo(() => flagSpecs(specs), [specs])
  const flags = usePageLayout(FLAGS_PAGE, fspecs)

  // From the machine alone, so that the server and the browser estimate the same
  // whatever data has arrived; the correction below brings it near the real heights.
  const guess = estimate(machine, { row: compact ? 36 : 44, head: compact ? 32 : 36 })
  // The estimates, corrected by how the heights measured last stood to them (the server reads it too).
  const corrected: Heights = { ...guess }
  for (const id of ORDER) {
    // A fixed list of hooks: ORDER does not change.
    const value = useStoredValue(ratioKey(columns, running, id))
    const ratio = value && /^[0-9a-z]{1,3}$/.test(value) ? parseInt(value, 36) / 100 : 1
    if (corrected[id] !== undefined && ratio > 0.3 && ratio < 4) corrected[id] = corrected[id]! * ratio
  }
  const [measured, setMeasured] = useState<Heights | null>(null)
  const heights: Heights = { ...corrected, ...measured }
  // Keep how the measure stood to the estimate, for the next first paint.
  useEffect(() => {
    if (!measured) return
    for (const id of ORDER) {
      const h = measured[id]
      const g = guess[id]
      if (h && g) storeValue(ratioKey(columns, running, id), Math.round((h / g) * 100).toString(36))
    }
  }, [measured, columns, running])

  const ids = packedIds(specs, flags.hidden)
  const target = assign(ids, heights, columns)
  const key = `${columns}|${ids.join(',')}`
  // The packing on screen: from the first render on (the server's, from the
  // estimates), so that a measure in the same frame does not replace it unseen.
  const [chosen, setChosen] = useState<{ key: string; assigned: Record<string, number> } | null>(
    () => ({ key, assigned: target }),
  )
  const assigned = chosen?.key === key ? chosen.assigned : target
  const packed = useMemo(
    () => layoutOf(assigned, ids, columns, flags, metrics),
    [JSON.stringify(assigned), ids.join(','), columns, flags, metrics],
  )
  const topic = useMemo(() => topicLayout(columns, specs), [columns, specs])

  const tiles = useTiles(page, specs, {
    base: 'overview',
    packed,
    columns: topic,
    customPages: CUSTOM_PAGES,
    // "Tidy": the packing of the heights measured now, at once.
    repack: () => setChosen({ key, assigned: target }),
  })
  const packing = tiles.preset === 'bento'

  // A new packing when the set of tiles changed, or when the heights changed
  // enough that it balances the columns better; the tiles glide to it.
  useEffect(() => {
    if (!packing) return
    if (chosen?.key !== key) {
      setChosen({ key, assigned: target })
      return
    }
    // The first paint's packing stays unless the measure shows it far off:
    // a move after the load costs more than a few rows of room in a list.
    const better =
      imbalance(target, heights, columns) < imbalance(chosen.assigned, heights, columns) - REPACK_PX
    if (better && JSON.stringify(target) !== JSON.stringify(chosen.assigned)) {
      tiles.before.current = rectsOf(tiles.root.current)
      setChosen({ key, assigned: target })
    }
  })

  // The tiles at their own height: the growing is off for the moment of the
  // measure (see `measureNatural`), and read again when a tile's content changes.
  const shown = shape(packed)
  useLayoutEffect(() => {
    const root = tiles.root.current
    if (!packing || !root) return
    let frame = 0
    const read = () => {
      // Not while a tile still loads: its skeleton is not its height.
      if (root.querySelector('[data-tile] [role="status"]')) return
      const next = measureNatural(root)
      setMeasured((prev) =>
        prev &&
        Object.keys(next).length === Object.keys(prev).length &&
        Object.entries(next).every(([id, h]) => Math.abs((prev[id] ?? -9) - (h ?? 0)) <= 2)
          ? prev
          : next,
      )
    }
    read()
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(read)
    })
    root.querySelectorAll('[data-tile] > div').forEach((el) => observer.observe(el))
    observer.observe(root)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [packing, shown, tiles.root])

  // A change made while tiles are put away keeps their place and fold for when they come back.
  const away = SLEEPERS.filter((id) => !specs.some((s) => s.id === id))
  const keeping = (change: () => void) => {
    const before = { flags: storedValue(FLAGS_PAGE), custom: storedValue(page) }
    change()
    if (!away.length) return
    const now = { flags: storedValue(FLAGS_PAGE), custom: storedValue(page) }
    const changes: Record<string, string> = {}
    const held = before.flags ?? before.custom
    if (now.flags && held && now.flags !== before.flags)
      changes[FLAGS_PAGE] = keepAsleep(now.flags, held, away)
    if (now.custom && before.custom && now.custom !== before.custom)
      changes[page] = keepAsleep(now.custom, before.custom, away)
    if (Object.keys(changes).length) storeMany(changes)
  }
  return {
    ...tiles,
    commit: (next, message) => keeping(() => tiles.commit(next, message)),
    tidy: () => keeping(tiles.tidy),
  }
}

/** How much better a packing must balance the columns to replace the one on screen. */
const REPACK_PX = 120

/** Whether a tile is folded in the arrangement. */
const isFolded = (layout: Layout, id: string) => {
  const at = locate(layout, id)
  return !!at && layout.bands[at.band].columns[at.column].tiles[at.index].folded
}

export function Overview({
  machine,
  tiles,
  onLogs,
}: {
  machine: Machine
  tiles: TilesHandle
  onLogs: () => void
}) {
  const [range, setRange] = useState<MetricsRange>('1h')
  const findings = findingsOf(machine)
  const has = (id: TileId) => tiles.specs.some((s) => s.id === id)

  /**
   * Brings a tile into view: shown again when hidden, unfolded when folded,
   * scrolled to, its title focused.
   */
  const reveal = (id: TileId) => {
    let next = tiles.layout
    if (next.hidden.includes(id)) next = showTile(next, id, tiles.specs)
    if (isFolded(next, id)) next = toggleFold(next, id)
    next = selectTab(next, id)
    if (next !== tiles.layout) tiles.commit(next, `${TITLES[id]} is in view.`)
    // After the tiles have rendered the change.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>(`[data-tile="${id}"]`)
        if (!el) return
        const still = matchMedia('(prefers-reduced-motion: reduce)').matches
        el.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' })
        el.querySelector<HTMLElement>(`[data-handle="${id}"]`)?.focus({ preventScroll: true })
      }),
    )
  }

  const reads = useReads()
  const asleep = asleepText(machine)
  return (
    <>
      {asleep && (
        <div className="mb-4 flex min-h-8 flex-none flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="text-muted-foreground">{asleep}</p>
          {!reads.allowed && !isBusy(machine) && (
            <Button variant="outline" size="sm" onClick={reads.allow}>
              Load metrics and ports
            </Button>
          )}
        </div>
      )}
      <Tiles tiles={tiles}>
        {findings.length > 0 && (
          <Tile id="problems">
            <ProblemsBody
              machine={machine}
              findings={findings}
              onLogs={onLogs}
              onTile={(id) => (has(id) ? () => reveal(id) : undefined)}
            />
          </Tile>
        )}
        <Tile id="metrics" tools={<MetricsTools range={range} onRange={setRange} />}>
          <MetricsBody machine={machine} range={range} />
        </Tile>
        <Tile id="details">
          <DetailsBody machine={machine} />
        </Tile>
        <Tile
          id="activity"
          action={<LogsReadAt machine={machine} />}
          tools={<LogsRefresh machine={machine} />}
        >
          <ActivityBody machine={machine} onLogs={onLogs} />
        </Tile>
        <Tile id="processes" tools={<ProcessesTools machine={machine} />}>
          {/* Folded, it reads nothing: a read runs a command in the machine. */}
          {!isFolded(tiles.layout, 'processes') && <ProcessesBody machine={machine} />}
        </Tile>
        <Tile id="disk">
          <DiskBody machine={machine} />
        </Tile>
        <Tile id="ports" tools={<PortsTools machine={machine} />}>
          <PortsBody machine={machine} />
        </Tile>
        <Tile id="snapshots" tools={<SnapshotsTools machine={machine} />}>
          <SnapshotsBody machine={machine} />
        </Tile>
      </Tiles>
    </>
  )
}

// ---------------------------------------------------------------------------
// Problems: each with the step that helps

function ProblemsBody({
  machine,
  findings,
  onLogs,
  onTile,
}: {
  machine: Machine
  findings: Array<Finding>
  onLogs: () => void
  /** Brings a tile into view; undefined while that tile is not on the page. */
  onTile: (id: TileId) => (() => void) | undefined
}) {
  const [saving, setSaving] = useState(false)
  const wake = wakeOf(machine)
  const canPause = actionsFor(machine).includes('suspend')

  const steps = (f: Finding) => {
    const logs = (
      <Button variant="outline" size="sm" onClick={onLogs}>
        Open logs
      </Button>
    )
    switch (f.key) {
      case 'error':
        return (
          <>
            {logs}
            {wake && !blockedStart(machine) && (
              <LifecycleButton machine={machine} action={wake} size="sm" />
            )}
          </>
        )
      case 'host':
        return logs
      case 'oom': {
        const [processes, metrics] = [onTile('processes'), onTile('metrics')]
        if (!processes && !metrics) return null
        return (
          <>
            {processes && (
              <Button variant="outline" size="sm" onClick={processes}>
                See processes
              </Button>
            )}
            {metrics && (
              <Button variant="outline" size="sm" onClick={metrics}>
                See memory
              </Button>
            )}
          </>
        )
      }
      case 'delete':
        return (
          <Button variant="outline" size="sm" onClick={() => setSaving(true)}>
            Save snapshot…
          </Button>
        )
      case 'always-on':
        return (
          <Button variant="outline" size="sm" asChild>
            <SettingsLink machine={machine} section="auto-pause" hash="auto-pause">
              Set auto-pause
            </SettingsLink>
          </Button>
        )
      case 'long-run':
        return (
          <>
            {canPause && <LifecycleButton machine={machine} action="suspend" size="sm" />}
            <Button variant="outline" size="sm" asChild>
              <SettingsLink machine={machine} section="auto-pause" hash="max-run">
                Set max runtime
              </SettingsLink>
            </Button>
          </>
        )
      case 'allowance':
        return (
          <Button variant="outline" size="sm" asChild>
            <Link to="/usage">Open Usage</Link>
          </Button>
        )
      default:
        return null
    }
  }

  return (
    <>
      <ul className="divide-y divide-line-subtle">
        {findings.map((f) => {
          const step = steps(f)
          return (
            <li
              key={f.key}
              className="grid items-center gap-x-6 gap-y-2.5 px-(--pad) py-3 @2xl/tile:grid-cols-[minmax(0,1fr)_auto]"
            >
              <div className="min-w-0">
                <p className={f.severity >= 2 ? 'font-medium' : 'font-medium text-muted-foreground'}>
                  {f.label}
                </p>
                <p className="text-pretty text-muted-foreground">
                  {f.detail}
                  {f.facts && (
                    <span className="text-subtle-foreground">
                      {' '}
                      {f.facts.map((fact) => `${fact.label}: ${fact.value}`).join(' · ')}
                    </span>
                  )}
                </p>
              </div>
              {step && <div className="flex flex-wrap items-center gap-2">{step}</div>}
            </li>
          )
        })}
      </ul>
      <SaveSnapshotDialog machine={machine} open={saving} onOpenChange={setSaving} />
    </>
  )
}
