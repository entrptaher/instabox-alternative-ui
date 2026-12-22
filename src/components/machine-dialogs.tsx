import { useState } from 'react'
import { toast } from 'sonner'
import { Spinner } from '#/components/kit'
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
import { errorMessage } from '#/instabox/client'
import { useMachinesAction } from '#/instabox/queries'
import type { MouseEvent } from 'react'
import type { Machine } from '#/instabox/client'

export function DeleteMachinesDialog({
  machines,
  onClose,
  onDeleted,
}: {
  machines: Array<Machine> | null
  onClose: () => void
  onDeleted: (machines: Array<Machine>) => void
}) {
  const remove = useMachinesAction()
  // The last list stays on screen while the dialog fades out.
  const [shown, setShown] = useState<Array<Machine>>([])
  if (machines && machines.length > 0 && machines !== shown) setShown(machines)

  const open = !!machines && machines.length > 0
  const one = shown.length === 1
  const count = shown.length

  const confirm = async (e: MouseEvent) => {
    // The dialog stays open until the API has answered.
    e.preventDefault()
    const list = shown
    try {
      const { failed } = await remove.mutateAsync({
        machines: list,
        action: 'delete',
      })
      const failedIds = new Set(failed.map((f) => f.machine.id))
      const accepted = list.filter((m) => !failedIds.has(m.id))
      if (accepted.length === 1) toast(`Deleting ${accepted[0].name}`)
      else if (accepted.length > 1)
        toast(`Deleting ${accepted.length} machines`)
      for (const f of failed)
        toast.error(`Could not delete ${f.machine.name}`, {
          description: errorMessage(f.error),
        })
      onDeleted(accepted)
    } catch (error) {
      const what = list.length === 1 ? list[0].name : `${list.length} machines`
      toast.error(`Could not delete ${what}`, {
        description: errorMessage(error),
      })
    }
    onClose()
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => !next && !remove.isPending && onClose()}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          {/* A machine name has no spaces and can be 63 characters long. */}
          <AlertDialogTitle className="wrap-anywhere">
            {one ? `Delete ${shown[0].name}?` : `Delete ${count} machines?`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {one
              ? 'Its disks are deleted. Its snapshots stay. This cannot be undone.'
              : 'Their disks are deleted. Their snapshots stay. This cannot be undone.'}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {!one && (
          <ul className="max-h-48 divide-y divide-line-subtle overflow-y-auto rounded-lg border border-input bg-background">
            {shown.map((m) => (
              <li key={m.id} className="flex h-8 items-center px-4">
                <span className="min-w-0 truncate">{m.name}</span>
              </li>
            ))}
          </ul>
        )}

        <AlertDialogFooter>
          <AlertDialogCancel disabled={remove.isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={remove.isPending}
            aria-busy={remove.isPending}
            onClick={confirm}
          >
            {remove.isPending && <Spinner />}
            {one ? 'Delete machine' : `Delete ${count} machines`}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
