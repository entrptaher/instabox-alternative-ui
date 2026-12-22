// What a user does to a machine from anywhere on its page: start, resume,
// pause and stop it, save a snapshot, fork it, delete it. Each control shows
// its own pending state; a toast says only what is not visible on the page.
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { Pause, Play, Square } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Empty, Hint, Spinner } from '#/components/kit'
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
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { Input } from '#/components/ui/input'
import { Label } from '#/components/ui/label'
import { errorMessage } from '#/instabox/client'
import { useSaveSnapshot } from '#/instabox/machine-queries'
import { useForkMachine } from '#/instabox/machine-overview-queries'
import { actionsFor, useMachinesAction } from '#/instabox/queries'
import { useBackToList } from '#/lib/back-to-list'
import { fullTime, stateLabel } from '#/lib/format'
import { useMachinesView } from '#/lib/machines-view'
import { renderNow } from '#/lib/now'
import type { ComponentProps, FormEvent, MouseEvent } from 'react'
import type { Machine } from '#/instabox/client'
import type { MachineAction } from '#/instabox/queries'

export const LABEL: Record<MachineAction, string> = {
  start: 'Start',
  resume: 'Resume',
  suspend: 'Pause',
  stop: 'Stop',
}

const PROGRESS: Record<MachineAction, string> = {
  start: 'Starting',
  resume: 'Resuming',
  suspend: 'Pausing',
  stop: 'Stopping',
}

const VERB: Record<MachineAction, string> = {
  start: 'start',
  resume: 'resume',
  suspend: 'pause',
  stop: 'stop',
}

const ICON = { start: Play, resume: Play, suspend: Pause, stop: Square }

/** Start or Resume, whichever wakes this machine; none when it is not off. */
export const wakeOf = (m: Machine) =>
  actionsFor(m).find((a): a is 'start' | 'resume' => a === 'start' || a === 'resume')

/**
 * Why the machine cannot be started now, in one sentence, or null. A start
 * the API would refuse is not offered as if it would work.
 */
export function blockedStart(m: Machine, now = renderNow()): string | null {
  if (m.cooldownUntil && Date.parse(m.cooldownUntil) > now)
    return `Cannot start until ${fullTime(m.cooldownUntil)}.`
  if (m.earlyAllowanceEnded)
    return 'This workspace has more free machines than its plan allows.'
  return null
}

/**
 * One lifecycle action of one machine. The state dot follows the machine's
 * own query; the operation shows in Activity and Logs, which are read again.
 */
export function useLifecycle(machine: Machine) {
  const queryClient = useQueryClient()
  const action = useMachinesAction()
  const [pending, setPending] = useState<MachineAction | null>(null)
  const run = (a: MachineAction, then?: () => void) => {
    setPending(a)
    action.mutate(
      { machines: [machine], action: a },
      {
        onSuccess: ({ failed }) => {
          if (failed.length > 0)
            toast.error(`Could not ${VERB[a]} ${machine.name}`, {
              description: errorMessage(failed[0].error),
            })
          else then?.()
        },
        onError: (error) =>
          toast.error(`Could not ${VERB[a]} ${machine.name}`, {
            description: errorMessage(error),
          }),
        onSettled: () => {
          setPending(null)
          void queryClient.invalidateQueries({ queryKey: ['machine', machine.id] })
          void queryClient.invalidateQueries({ queryKey: ['machine-logs', machine.id] })
        },
      },
    )
  }
  return { run, pending, busy: action.isPending }
}

/**
 * A button for one lifecycle action, with its word and its icon; it shows the
 * progress word and a spinner while its request runs.
 */
export function LifecycleButton({
  machine,
  action,
  variant = 'outline',
  size,
  className,
  onDone,
}: {
  machine: Machine
  action: MachineAction
  variant?: ComponentProps<typeof Button>['variant']
  size?: ComponentProps<typeof Button>['size']
  className?: string
  /** After the API took the action. */
  onDone?: () => void
}) {
  const { run, busy } = useLifecycle(machine)
  const Icon = ICON[action]
  return (
    <Button
      variant={variant}
      size={size}
      className={className}
      disabled={busy || !actionsFor(machine).includes(action)}
      aria-busy={busy}
      onClick={() => run(action, onDone)}
    >
      {busy ? <Spinner /> : <Icon aria-hidden />}
      {busy ? PROGRESS[action] : LABEL[action]}
    </Button>
  )
}

/**
 * A pane that needs the machine to run, while it does not: the state, what is
 * missing (`children`), and the action that brings it.
 */
export function NotRunning({ machine, children }: { machine: Machine; children: string }) {
  const wake = wakeOf(machine)
  const blocked = wake ? blockedStart(machine) : null
  return (
    <Empty title={stateLabel(machine.state)}>
      <p>{blocked ?? children}</p>
      {wake && !blocked && <LifecycleButton machine={machine} action={wake} className="mt-3" />}
    </Empty>
  )
}

