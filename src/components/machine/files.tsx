// The Files view: the machine's files beside how full its disks are, both
// tiles. A read runs in the machine like a command, so it is made when the
// user opens a folder or a file, or presses Refresh: never on a timer.
import { useQuery } from '@tanstack/react-query'
import { ArrowUp, File, Folder, Link2 } from 'lucide-react'
import { useState } from 'react'
import {
  CopyButton,
  Empty,
  ErrorNote,
  Loading,
  SortHead,
  TABLE,
  Time,
  share,
  timeValue,
  useSort,
} from '#/components/kit'
import { LifecycleButton, wakeOf } from '#/components/machine/actions'
import { DiskBody } from '#/components/machine/health'
import { NeedsRunning, ReadAt, RefreshButton, TileNote } from '#/components/machine/parts'
import { Tile, Tiles } from '#/components/tiles'
import { Button } from '#/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { Tooltip, TooltipContent, TooltipTrigger } from '#/components/ui/tooltip'
import { filesQuery } from '#/instabox/machine-data-queries'
import { bytes } from '#/lib/format'
import { cn } from '#/lib/utils'
import type { LucideIcon } from 'lucide-react'
import type { TileSpec, TilesHandle } from '#/components/tiles'
import type { Machine } from '#/instabox/client'
import type { FileEntry, Files } from '#/instabox/machine-data-queries'

/** The files over 8 columns, the disks beside them over 4. */
export const FILES_TILES = [
  { id: 'files', title: 'Files', size: 'fill', span: 8 },
  { id: 'disk', title: 'Disk', size: 'fit', column: 1, span: 4 },
] as const satisfies ReadonlyArray<TileSpec>

const join = (dir: string, name: string) => (dir.endsWith('/') ? dir + name : `${dir}/${name}`)
const parentOf = (path: string) => path.replace(/\/[^/]*\/?$/, '') || '/'

const ICONS: Record<FileEntry['type'], LucideIcon> = {
  dir: Folder,
  file: File,
  symlink: Link2,
  other: File,
}

export function FilesView({ machine, tiles }: { machine: Machine; tiles: TilesHandle }) {
  // The directory or file on screen. The answer says which it is, so a
  // symbolic link opens as whatever it points to.
  const [path, setPath] = useState('/')
  // Read only after the user opens them: a read runs in the machine.
  const [opened, setOpened] = useState(false)
  const running = machine.state === 'running'
  return (
    <Tiles tiles={tiles}>
      <Tile id="files" tools={running && <FilesTools machine={machine} path={path} />}>
        {running ? (
          <FileBrowser
            machine={machine}
            path={path}
            opened={opened}
            onOpen={() => setOpened(true)}
            onPath={(next) => {
              setOpened(true)
              setPath(next)
            }}
          />
        ) : (
          <FilesAsleep machine={machine} />
        )}
      </Tile>
      <Tile id="disk">
        <DiskBody machine={machine} />
      </Tile>
    </Tiles>
  )
}

function FilesAsleep({ machine }: { machine: Machine }) {
  const wake = wakeOf(machine)
  const paused = machine.state === 'suspended'
  return (
    <NeedsRunning
      title={paused ? 'The machine is paused' : 'The machine is not running'}
      action={wake && <LifecycleButton machine={machine} action={wake} size="sm" />}
    >
      {paused
        ? 'Its files are read while it runs: a read now would resume it.'
        : 'Its files are read while it runs.'}
    </NeedsRunning>
  )
}

function FilesTools({ machine, path }: { machine: Machine; path: string }) {
  // The last read of this path, from the cache; Refresh reads it again.
  const query = useQuery({ ...filesQuery(machine.id, path), enabled: false })
  if (!query.data) return null
  return (
    <>
      <span className="text-xs text-muted-foreground">
        <ReadAt at={query.dataUpdatedAt} />
      </span>
      <RefreshButton
        label="Read the folder again"
        busy={query.isFetching}
        onClick={() => query.refetch()}
      />
    </>
  )
}

const ENTRY_SORT = {
  // Folders first, then by name.
  name: (e: FileEntry) => `${e.type === 'dir' ? 0 : 1}${e.name}`,
  size: (e: FileEntry) => (e.type === 'dir' ? undefined : e.size),
  modified: (e: FileEntry) => timeValue(e.modTime),
}

