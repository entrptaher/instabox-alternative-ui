// Ports (page type 1): every published port of the workspace in the one
// table, each with its machine. Copy, open and unpublish; publishing is done
// on the machine's page, where the port runs.
import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import { Copy } from 'lucide-react'
import { Fragment, useMemo, useState } from 'react'
import { toast } from 'sonner'
import {
  ConfirmDialog,
  Empty,
  ErrorNote,
  FilterInput,
  GroupSelect,
  GroupToggle,
  Loading,
  Page,
  PageHeader,
  RowActions,
  RowButton,
  SortHead,
  StateDot,
  TABLE,
  Time,
  Toolbar,
  ToolbarEnd,
  countOf,
  share,
  timeValue,
  useSort,
} from '#/components/kit'
import { Tile, Tiles, TilesMenu, useTiles } from '#/components/tiles'
import { Button } from '#/components/ui/button'
import { DropdownMenuItem, DropdownMenuSeparator } from '#/components/ui/dropdown-menu'
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { errorMessage } from '#/instabox/client'
import { useUnpublishPort } from '#/instabox/machine-data-queries'
import { loadPorts } from '#/instabox/loaders'
import { machinesQuery, portsQuery } from '#/instabox/queries'
import { useDashboard } from '#/lib/dashboard'
import { cn } from '#/lib/utils'
import type { Machine, Schemas } from '#/instabox/client'
import type { TileSpec } from '#/components/tiles'

type Port = Schemas['PublicPort']

export const Route = createFileRoute('/_app/ports')({
  loader: loadPorts,
  head: () => ({ meta: [{ title: 'Ports · instabox' }] }),
  component: PortsPage,
})

const TILES = [{ id: 'ports', title: 'Ports', size: 'fill' }] as const satisfies ReadonlyArray<TileSpec>

const GROUPS = [
  { value: 'none', label: 'None', short: 'None' },
  { value: 'machine', label: 'Machine', short: 'Machine' },
  { value: 'access', label: 'Access', short: 'Access' },
]

/** What a port is reached at: the HTTPS URL, or the TLS address of a raw TCP port. */
const linkOf = (p: Port) => (p.protocol === 'tcp' ? p.address : p.url) || ''
const accessOf = (p: Port) => (p.protocol === 'tcp' ? 'Public, TCP' : p.access === 'private' ? 'Private' : 'Public')

interface Row {
  port: Port
  machine: Machine
}

async function copy(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast(`Copied the ${what}`)
  } catch (e) {
    toast.error(`Could not copy the ${what}`, { description: errorMessage(e) })
  }
}

