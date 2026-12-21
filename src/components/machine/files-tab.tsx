import { useQuery } from '@tanstack/react-query'
import { ArrowUp, File, Folder, Link2, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import {
  CopyButton,
  Empty,
  ErrorNote,
  Loading,
  MEASURE,
  Panel,
  TABLE,
  Time,
} from '#/components/kit'
import { TabActions } from '#/components/machine/tab-actions'
import { Button } from '#/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#/components/ui/tooltip'
import { filesQuery } from '#/instabox/machine-data-queries'
import { bytes } from '#/lib/format'
import { cn } from '#/lib/utils'
import type { LucideIcon } from 'lucide-react'
import type { Machine } from '#/instabox/client'
import type { FileEntry, Files } from '#/instabox/machine-data-queries'

const join = (dir: string, name: string) =>
  dir.endsWith('/') ? dir + name : `${dir}/${name}`

const parentOf = (path: string) => path.replace(/\/[^/]*\/?$/, '') || '/'

const ICONS: Record<FileEntry['type'], LucideIcon> = {
  dir: Folder,
  file: File,
  symlink: Link2,
  other: File,
}

export function FilesTab({ machine }: { machine: Machine }) {
  if (machine.state !== 'running')
    return (
      <div className="@container">
        <Panel className={cn('mt-0', MEASURE.table)}>
          <Empty
          title={
            machine.state === 'suspended'
              ? 'Resume the machine to see its files.'
              : 'Start the machine to see its files.'
          }
        />
        </Panel>
      </div>
    )
  return <FileBrowser machine={machine} />
}

function FileBrowser({ machine }: { machine: Machine }) {
  // The directory or file on screen. The answer says which it is, so a
  // symbolic link opens as whatever it points to.
  const [path, setPath] = useState('/')
  const query = useQuery(filesQuery(machine.id, path))

  return (
    <div className="@container">
      <TabActions>
        <IconAction
          label="Refresh"
          icon={RefreshCw}
          spinning={query.isFetching}
          onClick={() => query.refetch()}
        />
      </TabActions>

      <Panel className={cn('mt-0', MEASURE.table)}>
        <div className="flex h-10 min-w-0 items-center gap-2 border-b border-border px-4">
          {/* Pulled left so that its arrow lines up with the icons of the rows. */}
          <IconAction
            label="Up"
            icon={ArrowUp}
            disabled={path === '/'}
            onClick={() => setPath(parentOf(path))}
            className="-ml-2"
          />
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
          <Directory
            files={query.data}
            onOpen={(entry) => setPath(join(path, entry.name))}
          />
        ) : (
          <FileView files={query.data} />
        )}
      </Panel>

      {query.data?.truncated && !query.isError && (
        <p className="mt-2 text-xs text-muted-foreground">
          {query.data.type === 'dir'
            ? `Only the first ${query.data.entries?.length ?? 0} entries are shown.`
            : 'Only the start of the file is shown.'}
        </p>
      )}
    </div>
  )
}

function Directory({
  files,
  onOpen,
}: {
  files: Files
  onOpen: (entry: FileEntry) => void
}) {
  const entries = files.entries ?? []
  if (entries.length === 0) return <Empty title="The directory is empty" />
  return (
    <Table className={TABLE.table}>
      <TableHeader>
        <TableRow className={TABLE.headRow}>
          <TableHead className={TABLE.head}>Name</TableHead>
          <TableHead className={`${TABLE.head} hidden text-right md:table-cell`}>
            Size
          </TableHead>
          <TableHead className={`${TABLE.head} hidden md:table-cell`}>
            Modified
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {entries.map((entry) => {
          const Icon = ICONS[entry.type] ?? File
          return (
            <TableRow
              key={entry.name}
              className={`${TABLE.row} cursor-pointer`}
              onClick={() => onOpen(entry)}
            >
              <TableCell className={`${TABLE.cell} w-full max-w-0`}>
                <span className="flex min-w-0 items-center gap-2">
                  <Icon aria-hidden className="size-4 flex-none text-muted-foreground" />
                  {/* The button gives the row a keyboard stop; its click reaches the row. */}
                  <button
                    type="button"
                    className="min-w-0 truncate rounded-sm text-left"
                  >
                    {entry.name}
                    {entry.type === 'symlink' && entry.target && (
                      <span className="text-subtle-foreground"> → {entry.target}</span>
                    )}
                  </button>
                </span>
              </TableCell>
              <TableCell
                className={`${TABLE.cell} hidden text-right text-muted-foreground tabular-nums md:table-cell`}
              >
                {entry.type === 'dir' ? '' : bytes(entry.size)}
              </TableCell>
              <TableCell
                className={`${TABLE.cell} hidden text-muted-foreground md:table-cell`}
              >
                <Time iso={entry.modTime} />
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}

function FileView({ files }: { files: Files }) {
  if (files.binary) return <Empty title="A binary file" />
  if (!files.content) return <Empty title="The file is empty" />
  return (
    <pre className="max-h-[32rem] overflow-auto p-4 font-mono text-xs leading-5">
      {files.content}
    </pre>
  )
}

function IconAction({
  label,
  icon: Icon,
  disabled,
  spinning = false,
  onClick,
  className,
}: {
  label: string
  icon: LucideIcon
  disabled?: boolean
  /** The icon turns while its request runs, as the Refresh of the Logs tab does. */
  spinning?: boolean
  onClick: () => void
  className?: string
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          disabled={disabled}
          onClick={onClick}
          className={cn('text-muted-foreground hover:text-foreground', className)}
        >
          <Icon aria-hidden className={cn(spinning && 'animate-spin')} />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
