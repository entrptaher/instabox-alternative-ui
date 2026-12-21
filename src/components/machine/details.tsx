// The Details and Labels tiles: what the machine is, how to get in, what it
// costs; rename in place, the SSH tokens, the labels.
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Pencil, Plus, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  CopyButton,
  ErrorNote,
  FIELD,
  Field,
  Fields,
  Hint,
  Resources,
  Skeleton,
  SkeletonFields,
  Spinner,
  TABLE,
  Time,
} from '#/components/kit'
import { HEAD_CONTROL, ShortRow, useReads } from '#/components/machine/parts'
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '#/components/ui/table'
import { Tooltip, TooltipContent, TooltipTrigger } from '#/components/ui/tooltip'
import { errorMessage } from '#/instabox/client'
import { useUpdateMachine } from '#/instabox/machine-queries'
import {
  sshTokensQuery,
  useCreateSSHToken,
  useRevokeSSHToken,
} from '#/instabox/machine-overview-queries'
import { costOf, machineCostsQuery, machinesQuery } from '#/instabox/queries'
import { snapshotsQuery } from '#/instabox/snapshot-usage-queries'
import { fullTime, usd } from '#/lib/format'
import { renderNow } from '#/lib/now'
import { cn } from '#/lib/utils'
import type { FormEvent, ReactNode } from 'react'
import type { Machine } from '#/instabox/client'
import type { SSHToken, SSHTokenInfo } from '#/instabox/machine-overview-queries'
import type { MachineUsage } from '#/instabox/queries'

/** The label automation puts on a fork: its value is the ID of the machine it was made from. */
export const FORK_OF = 'instabox-fork-of'

// A narrower label column than a page's: a tile is a third of the pane.
const TILE_FIELDS = '[--field-label:8.5rem]'
// A 24px button in a row of text: pulled in so that the row keeps its height.
const IN_ROW = '-my-1 flex-none'

export function DetailsBody({ machine }: { machine: Machine }) {
  const m = machine
  const now = renderNow()
  const ssh = `instabox ssh ${m.name}`
  const forkOf = m.metadata[FORK_OF]
  return (
    <Fields className={TILE_FIELDS}>
      <Field label="Name">
        <Rename machine={m} />
      </Field>
      <Field label="ID">
        <span title={m.id} className="truncate font-mono">
          {m.id}
        </span>
        <CopyButton text={m.id} label="Copy the ID" className={IN_ROW} />
      </Field>
      <Field label="Made from">
        <MadeFrom machine={m} forkOf={forkOf} />
      </Field>
      <Field label="Resources">
        <Resources spec={m.spec} diskGiB={m.storage.sizeGiB} />
      </Field>
      <Field label="User">
        <span className="font-mono">{m.guestUser}</span>
      </Field>
      <Field label="SSH">
        <code title={ssh} className="min-w-0 truncate font-mono">
          {ssh}
        </code>
        <CopyButton text={ssh} label="Copy the SSH command" className={IN_ROW} />
      </Field>
      <Field label="SSH tokens">
        <SSHTokens machine={m} />
      </Field>
      <CostField machine={m} />
      {m.state === 'running' && m.runStartedAt && (
        <Field label="Running since">
          <Time iso={m.runStartedAt} />
        </Field>
      )}
      {m.cooldownUntil && Date.parse(m.cooldownUntil) > now && (
        <Field label="Cooldown until">
          <time dateTime={m.cooldownUntil}>{fullTime(m.cooldownUntil)}</time>
        </Field>
      )}
      {m.archiveAt && Date.parse(m.archiveAt) > now && (
        <Field label="Stops">
          <Time iso={m.archiveAt} />
        </Field>
      )}
      {m.deleteAt && Date.parse(m.deleteAt) > now && (
        <Field label="Deletes">
          <Time iso={m.deleteAt} />
        </Field>
      )}
      <Field label="Created">
        <Time iso={m.createdAt} />
      </Field>
      <Field label="Updated">
        <Time iso={m.updatedAt} />
      </Field>
    </Fields>
  )
}

