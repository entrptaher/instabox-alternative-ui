// The Access section of a machine's Settings: how to get in by SSH, and the
// tokens for a plain `ssh` without a key (an editor, another computer).
import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import {
  ConfirmDialog,
  CopyButton,
  ErrorNote,
  Hint,
  Loading,
  RowActions,
  SettingRow,
  SettingsCard,
  Spinner,
  TABLE,
  Time,
  share,
} from '#/components/kit'
import { HEAD_CONTROL, LoadRow, ShortRow, useReads } from '#/components/machine/parts'
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { DropdownMenuItem } from '#/components/ui/dropdown-menu'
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
import { errorMessage } from '#/instabox/client'
import {
  sshTokensQuery,
  useCreateSSHToken,
  useRevokeSSHToken,
} from '#/instabox/machine-overview-queries'
import { renderNow } from '#/lib/now'
import { cn } from '#/lib/utils'
import type { FormEvent } from 'react'
import type { Machine } from '#/instabox/client'
import type { SSHToken, SSHTokenInfo } from '#/instabox/machine-overview-queries'

export function AccessSection({ machine }: { machine: Machine }) {
  const ssh = `instabox ssh ${machine.name}`
  return (
    <>
      <SettingsCard title="SSH">
        <SettingRow label="Command">
          <code title={ssh} className="min-w-0 truncate font-mono">
            {ssh}
          </code>
          <CopyButton text={ssh} label="Copy the SSH command" className="flex-none" />
        </SettingRow>
        <SettingRow label="User">
          <span className="font-mono">{machine.guestUser}</span>
        </SettingRow>
      </SettingsCard>
      <TokensCard machine={machine} />
    </>
  )
}

const valid = (t: SSHTokenInfo, now: number) =>
  !t.revokedAt && (!t.expiresAt || Date.parse(t.expiresAt) > now)

function TokensCard({ machine }: { machine: Machine }) {
  const { allowed } = useReads()
  // The tokens alone, on a click here: the rest of the page stays as it is.
  const [asked, setAsked] = useState(false)
  const load = allowed || asked
  const tokens = useQuery({ ...sshTokensQuery(machine.id), enabled: load })
  const [creating, setCreating] = useState(false)
  return (
    <SettingsCard
      title="SSH tokens"
      action={
        <>
          <Button variant="outline" size="sm" className={HEAD_CONTROL} onClick={() => setCreating(true)}>
            <Plus aria-hidden />
            New token…
          </Button>
          <NewTokenDialog
            machine={machine}
            open={creating}
            onOpenChange={setCreating}
            onCreated={() => setAsked(true)}
          />
        </>
      }
    >
      {tokens.isPending && !load ? (
        <LoadRow machine={machine} what="tokens" onLoad={() => setAsked(true)} />
      ) : tokens.isPending ? (
        <Loading />
      ) : tokens.isError ? (
        <ErrorNote error={tokens.error} onRetry={() => tokens.refetch()} />
      ) : (
        <TokensTable machine={machine} tokens={tokens.data} onRevoked={() => setAsked(true)} />
      )}
    </SettingsCard>
  )
}