/** Copies a text and says so; on failure, says what failed. */
export async function copyText(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast(`Copied the ${what}`)
  } catch (error) {
    toast.error(`Could not copy the ${what}`, { description: errorMessage(error) })
  }
}

// ---------------------------------------------------------------------------
// Save snapshot

const today = () => new Date().toISOString().slice(0, 10).replaceAll('-', '')

export function SaveSnapshotDialog({
  machine,
  open,
  onOpenChange,
}: {
  machine: Machine
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Save snapshot</DialogTitle>
          <DialogDescription>
            {machine.state === 'running'
              ? 'Saves the disks. Keep the machine running until the snapshot is ready.'
              : 'Saves the disks, not memory or running programs.'}
          </DialogDescription>
        </DialogHeader>
        {/* The form unmounts when the dialog closes, so each open starts fresh. */}
        <SaveSnapshotForm machine={machine} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function SaveSnapshotForm({ machine, onDone }: { machine: Machine; onDone: () => void }) {
  const save = useSaveSnapshot()
  const [name, setName] = useState(() => `${machine.name}-${today()}`)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    save.mutate(
      { id: machine.id, name },
      {
        // The snapshot shows in the Snapshots tile, with its state.
        onSuccess: () => onDone(),
        onError: (error) =>
          toast.error(`Could not save snapshot ${name}`, {
            description: errorMessage(error),
          }),
      },
    )
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="snapshot-name">Name</Label>
        <Input
          id="snapshot-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          pattern="[A-Za-z0-9][A-Za-z0-9._\-]{0,127}"
          title="1 to 128 letters, digits, '.', '_' or '-', starting with a letter or digit"
          autoComplete="off"
          spellCheck={false}
        />
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={!name || save.isPending} aria-busy={save.isPending}>
          {save.isPending && <Spinner />}
          Save snapshot
        </Button>
      </DialogFooter>
    </form>
  )
}

// ---------------------------------------------------------------------------
// Fork

export function ForkDialog({
  machine,
  open,
  onOpenChange,
}: {
  machine: Machine
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Fork {machine.name}</DialogTitle>
          <DialogDescription>
            Makes a new machine with a copy of the disks. Running programs are not copied.
          </DialogDescription>
        </DialogHeader>
        <ForkForm machine={machine} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function ForkForm({ machine, onDone }: { machine: Machine; onDone: () => void }) {
  const fork = useForkMachine()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  // A paused machine cannot be forked: the dialog offers Resume, and the
  // fork is possible as soon as the machine runs.
  const paused = machine.state === 'suspended' || machine.state === 'resuming'
  const [resumed, setResumed] = useState(false)
  useEffect(() => {
    if (machine.state === 'running') setResumed(false)
  }, [machine.state])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    fork.mutate(
      { id: machine.id, body: name ? { name } : {} },
      {
        onSuccess: (op) => {
          onDone()
          toast(`Forking ${machine.name}`, {
            action: {
              label: 'Open fork',
              onClick: () =>
                void navigate({ to: '/machines/$id', params: { id: op.machineId } }),
            },
          })
        },
        onError: (error) =>
          toast.error(`Could not fork ${machine.name}`, { description: errorMessage(error) }),
      },
    )
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="fork-name">Name</Label>
        <Input
          id="fork-name"
          value={name}
          placeholder={`${machine.name}-fork-…`}
          onChange={(e) => setName(e.target.value.toLowerCase())}
          pattern="[a-z0-9][a-z0-9\-]{0,62}"
          title="1 to 63 lowercase letters, digits or hyphens, starting with a letter or digit"
          autoComplete="off"
          spellCheck={false}
        />
      </div>
      {paused && (
        <div className="flex items-center justify-between gap-4 rounded-lg bg-background px-3 py-2">
          <Hint>Resume the machine before you fork it.</Hint>
          <LifecycleButton
            machine={machine}
            action="resume"
            size="sm"
            onDone={() => setResumed(true)}
          />
        </div>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={paused || resumed || fork.isPending || machine.state === 'deleting'}
          aria-busy={fork.isPending}
        >
          {(fork.isPending || resumed) && <Spinner />}
          Fork machine
        </Button>
      </DialogFooter>
    </form>
  )
}

// ---------------------------------------------------------------------------
// Delete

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
  const back = useBackToList('/machines', useMachinesView())
  const failed = (error: unknown) =>
    toast.error(`Could not delete ${machine.name}`, { description: errorMessage(error) })

  const confirm = async (e: MouseEvent) => {
    // The dialog stays open until the API has answered.
    e.preventDefault()
    try {
      const result = await remove.mutateAsync({ machines: [machine], action: 'delete' })
      onOpenChange(false)
      if (result.failed.length > 0) {
        failed(result.failed[0].error)
        return
      }
      toast(`Deleting ${machine.name}`)
      back.go()
    } catch (error) {
      failed(error)
      onOpenChange(false)
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => !remove.isPending && onOpenChange(next)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">Delete {machine.name}?</AlertDialogTitle>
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