/** The template, and the snapshot or the machine it was made from, each a link where it can be one. */
function MadeFrom({ machine, forkOf }: { machine: Machine; forkOf?: string }) {
  // Lists the workspace already holds; nothing is fetched for this.
  const machines = useQuery({ ...machinesQuery, enabled: false })
  const snapshots = useQuery({ ...snapshotsQuery, enabled: false })
  const template = `${machine.template.id}@${machine.template.version}`
  const source = forkOf ? machines.data?.find((x) => x.id === forkOf) : undefined
  const snapshot = machine.snapshot
    ? snapshots.data?.find((s) => s.id === machine.snapshot!.id)
    : undefined
  let from: ReactNode = null
  if (forkOf)
    from = source ? (
      <Link
        to="/machines/$id"
        params={{ id: source.id }}
        className="truncate rounded-sm text-brand hover:underline"
      >
        fork of {source.name}
      </Link>
    ) : (
      <span className="truncate font-mono text-muted-foreground">fork of {forkOf}</span>
    )
  else if (machine.snapshot)
    from = (
      <Link to="/snapshots" className="truncate rounded-sm text-brand hover:underline">
        {snapshot?.name ?? machine.snapshot.id}
      </Link>
    )
  return (
    <span className="flex min-w-0 items-baseline gap-2">
      <span title={template} className="min-w-0 truncate font-mono">
        {machine.template.id}
      </span>
      {from && <span className="min-w-0 truncate">{from}</span>}
    </span>
  )
}

// ---------------------------------------------------------------------------
// Rename in place

function Rename({ machine }: { machine: Machine }) {
  const update = useUpdateMachine()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(machine.name)
  const input = useRef<HTMLInputElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (editing) input.current?.select()
  }, [editing])

  const close = () => {
    setEditing(false)
    setName(machine.name)
    requestAnimationFrame(() => button.current?.focus())
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (name === machine.name) return close()
    update.mutate(
      { id: machine.id, body: { name } },
      {
        // The new name shows in the header, the list and here.
        onSuccess: () => {
          setEditing(false)
          requestAnimationFrame(() => button.current?.focus())
        },
        onError: (error) =>
          toast.error(`Could not rename ${machine.name}`, { description: errorMessage(error) }),
      },
    )
  }

  if (!editing)
    return (
      <>
        <span title={machine.name} className="truncate">
          {machine.name}
        </span>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              ref={button}
              variant="ghost"
              size="icon-xs"
              aria-label="Rename"
              className="-my-1 flex-none text-muted-foreground hover:text-foreground"
              onClick={() => {
                setName(machine.name)
                setEditing(true)
              }}
            >
              <Pencil aria-hidden />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Rename</TooltipContent>
        </Tooltip>
      </>
    )

  return (
    <form onSubmit={submit} className="-my-1 flex min-w-0 flex-1 items-center gap-1.5">
      <Input
        ref={input}
        aria-label="Name"
        value={name}
        onChange={(e) => setName(e.target.value.toLowerCase())}
        onKeyDown={(e) => e.key === 'Escape' && (e.preventDefault(), close())}
        pattern="[a-z0-9][a-z0-9\-]{0,62}"
        title="1 to 63 lowercase letters, digits or hyphens, starting with a letter or digit"
        required
        autoComplete="off"
        spellCheck={false}
        className="h-7 min-w-0 flex-1 px-2"
      />
      <Button type="submit" size="sm" className={HEAD_CONTROL} disabled={update.isPending} aria-busy={update.isPending}>
        {update.isPending && <Spinner />}
        Save
      </Button>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="Cancel"
            className="flex-none text-muted-foreground hover:text-foreground"
            onClick={close}
          >
            <X aria-hidden />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Cancel</TooltipContent>
      </Tooltip>
    </form>
  )
}

// ---------------------------------------------------------------------------
// Cost