function FileBrowser({
  machine,
  path,
  opened,
  onOpen,
  onPath,
}: {
  machine: Machine
  path: string
  opened: boolean
  onOpen: () => void
  onPath: (path: string) => void
}) {
  const query = useQuery({ ...filesQuery(machine.id, path), enabled: opened })
  if (!opened && !query.data)
    return (
      <NeedsRunning
        title="The files are read when you open them"
        action={
          <Button size="sm" onClick={onOpen}>
            Open the files
          </Button>
        }
      >
        A read runs in the machine and keeps it awake, so nothing is read before you ask.
      </NeedsRunning>
    )
  return (
    <>
      <div className="flex h-(--head-h) flex-none items-center gap-2 border-b border-border px-(--pad)">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Up"
              disabled={path === '/'}
              onClick={() => onPath(parentOf(path))}
              className="-ml-1 text-muted-foreground hover:text-foreground"
            >
              <ArrowUp aria-hidden />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Up</TooltipContent>
        </Tooltip>
        <span className="min-w-0 truncate font-mono" title={path}>
          {path}
        </span>
        <CopyButton text={path} label="Copy the path" className="flex-none" />
      </div>
      {query.isPending ? (
        <Loading />
      ) : query.isError ? (
        <ErrorNote error={query.error} onRetry={() => query.refetch()} />
      ) : query.data.type === 'dir' ? (
        <Directory files={query.data} onOpen={(entry) => onPath(join(path, entry.name))} />
      ) : (
        <FileView files={query.data} />
      )}
      <TileNote>
        {query.data?.truncated
          ? query.data.type === 'dir'
            ? `Only the first ${query.data.entries?.length ?? 0} entries are shown. `
            : 'Only the start of the file is shown. '
          : ''}
        Read only when you open a folder or press Refresh, never on a timer: each read runs in
        the machine, which keeps it awake.
      </TileNote>
    </>
  )
}

function Directory({ files, onOpen }: { files: Files; onOpen: (entry: FileEntry) => void }) {
  const entries = files.entries ?? []
  const { sorted, ...sortProps } = useSort(entries, ENTRY_SORT, { key: 'name', dir: 'asc' })
  if (entries.length === 0) return <Empty title="The folder is empty" />
  return (
    <Table className={TABLE.fixed}>
      <TableHeader>
        <TableRow className={TABLE.headRow}>
          <SortHead label="Name" column="name" style={share(70)} {...sortProps} />
          <SortHead
            label="Size"
            column="size"
            numeric
            className="hidden @md/tile:table-cell"
            style={share(30)}
            {...sortProps}
          />
          <SortHead
            label="Modified"
            column="modified"
            className="hidden @md/tile:table-cell"
            style={share(34)}
            {...sortProps}
          />
        </TableRow>
      </TableHeader>
      <TableBody>
        {(sorted ?? []).map((entry) => {
          const Icon = ICONS[entry.type] ?? File
          return (
            <TableRow
              key={entry.name}
              className={`${TABLE.row} cursor-pointer`}
              onClick={() => onOpen(entry)}
            >
              <TableCell className={cn(TABLE.cell, 'max-w-0')}>
                <span className="flex min-w-0 items-center gap-2">
                  <Icon aria-hidden className="size-4 flex-none text-muted-foreground" />
                  {/* The button gives the row a keyboard stop; its click reaches the row. */}
                  <button type="button" className="min-w-0 truncate rounded-sm text-left">
                    {entry.name}
                    {entry.type === 'symlink' && entry.target && (
                      <span className="text-subtle-foreground"> → {entry.target}</span>
                    )}
                  </button>
                </span>
              </TableCell>
              <TableCell
                className={cn(TABLE.cell, TABLE.num, 'hidden text-muted-foreground @md/tile:table-cell')}
              >
                {entry.type === 'dir' ? '' : bytes(entry.size)}
              </TableCell>
              <TableCell className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @md/tile:table-cell')}>
                <Time iso={entry.modTime} />
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
      <TableFooter>
        <TableRow className={TABLE.headRow}>
          <TableCell className={TABLE.foot}>
            {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
          </TableCell>
          <TableCell className={cn(TABLE.foot, 'hidden @md/tile:table-cell')} />
          <TableCell className={cn(TABLE.foot, 'hidden @md/tile:table-cell')} />
        </TableRow>
      </TableFooter>
    </Table>
  )
}

function FileView({ files }: { files: Files }) {
  if (files.binary) return <Empty title="A binary file" />
  if (!files.content) return <Empty title="The file is empty" />
  return (
    <pre className="min-h-0 flex-auto overflow-auto p-(--pad) font-mono text-xs leading-5">
      {files.content}
    </pre>
  )
}
