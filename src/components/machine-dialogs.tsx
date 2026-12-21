import { useQuery } from '@tanstack/react-query'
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
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { Input } from '#/components/ui/input'
import { Label } from '#/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { errorMessage } from '#/instabox/client'
import {
  templatesQuery,
  useCreateMachine,
  useMachinesAction,
} from '#/instabox/queries'
import { specLabel } from '#/lib/format'
import { cn } from '#/lib/utils'
import type { FormEvent, MouseEvent } from 'react'
import type { Machine, MachineSpec, Org, Schemas } from '#/instabox/client'

const sameSize = (a: MachineSpec, b: MachineSpec) =>
  a.vcpus === b.vcpus && a.memMiB === b.memMiB

export interface CreateMachineInitial {
  templateId?: string
  snapshotId?: string
  /** The snapshot's name, when the caller knows it; else the dialog shows its ID. */
  snapshotName?: string
}

export function CreateMachineDialog({
  org,
  open,
  onOpenChange,
  initial,
}: {
  org: Org
  open: boolean
  onOpenChange: (open: boolean) => void
  initial?: CreateMachineInitial
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>New machine</DialogTitle>
        </DialogHeader>
        {/* The form unmounts when the dialog closes, so each open starts fresh. */}
        <CreateMachineForm
          org={org}
          initial={initial}
          onDone={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  )
}

function CreateMachineForm({
  org,
  initial,
  onDone,
}: {
  org: Org
  initial?: CreateMachineInitial
  onDone: () => void
}) {
  const snapshotId = initial?.snapshotId
  const templates = useQuery({
    ...templatesQuery(org.id),
    enabled: !snapshotId,
    // GPU, macOS and Windows sandboxes take more choices than this form has.
    select: (all) =>
      all.filter((t) => (t.os ?? 'linux') === 'linux' && !t.gpu && !t.pool),
  })
  const create = useCreateMachine()
  const [name, setName] = useState('')
  const [chosenTemplate, setChosenTemplate] = useState(initial?.templateId ?? '')
  const [sizeIndex, setSizeIndex] = useState(0)

  const template =
    templates.data?.find((t) => t.id === chosenTemplate) ??
    templates.data?.find((t) => t.default) ??
    templates.data?.[0]
  const sizes = org.allowedSpecs ?? []
  const size = sizes[sizeIndex] as MachineSpec | undefined

  const body = (): Schemas['CreateMachineRequest'] | undefined => {
    // A machine from a snapshot takes its template and size from the snapshot.
    if (snapshotId) return { orgId: org.id, snapshotId, ...(name && { name }) }
    if (!template) return undefined
    // The default size is the first; only another one is named.
    const other =
      !template.ownSize && size && sizes[0] && !sameSize(size, sizes[0])
    return {
      orgId: org.id,
      templateId: template.id,
      ...(name && { name }),
      ...(other && { vcpus: size.vcpus, memMiB: size.memMiB }),
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const request = body()
    if (!request) return
    create.mutate(request, {
      onSuccess: () => {
        toast(name ? `Creating ${name}` : 'Creating a machine')
        onDone()
      },
    })
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="create-name">
          Name
          <span className="font-normal text-subtle-foreground">optional</span>
        </Label>
        <Input
          id="create-name"
          value={name}
          onChange={(e) => setName(e.target.value.toLowerCase())}
          placeholder="my-machine"
          pattern="[a-z0-9][a-z0-9\-]{0,62}"
          title="1 to 63 lowercase letters, digits or hyphens, starting with a letter or digit"
          autoComplete="off"
          spellCheck={false}
        />
      </div>

      {snapshotId ? (
        <div className="grid gap-2">
          <Label htmlFor="create-snapshot">Snapshot</Label>
          <Input
            id="create-snapshot"
            value={initial?.snapshotName ?? snapshotId}
            readOnly
            className={cn(
              'text-muted-foreground',
              !initial?.snapshotName && 'font-mono',
            )}
          />
        </div>
      ) : (
        <>
          <div className="grid gap-2">
            <Label htmlFor="create-template">Template</Label>
            <Select
              value={template?.id ?? ''}
              onValueChange={setChosenTemplate}
              disabled={!templates.data}
            >
              <SelectTrigger id="create-template" className="w-full">
                <SelectValue
                  placeholder={templates.isError ? 'No templates' : 'Loading…'}
                />
              </SelectTrigger>
              <SelectContent>
                {templates.data?.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.id}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="create-resources">Resources</Label>
            <Select
              value={
                template?.ownSize ? 'own' : sizes.length ? String(sizeIndex) : ''
              }
              onValueChange={(v) => setSizeIndex(Number(v))}
              disabled={!!template?.ownSize || sizes.length < 2}
            >
              <SelectTrigger id="create-resources" className="w-full">
                <SelectValue placeholder="Default" />
              </SelectTrigger>
              <SelectContent>
                {template?.ownSize ? (
                  <SelectItem value="own">
                    {specLabel(template.defaultSpec)}
                  </SelectItem>
                ) : (
                  sizes.map((s, i) => (
                    <SelectItem key={`${s.vcpus}/${s.memMiB}`} value={String(i)}>
                      {specLabel(s)}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </div>
        </>
      )}

      {templates.isError && (
        <p role="alert" className="text-sm text-destructive-text">
          {errorMessage(templates.error)}
        </p>
      )}
      {create.isError && (
        <p role="alert" className="text-sm text-destructive-text">
          {errorMessage(create.error)}
        </p>
      )}

      <DialogFooter className="pt-2">
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={(!snapshotId && !template) || create.isPending}
          aria-busy={create.isPending}
        >
          {create.isPending && <Spinner />}
          Create machine
        </Button>
      </DialogFooter>
    </form>
  )
}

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
