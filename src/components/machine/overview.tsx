// The Overview of a machine: everything about it, in tiles the user arranges.
//
// The default arrangement follows the width of the pane, not the window's:
// the pane narrows when the terminal sits at its right or the machine list
// is open. A wide pane has three columns, a middle one two; under 48rem the
// tiles stand in one column (the reading order of the two-column one). Each
// of the two arrangements is stored apart (pages `machine3` and `machine2`),
// and a tile hidden or folded in one is hidden or folded in the other.
import { useMemo, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { Tile, Tiles, useTiles } from '#/components/tiles'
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
  hideTile,
  locate,
  showTile,
  storeLayout,
  toggleFold,
} from '#/lib/layouts'
import type { TileSpec, TilesHandle } from '#/components/tiles'
import type { Machine } from '#/instabox/client'
import type { MetricsRange } from '#/instabox/machine-data-queries'
import type { Finding } from '#/lib/health'
import type { Layout } from '#/lib/layouts'

/** The columns of the Overview's default arrangement. */
export type PaneColumns = 2 | 3

/** From this width of the pane's content (in px) the Overview has three columns. */
export const THREE_COLUMNS_PX = 1120

interface Flags {
  /** The machine has a problem: the Problems tile is on top. */
  problems: boolean
  /** The server offers outbound network rules. */
  network: boolean
}

const TITLES = {
  problems: 'Problems',
  metrics: 'Metrics',
  details: 'Details',
  labels: 'Labels',
  activity: 'Activity',
  processes: 'Processes',
  disk: 'Disk',
  ports: 'Ports',
  snapshots: 'Snapshots',
  integrations: 'Integrations',
  autopause: 'Auto-pause and max runtime',
  network: 'Outbound network',
  resources: 'Size and disk',
  delete: 'Delete',
} as const

type TileId = keyof typeof TITLES

function spec(id: TileId, band: number, column = 0, span = 12): TileSpec {
  return { id, title: TITLES[id], size: 'fit', band, column, span }
}

/**
 * The designed arrangements. On top the problems (when there are any) and
 * the metrics: side by side in three columns, one under the other in two. Then, in three columns: what the machine
 * is and its disks; how it runs; how it is reached and what it keeps; and its settings
 * under them, Delete last. In two columns: what it is and how it is doing;
 * how it is reached and its settings. The reading order of the two-column
 * one is the order of the single column.
 */
function specsFor(columns: PaneColumns, { problems, network }: Flags): Array<TileSpec> {
  const top = [...(problems ? [spec('problems', 0)] : []), spec('metrics', 1)]
  if (columns === 3)
    return [
      // Wide, the problems take a third beside the metrics, not a whole row of short lines.
      ...(problems ? [spec('problems', 0, 0, 4), spec('metrics', 0, 1, 8)] : [spec('metrics', 0)]),
      spec('details', 2, 0, 4),
      spec('labels', 2, 0, 4),
      spec('disk', 2, 0, 4),
      spec('activity', 2, 1, 4),
      spec('processes', 2, 1, 4),
      spec('ports', 2, 2, 4),
      spec('snapshots', 2, 2, 4),
      spec('integrations', 2, 2, 4),
      ...(network
        ? [
            spec('autopause', 3, 0, 4),
            spec('network', 3, 1, 4),
            spec('resources', 3, 2, 4),
            spec('delete', 3, 2, 4),
          ]
        : [spec('autopause', 3, 0, 6), spec('resources', 3, 1, 6), spec('delete', 3, 1, 6)]),
    ]
  return [
    ...top,
    spec('details', 2, 0, 6),
    spec('activity', 2, 0, 6),
    spec('processes', 2, 0, 6),
    spec('disk', 2, 0, 6),
    spec('labels', 2, 0, 6),
    spec('ports', 2, 1, 6),
    spec('snapshots', 2, 1, 6),
    spec('integrations', 2, 1, 6),
    spec('autopause', 2, 1, 6),
    ...(network ? [spec('network', 2, 1, 6)] : []),
    spec('resources', 2, 1, 6),
    spec('delete', 2, 1, 6),
  ]
}

/** The tiles hidden and folded in one arrangement, made the same in the other. */
function mirror(from: Layout, to: Layout, specs: ReadonlyArray<TileSpec>): Layout {
  let next = to
  const known = new Set(specs.map((s) => s.id))
  for (const id of from.hidden) if (known.has(id) && !next.hidden.includes(id)) next = hideTile(next, id)
  for (const id of next.hidden) if (!from.hidden.includes(id)) next = showTile(next, id, specs)
  for (const band of from.bands)
    for (const column of band.columns)
      for (const tile of column.tiles) {
        const at = locate(next, tile.id)
        if (at && next.bands[at.band].columns[at.column].tiles[at.index].folded !== tile.folded)
          next = toggleFold(next, tile.id)
      }
  return next
}

/** The Overview's tiles for the pane's columns; a change is kept in both arrangements. */
export function useOverviewTiles(machine: Machine, columns: PaneColumns): TilesHandle {
  const { me } = useDashboard()
  const problems = findingsOf(machine).length > 0
  const network = !!me.networkPolicy
  const three = useMemo(() => specsFor(3, { problems, network }), [problems, network])
  const two = useMemo(() => specsFor(2, { problems, network }), [problems, network])
  const wide = useTiles('machine3', three)
  const middle = useTiles('machine2', two)
  const [own, other, otherPage, otherSpecs] =
    columns === 3 ? [wide, middle, 'machine2', two] : [middle, wide, 'machine3', three]
  return {
    ...own,
    commit: (next, message) => {
      own.commit(next, message)
      storeLayout(otherPage, next && mirror(next, other.layout, otherSpecs), otherSpecs)
    },
  }
}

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
          el.querySelector<HTMLElement>('header [role="button"]')
        target?.focus({ preventScroll: true })
      }),
    )
  }

  return (
    <>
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
