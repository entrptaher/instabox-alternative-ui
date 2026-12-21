// The Ports tile: the machine's published ports, and publish, edit, new
// token, copy, open, unpublish.
import { useQuery } from '@tanstack/react-query'
import { ExternalLink, Plus } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import {
  CopyButton,
  ErrorNote,
  Hint,
  Loading,
  RowActions,
  RowButton,
  SortHead,
  Spinner,
  TABLE,
  share,
  useSort,
} from '#/components/kit'
import { copyText } from '#/components/machine/actions'
import { HEAD_CONTROL, ShortRow, useReads } from '#/components/machine/parts'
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
import { DropdownMenuItem, DropdownMenuSeparator } from '#/components/ui/dropdown-menu'
import { Input } from '#/components/ui/input'
import { Label } from '#/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '#/components/ui/table'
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

const link = (p: PublicPort) => (p.protocol === 'tcp' ? p.address : p.url) || ''

const PORT_SORT = {
  port: (p: PublicPort) => p.port,
  name: (p: PublicPort) => p.name,
  url: (p: PublicPort) => link(p),
  access: (p: PublicPort) => p.access ?? 'public',
}

/** "Publish port", in the tile's head; it holds its dialog. */
export function PortsTools({ machine }: { machine: Machine }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="outline" size="sm" className={HEAD_CONTROL} onClick={() => setOpen(true)}>
        <Plus aria-hidden />
        Publish port
      </Button>
      <PortDialog machine={machine} port={open ? 'new' : null} onClose={() => setOpen(false)} />
    </>
  )
}