// The month's list price and its parts; "Free" for a free machine.
function CostField({ machine }: { machine: Machine }) {
  const costs = useQuery({ ...machineCostsQuery(machine.orgId), enabled: !machine.free })
  if (machine.free) return <Field label="Cost">Free</Field>
  const u = costs.data?.byId.get(machine.id)
  return (
    <Field label="This month">
      {costs.isPending ? (
        <Skeleton className="h-3 w-24" />
      ) : u ? (
        <>
          <span className="tabular-nums">{usd(costOf(u))}</span>
          <span title={costParts(u)} className="min-w-0 truncate text-muted-foreground tabular-nums">
            {costParts(u)}
          </span>
        </>
      ) : (
        <span className="text-muted-foreground">No cost yet</span>
      )}
      <Link to="/usage" className="ml-auto flex-none rounded-sm text-brand hover:underline">
        Usage
      </Link>
    </Field>
  )
}

/** "$6.74 compute · $0.60 disk · $0.02 egress", without the parts that are zero. */
function costParts(u: MachineUsage) {
  return (
    [
      [u.computeUSD, 'compute'],
      [u.diskUSD, 'disk'],
      [u.egressUSD, 'egress'],
      [u.gpuUSD ?? 0, 'GPU'],
    ] as const
  )
    .filter(([amount]) => amount >= 0.005)
    .map(([amount, part]) => `${usd(amount)} ${part}`)
    .join(' · ')
}

// ---------------------------------------------------------------------------
// SSH tokens: for a plain `ssh` without a key (an editor, another computer)

const valid = (t: SSHTokenInfo, now: number) =>
  !t.revokedAt && (!t.expiresAt || Date.parse(t.expiresAt) > now)

function SSHTokens({ machine }: { machine: Machine }) {
  const { allowed } = useReads()
  const tokens = useQuery({ ...sshTokensQuery(machine.id), enabled: allowed })
  const [open, setOpen] = useState(false)
  const count = tokens.data?.filter((t) => valid(t, renderNow())).length ?? 0
  return (
    <>
      {tokens.isPending && !allowed ? (
        <span className="text-muted-foreground">Not read</span>
      ) : tokens.isPending ? (
        <Skeleton className="h-3 w-16" />
      ) : (
        <span className="text-muted-foreground tabular-nums">
          {tokens.isError ? 'Unknown' : count === 0 ? 'None' : `${count} valid`}
        </span>
      )}
      <Button
        variant="link"
        size="xs"
        className="-my-1 ml-auto h-6 px-0 text-sm"
        onClick={() => setOpen(true)}
      >
        {tokens.data && count > 0 ? 'Manage…' : tokens.data ? 'Create token…' : 'Open…'}
      </Button>
      <SSHTokensDialog machine={machine} open={open} onOpenChange={setOpen} />
    </>
  )
}

const TTL = [
  ['86400', '1 day'],
  ['604800', '7 days'],
  ['2592000', '30 days'],
  ['never', 'No expiry'],
] as const

