import { useQuery } from '@tanstack/react-query'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { ArrowUpRight, Plus } from 'lucide-react'
import { useState } from 'react'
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
  countOf,
  share,
  timeValue,
  useSort,
} from '#/components/kit'
import { Tile, Tiles, useTiles } from '#/components/tiles'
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
import { templatesQuery } from '#/instabox/queries'
import {
  snapshotsQuery,
  useDeleteSnapshot,
} from '#/instabox/snapshot-usage-queries'
import { useDashboard } from '#/lib/dashboard'
import { bytes, capitalize } from '#/lib/format'
import { cn } from '#/lib/utils'
import type { MouseEvent } from 'react'
import type { Template } from '#/instabox/client'
import type { Snapshot } from '#/instabox/snapshot-usage-queries'

type View = 'yours' | 'templates'

export const Route = createFileRoute('/_app/snapshots')({
  loader: loadSnapshots,
  validateSearch: (search: Record<string, unknown>): { view?: View } =>
    search.view === 'templates' ? { view: 'templates' } : {},
  head: () => ({ meta: [{ title: 'Snapshots · instabox' }] }),
  component: SnapshotsPage,
})

// One tile: the user's snapshots, or the templates, over the frame's width.
const TILES = [
  { id: 'snapshots', title: 'Snapshots', size: 'fill' },
] as const satisfies ReadonlyArray<TileSpec>

function SnapshotsPage() {
  const { view = 'yours' } = Route.useSearch()
  const tiles = useTiles('snapshots', TILES)
  const navigate = Route.useNavigate()
  const [query, setQuery] = useState('')

  return (
    <Page>
      <PageHeader title="Snapshots" />
      <Toolbar>
        <FilterInput
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label={view === 'templates' ? 'Filter templates' : 'Filter snapshots'}
        />
        <ToggleGroup
          type="single"
          variant="outline"
          aria-label="View"
          value={view}
          onValueChange={(next) => {
            if (!next) return
            navigate({
              search: next === 'templates' ? { view: 'templates' } : {},
              replace: true,
            })
          }}
        >
          <ToggleGroupItem value="yours">Yours</ToggleGroupItem>
          <ToggleGroupItem value="templates">Templates</ToggleGroupItem>
        </ToggleGroup>
      </Toolbar>
      <Tiles tiles={tiles}>
        <Tile id="snapshots">
          {view === 'templates' ? (
            <TemplatesPanel query={query} onClear={() => setQuery('')} />
          ) : (
            <SnapshotsPanel query={query} onClear={() => setQuery('')} />
          )}
        </Tile>
      </Tiles>
    </Page>
  )
}

const matches = (name: string, query: string) =>
  name.toLowerCase().includes(query.trim().toLowerCase())

const storedOf = (s: Snapshot) => s.rootSizeBytes + (s.dataSizeBytes ?? 0)

const SNAPSHOT_SORT = {
  name: (s: Snapshot) => s.name,
  template: (s: Snapshot) => s.template.id,
  resources: (s: Snapshot) =>
    s.defaultSpec ? s.defaultSpec.vcpus * 1e6 + s.defaultSpec.memMiB : undefined,
  stored: storedOf,
  created: (s: Snapshot) => timeValue(s.createdAt),
}

function NoMatch({ what, onClear }: { what: string; onClear: () => void }) {
  return (
    <Empty title={`No ${what} matches`}>
      <Button variant="outline" className="mt-3" onClick={onClear}>
        Clear filters
      </Button>
    </Empty>
  )
}