function PortsPage() {
  const { org } = useDashboard()
  const tiles = useTiles('ports', TILES)
  const ports = useQuery(portsQuery)
  const machines = useQuery(machinesQuery)
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState('none')
  const [unpublishing, setUnpublishing] = useState<Row | null>(null)
  const unpublish = useUnpublishPort()

  // The workspace's ports: the API lists those of every machine of the account.
  const rows = useMemo(() => {
    const byId = new Map(
      (machines.data ?? [])
        .filter((m) => m.orgId === org.id && m.state !== 'deleted')
        .map((m) => [m.id, m]),
    )
    return (ports.data ?? []).flatMap((port) => {
      const machine = byId.get(port.machineId)
      return machine ? [{ port, machine }] : []
    })
  }, [ports.data, machines.data, org.id])

  const q = query.trim().toLowerCase()
  const filtered = rows.filter(
    (r) =>
      !q ||
      String(r.port.port).includes(q) ||
      r.port.name.toLowerCase().includes(q) ||
      r.machine.name.toLowerCase().includes(q) ||
      linkOf(r.port).toLowerCase().includes(q),
  )
  const { sorted, ...sortProps } = useSort(
    filtered,
    {
      port: (r: Row) => r.port.port,
      name: (r: Row) => r.port.name,
      machine: (r: Row) => r.machine.name,
      access: (r: Row) => accessOf(r.port),
      created: (r: Row) => timeValue(r.port.createdAt),
    },
    { key: 'machine', dir: 'asc' },
  )
  const groups = useMemo(() => {
    if (!sorted) return []
    if (group === 'none') return [{ key: 'all', label: '', rows: sorted }]
    const map = new Map<string, { key: string; label: string; rows: Array<Row> }>()
    for (const r of sorted) {
      const key = group === 'machine' ? r.machine.id : accessOf(r.port)
      const label = group === 'machine' ? r.machine.name : accessOf(r.port)
      const g = map.get(key) ?? { key, label, rows: [] }
      g.rows.push(r)
      map.set(key, g)
    }
    return [...map.values()].sort((a, b) => a.label.localeCompare(b.label))
  }, [sorted, group])
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set())

  let content
  if (ports.isPending || machines.isPending) content = <Loading />
  else if (ports.isError) content = <ErrorNote error={ports.error} onRetry={() => ports.refetch()} />
  else if (rows.length === 0)
    content = (
      <Empty title="No published ports">
        Publish one from a machine's page: a port of the machine gets a URL.
      </Empty>
    )
  else if (!sorted || sorted.length === 0)
    content = (
      <Empty title="No port matches">
        <Button variant="outline" className="mt-3" onClick={() => setQuery('')}>
          Clear filters
        </Button>
      </Empty>
    )
  else
    content = (
      <Table className={TABLE.fixed}>
        <TableHeader>
          <TableRow className={TABLE.headRow}>
            <SortHead label="Port" column="port" numeric style={share(30)} {...sortProps} />
            <SortHead label="Name" column="name" style={share(60)} {...sortProps} />
            <SortHead label="Machine" column="machine" style={share(80)} {...sortProps} />
            <SortHead
              label="Access"
              column="access"
              className="hidden @lg/tile:table-cell"
              style={share(36)}
              {...sortProps}
            />
            <TableHead className={cn(TABLE.head, 'hidden @2xl/tile:table-cell')} style={share(130)}>
              URL
            </TableHead>
            <SortHead
              label="Published"
              column="created"
              className="hidden @4xl/tile:table-cell"
              style={share(38)}
              {...sortProps}
            />
            <TableHead className={cn(TABLE.head, TABLE.actions)}>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {groups.map((g) => {
            const open = !folded.has(g.key)
            return (
              <Fragment key={g.key}>
                {g.key !== 'all' && (
                  <TableRow className={TABLE.groupRow}>
                    <TableCell className={TABLE.groupCell} />
                    <TableCell className={TABLE.groupCell} colSpan={2}>
                      <GroupToggle
                        open={open}
                        label={g.label}
                        count={g.rows.length}
                        onToggle={() => {
                          const next = new Set(folded)
                          if (open) next.add(g.key)
                          else next.delete(g.key)
                          setFolded(next)
                        }}
                      />
                    </TableCell>
                    <TableCell className={cn(TABLE.groupCell, 'hidden @lg/tile:table-cell')} />
                    <TableCell className={cn(TABLE.groupCell, 'hidden @2xl/tile:table-cell')} />
                    <TableCell className={cn(TABLE.groupCell, 'hidden @4xl/tile:table-cell')} />
                    <TableCell className={TABLE.groupCell} />
                  </TableRow>
                )}
                {open &&
                  g.rows.map((r) => (
                    <PortRow key={r.port.id} row={r} onUnpublish={() => setUnpublishing(r)} />
                  ))}
              </Fragment>
            )
          })}
        </TableBody>
        <TableFooter>
          <TableRow className={TABLE.headRow}>
            <TableCell className={TABLE.foot} colSpan={3}>
              {countOf(sorted.length, rows.length, 'port')} on{' '}
              {new Set(sorted.map((r) => r.machine.id)).size} machines
            </TableCell>
            <TableCell className={cn(TABLE.foot, 'hidden @lg/tile:table-cell')} />
            <TableCell className={cn(TABLE.foot, 'hidden @2xl/tile:table-cell')} />
            <TableCell className={cn(TABLE.foot, 'hidden @4xl/tile:table-cell')} />
            <TableCell className={TABLE.foot} />
          </TableRow>
        </TableFooter>
      </Table>
    )

  return (
    <Page>
      <PageHeader title="Ports" />
      <Toolbar>
        <FilterInput
          aria-label="Filter ports"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <GroupSelect options={GROUPS} value={group} onChange={setGroup} />
        <ToolbarEnd>
          <TilesMenu tiles={tiles} />
        </ToolbarEnd>
      </Toolbar>
      <Tiles tiles={tiles}>
        <Tile id="ports">{content}</Tile>
      </Tiles>
      <ConfirmDialog
        subject={unpublishing}
        title={(r) => `Unpublish port ${r.port.port} of ${r.machine.name}?`}
        description={() => 'Its URL stops answering. Publishing it again gives the same URL.'}
        action="Unpublish port"
        onConfirm={async (r) => {
          try {
            await unpublish.mutateAsync({ id: r.machine.id, port: r.port.port })
            toast(`Unpublished port ${r.port.port} of ${r.machine.name}`)
          } catch (e) {
            toast.error(`Could not unpublish port ${r.port.port}`, { description: errorMessage(e) })
          }
        }}
        onClose={() => setUnpublishing(null)}
      />
    </Page>
  )
}