function SSHTokensDialog({
  machine,
  open,
  onOpenChange,
}: {
  machine: Machine
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const tokens = useQuery({ ...sshTokensQuery(machine.id), enabled: open })
  const create = useCreateSSHToken()
  const revoke = useRevokeSSHToken()
  const [name, setName] = useState('')
  const [ttl, setTtl] = useState<string>('604800')
  const [made, setMade] = useState<SSHToken | null>(null)
  const now = renderNow()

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
          setName('')
        },
        onError: (error) =>
          toast.error('Could not create the token', { description: errorMessage(error) }),
      },
    )
  }

  const list = (tokens.data ?? []).filter((t) => valid(t, now))
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next)
        if (!next) setMade(null)
      }}
    >
      <DialogContent className="bg-card sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>SSH tokens</DialogTitle>
          <DialogDescription>
            A token is a login for a plain ssh command, without a key: for an editor or another
            computer.
          </DialogDescription>
        </DialogHeader>

        {made ? (
          <div className="grid gap-2 rounded-lg bg-background p-3">
            <p className="font-medium">Copy the command now: the token is shown only once.</p>
            <div className="flex min-w-0 items-center gap-2">
              <code className="min-w-0 flex-1 truncate font-mono" title={made.command}>
                {made.command}
              </code>
              <CopyButton text={made.command} label="Copy the command" />
            </div>
            {made.moshCommand && (
              <div className="flex min-w-0 items-center gap-2">
                <code className="min-w-0 flex-1 truncate font-mono text-muted-foreground" title={made.moshCommand}>
                  {made.moshCommand}
                </code>
                <CopyButton text={made.moshCommand} label="Copy the mosh command" />
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_10rem_auto] sm:items-end">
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
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button type="submit" disabled={create.isPending} aria-busy={create.isPending}>
              {create.isPending ? <Spinner /> : <Plus aria-hidden />}
              Create token
            </Button>
          </form>
        )}

        <div className="-mx-6 border-t border-border">
          {tokens.isPending ? (
            <SkeletonFields rows={2} />
          ) : tokens.isError ? (
            <ErrorNote error={tokens.error} onRetry={() => tokens.refetch()} />
          ) : list.length === 0 ? (
            <p className="px-6 py-4 text-muted-foreground">No valid tokens.</p>
          ) : (
            <Table className={TABLE.fixed}>
              <TableHeader>
                <TableRow className={TABLE.headRow}>
                  <TableHead className={cn(TABLE.head, 'pl-6')} style={{ width: '45%' }}>
                    Name
                  </TableHead>
                  <TableHead className={TABLE.head}>Created</TableHead>
                  <TableHead className={TABLE.head}>Expires</TableHead>
                  <TableHead className={cn(TABLE.head, 'w-28 pr-6')}>
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.map((t) => (
                  <TableRow key={t.id} className={TABLE.row}>
                    <TableCell className={cn(TABLE.cell, TABLE.clip, 'pl-6')}>
                      <span title={t.name}>{t.name || 'Token'}</span>
                    </TableCell>
                    <TableCell className={cn(TABLE.cell, 'text-muted-foreground')}>
                      <Time iso={t.createdAt} />
                    </TableCell>
                    <TableCell className={cn(TABLE.cell, 'text-muted-foreground')}>
                      {t.expiresAt ? <Time iso={t.expiresAt} /> : 'Never'}
                    </TableCell>
                    <TableCell className={cn(TABLE.cell, 'pr-6 text-right')}>
                      <span className="inline-flex items-center gap-1">
                        {t.command && <CopyButton text={t.command} label="Copy the command" />}
                        <Button
                          variant="ghost"
                          size="xs"
                          className="text-destructive-text hover:text-destructive-text"
                          disabled={revoke.isPending && revoke.variables?.tokenID === t.id}
                          onClick={() =>
                            revoke.mutate(
                              { id: machine.id, tokenID: t.id },
                              {
                                onError: (error) =>
                                  toast.error(`Could not revoke ${t.name || 'the token'}`, {
                                    description: errorMessage(error),
                                  }),
                              },
                            )
                          }
                        >
                          {revoke.isPending && revoke.variables?.tokenID === t.id && <Spinner className="size-3" />}
                          Revoke
                        </Button>
                      </span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ---------------------------------------------------------------------------
// Labels

/** "Edit labels…", in the Labels tile's head. */
export function LabelsTools({ machine }: { machine: Machine }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="outline" size="sm" className={HEAD_CONTROL} onClick={() => setOpen(true)}>
        Edit labels…
      </Button>
      <LabelsDialog machine={machine} open={open} onOpenChange={setOpen} />
    </>
  )
}

export function LabelsBody({ machine }: { machine: Machine }) {
  const labels = Object.entries(machine.metadata).sort(([a], [b]) => a.localeCompare(b))
  if (labels.length === 0)
    return <ShortRow>No labels. Labels group and filter machines on the Machines page.</ShortRow>
  return (
    <Fields className={TILE_FIELDS}>
      {labels.map(([key, value]) => (
        <div key={key} className={FIELD}>
          <dt className="font-mono break-all text-muted-foreground">{key}</dt>
          <dd className="min-w-0 font-mono break-all">
            {key === FORK_OF ? <ForkOf id={value} /> : value}
          </dd>
        </div>
      ))}
    </Fields>
  )
}

// The machine a fork was made from: its name as a link while it is in the list, else its ID.
function ForkOf({ id }: { id: string }) {
  const { data } = useQuery({ ...machinesQuery, enabled: false })
  const source = data?.find((x) => x.id === id)
  if (!source) return id
  return (
    <Link to="/machines/$id" params={{ id }} className="rounded-sm text-brand hover:underline">
      {source.name}
    </Link>
  )
}

const KEY = /^[A-Za-z0-9_.-]{1,64}$/

function LabelsDialog({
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
      <DialogContent className="bg-card sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Labels of {machine.name}</DialogTitle>
          <DialogDescription>Keys of letters, digits, '.', '_' and '-'; values of any text.</DialogDescription>
        </DialogHeader>
        <LabelsForm machine={machine} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function LabelsForm({ machine, onDone }: { machine: Machine; onDone: () => void }) {
  const update = useUpdateMachine()
  const [rows, setRows] = useState(() => {
    const list = Object.entries(machine.metadata).map(([key, value]) => ({ key, value }))
    return list.length ? list : [{ key: '', value: '' }]
  })
  const set = (i: number, part: 'key' | 'value', text: string) =>
    setRows((r) => r.map((row, j) => (j === i ? { ...row, [part]: text } : row)))
  const filled = rows.filter((r) => r.key.trim())
  const keys = filled.map((r) => r.key.trim())
  const bad = keys.find((k) => !KEY.test(k)) ?? keys.find((k, i) => keys.indexOf(k) !== i)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (bad) return
    const metadata = Object.fromEntries(filled.map((r) => [r.key.trim(), r.value]))
    update.mutate(
      { id: machine.id, body: { metadata } },
      {
        onSuccess: () => onDone(),
        onError: (error) =>
          toast.error(`Could not change the labels of ${machine.name}`, {
            description: errorMessage(error),
          }),
      },
    )
  }

  return (
    <form onSubmit={submit} className="grid gap-3">
      <div className="grid gap-2">
        {rows.map((row, i) => (
          <div key={i} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] items-center gap-2">
            <Input
              aria-label={`Key ${i + 1}`}
              value={row.key}
              placeholder="key"
              onChange={(e) => set(i, 'key', e.target.value)}
              className="font-mono"
              autoComplete="off"
              spellCheck={false}
            />
            <Input
              aria-label={`Value ${i + 1}`}
              value={row.value}
              placeholder="value"
              maxLength={512}
              onChange={(e) => set(i, 'value', e.target.value)}
              className="font-mono"
              autoComplete="off"
              spellCheck={false}
              disabled={row.key === FORK_OF}
            />
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Remove ${row.key || `label ${i + 1}`}`}
                  className="text-muted-foreground hover:text-foreground"
                  onClick={() => setRows((r) => (r.length > 1 ? r.filter((_, j) => j !== i) : [{ key: '', value: '' }]))}
                >
                  <X aria-hidden />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Remove</TooltipContent>
            </Tooltip>
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between gap-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={rows.length >= 32}
          onClick={() => setRows((r) => [...r, { key: '', value: '' }])}
        >
          <Plus aria-hidden />
          Add a label
        </Button>
        {bad && (
          <Hint>
            {KEY.test(bad) ? `The key ${bad} is there twice.` : `The key ${bad} has a character a key cannot have.`}
          </Hint>
        )}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={!!bad || update.isPending} aria-busy={update.isPending}>
          {update.isPending && <Spinner />}
          Save labels
        </Button>
      </DialogFooter>
    </form>
  )
}