export function PortsBody({ machine }: { machine: Machine }) {
  const { allowed } = useReads()
  const ports = useQuery({ ...machinePortsQuery(machine.id), enabled: allowed })
  const [editing, setEditing] = useState<PublicPort | null>(null)
  const [unpublishing, setUnpublishing] = useState<PublicPort | null>(null)
  const [rotating, setRotating] = useState<PublicPort | null>(null)
  const { sorted, ...sortProps } = useSort(ports.data, PORT_SORT, { key: 'port', dir: 'asc' })

  let body
  if (ports.isPending && !allowed) body = <ShortRow>Not read: the machine is not running.</ShortRow>
  else if (ports.isPending) body = <Loading />
  else if (ports.isError) body = <ErrorNote error={ports.error} onRetry={() => ports.refetch()} />
  else if (ports.data.length === 0)
    body = <ShortRow>No published ports. A published port gives a service in the machine an HTTPS address.</ShortRow>
  else
    body = (
      <Table className={TABLE.fixed}>
        <TableHeader>
          <TableRow className={TABLE.headRow}>
            <SortHead label="Port" column="port" style={share(40)} {...sortProps} />
            <SortHead label="Name" column="name" style={share(50)} {...sortProps} />
            <SortHead
              label="URL"
              column="url"
              className="hidden @md/tile:table-cell"
              style={share(100)}
              {...sortProps}
            />
            <SortHead
              label="Access"
              column="access"
              className="hidden @lg/tile:table-cell"
              style={share(32)}
              {...sortProps}
            />
            <TableHead className={cn(TABLE.head, TABLE.actions)}>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(sorted ?? []).map((p) => {
            const address = link(p)
            return (
              <TableRow key={p.port} className={TABLE.row}>
                <TableCell className={cn(TABLE.cell, 'font-mono tabular-nums')}>{p.port}</TableCell>
                <TableCell className={cn(TABLE.cell, TABLE.clip)}>
                  <span title={p.appTitle ?? p.name}>{p.appTitle ?? p.name}</span>
                </TableCell>
                <TableCell className={cn(TABLE.cell, 'hidden @md/tile:table-cell')}>
                  <PortAddress port={p} />
                </TableCell>
                <TableCell
                  className={cn(TABLE.cell, 'hidden text-muted-foreground @lg/tile:table-cell')}
                >
                  {p.access === 'private' ? 'Private' : 'Public'}
                </TableCell>
                <TableCell className={TABLE.cell}>
                  <RowActions
                    name={`port ${p.port}`}
                    primary={
                      p.protocol !== 'tcp' && p.url ? (
                        <RowButton label={`Open port ${p.port}`} href={p.url}>
                          <ExternalLink aria-hidden />
                        </RowButton>
                      ) : undefined
                    }
                  >
                    {address && (
                      <DropdownMenuItem
                        onSelect={() =>
                          void copyText(address, p.protocol === 'tcp' ? 'address' : 'URL')
                        }
                      >
                        Copy {p.protocol === 'tcp' ? 'address' : 'URL'}
                      </DropdownMenuItem>
                    )}
                    {!p.appTitle && (
                      <DropdownMenuItem onSelect={() => setEditing(p)}>Edit…</DropdownMenuItem>
                    )}
                    {p.access === 'private' && !p.appTitle && (
                      <DropdownMenuItem onSelect={() => setRotating(p)}>New token…</DropdownMenuItem>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onSelect={() => setUnpublishing(p)}>
                      Unpublish…
                    </DropdownMenuItem>
                  </RowActions>
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    )

  return (
    <>
      {body}
      <PortDialog machine={machine} port={editing} onClose={() => setEditing(null)} />
      <RotateTokenDialog machine={machine} port={rotating} onClose={() => setRotating(null)} />
      <UnpublishPortDialog
        machine={machine}
        port={unpublishing}
        onClose={() => setUnpublishing(null)}
      />
    </>
  )
}

function PortAddress({ port }: { port: PublicPort }) {
  if (port.protocol === 'tcp' && port.address)
    return (
      <span className="flex min-w-0 items-center gap-2">
        <span title={port.address} className="truncate font-mono">
          {port.address}
        </span>
        <CopyButton text={port.address} label="Copy the address" className="-my-1 flex-none" />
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
      <CopyButton text={port.url} label="Copy the URL" className="-my-1 flex-none" />
    </span>
  )
}

/** The link of a private port with its token: shown once, in a toast that waits. */
function offerToken(port: number, published: PublicPort, verb: string) {
  const tokenLink = published.tokenUrl
  if (!tokenLink) return
  toast(`${verb} port ${port}`, {
    description: 'Its link with the token is shown only now.',
    duration: 60_000,
    action: { label: 'Copy link', onClick: () => void copyText(tokenLink, 'link') },
  })
}

/** Publish a new port, or edit the name and access of a published one. */
function PortDialog({
  machine,
  port,
  onClose,
}: {
  machine: Machine
  port: PublicPort | 'new' | null
  onClose: () => void
}) {
  const [shown, setShown] = useState<PublicPort | 'new' | null>(null)
  if (port && port !== shown) setShown(port)
  const editing = shown && shown !== 'new' ? shown : null
  return (
    <Dialog open={!!port} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="bg-card sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{editing ? `Edit port ${editing.port}` : 'Publish port'}</DialogTitle>
          <DialogDescription>
            {editing
              ? 'A change of access ends the connections of the old one. The URL stays.'
              : 'An HTTPS address for an HTTP service in the machine.'}
          </DialogDescription>
        </DialogHeader>
        {port && <PortForm key={editing?.id ?? 'new'} machine={machine} port={editing} onDone={onClose} />}
      </DialogContent>
    </Dialog>
  )
}

function PortForm({
  machine,
  port,
  onDone,
}: {
  machine: Machine
  port: PublicPort | null
  onDone: () => void
}) {
  const publish = usePublishPort()
  const [number, setNumber] = useState(port ? String(port.port) : '')
  const [name, setName] = useState(port?.name ?? '')
  const [access, setAccess] = useState<'public' | 'private'>(port?.access ?? 'public')

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const n = Number(number)
    publish.mutate(
      { id: machine.id, body: { port: n, access, ...(name.trim() && { name: name.trim() }) } },
      {
        onSuccess: (published) => {
          offerToken(n, published, port ? 'Changed' : 'Published')
          onDone()
        },
        onError: (error) =>
          toast.error(`Could not ${port ? 'change' : 'publish'} port ${n}`, {
            description: publishError(error),
          }),
      },
    )
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      {!port && (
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
            value={number}
            onChange={(e) => setNumber(e.target.value)}
            className="font-mono tabular-nums"
            autoFocus
          />
        </div>
      )}
      <div className="grid gap-2">
        <Label htmlFor="publish-name">Name</Label>
        <Input
          id="publish-name"
          value={name}
          placeholder={number ? `Port ${number}` : undefined}
          onChange={(e) => setName(e.target.value)}
          autoComplete="off"
          autoFocus={!!port}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="publish-access">Access</Label>
        <Select value={access} onValueChange={(v) => setAccess(v as 'public' | 'private')}>
          <SelectTrigger id="publish-access" className="w-full" aria-describedby="publish-access-hint">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="public">Public: anyone with the URL</SelectItem>
            <SelectItem value="private">Private: only with its token</SelectItem>
          </SelectContent>
        </Select>
        {access === 'private' && (
          <Hint id="publish-access-hint">The link with the token is shown once, after you save.</Hint>
        )}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={
            publish.isPending ||
            (port !== null && name.trim() === port.name && access === (port.access ?? 'public'))
          }
          aria-busy={publish.isPending}
        >
          {publish.isPending && <Spinner />}
          {port ? 'Save port' : 'Publish port'}
        </Button>
      </DialogFooter>
    </form>
  )
}

function RotateTokenDialog({
  machine,
  port,
  onClose,
}: {
  machine: Machine
  port: PublicPort | null
  onClose: () => void
}) {
  const publish = usePublishPort()
  const [shown, setShown] = useState<PublicPort | null>(null)
  if (port && port !== shown) setShown(port)
  const confirm = async (e: MouseEvent) => {
    e.preventDefault()
    if (!shown) return
    try {
      const published = await publish.mutateAsync({
        id: machine.id,
        body: { port: shown.port, rotateToken: true },
      })
      offerToken(shown.port, published, 'New token for')
    } catch (error) {
      toast.error(`Could not make a new token for port ${shown.port}`, {
        description: errorMessage(error),
      })
    }
    onClose()
  }
  return (
    <AlertDialog open={!!port} onOpenChange={(next) => !next && !publish.isPending && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>New token for port {shown?.port}?</AlertDialogTitle>
          <AlertDialogDescription>
            The old token stops working, and its connections close.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={publish.isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction disabled={publish.isPending} aria-busy={publish.isPending} onClick={confirm}>
            {publish.isPending && <Spinner />}
            Make a new token
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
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
    } catch (error) {
      toast.error(`Could not unpublish port ${shown.port}`, { description: errorMessage(error) })
    }
    onClose()
  }

  return (
    <AlertDialog open={!!port} onOpenChange={(next) => !next && !unpublish.isPending && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Unpublish port {shown?.port}?</AlertDialogTitle>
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
