// The Snapshots tile: the snapshots saved from this machine, "Save snapshot"
// and "New machine from it".
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { Plus, Save } from 'lucide-react'
import { useState } from 'react'
import {
  ErrorNote,
  Loading,
  RowActions,
  RowButton,
  SortHead,
  TABLE,
  Time,
  share,
  timeValue,
  useSort,
} from '#/components/kit'
import { SaveSnapshotDialog, copyText } from '#/components/machine/actions'
import { HEAD_CONTROL, ShortRow } from '#/components/machine/parts'
import { Button } from '#/components/ui/button'
import { DropdownMenuItem } from '#/components/ui/dropdown-menu'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '#/components/ui/table'
import { snapshotsQuery } from '#/instabox/snapshot-usage-queries'
import { capitalize } from '#/lib/format'
import { cn } from '#/lib/utils'
import type { Machine } from '#/instabox/client'
import type { Snapshot } from '#/instabox/snapshot-usage-queries'

const SNAPSHOT_SORT = {
  name: (s: Snapshot) => s.name,
  created: (s: Snapshot) => timeValue(s.createdAt),
}

/** "Save snapshot…", in the tile's head. */
export function SnapshotsTools({ machine }: { machine: Machine }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="outline" size="sm" className={HEAD_CONTROL} onClick={() => setOpen(true)}>
        <Save aria-hidden />
        Save snapshot…
      </Button>
      <SaveSnapshotDialog machine={machine} open={open} onOpenChange={setOpen} />
    </>
  )
}

/**
 * Its name, and its state while it is not ready: "Saving", "Failed". `time`
 * puts the time it was saved below the name; its classes say in which width,
 * so that a table without room for the time's column does not lose it.
 */
export function SnapshotName({ snapshot: s, time }: { snapshot: Snapshot; time: string }) {
  const name = (
    <span className="flex min-w-0 items-center gap-2">
      <span title={s.description ? `${s.name}: ${s.description}` : s.name} className="truncate font-medium">
        {s.name}
      </span>
      {s.status !== 'ready' && (
        <span
          title={s.error}
          className={cn('flex-none', s.status === 'failed' ? 'text-destructive-text' : 'text-muted-foreground')}
        >
          {s.status === 'pending' ? 'Saving' : capitalize(s.status)}
        </span>
      )}
    </span>
  )
  return (
    <>
      {name}
      <span className={cn('block text-xs text-muted-foreground', time)}>
        <Time iso={s.createdAt} />
      </span>
    </>
  )
}

export function SnapshotsBody({ machine }: { machine: Machine }) {
  const navigate = useNavigate()
  const snapshots = useQuery({
    ...snapshotsQuery,
    select: (all) => all.filter((s) => s.sourceMachineId === machine.id),
  })
  const { sorted, ...sortProps } = useSort(snapshots.data, SNAPSHOT_SORT, {
    key: 'created',
    dir: 'desc',
  })

  if (snapshots.isPending) return <Loading />
  if (snapshots.isError)
    return <ErrorNote error={snapshots.error} onRetry={() => snapshots.refetch()} />
  if (snapshots.data.length === 0)
    return (
      <ShortRow>No snapshots. A snapshot saves the disks, so new machines can start from it.</ShortRow>
    )
  return (
    <Table className={TABLE.fixed}>
      <TableHeader>
        <TableRow className={TABLE.headRow}>
          <SortHead label="Name" column="name" style={share(100)} {...sortProps} />
          <SortHead
            label="Saved"
            column="created"
            className="hidden @sm/tile:table-cell"
            style={share(46)}
            {...sortProps}
          />
          <TableHead className={cn(TABLE.head, TABLE.actions)}>
            <span className="sr-only">Actions</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {(sorted ?? []).map((s) => (
          <TableRow key={s.id} className={TABLE.row}>
            <TableCell className={TABLE.cell}>
              <SnapshotName snapshot={s} time="@sm/tile:hidden" />
            </TableCell>
            <TableCell
              className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @sm/tile:table-cell')}
            >
              <Time iso={s.createdAt} />
            </TableCell>
            <TableCell className={TABLE.cell}>
              <RowActions
                name={s.name}
                primary={
                  s.status === 'ready' ? (
                    <RowButton
                      label={`New machine from ${s.name}`}
                      onClick={() => void navigate({ to: '/machines/new', search: { snapshot: s.id } })}
                    >
                      <Plus aria-hidden />
                    </RowButton>
                  ) : undefined
                }
              >
                <DropdownMenuItem onSelect={() => void copyText(s.id, 'ID')}>
                  Copy ID
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/snapshots">Open Snapshots</Link>
                </DropdownMenuItem>
              </RowActions>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
