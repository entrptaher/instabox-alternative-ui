import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import {
  Empty,
  ErrorNote,
  FilterInput,
  Loading,
  Page,
  PageHeader,
  Resources,
  RowActions,
  RowButton,
  SortHead,
  Spinner,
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
import type { TileSpec } from '#/components/tiles'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#/components/ui/alert-dialog'
import { Button } from '#/components/ui/button'
import { DropdownMenuItem } from '#/components/ui/dropdown-menu'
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
import { loadSnapshots } from '#/instabox/loaders'
import { machinesQuery, templatesQuery } from '#/instabox/queries'
import {
  snapshotsQuery,
  useDeleteSnapshot,
} from '#/instabox/snapshot-usage-queries'
import { useDashboard } from '#/lib/dashboard'
import { bytes, capitalize } from '#/lib/format'
import {
  SYSTEMS,
  SYSTEM_LABEL,
  systemOfSnapshot,
  systemOfTemplate,
  templatesById,
} from '#/lib/systems'
import { cn } from '#/lib/utils'
import type { MouseEvent } from 'react'
import type { Machine, Template } from '#/instabox/client'
import type { System } from '#/lib/systems'
import type { Snapshot } from '#/instabox/snapshot-usage-queries'

export const Route = createFileRoute('/_app/snapshots')({
  loader: loadSnapshots,
  validateSearch: (search: Record<string, unknown>): { system?: System } =>
    SYSTEMS.includes(search.system as System) ? { system: search.system as System } : {},
  head: () => ({ meta: [{ title: 'Snapshots · instabox' }] }),
  component: SnapshotsPage,
})

// Both views side by side: the workspace's snapshots, and the templates a
// machine can start from, each a table that scrolls inside its tile.
const TILES = [
  { id: 'snapshots', title: 'Your snapshots', size: 'fill', span: 7 },
  { id: 'templates', title: 'Templates', size: 'fill', column: 1, span: 5 },
] as const satisfies ReadonlyArray<TileSpec>

/** How many machines a snapshot or a template made, and when the newest was made: its last use. */
interface Use {
  count: number
  last: string
}

function usesOf(machines: Array<Machine> | undefined) {
  const map = new Map<string, Use>()
  for (const m of machines ?? []) {
    for (const key of [`t:${m.template.id}`, m.snapshot ? `s:${m.snapshot.id}` : null]) {
      if (!key) continue
      const was = map.get(key)
      map.set(key, {
        count: (was?.count ?? 0) + 1,
        last: !was || m.createdAt > was.last ? m.createdAt : was.last,
      })
    }
  }
  return map
}

function SnapshotsPage() {
  const { system } = Route.useSearch()
  const { org } = useDashboard()
  const tiles = useTiles('snapshots', TILES)
  const navigate = Route.useNavigate()
  const [query, setQuery] = useState('')
  const templates = useQuery(templatesQuery(org.id))
  const machines = useQuery({
    ...machinesQuery,
    select: (all) => all.filter((m) => m.orgId === org.id && m.state !== 'deleted'),
  })
  const byId = useMemo(() => templatesById(templates.data), [templates.data])
  const uses = useMemo(() => usesOf(machines.data), [machines.data])

  return (
    <Page>
      <PageHeader title="Snapshots" />
      <Toolbar>
        <FilterInput
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Filter snapshots and templates"
        />
        <ToggleGroup
          type="single"
          variant="outline"
          aria-label="System"
          value={system ?? 'all'}
          className="w-full sm:w-auto [&>*]:flex-auto sm:[&>*]:flex-none"
          onValueChange={(next) => {
            if (!next) return
            navigate({ search: next === 'all' ? {} : { system: next as System }, replace: true })
          }}
        >
          <ToggleGroupItem value="all">All</ToggleGroupItem>
          {SYSTEMS.map((s) => (
            <ToggleGroupItem key={s} value={s}>
              {SYSTEM_LABEL[s]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <ToolbarEnd>
          <TilesMenu tiles={tiles} />
        </ToolbarEnd>
      </Toolbar>
      <Tiles tiles={tiles}>
        <Tile id="snapshots">
          <SnapshotsPanel
            query={query}
            system={system}
            byId={byId}
            uses={uses}
            machines={machines.data}
            onClear={() => {
              setQuery('')
              navigate({ search: {}, replace: true })
            }}
          />
        </Tile>
        <Tile id="templates">
          <TemplatesPanel
            query={query}
            system={system}
            uses={uses}
            onClear={() => {
              setQuery('')
              navigate({ search: {}, replace: true })
            }}
          />
        </Tile>
      </Tiles>
    </Page>
  )
}

const matches = (name: string, query: string) =>
  name.toLowerCase().includes(query.trim().toLowerCase())

const storedOf = (s: Snapshot) => s.rootSizeBytes + (s.dataSizeBytes ?? 0)

function NoMatch({ what, onClear }: { what: string; onClear: () => void }) {
  return (
    <Empty title={`No ${what} matches`}>
      <Button variant="outline" className="mt-3" onClick={onClear}>
        Clear filters
      </Button>
    </Empty>
  )
}

type Uses = ReadonlyMap<string, Use>
type ById = ReturnType<typeof templatesById>

const lastUsed = (uses: Uses, key: string) => timeValue(uses.get(key)?.last)

function SnapshotsPanel({
  query,
  system,
  byId,
  uses,
  machines,
  onClear,
}: {
  query: string
  system: System | undefined
  byId: ById
  uses: Uses
  machines: Array<Machine> | undefined
  onClear: () => void
}) {
  const { org } = useDashboard()
  const snapshots = useQuery(snapshotsQuery)
  const [deleting, setDeleting] = useState<Snapshot | null>(null)
  const names = useMemo(() => new Map((machines ?? []).map((m) => [m.id, m.name])), [machines])

  const sort = useMemo(
    () => ({
      name: (s: Snapshot) => s.name,
      system: (s: Snapshot) => SYSTEM_LABEL[systemOfSnapshot(s, byId)],
      from: (s: Snapshot) => names.get(s.sourceMachineId) ?? '',
      resources: (s: Snapshot) =>
        s.defaultSpec ? s.defaultSpec.vcpus * 1e6 + s.defaultSpec.memMiB : undefined,
      stored: storedOf,
      used: (s: Snapshot) => lastUsed(uses, `s:${s.id}`),
      created: (s: Snapshot) => timeValue(s.createdAt),
    }),
    [byId, names, uses],
  )

  const yours = snapshots.data?.filter((s) => s.orgId === org.id)
  const filtered = yours?.filter(
    (s) =>
      (matches(s.name, query) || matches(s.template.id, query)) &&
      (!system || systemOfSnapshot(s, byId) === system),
  )
  const { sorted, ...sortProps } = useSort(filtered, sort, { key: 'created', dir: 'desc' })

  return (
    <>
      {snapshots.isPending ? (
        <Loading />
      ) : snapshots.isError ? (
        <ErrorNote error={snapshots.error} onRetry={() => snapshots.refetch()} />
      ) : !yours || yours.length === 0 ? (
        <Empty title="No snapshots">Save one from a machine's page.</Empty>
      ) : !sorted || sorted.length === 0 ? (
        <NoMatch what="snapshot" onClear={onClear} />
      ) : (
        <Table className={TABLE.fixed}>
          <TableHeader>
            <TableRow className={TABLE.headRow}>
              <SortHead label="Name" column="name" style={share(100)} {...sortProps} />
              <SortHead
                label="System"
                column="system"
                className="hidden @lg/tile:table-cell"
                style={share(40)}
                {...sortProps}
              />
              <SortHead
                label="From"
                column="from"
                className="hidden @xl/tile:table-cell"
                style={share(70)}
                {...sortProps}
              />
              <SortHead
                label="Resources"
                column="resources"
                className="hidden @4xl/tile:table-cell"
                style={share(70)}
                {...sortProps}
              />
              <SortHead
                label="Stored"
                column="stored"
                numeric
                className="hidden @2xl/tile:table-cell"
                style={share(35)}
                {...sortProps}
              />
              <SortHead
                label="Last used"
                column="used"
                className="hidden @md/tile:table-cell"
                title="When a machine was last made from it"
                style={share(50)}
                {...sortProps}
              />
              <SortHead label="Created" column="created" style={share(48)} {...sortProps} />
              <TableHead className={cn(TABLE.head, TABLE.actions)}>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.map((s) => (
              <SnapshotRow
                key={s.id}
                snapshot={s}
                system={systemOfSnapshot(s, byId)}
                from={names.get(s.sourceMachineId)}
                use={uses.get(`s:${s.id}`)}
                onDelete={() => setDeleting(s)}
              />
            ))}
          </TableBody>
          <TableFooter>
            <TableRow className={TABLE.headRow}>
              <TableCell className={TABLE.foot}>
                {countOf(sorted.length, yours.length, 'snapshot')}
              </TableCell>
              <TableCell className={cn(TABLE.foot, 'hidden @lg/tile:table-cell')} />
              <TableCell className={cn(TABLE.foot, 'hidden @xl/tile:table-cell')} />
              <TableCell className={cn(TABLE.foot, 'hidden @4xl/tile:table-cell')} />
              <TableCell className={cn(TABLE.foot, TABLE.num, 'hidden @2xl/tile:table-cell')}>
                {bytes(sorted.reduce((sum, s) => sum + storedOf(s), 0))}
              </TableCell>
              <TableCell className={cn(TABLE.foot, 'hidden @md/tile:table-cell')} />
              <TableCell className={TABLE.foot} />
              <TableCell className={TABLE.foot} />
            </TableRow>
          </TableFooter>
        </Table>
      )}
      <DeleteSnapshot snapshot={deleting} onClose={() => setDeleting(null)} />
    </>
  )
}

function SnapshotRow({
  snapshot: s,
  system,
  from,
  use,
  onDelete,
}: {
  snapshot: Snapshot
  system: System
  /** The name of the machine it was saved from; absent: that machine is deleted. */
  from: string | undefined
  use: Use | undefined
  onDelete: () => void
}) {
  const navigate = useNavigate()
  const ready = s.status === 'ready'
  return (
    <TableRow className={TABLE.row}>
      <TableCell className={TABLE.cell}>
        <span className="flex min-w-0 items-center gap-2">
          <span title={s.name} className="truncate font-medium">
            {s.name}
          </span>
          {!ready && (
            <span className="flex-none text-muted-foreground">
              {capitalize(s.status)}
            </span>
          )}
        </span>
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @lg/tile:table-cell')}>
        {SYSTEM_LABEL[system]}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, 'hidden @xl/tile:table-cell')}>
        {from ? (
          <Link
            to="/machines/$id"
            params={{ id: s.sourceMachineId }}
            title={`Open ${from}`}
            className="rounded-sm hover:underline"
          >
            {from}
          </Link>
        ) : (
          <span className="text-muted-foreground" title="The machine it was saved from is deleted">
            Deleted
          </span>
        )}
      </TableCell>
      <TableCell
        className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @4xl/tile:table-cell')}
      >
        {s.defaultSpec && (
          <Resources spec={s.defaultSpec} diskGiB={s.defaultSpec.persistentDiskGiB} />
        )}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.num, 'hidden @2xl/tile:table-cell')}>
        {bytes(storedOf(s))}
      </TableCell>
      <TableCell
        className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @md/tile:table-cell')}
        title={use ? `${use.count} ${use.count === 1 ? 'machine' : 'machines'} made from it` : undefined}
      >
        {use ? <Time iso={use.last} /> : <span className="text-subtle-foreground">Never</span>}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, 'text-muted-foreground')}>
        <Time iso={s.createdAt} />
      </TableCell>
      <TableCell className={TABLE.cell}>
        <RowActions
          name={s.name}
          primary={
            ready && (
              <RowButton
                label={`New machine from ${s.name}`}
                onClick={() => navigate({ to: '/machines/new', search: { snapshot: s.id } })}
              >
                <Plus aria-hidden />
              </RowButton>
            )
          }
        >
          <DropdownMenuItem
            onSelect={async () => {
              try {
                await navigator.clipboard.writeText(s.id)
                toast('Copied the ID')
              } catch (e) {
                toast.error('Could not copy the ID', { description: errorMessage(e) })
              }
            }}
          >
            Copy ID
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onSelect={onDelete}>
            Delete…
          </DropdownMenuItem>
        </RowActions>
      </TableCell>
    </TableRow>
  )
}

