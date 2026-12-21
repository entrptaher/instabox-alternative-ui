// The Snapshots tile: the snapshots saved from this machine, "Save snapshot"
// and "New machine from it".
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { CopyPlus, Save } from 'lucide-react'
import { useState } from 'react'
import {
  Empty,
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
import { CreateMachineDialog } from '#/components/machine-dialogs'
import { SaveSnapshotDialog, copyText } from '#/components/machine/actions'
import { HEAD_CONTROL } from '#/components/machine/parts'
import { Button } from '#/components/ui/button'
import { DropdownMenuItem } from '#/components/ui/dropdown-menu'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '#/components/ui/table'
import { snapshotsQuery } from '#/instabox/snapshot-usage-queries'
import { useDashboard } from '#/lib/dashboard'
import { capitalize } from '#/lib/format'
import { cn } from '#/lib/utils'
import type { Machine } from '#/instabox/client'
import type { Snapshot } from '#/instabox/snapshot-usage-queries'

const SNAPSHOT_SORT = {
  name: (s: Snapshot) => s.name,
  state: (s: Snapshot) => s.status,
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

export function SnapshotsBody({ machine }: { machine: Machine }) {
  const { orgs } = useDashboard()
  const org = orgs.find((o) => o.id === machine.orgId)
  const snapshots = useQuery({
    ...snapshotsQuery,
    select: (all) => all.filter((s) => s.sourceMachineId === machine.id),
  })
  const [from, setFrom] = useState<Snapshot | null>(null)
  const { sorted, ...sortProps } = useSort(snapshots.data, SNAPSHOT_SORT, {
    key: 'created',
    dir: 'desc',
  })

  if (snapshots.isPending) return <Loading />
  if (snapshots.isError)
    return <ErrorNote error={snapshots.error} onRetry={() => snapshots.refetch()} />
  if (snapshots.data.length === 0)
    return (
      <Empty title="No snapshots of this machine">
        A snapshot keeps its disks; new machines can start from it.
      </Empty>
    )
  return (
    <>
      <Table className={TABLE.fixed}>
        <TableHeader>
          <TableRow className={TABLE.headRow}>
            <SortHead label="Name" column="name" style={share(100)} {...sortProps} />
            <SortHead
              label="State"
              column="state"
              className="hidden @md/tile:table-cell"
              style={share(30)}
              {...sortProps}
            />
            <SortHead label="Saved" column="created" style={share(34)} {...sortProps} />
            <TableHead className={cn(TABLE.head, TABLE.actions)}>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(sorted ?? []).map((s) => (
            <TableRow key={s.id} className={TABLE.row}>
              <TableCell className={cn(TABLE.cell, TABLE.clip)}>
                <span title={s.description ? `${s.name}: ${s.description}` : s.name}>{s.name}</span>
              </TableCell>
              <TableCell
                className={cn(
                  TABLE.cell,
                  TABLE.clip,
                  'hidden @md/tile:table-cell',
                  s.status === 'failed' ? 'text-destructive-text' : 'text-muted-foreground',
                )}
              >
                <span title={s.error}>{capitalize(s.status === 'pending' ? 'saving' : s.status)}</span>
              </TableCell>
              <TableCell className={cn(TABLE.cell, TABLE.clip, 'text-muted-foreground')}>
                <Time iso={s.createdAt} />
              </TableCell>
              <TableCell className={TABLE.cell}>
                <RowActions
                  name={s.name}
                  primary={
                    s.status === 'ready' && org ? (
                      <RowButton label={`New machine from ${s.name}`} onClick={() => setFrom(s)}>
                        <CopyPlus aria-hidden />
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
      {org && (
        <CreateMachineDialog
          org={org}
          open={!!from}
          onOpenChange={(open) => !open && setFrom(null)}
          initial={from ? { snapshotId: from.id, snapshotName: from.name } : undefined}
        />
      )}
    </>
  )
}
