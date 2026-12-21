// The Overview of a machine: everything about it, in tiles the user arranges.
// Its default arrangement is packed from the heights of its tiles at the
// pane's width (see `overview-layout`): three columns in a wide pane, two in
// a middle one, one under 48rem.
import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { CARD } from '#/components/kit'
import { ShortRow, useReads } from '#/components/machine/parts'
import { Tile, Tiles, measureNatural, useTiles } from '#/components/tiles'
import { TITLES } from '#/components/machine/overview-layout'
import {
  DeleteMachineAlert,
  LifecycleButton,
  SaveSnapshotDialog,
  blockedStart,
  wakeOf,
} from '#/components/machine/actions'
import { DetailsBody, LabelsBody, LabelsTools } from '#/components/machine/details'
import {
  ActivityBody,
  DiskBody,
  LogsReadAt,
  LogsRefresh,
  ProcessesBody,
  ProcessesTools,
} from '#/components/machine/health'
import { IntegrationsBody } from '#/components/machine/integrations'
import { MetricsBody, MetricsTools } from '#/components/machine/metrics'
import { PortsBody, PortsTools } from '#/components/machine/ports'
import {
  AutoPauseBody,
  DeleteBody,
  NetworkBody,
  ResourcesBody,
} from '#/components/machine/settings'
import { SnapshotsBody, SnapshotsTools } from '#/components/machine/snapshots'
import { Button } from '#/components/ui/button'
import { actionsFor } from '#/instabox/queries'
import { useDashboard } from '#/lib/dashboard'
import { findingsOf } from '#/lib/health'
import {
  FLAGS_PAGE,
  ORDER,
  assign,
  ratioKey,
  estimate,
  imbalance,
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
  storeValue,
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
 * user made by hand at this width.
 */
export function useOverviewTiles(machine: Machine, columns: PaneColumns): TilesHandle {
  const { me } = useDashboard()
  const compact = usePref('density') === 'compact'
  const problems = findingsOf(machine).length > 0
  const network = !!me.networkPolicy
  const specs = useMemo(() => specsFor(columns, { problems, network }), [columns, problems, network])
  const page = pageOf(columns)
  const fspecs = useMemo(() => flagSpecs(specs), [specs])
  const flags = usePageLayout(FLAGS_PAGE, fspecs)

  // From the machine alone, so that the server and the browser estimate the same
  // whatever data has arrived; the correction below brings it near the real heights.
  const guess = estimate(machine, { row: compact ? 36 : 44, head: compact ? 32 : 36 })
  // The estimates, corrected by how the heights measured last stood to them (the server reads it too).
  const running = machine.state === 'running'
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
    () => layoutOf(assigned, ids, columns, flags),
    [JSON.stringify(assigned), ids.join(','), columns, flags],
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

  return tiles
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
  onView,
}: {
  machine: Machine
  tiles: TilesHandle
  onView: (view: 'files' | 'logs') => void
}) {
  const { me } = useDashboard()
  const [range, setRange] = useState<MetricsRange>('1h')
  const [deleting, setDeleting] = useState(false)
  const findings = findingsOf(machine)

  /**
   * Brings a tile into view: shown again when hidden, unfolded when folded,
   * scrolled to, its title focused (and `focus`, a control in it).
   */
  const reveal = (id: TileId, focus?: string) => {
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
        const target =
          (focus ? el.querySelector<HTMLElement>(focus) : null) ??
          el.querySelector<HTMLElement>(`[data-handle="${id}"]`)
        target?.focus({ preventScroll: true })
      }),
    )
  }

  const reads = useReads()
  return (
    <>
      {!reads.allowed && (
        <div className={`${CARD} mb-6 flex-none`}>
          <ShortRow
            action={
              <Button variant="outline" size="sm" onClick={reads.allow}>
                Read them
              </Button>
            }
          >
            It is not running: its metrics, ports, SSH tokens and attachments are read only when
            you ask, so that nothing on this page can wake it.
          </ShortRow>
        </div>
      )}
      <Tiles tiles={tiles}>
        {findings.length > 0 && (
          <Tile id="problems">
            <ProblemsBody
              machine={machine}
              findings={findings}
              onView={onView}
              reveal={reveal}
            />
          </Tile>
        )}
        <Tile id="metrics" tools={<MetricsTools range={range} onRange={setRange} />}>
          <MetricsBody machine={machine} range={range} />
        </Tile>
        <Tile id="details">
          <DetailsBody machine={machine} />
        </Tile>
        <Tile id="labels" tools={<LabelsTools machine={machine} />}>
          <LabelsBody machine={machine} />
        </Tile>
        <Tile
          id="activity"
          action={<LogsReadAt machine={machine} />}
          tools={<LogsRefresh machine={machine} />}
        >
          <ActivityBody machine={machine} onLogs={() => onView('logs')} />
        </Tile>
        <Tile id="processes" tools={<ProcessesTools machine={machine} />}>
          {/* Folded, it reads nothing: a read runs a command in the machine. */}
          {!isFolded(tiles.layout, 'processes') && <ProcessesBody machine={machine} />}
        </Tile>
        <Tile id="disk">
          <DiskBody machine={machine} onGrow={() => reveal('resources', '#disk-size')} />
        </Tile>
        <Tile id="ports" tools={<PortsTools machine={machine} />}>
          <PortsBody machine={machine} />
        </Tile>
        <Tile id="snapshots" tools={<SnapshotsTools machine={machine} />}>
          <SnapshotsBody machine={machine} />
        </Tile>
        <Tile id="integrations">
          <IntegrationsBody machine={machine} />
        </Tile>
        <Tile id="autopause">
          <AutoPauseBody machine={machine} />
        </Tile>
        {me.networkPolicy && (
          <Tile id="network">
            <NetworkBody machine={machine} />
          </Tile>
        )}
        <Tile id="resources">
          <ResourcesBody machine={machine} />
        </Tile>
        <Tile id="delete">
          <DeleteBody onDelete={() => setDeleting(true)} />
        </Tile>
      </Tiles>
      <DeleteMachineAlert machine={machine} open={deleting} onOpenChange={setDeleting} />
    </>
  )
}

// ---------------------------------------------------------------------------
// Problems: each with the step that helps

function ProblemsBody({
  machine,
  findings,
  onView,
  reveal,
}: {
  machine: Machine
  findings: Array<Finding>
  onView: (view: 'files' | 'logs') => void
  reveal: (id: TileId, focus?: string) => void
}) {
  const [saving, setSaving] = useState(false)
  const wake = wakeOf(machine)
  const canPause = actionsFor(machine).includes('suspend')

  const steps = (f: Finding) => {
    const logs = (
      <Button variant="outline" size="sm" onClick={() => onView('logs')}>
        Open Logs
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
      case 'oom':
        return (
          <>
            <Button variant="outline" size="sm" onClick={() => reveal('processes')}>
              See processes
            </Button>
            <Button variant="outline" size="sm" onClick={() => reveal('metrics')}>
              See memory
            </Button>
          </>
        )
      case 'delete':
        return (
          <Button variant="outline" size="sm" onClick={() => setSaving(true)}>
            Save snapshot…
          </Button>
        )
      case 'always-on':
        return (
          <Button variant="outline" size="sm" onClick={() => reveal('autopause', '#auto-pause')}>
            Set auto-pause
          </Button>
        )
      case 'long-run':
        return (
          <>
            {canPause && <LifecycleButton machine={machine} action="suspend" size="sm" />}
            <Button variant="outline" size="sm" onClick={() => reveal('autopause', '#max-run')}>
              Set max runtime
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
