// How the machine is doing: what happened to it (Activity), its processes,
// how full its disks are. Processes are read on request only: a read runs a
// command in the machine, which keeps it awake.
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import {
  ErrorNote,
  Loading,
  Meter,
  Skeleton,
  SortHead,
  TABLE,
  Time,
  share,
  useSort,
} from '#/components/kit'
import { ReadAt, RefreshButton, SettingsLink, ShortRow } from '#/components/machine/parts'
import { Button } from '#/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { ApiError } from '#/instabox/client'
import { logsQuery } from '#/instabox/machine-queries'
import { diskQuery, processesQuery } from '#/instabox/machine-overview-queries'
import { capitalize, duration, stateLabel } from '#/lib/format'
import { cn } from '#/lib/utils'
import type { Machine, Operation } from '#/instabox/client'
import type { MachineFilesystem, Process } from '#/instabox/machine-overview-queries'

// ---------------------------------------------------------------------------
// Activity: what happened to the machine

/** An operation: done, under way, failed. The API's "suspend" is "pause" in this dashboard. */
const OPERATIONS: Record<Operation['type'], [done: string, running: string, failed: string]> = {
  create: ['Created', 'Creating', 'Create failed'],
  start: ['Started', 'Starting', 'Start failed'],
  stop: ['Stopped', 'Stopping', 'Stop failed'],
  suspend: ['Paused', 'Pausing', 'Pause failed'],
  resume: ['Resumed', 'Resuming', 'Resume failed'],
  delete: ['Deleted', 'Deleting', 'Delete failed'],
  restore: ['Restored', 'Restoring', 'Restore failed'],
  resize: ['Resized', 'Resizing', 'Resize failed'],
  move: ['Moved to another host', 'Moving to another host', 'Move failed'],
  migrate: ['Moved to another host', 'Moving to another host', 'Move failed'],
}

type Trigger = NonNullable<Operation['trigger']>

/** Why instabox did it by itself, after the word: "Paused: idle". */
const REASONS: Partial<Record<Trigger, string>> = {
  idle: ': idle',
  max_run: ': max runtime',
  memory_pressure: ': out of memory',
  timeout: ': timed out',
  archive: ' on schedule',
  delete_at: ' on schedule',
  drain: ': host maintenance',
  user_delete: ': account closed',
  user_disable: ': account disabled',
  admin: ' by instabox',
  admin_delete: ' by instabox',
  admin_hold: ' by instabox',
  credit: ': included usage used up',
  spend_cap: ': spending limit',
  downgrade: ': plan change',
  subscription_ended: ': subscription ended',
  payment_method: ': no card on file',
  members: ': too many members',
  early_allowance_ended: ': too many free machines',
}

function reasonOf(op: Operation) {
  const t = op.trigger
  if (!t) return ''
  // A visit or an SSH connection wakes a machine; of another operation this says nothing.
  if (t === 'request' || t === 'wake')
    return op.type === 'resume' || op.type === 'start' ? ' by a request' : ''
  return REASONS[t] ?? (t.startsWith('abuse') ? ': abuse check' : `: ${t.replaceAll('_', ' ')}`)
}

/** What happened, in words: "Paused: idle", "Resumed by a request", "Start failed". */
export function whatHappened(op: Operation) {
  const words = OPERATIONS[op.type] ?? [capitalize(op.type), capitalize(op.type), `${capitalize(op.type)} failed`]
  if (op.state === 'failed') return words[2]
  return op.state === 'succeeded' ? words[0] + reasonOf(op) : words[1] + reasonOf(op)
}

/** What happened, in one cell; the API's own names are in its title. */
export function Happened({ op }: { op: Operation }) {
  const raw = [op.type, op.trigger, op.state === 'succeeded' ? null : op.state, op.error?.code]
    .filter(Boolean)
    .join(', ')
  return (
    <span title={op.error ? `${op.error.message} (${raw})` : raw}>
      <span className={cn(op.state === 'failed' && 'text-destructive-text')}>{whatHappened(op)}</span>
      {op.error && <span className="text-muted-foreground"> · {op.error.message}</span>}
    </span>
  )
}

