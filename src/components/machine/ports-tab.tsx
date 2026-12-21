import { useQuery } from '@tanstack/react-query'
import { Plus, Unlink } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import {
  CopyButton,
  Empty,
  ErrorNote,
  Loading,
  MEASURE,
  Panel,
  Spinner,
  TABLE,
} from '#/components/kit'
import { TabActions } from '#/components/machine/tab-actions'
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
import { ApiError, errorMessage } from '#/instabox/client'
import {
  machinePortsQuery,
  usePublishPort,
  useUnpublishPort,
} from '#/instabox/machine-data-queries'
import { cn } from '#/lib/utils'
import type { FormEvent, MouseEvent } from 'react'
import type { Machine } from '#/instabox/client'
import type { PublicPort } from '#/instabox/machine-data-queries'

// The API answers a full machine with no message of its own.
const publishError = (e: unknown) =>
  e instanceof ApiError && e.status === 429
    ? 'A machine has at most 16 published ports'
    : errorMessage(e)

export function PortsTab({ machine }: { machine: Machine }) {
  const ports = useQuery(machinePortsQuery(machine.id))
  const [publishing, setPublishing] = useState(false)
  const [unpublishing, setUnpublishing] = useState<PublicPort | null>(null)

  return (
    <div className="@container">
      <TabActions>
        <Button variant="outline" onClick={() => setPublishing(true)}>
          <Plus aria-hidden />
          Publish port
        </Button>
      </TabActions>

      <Panel className={cn('mt-0', MEASURE.table)}>
        {ports.isPending ? (
          <Loading />
        ) : ports.isError ? (
          <ErrorNote error={ports.error} onRetry={() => ports.refetch()} />
        ) : ports.data.length === 0 ? (
          <Empty title="No published ports" />
        ) : (
          <Table className={TABLE.table}>
            <TableHeader>
              <TableRow className={TABLE.headRow}>
                <TableHead className={TABLE.head}>Port</TableHead>
                <TableHead className={TABLE.head}>Name</TableHead>
                <TableHead className={TABLE.head}>URL</TableHead>
                <TableHead className={`${TABLE.head} hidden md:table-cell`}>
                  Access
                </TableHead>
                <TableHead className={TABLE.head}>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {ports.data.map((p) => (
                <TableRow key={p.port} className={TABLE.row}>
                  <TableCell className={`${TABLE.cell} font-mono tabular-nums`}>
                    {p.port}
                  </TableCell>
                  <TableCell
                    title={p.name}
                    className={`${TABLE.cell} max-w-28 truncate md:max-w-48`}
                  >
                    {p.name}
                  </TableCell>
                  <TableCell className={`${TABLE.cell} w-full max-w-0`}>
                    <PortAddress port={p} />
                  </TableCell>
                  <TableCell
                    className={`${TABLE.cell} hidden text-muted-foreground md:table-cell`}
                  >
                    {p.access === 'private' ? 'Private' : 'Public'}
                  </TableCell>
                  <TableCell className={`${TABLE.cell} w-px text-right`}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Unpublish port ${p.port}`}
                          className="text-muted-foreground hover:text-foreground"
                          onClick={() => setUnpublishing(p)}
                        >
                          <Unlink aria-hidden />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Unpublish port {p.port}</TooltipContent>
                    </Tooltip>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>

      <PublishPortDialog
        machine={machine}
        open={publishing}
        onOpenChange={setPublishing}
      />
      <UnpublishPortDialog
        machine={machine}
        port={unpublishing}
        onClose={() => setUnpublishing(null)}
      />
    </div>
  )
}

function PortAddress({ port }: { port: PublicPort }) {
  if (port.protocol === 'tcp' && port.address)
    return (
      <span className="flex min-w-0 items-center gap-2">
        <span title={port.address} className="truncate font-mono">
          {port.address}
        </span>
        <CopyButton text={port.address} label="Copy the address" />
      </span>
    )
  if (!port.url) return <span className="text-subtle-foreground">None</span>
  return (
    <span className="flex min-w-0 items-center gap-2">
      <a
        href={port.url}
        target="_blank"
        rel="noreferrer"
        title={port.url}
        className="truncate rounded-sm text-brand hover:underline"
      >
        {port.url.replace(/^https:\/\//, '')}
      </a>
      <CopyButton text={port.url} label="Copy the URL" />
    </span>
  )
}

function PublishPortDialog({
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
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Publish port</DialogTitle>
        </DialogHeader>
        {/* The form unmounts when the dialog closes, so each open starts fresh. */}
        <PublishPortForm machine={machine} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function PublishPortForm({
  machine,
  onDone,
}: {
  machine: Machine
  onDone: () => void
}) {
  const publish = usePublishPort()
  const [port, setPort] = useState('')
  const [name, setName] = useState('')
  const [access, setAccess] = useState<'public' | 'private'>('public')

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const n = Number(port)
    publish.mutate(
      {
        id: machine.id,
        body: { port: n, access, ...(name.trim() && { name: name.trim() }) },
      },
      {
        onSuccess: (published) => {
          const link = published.tokenUrl
          // A private port's token comes only in this answer: offer its link now.
          if (link)
            toast(`Published port ${n}`, {
              duration: 30_000,
              action: {
                label: 'Copy link with token',
                onClick: () =>
                  void navigator.clipboard
                    .writeText(link)
                    .then(() => toast('Copied the URL')),
              },
            })
          else toast(`Published port ${n}`)
          onDone()
        },
        onError: (error) =>
          toast.error(`Could not publish port ${n}`, {
            description: publishError(error),
          }),
      },
    )
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="publish-port">Port</Label>
        <Input
          id="publish-port"
          type="number"
          inputMode="numeric"
          min={1}
          max={65535}
          step={1}
          required
          value={port}
          onChange={(e) => setPort(e.target.value)}
          className="font-mono tabular-nums"
          autoFocus
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="publish-name">Name</Label>
        <Input
          id="publish-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="off"
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="publish-access">Access</Label>
        <Select
          value={access}
          onValueChange={(v) => setAccess(v as 'public' | 'private')}
        >
          <SelectTrigger id="publish-access" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="public">Public</SelectItem>
            <SelectItem value="private">Private</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={publish.isPending}
          aria-busy={publish.isPending}
        >
          {publish.isPending && <Spinner />}
          Publish port
        </Button>
      </DialogFooter>
    </form>
  )
}

function UnpublishPortDialog({
  machine,
  port,
  onClose,
}: {
  machine: Machine
  port: PublicPort | null
  onClose: () => void
}) {
  const unpublish = useUnpublishPort()
  // The last port stays on screen while the dialog fades out.
  const [shown, setShown] = useState<PublicPort | null>(null)
  if (port && port !== shown) setShown(port)

  const confirm = async (e: MouseEvent) => {
    // The dialog stays open until the API has answered.
    e.preventDefault()
    if (!shown) return
    try {
      await unpublish.mutateAsync({ id: machine.id, port: shown.port })
      toast(`Unpublished port ${shown.port}`)
    } catch (error) {
      toast.error(`Could not unpublish port ${shown.port}`, {
        description: errorMessage(error),
      })
    }
    onClose()
  }

  return (
    <AlertDialog
      open={!!port}
      onOpenChange={(next) => !next && !unpublish.isPending && onClose()}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            Unpublish port {shown?.port}?
          </AlertDialogTitle>
          <AlertDialogDescription>Its URL stops working.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={unpublish.isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={unpublish.isPending}
            aria-busy={unpublish.isPending}
            onClick={confirm}
          >
            {unpublish.isPending && <Spinner />}
            Unpublish port
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