function PortRow({ row: { port, machine }, onUnpublish }: { row: Row; onUnpublish: () => void }) {
  const link = linkOf(port)
  const http = port.protocol !== 'tcp' && Boolean(port.url)
  // A request to a port of a paused machine resumes it, and a machine that runs is billed.
  const wakes = machine.state !== 'running'
  return (
    <TableRow className={TABLE.row}>
      <TableCell className={cn(TABLE.cell, TABLE.num, 'font-medium')}>{port.port}</TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip)} title={port.appTitle ?? port.name}>
        {port.appTitle ?? port.name}
      </TableCell>
      <TableCell className={TABLE.cell}>
        <span className="flex min-w-0 items-center gap-2">
          <StateDot machine={machine} label={false} className="flex-none" />
          <Link
            to="/machines/$id"
            params={{ id: machine.id }}
            title={`Open ${machine.name}`}
            className="min-w-0 truncate rounded-sm hover:underline"
          >
            {machine.name}
          </Link>
        </span>
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @lg/tile:table-cell')}>
        {accessOf(port)}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, 'hidden @2xl/tile:table-cell')}>
        {!link ? (
          <span className="text-muted-foreground">No URL: public ports are off on this server</span>
        ) : http ? (
          <a
            href={link}
            target="_blank"
            rel="noreferrer"
            title={wakes ? `Opening it resumes ${machine.name}` : link}
            className="font-mono text-muted-foreground hover:text-foreground hover:underline"
          >
            {link.replace(/^https:\/\//, '')}
          </a>
        ) : (
          <span className="font-mono text-muted-foreground">{link}</span>
        )}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @4xl/tile:table-cell')}>
        <Time iso={port.createdAt} />
      </TableCell>
      <TableCell className={TABLE.cell}>
        <RowActions
          name={`port ${port.port}`}
          primary={
            link && (
              <RowButton
                label={`Copy the ${http ? 'URL' : 'address'} of port ${port.port}`}
                onClick={() => void copy(link, http ? 'URL' : 'address')}
              >
                <Copy aria-hidden />
              </RowButton>
            )
          }
        >
          {http && (
            <DropdownMenuItem asChild>
              <a href={link} target="_blank" rel="noreferrer">
                {wakes ? `Open (resumes ${machine.name})` : 'Open in a new tab'}
              </a>
            </DropdownMenuItem>
          )}
          <DropdownMenuItem asChild>
            <Link to="/machines/$id" params={{ id: machine.id }}>
              Open {machine.name}
            </Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={onUnpublish}>
            Unpublish…
          </DropdownMenuItem>
        </RowActions>
      </TableCell>
    </TableRow>
  )
}