/** How old the console and the activity are, and Refresh, in the head of the tiles that show them. */
export function LogsReadAt({ machine }: { machine: Machine }) {
  const logs = useQuery(logsQuery(machine.id))
  return <ReadAt at={logs.dataUpdatedAt} />
}

export function LogsRefresh({ machine }: { machine: Machine }) {
  const logs = useQuery(logsQuery(machine.id))
  return <RefreshButton busy={logs.isFetching} onClick={() => logs.refetch()} />
}

export function ActivityBody({ machine, onLogs }: { machine: Machine; onLogs: () => void }) {
  const logs = useQuery(logsQuery(machine.id))
  if (logs.isPending) return <Loading />
  if (logs.isError) return <ErrorNote error={logs.error} onRetry={() => logs.refetch()} />
  const operations = [...logs.data.operations].reverse()
  if (operations.length === 0) return <ShortRow>Nothing happened yet.</ShortRow>
  return (
    <>
      {/* Six rows, more when the tile has room; the rest scrolls. */}
      <div className="min-h-0 flex-[1_1_calc(var(--row-h)*6+var(--head-h))] overflow-y-auto [&>[data-slot=table-container]]:overflow-x-visible">
        <Table className={TABLE.fixed}>
          <TableHeader>
            <TableRow className={TABLE.headRow}>
              <TableHead className={TABLE.head} style={share(100)}>
                What happened
              </TableHead>
              <TableHead className={TABLE.head} style={share(34)}>
                When
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {operations.map((op) => (
              <TableRow key={op.id} className={TABLE.row}>
                <TableCell className={cn(TABLE.cell, TABLE.clip)}>
                  <Happened op={op} />
                </TableCell>
                <TableCell className={cn(TABLE.cell, TABLE.clip, 'text-muted-foreground')}>
                  <Time iso={op.createdAt} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <div className="flex h-(--head-h) flex-none items-center justify-between gap-3 border-t border-border px-(--pad) text-xs text-muted-foreground">
        <span className="tabular-nums">
          {operations.length} {operations.length === 1 ? 'event' : 'events'}
        </span>
        <Button variant="link" size="xs" className="h-6 px-0 text-xs" onClick={onLogs}>
          Open logs
        </Button>
      </div>
    </>
  )
}

// ---------------------------------------------------------------------------
// Processes

/** Whether the processes can be read without waking the machine. */
export const processesReadable = (m: Machine) =>
  m.state === 'running' || m.state === 'stopped' || m.state === 'error'

const PROCESS_SORT = {
  command: (p: Process) => p.command,
  user: (p: Process) => p.user,
  pid: (p: Process) => p.pid,
  cpu: (p: Process) => p.cpuPercent,
  mem: (p: Process) => p.memPercent,
  time: (p: Process) => p.elapsedSeconds,
}

/** The head of the Processes tile: how old the list is, and Refresh. */
export function ProcessesTools({ machine }: { machine: Machine }) {
  const live = machine.state === 'running'
  // The list is read only when the user asks (in the tile's body); here, the last one read.
  const query = useQuery({ ...processesQuery(machine.id), enabled: false })
  if (!processesReadable(machine) || !query.data) return null
  return (
    <>
      {query.data && (
        <span className="text-xs text-muted-foreground">
          {query.data.live ? (
            <ReadAt at={query.dataUpdatedAt} />
          ) : (
            <>At the last {query.data.trigger === 'suspend' ? 'pause' : 'stop'}</>
          )}
        </span>
      )}
      {live && (
        <RefreshButton
          busy={query.isFetching}
          onClick={() => query.refetch()}
        />
      )}
    </>
  )
}

export function ProcessesBody({ machine }: { machine: Machine }) {
  const readable = processesReadable(machine)
  const live = machine.state === 'running'
  // Read only when the user asks: on a running machine the read runs a
  // command in it. The last list read stays on screen with its time.
  const [asked, setAsked] = useState(false)
  const query = useQuery({ ...processesQuery(machine.id), enabled: asked })
  const { sorted, ...sortProps } = useSort(query.data?.processes, PROCESS_SORT, {
    key: 'mem',
    dir: 'desc',
  })

  if (!readable) return <ShortRow>{stateLabel(machine.state)}. Processes show while it runs.</ShortRow>
  if (live && !asked && !query.data)
    return (
      <ShortRow
        action={
          <Button variant="outline" size="sm" onClick={() => setAsked(true)}>
            Load processes
          </Button>
        }
      >
        Loading them counts as activity and delays auto-pause.
      </ShortRow>
    )
  if (!live && !asked && !query.data)
    return (
      <ShortRow
        action={
          <Button variant="outline" size="sm" onClick={() => setAsked(true)}>
            Load processes
          </Button>
        }
      >
        The list from the last stop.
      </ShortRow>
    )
  if (query.isPending) return <Loading />
  if (query.isError) {
    const none = query.error instanceof ApiError && query.error.status === 404
    return none ? (
      <ShortRow>No list was kept at the last stop.</ShortRow>
    ) : (
      <ErrorNote error={query.error} onRetry={() => query.refetch()} />
    )
  }
  const list = sorted ?? []
  return (
    <>
      {/* About ten rows, more when the tile has room; the head stays while the rest scrolls. */}
      <div className="min-h-0 flex-[1_1_calc(var(--row-h)*10+var(--head-h)*2)] overflow-y-auto [&>[data-slot=table-container]]:overflow-x-visible">
        <Table className={TABLE.fixed}>
          <TableHeader>
            <TableRow className={TABLE.headRow}>
              <SortHead label="Command" column="command" style={share(80)} {...sortProps} />
              <SortHead
                label="User"
                column="user"
                className="hidden @md/tile:table-cell"
                style={share(24)}
                {...sortProps}
              />
              <SortHead
                label="PID"
                column="pid"
                numeric
                className="hidden @lg/tile:table-cell"
                style={share(18)}
                {...sortProps}
              />
              <SortHead label="CPU" column="cpu" numeric style={share(20)} {...sortProps} />
              <SortHead label="Memory" column="mem" numeric style={share(30)} {...sortProps} />
              <SortHead
                label="Running"
                column="time"
                numeric
                className="hidden @sm/tile:table-cell"
                style={share(30)}
                {...sortProps}
              />
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.map((p) => (
              <TableRow key={p.pid} className={TABLE.row}>
                <TableCell className={cn(TABLE.cell, TABLE.clip, 'font-mono')}>
                  <span title={p.command}>{p.command}</span>
                </TableCell>
                <TableCell className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @md/tile:table-cell')}>
                  {p.user}
                </TableCell>
                <TableCell className={cn(TABLE.cell, TABLE.num, 'hidden text-muted-foreground @lg/tile:table-cell')}>
                  {p.pid}
                </TableCell>
                <TableCell className={cn(TABLE.cell, TABLE.num)}>{percent(p.cpuPercent)}</TableCell>
                <TableCell className={cn(TABLE.cell, TABLE.num)}>{percent(p.memPercent)}</TableCell>
                <TableCell className={cn(TABLE.cell, TABLE.num, 'hidden text-muted-foreground @sm/tile:table-cell')}>
                  {duration(p.elapsedSeconds * 1000)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow className={TABLE.headRow}>
              <TableCell className={TABLE.foot}>
                {list.length} {list.length === 1 ? 'process' : 'processes'}
                {query.data.truncated && ', more not shown'}
              </TableCell>
              <TableCell className={cn(TABLE.foot, 'hidden @md/tile:table-cell')} />
              <TableCell className={cn(TABLE.foot, 'hidden @lg/tile:table-cell')} />
              <TableCell className={cn(TABLE.foot, TABLE.num)}>
                {percent(list.reduce((s, p) => s + p.cpuPercent, 0))}
              </TableCell>
              <TableCell className={cn(TABLE.foot, TABLE.num)}>
                {percent(list.reduce((s, p) => s + p.memPercent, 0))}
              </TableCell>
              <TableCell className={cn(TABLE.foot, 'hidden @sm/tile:table-cell')} />
            </TableRow>
          </TableFooter>
        </Table>
      </div>
    </>
  )
}

const percent = (n: number) => `${n >= 10 ? Math.round(n) : Math.round(n * 10) / 10}%`

// ---------------------------------------------------------------------------
// Disk

const MOUNTS: Record<string, string> = { '/data': 'Disk', '/': 'System' }

/** "45.5 GB of 50 GB": one decimal at most. */
const gb = (n: number) => `${Math.round((n / 2 ** 30) * 10) / 10} GB`

export function DiskBody({ machine }: { machine: Machine }) {
  const running = machine.state === 'running'
  const query = useQuery({ ...diskQuery(machine.id), enabled: running })

  // What it held last stays; without that, only its size is known.
  if (!running && !query.data)
    return <ShortRow>{machine.storage.sizeGiB} GB. Disk use shows while the machine runs.</ShortRow>
  if (query.isPending)
    return (
      <div role="status" aria-label="Loading the disks" className="divide-y divide-line-subtle">
        {[0, 1].map((i) => (
          <div key={i} className="grid gap-2 px-(--pad) py-3">
            <div className="flex justify-between">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-3 w-28" />
            </div>
            <Skeleton className="h-1 w-full" />
          </div>
        ))}
      </div>
    )
  if (query.isError) return <ErrorNote error={query.error} onRetry={() => query.refetch()} />
  const warning = query.data.warning
  const growable = !machine.free && warning?.mount === '/data'
  return (
    <div className="divide-y divide-line-subtle">
      {query.data.filesystems.map((fs) => (
        <FilesystemRow key={fs.mount} fs={fs} />
      ))}
      {warning && warning.level !== 'ok' && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-(--pad) py-2.5">
          {/* The row above has the numbers. The API's own sentence names a CLI command; it stays
              where the disk is not short of space but of inodes, which no row shows. */}
          <p title={warning.message} className="text-pretty">
            {growable && warning.usedPct >= 90 ? 'Delete files or grow the disk.' : warning.message}
          </p>
          {growable && (
            <Button variant="outline" size="sm" className="flex-none" asChild>
              <SettingsLink machine={machine} section="size" hash="disk-size">
                Grow the disk
              </SettingsLink>
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

function FilesystemRow({ fs }: { fs: MachineFilesystem }) {
  const full = fs.level === 'critical' || fs.level === 'full'
  return (
    <div className="grid gap-2 px-(--pad) py-3">
      <div className="flex items-baseline justify-between gap-3">
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="font-medium">{MOUNTS[fs.mount] ?? fs.mount}</span>
          <span className="truncate font-mono text-xs text-muted-foreground">{fs.mount}</span>
        </span>
        <span className="whitespace-nowrap tabular-nums">
          <span className={cn(full && 'text-destructive-text')}>{fs.usedPct}%</span>
          <span className="text-muted-foreground">
            {' · '}
            {gb(fs.usedBytes)} of {gb(fs.sizeBytes)}
          </span>
        </span>
      </div>
      <Meter
        value={fs.usedBytes}
        max={fs.sizeBytes}
        label={`${MOUNTS[fs.mount] ?? fs.mount}: ${fs.usedPct}% used`}
        urgent={full}
      />
    </div>
  )
}
