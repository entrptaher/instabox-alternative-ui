// A new support ticket (the report `instabox feedback` files, from a form),
// and closing one. The Support list and a ticket's page open them.
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { toast } from 'sonner'
import { Hint, Spinner } from '#/components/kit'
import { Button } from '#/components/ui/button'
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
import { ApiError, errorMessage } from '#/instabox/client'
import { machinesQuery } from '#/instabox/queries'
import { useCloseTicket, useNewTicket } from '#/instabox/support-queries'
import { useDashboard } from '#/lib/dashboard'
import { cn } from '#/lib/utils'
import type { FormEvent, MouseEvent } from 'react'
import type { FeedbackReport, Ticket } from '#/instabox/support-queries'

/** A text area in the form of `Input`: the same well, edge, corner and type. */
export const TEXTAREA =
  'w-full min-w-0 resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm max-md:text-base transition-colors placeholder:text-subtle-foreground disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive-line'

const KINDS: Array<{ value: FeedbackReport['type']; label: string }> = [
  { value: 'bug', label: 'Something is broken' },
  { value: 'friction', label: 'Something is hard to do' },
  { value: 'feature-request', label: 'A feature request' },
  { value: 'other', label: 'Something else' },
]

const AREAS: Array<{ value: FeedbackReport['component']; label: string }> = [
  { value: 'sandbox', label: 'A machine' },
  { value: 'dashboard', label: 'The dashboard' },
  { value: 'cli', label: 'The CLI' },
  { value: 'api', label: 'The API' },
  { value: 'skills', label: 'Agent skills' },
  { value: 'docs', label: 'The docs' },
  { value: 'other', label: 'Other' },
]

const SEVERITIES: Array<{ value: NonNullable<FeedbackReport['severity']>; label: string }> = [
  { value: 'minor', label: 'Minor' },
  { value: 'major', label: 'Major' },
  { value: 'blocker', label: 'It blocks my work' },
]

const NONE = 'none'

export function NewTicketDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} className="sm:max-w-xl">
        {open && <TicketForm onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  )
}

function TicketForm({ onDone }: { onDone: () => void }) {
  const { org } = useDashboard()
  const create = useNewTicket()
  const navigate = useNavigate()
  const machines = useQuery(machinesQuery)
  const [title, setTitle] = useState('')
  const [type, setType] = useState<FeedbackReport['type']>('bug')
  const [component, setComponent] = useState<FeedbackReport['component']>('sandbox')
  const [severity, setSeverity] = useState<NonNullable<FeedbackReport['severity']>>('minor')
  const [detail, setDetail] = useState('')
  const [expected, setExpected] = useState('')
  const [machine, setMachine] = useState(NONE)
  const valid = title.trim() !== '' && detail.trim() !== ''
  const ofWorkspace = (machines.data ?? []).filter((m) => m.orgId === org.id && m.state !== 'deleted')

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!valid || create.isPending) return
    create.mutate(
      {
        title: title.trim(),
        type,
        component,
        severity,
        detail: detail.trim(),
        expected: expected.trim() || undefined,
        sandbox: machine === NONE ? undefined : machine,
      },
      {
        onSuccess: (r) => {
          onDone()
          const id = r.ticket?.id
          if (id) void navigate({ to: '/support/$id', params: { id } })
          else toast('Sent. The ticket shows in the list in a moment.')
        },
      },
    )
  }

  // 504: the support service may have the report; sending it again would file it twice.
  const unsure =
    create.error instanceof ApiError && create.error.status === 504
      ? 'The support service did not confirm in time and may have the ticket. Look in the list before you send it again.'
      : null

  return (
    <>
      <DialogHeader>
        <DialogTitle>New ticket</DialogTitle>
      </DialogHeader>
      <form onSubmit={submit} className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="ticket-title">Title</Label>
          <Input
            id="ticket-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            autoFocus
            autoComplete="off"
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="grid gap-2">
            <Label htmlFor="ticket-type">Kind</Label>
            <Select value={type} onValueChange={(v) => setType(v as FeedbackReport['type'])}>
              <SelectTrigger id="ticket-type" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {KINDS.map((k) => (
                  <SelectItem key={k.value} value={k.value}>
                    {k.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="ticket-area">About</Label>
            <Select value={component} onValueChange={(v) => setComponent(v as FeedbackReport['component'])}>
              <SelectTrigger id="ticket-area" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {AREAS.map((a) => (
                  <SelectItem key={a.value} value={a.value}>
                    {a.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="ticket-severity">Severity</Label>
            <Select value={severity} onValueChange={(v) => setSeverity(v as typeof severity)}>
              <SelectTrigger id="ticket-severity" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SEVERITIES.map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        {component === 'sandbox' && (
          <div className="grid gap-2">
            <Label htmlFor="ticket-machine">Machine</Label>
            <Select value={machine} onValueChange={setMachine}>
              <SelectTrigger id="ticket-machine" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>No machine</SelectItem>
                {ofWorkspace.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <div className="grid gap-2">
          <Label htmlFor="ticket-detail">What happened</Label>
          <textarea
            id="ticket-detail"
            rows={5}
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
            required
            className={TEXTAREA}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="ticket-expected">What you expected</Label>
          <textarea
            id="ticket-expected"
            rows={2}
            value={expected}
            onChange={(e) => setExpected(e.target.value)}
            className={TEXTAREA}
          />
          <Hint>The team answers in the ticket; its messages show here.</Hint>
        </div>
        {create.error && (
          <p role="alert" className={cn('text-sm text-destructive-text')}>
            {unsure ?? errorMessage(create.error)}
          </p>
        )}
        <DialogFooter className="pt-1">
          <Button type="button" variant="outline" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" disabled={!valid || create.isPending || !!unsure} aria-busy={create.isPending}>
            {create.isPending && <Spinner />}
            Send ticket
          </Button>
        </DialogFooter>
      </form>
    </>
  )
}

/** Close a ticket: it then takes no answer. */
export function CloseTicketDialog({
  ticket,
  onClose,
}: {
  ticket: Ticket | null
  onClose: () => void
}) {
  const close = useCloseTicket()
  const [shown, setShown] = useState<Ticket | null>(null)
  if (ticket && ticket !== shown) setShown(ticket)

  const confirm = async (e: MouseEvent) => {
    e.preventDefault()
    if (!shown) return
    try {
      await close.mutateAsync({ id: shown.id })
    } catch (error) {
      toast.error('Could not close the ticket', { description: errorMessage(error) })
    }
    onClose()
  }

  return (
    <AlertDialog open={!!ticket} onOpenChange={(next) => !next && !close.isPending && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">Close “{shown?.subject}”?</AlertDialogTitle>
          <AlertDialogDescription>
            A closed ticket takes no more answers. For a new problem, open a new ticket.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={close.isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={close.isPending}
            aria-busy={close.isPending}
            onClick={confirm}
          >
            {close.isPending && <Spinner />}
            Close ticket
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
