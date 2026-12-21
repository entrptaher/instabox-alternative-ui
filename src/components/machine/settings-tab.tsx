import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { toast } from 'sonner'
import { Field, Fields, MEASURE, Panel, Spinner } from '#/components/kit'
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
import { Input } from '#/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { errorMessage } from '#/instabox/client'
import { useUpdateMachine } from '#/instabox/machine-queries'
import { useMachinesAction } from '#/instabox/queries'
import { useDashboard } from '#/lib/dashboard'
import { autoPauseLabel } from '#/lib/format'
import { cn } from '#/lib/utils'
import type { FormEvent, MouseEvent } from 'react'
import type { Machine } from '#/instabox/client'

const IDLE_FALLBACK = [300, 600, 900, 1200, 1500, 1800]
// A free machine takes only this idle time.
const FREE_IDLE = 1800

export function SettingsTab({ machine }: { machine: Machine }) {
  const [deleting, setDeleting] = useState(false)
  return (
    <div className="@container">
      {/* As wide as a form: a full-width panel would be mostly empty. */}
      <Panel className={cn('mt-0', MEASURE.form)}>
        <Fields>
          <Field label="Name">
            <RenameForm machine={machine} />
          </Field>
          <Field label="Auto-pause">
            <AutoPause machine={machine} />
          </Field>
          <Field label="Delete machine">
            {/* Red text here; the filled red button is in the confirmation only. */}
            <Button
              variant="outline"
              className="text-destructive-text hover:text-destructive-text"
              onClick={() => setDeleting(true)}
            >
              Delete…
            </Button>
          </Field>
        </Fields>
      </Panel>

      <DeleteMachineAlert
        machine={machine}
        open={deleting}
        onOpenChange={setDeleting}
      />
    </div>
  )
}

function RenameForm({ machine }: { machine: Machine }) {
  const update = useUpdateMachine()
  const [name, setName] = useState(machine.name)
  // A rename from elsewhere (or this one, saved) becomes the field's value.
  const [saved, setSaved] = useState(machine.name)
  if (machine.name !== saved) {
    setSaved(machine.name)
    setName(machine.name)
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    update.mutate(
      { id: machine.id, body: { name } },
      {
        onSuccess: () => toast(`Renamed to ${name}`),
        onError: (error) =>
          toast.error(`Could not rename ${machine.name}`, {
            description: errorMessage(error),
          }),
      },
    )
  }

  return (
    <form onSubmit={submit} className="flex min-w-0 items-center gap-2">
      <Input
        aria-label="Name"
        value={name}
        onChange={(e) => setName(e.target.value.toLowerCase())}
        pattern="[a-z0-9][a-z0-9\-]{0,62}"
        title="1 to 63 lowercase letters, digits or hyphens, starting with a letter or digit"
        required
        autoComplete="off"
        spellCheck={false}
        className="w-72"
      />
      <Button
        type="submit"
        variant="outline"
        disabled={name === machine.name || update.isPending}
        aria-busy={update.isPending}
      >
        {update.isPending && <Spinner />}
        Save
      </Button>
    </form>
  )
}

function AutoPause({ machine }: { machine: Machine }) {
  const { me } = useDashboard()
  const update = useUpdateMachine()
  const current = machine.autoSuspendAfterSeconds

  const choices = machine.free
    ? [FREE_IDLE]
    : [
        ...(me.alwaysOnAllowed ? [0] : []),
        ...(me.idleChoicesSeconds ?? IDLE_FALLBACK),
      ]
  // The machine's own value shows even when it is no longer offered.
  if (current !== null && !choices.includes(current)) choices.push(current)
  choices.sort((a, b) => a - b)

  const change = (value: string) => {
    const seconds = Number(value)
    update.mutate(
      { id: machine.id, body: { autoSuspendAfterSeconds: seconds } },
      {
        onSuccess: () => toast(`Auto-pause: ${autoPauseLabel(seconds)}`),
        onError: (error) =>
          toast.error(`Could not change auto-pause of ${machine.name}`, {
            description: errorMessage(error),
          }),
      },
    )
  }

  // One choice is no choice: show the value.
  if (choices.length < 2) return autoPauseLabel(current)

  return (
    <Select
      value={current === null ? '' : String(current)}
      onValueChange={change}
      disabled={update.isPending}
    >
      <SelectTrigger aria-label="Auto-pause" className="w-48">
        <SelectValue placeholder={autoPauseLabel(null)} />
      </SelectTrigger>
      <SelectContent>
        {choices.map((s) => (
          <SelectItem key={s} value={String(s)}>
            {autoPauseLabel(s)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** Asks before it deletes the machine; then goes to the machine list. */
export function DeleteMachineAlert({
  machine,
  open,
  onOpenChange,
}: {
  machine: Machine
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const remove = useMachinesAction()
  const navigate = useNavigate()
  const failed = (error: unknown) =>
    toast.error(`Could not delete ${machine.name}`, {
      description: errorMessage(error),
    })

  const confirm = async (e: MouseEvent) => {
    // The dialog stays open until the API has answered.
    e.preventDefault()
    try {
      const result = await remove.mutateAsync({
        machines: [machine],
        action: 'delete',
      })
      onOpenChange(false)
      if (result.failed.length > 0) {
        failed(result.failed[0].error)
        return
      }
      toast(`Deleting ${machine.name}`)
      await navigate({ to: '/machines' })
    } catch (error) {
      failed(error)
      onOpenChange(false)
    }
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => !remove.isPending && onOpenChange(next)}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">
            Delete {machine.name}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            Its disks are deleted. Its snapshots stay. This cannot be undone.
          </AlertDialogDescription>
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
            Delete machine
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