function SnapshotsPanel({ query, onClear }: { query: string; onClear: () => void }) {
  const { org } = useDashboard()
  const snapshots = useQuery(snapshotsQuery)
  const [deleting, setDeleting] = useState<Snapshot | null>(null)

  const yours = snapshots.data?.filter((s) => s.orgId === org.id)
  const filtered = yours?.filter((s) => matches(s.name, query))
  const { sorted, ...sortProps } = useSort(filtered, SNAPSHOT_SORT, {
    key: 'created',
    dir: 'desc',
  })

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
                label="Template"
                column="template"
                className="hidden lg:table-cell"
                style={share(55)}
                {...sortProps}
              />
              <SortHead
                label="Resources"
                column="resources"
                className="hidden md:table-cell"
                style={share(70)}
                {...sortProps}
              />
              <SortHead
                label="Stored"
                column="stored"
                numeric
                className="hidden md:table-cell"
                style={share(35)}
                {...sortProps}
              />
              <SortHead label="Created" column="created" style={share(40)} {...sortProps} />
              <TableHead className={cn(TABLE.head, TABLE.actions)}>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.map((s) => (
              <SnapshotRow key={s.id} snapshot={s} onDelete={() => setDeleting(s)} />
            ))}
          </TableBody>
          <TableFooter>
            <TableRow className={TABLE.headRow}>
              <TableCell className={TABLE.foot}>
                {countOf(sorted.length, yours.length, 'snapshot')}
              </TableCell>
              <TableCell className={cn(TABLE.foot, 'hidden lg:table-cell')} />
              <TableCell className={cn(TABLE.foot, 'hidden md:table-cell')} />
              <TableCell className={cn(TABLE.foot, TABLE.num, 'hidden md:table-cell')}>
                {bytes(sorted.reduce((sum, s) => sum + storedOf(s), 0))}
              </TableCell>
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
  onDelete,
}: {
  snapshot: Snapshot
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
      <TableCell
        className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground lg:table-cell')}
      >
        {s.template.id}
      </TableCell>
      <TableCell
        className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground md:table-cell')}
      >
        {s.defaultSpec && (
          <Resources spec={s.defaultSpec} diskGiB={s.defaultSpec.persistentDiskGiB} />
        )}
      </TableCell>
      <TableCell className={cn(TABLE.cell, TABLE.num, 'hidden md:table-cell')}>
        {bytes(storedOf(s))}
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
                onClick={() =>
                  navigate({ to: '/machines', search: { new: '1', snapshot: s.id } })
                }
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

const SYSTEMS: Record<NonNullable<Template['os']>, string> = {
  linux: 'Linux',
  macos: 'macOS',
  windows: 'Windows',
}

const TEMPLATE_SORT = {
  name: (t: Template) => t.id,
  system: (t: Template) => SYSTEMS[t.os ?? 'linux'],
  description: (t: Template) => t.description,
  resources: (t: Template) => t.defaultSpec.vcpus * 1e6 + t.defaultSpec.memMiB,
}

function TemplatesPanel({ query, onClear }: { query: string; onClear: () => void }) {
  const { org } = useDashboard()
  const templates = useQuery(templatesQuery(org.id))
  const navigate = useNavigate()

  const filtered = templates.data?.filter((t) => matches(t.id, query))
  const { sorted, ...sortProps } = useSort(filtered, TEMPLATE_SORT, {
    key: 'name',
    dir: 'asc',
  })

  return (
    <>
      {templates.isPending ? (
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
              <SortHead label="Name" column="name" style={share(60)} {...sortProps} />
              <SortHead label="System" column="system" style={share(35)} {...sortProps} />
              <SortHead
                label="Description"
                column="description"
                className="hidden sm:table-cell"
                style={share(120)}
                {...sortProps}
              />
              <SortHead
                label="Resources"
                column="resources"
                className="hidden md:table-cell"
                style={share(60)}
                {...sortProps}
              />
              <TableHead className={cn(TABLE.head, TABLE.actions)}>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.map((t) => {
              const os = t.os ?? 'linux'
              const creatable = os === 'linux' && !t.gpu && !t.pool
              return (
                <TableRow key={t.id} className={TABLE.row}>
                  <TableCell className={cn(TABLE.cell, TABLE.clip, 'font-medium')}>
                    <span title={t.id}>{t.id}</span>
                  </TableCell>
                  <TableCell className={cn(TABLE.cell, TABLE.clip, 'text-muted-foreground')}>
                    {SYSTEMS[os]}
                    {t.gpu && ' · GPU'}
                  </TableCell>
                  <TableCell
                    className={cn(
                      TABLE.cell,
                      TABLE.clip,
                      'hidden text-muted-foreground sm:table-cell',
                    )}
                  >
                    {t.description && <span title={t.description}>{t.description}</span>}
                  </TableCell>
                  <TableCell
                    className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground md:table-cell')}
                  >
                    <Resources spec={t.defaultSpec} diskGiB={t.defaultSpec.persistentDiskGiB} />
                  </TableCell>
                  <TableCell className={TABLE.cell}>
                    <RowActions
                      name={t.id}
                      primary={
                        creatable ? (
                          <RowButton
                            label={`New machine from ${t.id}`}
                            onClick={() =>
                              navigate({
                                to: '/machines',
                                search: { new: '1', template: t.id },
                              })
                            }
                          >
                            <Plus aria-hidden />
                          </RowButton>
                        ) : (
                          // This dashboard cannot create it: the official dashboard can.
                          <RowButton
                            label={`Create ${t.id} in the official dashboard`}
                            href="https://dashboard.instabox.sh/machines"
                          >
                            <ArrowUpRight aria-hidden />
                          </RowButton>
                        )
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
              <TableCell className={cn(TABLE.foot, 'hidden sm:table-cell')} />
              <TableCell className={cn(TABLE.foot, 'hidden md:table-cell')} />
              <TableCell className={TABLE.foot} />
            </TableRow>
          </TableFooter>
        </Table>
      )}
    </>
  )
}
