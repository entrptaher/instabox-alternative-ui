import { useQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { loadKeys } from '#/instabox/loaders'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import {
  Block,
  Blocks,
  CopyButton,
  Empty,
  ErrorNote,
  FilterInput,
  Loading,
  NoMatch,
  Page,
  PageHeader,
  Panel,
  RowActions,
  Spinner,
  TABLE,
  Time,
  Toolbar,
  SortHead,
  countOf,
  share,
  timeValue,
  useSort,
} from '#/components/kit'
import { ScopeList } from '#/components/scope-list'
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
import { DropdownMenuItem } from '#/components/ui/dropdown-menu'
import { Input } from '#/components/ui/input'
import { Label } from '#/components/ui/label'
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import {
  ALL_SCOPES,
  accessWords,
  keysQuery,
  useCreateKey,
  useRevokeKey,
} from '#/instabox/account-queries'
import { errorMessage } from '#/instabox/client'
import { useDashboard } from '#/lib/dashboard'
import { renderNow } from '#/lib/now'
import { cn } from '#/lib/utils'
import type { FormEvent, MouseEvent } from 'react'
import type { ApiKey } from '#/instabox/account-queries'
import type { Scope } from '#/components/scope-list'
import type { Org } from '#/instabox/client'

export const Route = createFileRoute('/_app/keys')({
  loader: loadKeys,
  head: () => ({ meta: [{ title: 'API keys · instabox' }] }),
  component: KeysPage,
})


function KeysPage() {
  const { org } = useDashboard()
  const keys = useQuery(keysQuery(org.id))
  const [creating, setCreating] = useState(false)
  const [revoking, setRevoking] = useState<ApiKey | null>(null)
  const [query, setQuery] = useState('')

  const q = query.trim().toLowerCase()
  const filtered = keys.data?.filter((k) => k.name.toLowerCase().includes(q))
  const words = (k: ApiKey) => accessWords(k.scopes, org.personal)
  const { sorted: shown, ...sortProps } = useSort(filtered, KEY_SORT, {
    key: 'name',
    dir: 'asc',
  })

  return (
    <Page>
      <PageHeader title="API keys">
        <Button onClick={() => setCreating(true)}>
          <Plus aria-hidden />
          New key
        </Button>
      </PageHeader>
      <Toolbar>
        <FilterInput
          aria-label="Filter API keys"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </Toolbar>
      <Blocks fill>
        <Block>
          <Panel>
            {keys.isPending ? (
              <Loading />
            ) : keys.isError ? (
              <ErrorNote error={keys.error} onRetry={() => keys.refetch()} />
            ) : keys.data.length === 0 ? (
              <Empty title="No API keys">
                A key lets a script or a program use this workspace.
              </Empty>
            ) : !shown || shown.length === 0 ? (
              <NoMatch what="key" onClear={() => setQuery('')} />
            ) : (
              <Table className={TABLE.fixed}>
                <TableHeader>
                  <TableRow className={TABLE.headRow}>
                    <SortHead label="Name" column="name" style={share(100)} {...sortProps} />
                    <SortHead
                      label="Key"
                      column="key"
                      className={KEY}
                      style={share(45)}
                      {...sortProps}
                    />
                    <SortHead
                      label="Access"
                      column="access"
                      className={ACCESS}
                      style={share(110)}
                      {...sortProps}
                    />
                    <SortHead
                      label="Last used"
                      column="used"
                      className={TIMES}
                      style={share(45)}
                      {...sortProps}
                    />
                    <SortHead
                      label="Expires"
                      column="expires"
                      className={TIMES}
                      style={share(45)}
                      {...sortProps}
                    />
                    <TableHead className={cn(TABLE.head, TABLE.actions)}>
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.map((k) => (
                    <TableRow key={k.id} className={TABLE.row}>
                      <TableCell className={cn(TABLE.cell, '@max-4xl/block:py-1.5')}>
                        <span className="block truncate font-medium" title={k.name}>
                          {k.name}
                        </span>
                        {/* The facts of the columns that have no room. */}
                        <span className={cn(TABLE.under, '@4xl/block:hidden')}>
                          <span className="font-mono @md/block:hidden">{k.prefix}…</span>
                          <span title={k.scopes.join(', ')}>{words(k)}</span>
                          <span className="@2xl/block:hidden">
                            {k.lastUsedAt ? (
                              <>
                                Used <Time iso={k.lastUsedAt} />
                              </>
                            ) : (
                              'Never used'
                            )}
                          </span>
                          {k.expiresAt && (
                            <span className="@2xl/block:hidden">
                              {expired(k) ? 'Expired' : 'Expires'} <Time iso={k.expiresAt} />
                            </span>
                          )}
                        </span>
                      </TableCell>
                      <TableCell
                        className={cn(TABLE.cell, TABLE.clip, 'font-mono text-muted-foreground', KEY)}
                      >
                        {k.prefix}…
                      </TableCell>
                      <TableCell
                        className={cn(TABLE.cell, TABLE.clip, 'text-muted-foreground', ACCESS)}
                      >
                        <span title={k.scopes.join(', ')}>{words(k)}</span>
                      </TableCell>
                      <TableCell
                        className={cn(TABLE.cell, TABLE.clip, 'text-muted-foreground', TIMES)}
                      >
                        <TimeOrNever iso={k.lastUsedAt} />
                      </TableCell>
                      <TableCell
                        className={cn(TABLE.cell, TABLE.clip, 'text-muted-foreground', TIMES)}
                      >
                        {expired(k) ? (
                          <span title={k.expiresAt ?? undefined}>Expired</span>
                        ) : (
                          <TimeOrNever iso={k.expiresAt} />
                        )}
                      </TableCell>
                      <TableCell className={TABLE.cell}>
                        <RowActions name={k.name}>
                          <DropdownMenuItem
                            variant="destructive"
                            onSelect={() => setRevoking(k)}
                          >
                            Revoke…
                          </DropdownMenuItem>
                        </RowActions>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter>
                  <TableRow className={TABLE.headRow}>
                    <TableCell className={TABLE.foot}>
                      {countOf(shown.length, keys.data.length, 'key')}
                    </TableCell>
                    <TableCell className={cn(TABLE.foot, KEY)} />
                    <TableCell className={cn(TABLE.foot, ACCESS)} />
                    <TableCell className={cn(TABLE.foot, TIMES)} />
                    <TableCell className={cn(TABLE.foot, TIMES)} />
                    <TableCell className={TABLE.foot} />
                  </TableRow>
                </TableFooter>
              </Table>
            )}
          </Panel>
        </Block>
      </Blocks>

      <CreateKeyDialog org={org} open={creating} onOpenChange={setCreating} />
      <RevokeKeyDialog
        org={org}
        apiKey={revoking}
        onClose={() => setRevoking(null)}
      />
    </Page>
  )
}

// The width of the table from which each column shows; until then its fact is
// the second line of the name.
const KEY = 'hidden @md/block:table-cell'
const TIMES = 'hidden @2xl/block:table-cell'
const ACCESS = 'hidden @4xl/block:table-cell'

const expired = (k: ApiKey) => k.expiresAt !== null && Date.parse(k.expiresAt) < renderNow()

const KEY_SORT = {
  name: (k: ApiKey) => k.name,
  key: (k: ApiKey) => k.prefix,
  access: (k: ApiKey) => accessWords(k.scopes),
  used: (k: ApiKey) => timeValue(k.lastUsedAt),
  expires: (k: ApiKey) => timeValue(k.expiresAt),
}

function TimeOrNever({ iso }: { iso: string | null }) {
  return iso ? (
    <Time iso={iso} />
  ) : (
    <span className="text-subtle-foreground">Never</span>
  )
}

function CreateKeyDialog({
  org,
  open,
  onOpenChange,
}: {
  org: Org
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined}>
        {/* The form unmounts when the dialog closes, so the secret goes with it. */}
        <CreateKeyForm org={org} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function CreateKeyForm({ org, onDone }: { org: Org; onDone: () => void }) {
  const create = useCreateKey()
  const [name, setName] = useState('')
  const [access, setAccess] = useState<'full' | 'limited'>('full')
  const [scopes, setScopes] = useState<Array<Scope>>(['machines:read'])
  const [secret, setSecret] = useState<string | null>(null)
  const valid = name.trim() !== '' && (access === 'full' || scopes.length > 0)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!valid) return
    create.mutate(
      {
        orgId: org.id,
        body: {
          name: trimmed,
          // A workspace key without scopes has full access; the key of a personal
          // workspace must name its scopes, so it gets every one of them.
          ...(access === 'limited'
            ? { scopes }
            : org.personal && { scopes: ALL_SCOPES }),
        },
      },
      {
        onSuccess: (created) => setSecret(created.key),
        onError: (error) =>
          toast.error(`Could not create ${trimmed}`, {
            description: errorMessage(error),
          }),
      },
    )
  }

  if (secret)
    return (
      <>
        <DialogHeader>
          <DialogTitle>{name.trim()}</DialogTitle>
          <DialogDescription>Copy it now. It is not shown again.</DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2 rounded-lg border border-input bg-background py-1 pr-1 pl-3">
          <code className="min-w-0 flex-1 font-mono break-all">
            {secret}
          </code>
          <CopyButton text={secret} label="Copy the key" />
        </div>
        <DialogFooter className="pt-2">
          <Button onClick={onDone}>Done</Button>
        </DialogFooter>
      </>
    )

  return (
    <>
      <DialogHeader>
        <DialogTitle>New key</DialogTitle>
      </DialogHeader>
      <form onSubmit={submit} className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="key-name">Name</Label>
          <Input
            id="key-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            autoFocus
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <div className="grid gap-2">
          <Label id="key-access">Access</Label>
          <ToggleGroup
            type="single"
            variant="outline"
            aria-labelledby="key-access"
            value={access}
            onValueChange={(next) => next && setAccess(next as 'full' | 'limited')}
          >
            <ToggleGroupItem value="full">Full access</ToggleGroupItem>
            <ToggleGroupItem value="limited">Only what I choose</ToggleGroupItem>
          </ToggleGroup>
          {access === 'full' ? (
            <p className="text-xs text-muted-foreground">
              {org.personal
                ? 'All machines and snapshots of this workspace.'
                : 'Everything an admin of this workspace can do.'}
            </p>
          ) : (
            <div role="group" aria-labelledby="key-access" className="mt-1">
              <ScopeList value={scopes} onChange={setScopes} />
            </div>
          )}
        </div>
        <DialogFooter className="pt-2">
          <Button type="button" variant="outline" onClick={onDone}>
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={!valid || create.isPending}
            aria-busy={create.isPending}
          >
            {create.isPending && <Spinner />}
            Create key
          </Button>
        </DialogFooter>
      </form>
    </>
  )
}

function RevokeKeyDialog({
  org,
  apiKey,
  onClose,
}: {
  org: Org
  apiKey: ApiKey | null
  onClose: () => void
}) {
  const revoke = useRevokeKey()
  // The last key stays on screen while the dialog fades out.
  const [shown, setShown] = useState<ApiKey | null>(null)
  if (apiKey && apiKey !== shown) setShown(apiKey)

  const confirm = async (e: MouseEvent) => {
    // The dialog stays open until the API has answered.
    e.preventDefault()
    if (!shown) return
    try {
      await revoke.mutateAsync({ orgId: org.id, keyId: shown.id })
      toast(`Revoked ${shown.name}`)
    } catch (error) {
      toast.error(`Could not revoke ${shown.name}`, {
        description: errorMessage(error),
      })
    }
    onClose()
  }

  return (
    <AlertDialog
      open={!!apiKey}
      onOpenChange={(next) => !next && !revoke.isPending && onClose()}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">
            Revoke {shown?.name}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            Programs that use this key stop working at once.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={revoke.isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={revoke.isPending}
            aria-busy={revoke.isPending}
            onClick={confirm}
          >
            {revoke.isPending && <Spinner />}
            Revoke key
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