function TokensTable({
  machine,
  tokens,
  onRevoked,
}: {
  machine: Machine
  tokens: Array<SSHTokenInfo>
  /** The list is loaded again, also while the machine sleeps. */
  onRevoked: () => void
}) {
  const revoke = useRevokeSSHToken()
  const [revoking, setRevoking] = useState<SSHTokenInfo | null>(null)
  const list = tokens.filter((t) => valid(t, renderNow()))
  return (
    <>
      {list.length === 0 ? (
        <ShortRow>No tokens. A token lets an editor or another computer connect without a key.</ShortRow>
      ) : (
        <Table className={TABLE.fixed}>
          <TableHeader>
            <TableRow className={TABLE.headRow}>
              <TableHead className={TABLE.head} style={share(100)}>
                Name
              </TableHead>
              <TableHead className={cn(TABLE.head, 'hidden @md/block:table-cell')} style={share(40)}>
                Created
              </TableHead>
              <TableHead className={TABLE.head} style={share(40)}>
                Expires
              </TableHead>
              <TableHead className={cn(TABLE.head, TABLE.actions)}>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.map((t) => (
              <TableRow key={t.id} className={TABLE.row}>
                <TableCell className={cn(TABLE.cell, TABLE.clip)}>
                  <span title={t.name}>{t.name || 'Token'}</span>
                </TableCell>
                <TableCell className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @md/block:table-cell')}>
                  <Time iso={t.createdAt} />
                </TableCell>
                <TableCell className={cn(TABLE.cell, TABLE.clip, 'text-muted-foreground')}>
                  {t.expiresAt ? <Time iso={t.expiresAt} /> : 'Never'}
                </TableCell>
                <TableCell className={TABLE.cell}>
                  <RowActions
                    name={t.name || 'the token'}
                    primary={
                      t.command && (
                        <CopyButton text={t.command} label="Copy the command" size="icon-sm" />
                      )
                    }
                  >
                    <DropdownMenuItem variant="destructive" onSelect={() => setRevoking(t)}>
                      Revoke…
                    </DropdownMenuItem>
                  </RowActions>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <ConfirmDialog
        subject={revoking}
        title={(t) => `Revoke ${t.name || 'the token'}?`}
        description={() => 'Connections with this token stop working.'}
        action="Revoke token"
        onConfirm={(t) =>
          revoke.mutateAsync({ id: machine.id, tokenID: t.id }).then(onRevoked, (error: unknown) =>
            toast.error(`Could not revoke ${t.name || 'the token'}`, { description: errorMessage(error) }),
          )
        }
        onClose={() => setRevoking(null)}
      />
    </>
  )
}

const TTL = [
  ['86400', '1 day'],
  ['604800', '7 days'],
  ['2592000', '30 days'],
  ['never', 'Never'],
] as const

function NewTokenDialog({
  machine,
  open,
  onOpenChange,
  onCreated,
}: {
  machine: Machine
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New SSH token</DialogTitle>
          <DialogDescription>Lets an editor or another computer connect without a key.</DialogDescription>
        </DialogHeader>
        {/* It unmounts when the dialog closes: each open starts fresh, and the token is gone. */}
        <NewToken machine={machine} onCreated={onCreated} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function NewToken({
  machine,
  onCreated,
  onDone,
}: {
  machine: Machine
  onCreated: () => void
  onDone: () => void
}) {
  const create = useCreateSSHToken()
  const [name, setName] = useState('')
  const [ttl, setTtl] = useState<string>('604800')
  const [made, setMade] = useState<SSHToken | null>(null)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    create.mutate(
      {
        id: machine.id,
        body: {
          ...(name.trim() && { name: name.trim() }),
          ...(ttl === 'never' ? { noExpiry: true } : { ttlSeconds: Number(ttl) }),
        },
      },
      {
        onSuccess: (token) => {
          setMade(token)
          onCreated()
        },
        onError: (error) => toast.error('Could not create the token', { description: errorMessage(error) }),
      },
    )
  }

  if (made)
    return (
      <div className="grid gap-4">
        <CommandLine label="Command" command={made.command} />
        {made.moshCommand && <CommandLine label="Command for mosh" command={made.moshCommand} />}
        <Hint>Copy it now. It may not show again.</Hint>
        <DialogFooter>
          <Button onClick={onDone}>Done</Button>
        </DialogFooter>
      </div>
    )

  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="token-name">Name</Label>
        <Input
          id="token-name"
          value={name}
          placeholder="VS Code"
          maxLength={100}
          onChange={(e) => setName(e.target.value)}
          autoComplete="off"
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="token-ttl">Expires</Label>
        <Select value={ttl} onValueChange={setTtl}>
          <SelectTrigger id="token-ttl" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TTL.map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {value === 'never' ? label : `After ${label}`}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={create.isPending} aria-busy={create.isPending}>
          {create.isPending && <Spinner />}
          Create token
        </Button>
      </DialogFooter>
    </form>
  )
}

function CommandLine({ label, command }: { label: string; command: string }) {
  return (
    <div className="grid gap-1">
      <p className="font-medium">{label}</p>
      <div className="flex min-w-0 items-center gap-2 rounded-lg bg-background py-1 pr-1 pl-3">
        <code className="min-w-0 flex-1 truncate font-mono" title={command}>
          {command}
        </code>
        <CopyButton text={command} label="Copy the command" />
      </div>
    </div>
  )
}
