// Snapshots: one table over the full width, of the workspace's own snapshots or
// of the templates a machine can start from; the address says which.
import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import {
  Block,
  Blocks,
  ConfirmDialog,
  Empty,
  ErrorNote,
  FilterInput,
  Loading,
  Page,
  PageHeader,
  Panel,
  Resources,
  RowActions,
  RowButton,
  SortHead,
  TABLE,
  Time,
  Toolbar,
  share,
  timeValue,
  useSort,
} from '#/components/kit'
import { SnapshotName } from '#/components/machine/snapshots'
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
import { bytes } from '#/lib/format'
import {
  SYSTEMS,
  SYSTEM_LABEL,
  systemOfSnapshot,
  systemOfTemplate,
  templatesById,
} from '#/lib/systems'
import { cn } from '#/lib/utils'
import type { Machine, Template } from '#/instabox/client'
import type { System } from '#/lib/systems'
import type { Snapshot } from '#/instabox/snapshot-usage-queries'

export const Route = createFileRoute('/_app/snapshots')({
  loader: loadSnapshots,
  validateSearch: (search: Record<string, unknown>): { view?: 'templates'; system?: System } => ({
    ...(search.view === 'templates' && { view: 'templates' as const }),
    ...(SYSTEMS.includes(search.system as System) && { system: search.system as System }),
  }),
  head: () => ({ meta: [{ title: 'Snapshots · instabox' }] }),
  component: SnapshotsPage,
})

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
  const { view = 'yours', system } = Route.useSearch()
  const { org } = useDashboard()
  const navigate = Route.useNavigate()
  const [query, setQuery] = useState('')
  const snapshots = useQuery(snapshotsQuery)
  const templates = useQuery(templatesQuery(org.id))
  const machines = useQuery({
    ...machinesQuery,
    select: (all) => all.filter((m) => m.orgId === org.id && m.state !== 'deleted'),
  })
  const byId = useMemo(() => templatesById(templates.data), [templates.data])
  const uses = useMemo(() => usesOf(machines.data), [machines.data])

  // Both lists follow the filters, so that the counts say what the other view holds.
  const yours = snapshots.data?.filter((s) => s.orgId === org.id)
  const foundYours = yours?.filter(
    (s) =>
      (matches(s.name, query) || matches(s.template.id, query)) &&
      (!system || systemOfSnapshot(s, byId) === system),
  )
  const foundTemplates = templates.data?.filter(
    (t) =>
      (matches(t.id, query) || matches(t.description ?? '', query)) &&
      (!system || systemOfTemplate(t) === system),
  )
  const clear = () => {
    setQuery('')
    navigate({ search: view === 'templates' ? { view } : {}, replace: true })
  }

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
          aria-label="Show"
          value={view}
          className="w-full @xl/page:w-auto [&>*]:flex-auto @xl/page:[&>*]:flex-none"
          onValueChange={(next) => {
            if (next) navigate({ search: { ...(next === 'templates' && { view: next }), system } })
          }}
        >
          <ToggleGroupItem value="yours">
            Yours <Count n={foundYours?.length} />
          </ToggleGroupItem>
          <ToggleGroupItem value="templates">
            Templates <Count n={foundTemplates?.length} />
          </ToggleGroupItem>
        </ToggleGroup>
        <ToggleGroup
          type="single"
          variant="outline"
          aria-label="System"
          value={system ?? 'all'}
          className="w-full @xl/page:w-auto [&>*]:flex-auto @xl/page:[&>*]:flex-none"
          onValueChange={(next) => {
            if (!next) return
            navigate({
              search: (prev) => ({ ...prev, system: next === 'all' ? undefined : (next as System) }),
              replace: true,
            })
          }}
        >
          <ToggleGroupItem value="all">All</ToggleGroupItem>
          {SYSTEMS.map((s) => (
            <ToggleGroupItem key={s} value={s}>
              {SYSTEM_LABEL[s]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Toolbar>
      <Blocks fill>
        <Block>
          <Panel>
            {view === 'templates' ? (
              templates.isPending ? (
                <Loading />
              ) : templates.isError ? (
                <ErrorNote error={templates.error} onRetry={() => templates.refetch()} />
              ) : templates.data.length === 0 ? (
                <Empty title="No templates" />
              ) : !foundTemplates?.length ? (
                <NoMatch what="template" onClear={clear} />
              ) : (
                <TemplatesTable templates={foundTemplates} uses={uses} />
              )
            ) : snapshots.isPending ? (
              <Loading />
            ) : snapshots.isError ? (
              <ErrorNote error={snapshots.error} onRetry={() => snapshots.refetch()} />
            ) : !yours?.length ? (
              <Empty title="No snapshots">Save one on a machine's page.</Empty>
            ) : !foundYours?.length ? (
              <NoMatch what="snapshot" onClear={clear} />
            ) : (
              <SnapshotsTable snapshots={foundYours} byId={byId} uses={uses} machines={machines.data} />
            )}
          </Panel>
        </Block>
      </Blocks>
    </Page>
  )
}

function Count({ n }: { n: number | undefined }) {
  if (n === undefined) return null
  return <span className="text-xs font-normal text-subtle-foreground tabular-nums">{n}</span>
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

/** How often a snapshot or a template was used: the title of its last use. */
const usedTitle = (use: Use | undefined) =>
  use && `${use.count} ${use.count === 1 ? 'machine' : 'machines'} made from it`

function SnapshotsTable({
  snapshots,
  byId,
  uses,
  machines,
}: {
  snapshots: Array<Snapshot>
  byId: ById
  uses: Uses
  machines: Array<Machine> | undefined
}) {
  const remove = useDeleteSnapshot()
  const [deleting, setDeleting] = useState<Snapshot | null>(null)
  const names = useMemo(() => new Map((machines ?? []).map((m) => [m.id, m.name])), [machines])

  const sort = useMemo(
    () => ({
      name: (s: Snapshot) => s.name,
      system: (s: Snapshot) => SYSTEM_LABEL[systemOfSnapshot(s, byId)],
      from: (s: Snapshot) => names.get(s.sourceMachineId) ?? '',
      machine: (s: Snapshot) =>
        s.defaultSpec ? s.defaultSpec.vcpus * 1e6 + s.defaultSpec.memMiB : undefined,
      stored: storedOf,
      used: (s: Snapshot) => lastUsed(uses, `s:${s.id}`),
      created: (s: Snapshot) => timeValue(s.createdAt),
    }),
    [byId, names, uses],
  )
  const { sorted, ...sortProps } = useSort(snapshots, sort, { key: 'created', dir: 'desc' })

  return (
    <>
      <Table className={TABLE.fixed}>
        <TableHeader>
          <TableRow className={TABLE.headRow}>
            <SortHead label="Name" column="name" style={share(100)} {...sortProps} />
            <SortHead
              label="System"
              column="system"
              className="hidden @xl/block:table-cell"
              style={share(40)}
              {...sortProps}
            />
            <SortHead
              label="Saved from"
              column="from"
              className="hidden @3xl/block:table-cell"
              style={share(72)}
              {...sortProps}
            />
            <SortHead
              label="Machine size"
              column="machine"
              className="hidden @5xl/block:table-cell"
              style={share(84)}
              {...sortProps}
            />
            <SortHead
              label="Size"
              column="stored"
              numeric
              className="hidden @2xl/block:table-cell"
              style={share(34)}
              {...sortProps}
            />
            <SortHead
              label="Last used"
              column="used"
              className="hidden @lg/block:table-cell"
              title="When a machine was last made from it"
              style={share(50)}
              {...sortProps}
            />
            <SortHead
              label="Created"
              column="created"
              className="hidden @sm/block:table-cell"
              style={share(50)}
              {...sortProps}
            />
            <TableHead className={cn(TABLE.head, TABLE.actions)}>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(sorted ?? []).map((s) => (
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
        {/* The count is in "Yours"; the foot has the sum of the sizes, where that column shows. */}
        <TableFooter className="hidden @2xl/block:table-footer-group">
          <TableRow className={TABLE.headRow}>
            <TableCell className={TABLE.foot}>Total</TableCell>
            <TableCell className={TABLE.foot} />
            <TableCell className={cn(TABLE.foot, 'hidden @3xl/block:table-cell')} />
            <TableCell className={cn(TABLE.foot, 'hidden @5xl/block:table-cell')} />
            <TableCell className={cn(TABLE.foot, TABLE.num)}>
              {bytes(snapshots.reduce((sum, s) => sum + storedOf(s), 0))}
            </TableCell>
            <TableCell className={TABLE.foot} />
            <TableCell className={TABLE.foot} />
            <TableCell className={TABLE.foot} />
          </TableRow>
        </TableFooter>
      </Table>
      <ConfirmDialog
        subject={deleting}
        title={(s) => `Delete ${s.name}?`}
        description={() => 'Machines made from it stay. This cannot be undone.'}
        action="Delete snapshot"
        onConfirm={async (s) => {
          try {
            await remove.mutateAsync(s)
            toast(`Deleted ${s.name}`)
          } catch (error) {
            toast.error(`Could not delete ${s.name}`, { description: errorMessage(error) })
          }
        }}
        onClose={() => setDeleting(null)}
      />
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
  return (
    <TableRow className={TABLE.row}>
      <TableCell className={TABLE.cell}>
        <SnapshotName snapshot={s} time="@sm/block:hidden" />
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @xl/block:table-cell')}>
        {SYSTEM_LABEL[system]}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.clip, 'hidden @3xl/block:table-cell')}>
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
        className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @5xl/block:table-cell')}
      >
        {s.defaultSpec && (
          <Resources spec={s.defaultSpec} diskGiB={s.defaultSpec.persistentDiskGiB} />
        )}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.num, 'hidden @2xl/block:table-cell')}>
        {bytes(storedOf(s))}
      </TableCell>
      <TableCell
        className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @lg/block:table-cell')}
        title={usedTitle(use)}
      >
        {use && <Time iso={use.last} />}
      </TableCell>
      <TableCell
        className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @sm/block:table-cell')}
      >
        <Time iso={s.createdAt} />
      </TableCell>
      <TableCell className={TABLE.cell}>
        <RowActions
          name={s.name}
          primary={
            s.status === 'ready' && (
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

function TemplatesTable({ templates, uses }: { templates: Array<Template>; uses: Uses }) {
  const navigate = useNavigate()
  const sort = useMemo(
    () => ({
      name: (t: Template) => t.id,
      system: (t: Template) => SYSTEM_LABEL[systemOfTemplate(t)],
      machine: (t: Template) => t.defaultSpec.vcpus * 1e6 + t.defaultSpec.memMiB,
      used: (t: Template) => lastUsed(uses, `t:${t.id}`),
    }),
    [uses],
  )
  const { sorted, ...sortProps } = useSort(templates, sort, { key: 'name', dir: 'asc' })

  return (
    <Table className={TABLE.fixed}>
      <TableHeader>
        <TableRow className={TABLE.headRow}>
          <SortHead label="Name" column="name" style={share(100)} {...sortProps} />
          <TableHead className={cn(TABLE.head, 'hidden @5xl/block:table-cell')} style={share(200)}>
            Description
          </TableHead>
          <SortHead label="System" column="system" style={share(52)} {...sortProps} />
          <SortHead
            label="Machine size"
            column="machine"
            className="hidden @3xl/block:table-cell"
            style={share(100)}
            {...sortProps}
          />
          <SortHead
            label="Last used"
            column="used"
            className="hidden @lg/block:table-cell"
            title="When a machine of this workspace was last made from it"
            style={share(56)}
            {...sortProps}
          />
          <TableHead className={cn(TABLE.head, TABLE.actions)}>
            <span className="sr-only">Actions</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {(sorted ?? []).map((t) => {
          const use = uses.get(`t:${t.id}`)
          return (
            <TableRow key={t.id} className={TABLE.row}>
              <TableCell className={cn(TABLE.cell, TABLE.clip)} title={t.description ?? t.id}>
                <span className="font-medium">{t.id}</span>
              </TableCell>
              <TableCell
                className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @5xl/block:table-cell')}
                title={t.description}
              >
                {t.description}
              </TableCell>
              <TableCell className={cn(TABLE.cell, TABLE.clip, 'text-muted-foreground')}>
                {SYSTEM_LABEL[systemOfTemplate(t)]}
              </TableCell>
              <TableCell
                className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @3xl/block:table-cell')}
              >
                <Resources spec={t.defaultSpec} diskGiB={t.defaultSpec.persistentDiskGiB} />
              </TableCell>
              <TableCell
                className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @lg/block:table-cell')}
                title={usedTitle(use)}
              >
                {use && <Time iso={use.last} />}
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
    </Table>
  )
}