function DeleteSnapshot({
  snapshot,
  onClose,
}: {
  snapshot: Snapshot | null
  onClose: () => void
}) {
  const remove = useDeleteSnapshot()
  // The last snapshot stays on screen while the dialog fades out.
  const [shown, setShown] = useState<Snapshot | null>(null)
  if (snapshot && snapshot !== shown) setShown(snapshot)

  const confirm = async (e: MouseEvent) => {
    // The dialog stays open until the API has answered.
    e.preventDefault()
    if (!shown) return
    try {
      await remove.mutateAsync(shown)
      toast(`Deleted ${shown.name}`)
    } catch (error) {
      toast.error(`Could not delete ${shown.name}`, {
        description: errorMessage(error),
      })
    }
    onClose()
  }

  return (
    <AlertDialog
      open={!!snapshot}
      onOpenChange={(next) => !next && !remove.isPending && onClose()}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">
            Delete {shown?.name}?
          </AlertDialogTitle>
          <AlertDialogDescription>Machines made from it stay.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={remove.isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={remove.isPending}
            aria-busy={remove.isPending}
            onClick={confirm}
          >
            {remove.isPending && <Spinner />}
            Delete snapshot
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function TemplatesPanel({
  query,
  system,
  uses,
  onClear,
}: {
  query: string
  system: System | undefined
  uses: Uses
  onClear: () => void
}) {
  const { org } = useDashboard()
  const templates = useQuery(templatesQuery(org.id))
  const navigate = useNavigate()

  const sort = useMemo(
    () => ({
      name: (t: Template) => t.id,
      system: (t: Template) => SYSTEM_LABEL[systemOfTemplate(t)],
      resources: (t: Template) => t.defaultSpec.vcpus * 1e6 + t.defaultSpec.memMiB,
      used: (t: Template) => lastUsed(uses, `t:${t.id}`),
    }),
    [uses],
  )
  const filtered = templates.data?.filter(
    (t) =>
      (matches(t.id, query) || matches(t.description ?? '', query)) &&
      (!system || systemOfTemplate(t) === system),
  )
  const { sorted, ...sortProps } = useSort(filtered, sort, { key: 'name', dir: 'asc' })

  return templates.isPending ? (
    <Loading />
  ) : templates.isError ? (
    <ErrorNote error={templates.error} onRetry={() => templates.refetch()} />
  ) : !templates.data || templates.data.length === 0 ? (
    <Empty title="No templates" />
  ) : !sorted || sorted.length === 0 ? (
    <NoMatch what="template" onClear={onClear} />
  ) : (
    <Table className={TABLE.fixed}>
      <TableHeader>
        <TableRow className={TABLE.headRow}>
          <SortHead label="Name" column="name" style={share(100)} {...sortProps} />
          <SortHead label="System" column="system" style={share(45)} {...sortProps} />
          <SortHead
            label="Resources"
            column="resources"
            className="hidden @2xl/tile:table-cell"
            style={share(80)}
            {...sortProps}
          />
          <SortHead
            label="Last used"
            column="used"
            className="hidden @md/tile:table-cell"
            title="When a machine of this workspace was last made from it"
            style={share(55)}
            {...sortProps}
          />
          <TableHead className={cn(TABLE.head, TABLE.actions)}>
            <span className="sr-only">Actions</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {sorted.map((t) => {
          const use = uses.get(`t:${t.id}`)
          return (
            <TableRow key={t.id} className={TABLE.row}>
              <TableCell className={cn(TABLE.cell, TABLE.clip)} title={t.description ?? t.id}>
                <span className="font-medium">{t.id}</span>
              </TableCell>
              <TableCell className={cn(TABLE.cell, TABLE.clip, 'text-muted-foreground')}>
                {SYSTEM_LABEL[systemOfTemplate(t)]}
              </TableCell>
              <TableCell
                className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @2xl/tile:table-cell')}
              >
                <Resources spec={t.defaultSpec} diskGiB={t.defaultSpec.persistentDiskGiB} />
              </TableCell>
              <TableCell
                className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @md/tile:table-cell')}
                title={use ? `${use.count} ${use.count === 1 ? 'machine' : 'machines'} made from it` : undefined}
              >
                {use ? <Time iso={use.last} /> : <span className="text-subtle-foreground">Never</span>}
              </TableCell>
              <TableCell className={TABLE.cell}>
                <RowActions
                  name={t.id}
                  primary={
                    <RowButton
                      label={`New machine from ${t.id}`}
                      onClick={() => navigate({ to: '/machines/new', search: { template: t.id } })}
                    >
                      <Plus aria-hidden />
                    </RowButton>
                  }
                />
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
      <TableFooter>
        <TableRow className={TABLE.headRow}>
          <TableCell className={TABLE.foot}>
            {countOf(sorted.length, templates.data.length, 'template')}
          </TableCell>
          <TableCell className={TABLE.foot} />
          <TableCell className={cn(TABLE.foot, 'hidden @2xl/tile:table-cell')} />
          <TableCell className={cn(TABLE.foot, 'hidden @md/tile:table-cell')} />
          <TableCell className={TABLE.foot} />
        </TableRow>
      </TableFooter>
    </Table>
  )
}
