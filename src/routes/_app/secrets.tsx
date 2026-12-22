import { useQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { loadSecrets } from '#/instabox/loaders'
import { Plus } from 'lucide-react'
import { RadioGroup } from 'radix-ui'
import { useState } from 'react'
import { toast } from 'sonner'
import {
  Empty,
  ErrorNote,
  FilterInput,
  Loading,
  Page,
  PageHeader,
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
import { Tile, Tiles, useTiles } from '#/components/tiles'
import type { TileSpec } from '#/components/tiles'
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
import {
  secretsQuery,
  useDeleteSecret,
  usePutSecret,
} from '#/instabox/account-queries'
import { errorMessage } from '#/instabox/client'
import { useDashboard } from '#/lib/dashboard'
import { cn } from '#/lib/utils'
import type { FormEvent, MouseEvent } from 'react'
import type { Secret } from '#/instabox/account-queries'
import type { Org } from '#/instabox/client'

export const Route = createFileRoute('/_app/secrets')({
  loader: loadSecrets,
  head: () => ({ meta: [{ title: 'Secrets · instabox' }] }),
  component: SecretsPage,
})

// One tile: the secrets over the frame's width.
const TILES = [
  { id: 'secrets', title: 'Secrets', size: 'fill' },
] as const satisfies ReadonlyArray<TileSpec>

function SecretsPage() {
  const tiles = useTiles('secrets', TILES)
  const { org } = useDashboard()
  const secrets = useQuery(secretsQuery(org.id))
  const [creating, setCreating] = useState(false)
  const [deleting, setDeleting] = useState<Secret | null>(null)
  const [query, setQuery] = useState('')

  const q = query.trim().toLowerCase()
  const filtered = secrets.data?.filter((s) => s.name.toLowerCase().includes(q))
  const { sorted: shown, ...sortProps } = useSort(filtered, SECRET_SORT, {
    key: 'name',
    dir: 'asc',
  })

  return (
    <Page>
      <PageHeader title="Secrets">
        <Button onClick={() => setCreating(true)}>
          <Plus aria-hidden />
          New secret
        </Button>
      </PageHeader>
      <Toolbar>
        <FilterInput
          aria-label="Filter secrets"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </Toolbar>
      <Tiles tiles={tiles}>
        <Tile id="secrets">
        {secrets.isPending ? (
          <Loading />
        ) : secrets.isError ? (
          <ErrorNote error={secrets.error} onRetry={() => secrets.refetch()} />
        ) : secrets.data.length === 0 ? (
          <Empty title="No secrets">
            A secret is a token or a password that your machines use.
          </Empty>
        ) : !shown || shown.length === 0 ? (
          <Empty title="No secret matches">
            <Button variant="outline" className="mt-3" onClick={() => setQuery('')}>
              Clear filter
            </Button>
          </Empty>
        ) : (
          <Table className={TABLE.fixed}>
            <TableHeader>
              <TableRow className={TABLE.headRow}>
                <SortHead label="Name" column="name" style={share(100)} {...sortProps} />
                <SortHead
                  label="Available as"
                  column="delivery"
                  className={DELIVERY}
                  style={share(110)}
                  {...sortProps}
                />
                <SortHead
                  label="Updated"
                  column="updated"
                  className={UPDATED}
                  style={share(45)}
                  {...sortProps}
                />
                <TableHead className={cn(TABLE.head, TABLE.actions)}>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((s) => (
                <TableRow key={s.id} className={TABLE.row}>
                  <TableCell className={cn(TABLE.cell, '@max-xl/tile:py-1.5')}>
                    <span className="block truncate font-mono font-medium" title={s.name}>
                      {s.name}
                    </span>
                    {/* The facts of the columns that have no room. */}
                    <span className="flex flex-wrap gap-x-3 text-xs whitespace-normal text-muted-foreground @xl/tile:hidden">
                      <span className="wrap-anywhere @md/tile:hidden">{availableAs(s)}</span>
                      <span>
                        Updated <Time iso={s.updatedAt} />
                      </span>
                    </span>
                  </TableCell>
                  <TableCell
                    className={cn(TABLE.cell, TABLE.clip, 'text-muted-foreground', DELIVERY)}
                  >
                    <span title={availableAs(s)}>{availableAs(s)}</span>
                  </TableCell>
                  <TableCell
                    className={cn(TABLE.cell, TABLE.clip, 'text-muted-foreground', UPDATED)}
                  >
                    <Time iso={s.updatedAt} />
                  </TableCell>
                  <TableCell className={TABLE.cell}>
                    <RowActions name={s.name}>
                      <DropdownMenuItem
                        variant="destructive"
                        onSelect={() => setDeleting(s)}
                      >
                        Delete…
                      </DropdownMenuItem>
                    </RowActions>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow className={TABLE.headRow}>
                <TableCell className={TABLE.foot}>
                  {countOf(shown.length, secrets.data.length, 'secret')}
                </TableCell>
                <TableCell className={cn(TABLE.foot, DELIVERY)} />
                <TableCell className={cn(TABLE.foot, UPDATED)} />
                <TableCell className={TABLE.foot} />
              </TableRow>
            </TableFooter>
          </Table>
        )}
        </Tile>
      </Tiles>

      <CreateSecretDialog
        org={org}
        open={creating}
        onOpenChange={setCreating}
      />
      <DeleteSecretDialog
        org={org}
        secret={deleting}
        onClose={() => setDeleting(null)}
      />
    </Page>
  )
}

// The width of the tile from which each column shows; until then its fact is
// the second line of the name.
const DELIVERY = 'hidden @md/tile:table-cell'
const UPDATED = 'hidden @xl/tile:table-cell'

const SECRET_SORT = {
  name: (s: Secret) => s.name,
  delivery: (s: Secret) => availableAs(s),
  updated: (s: Secret) => timeValue(s.updatedAt),
}

// An env secret is the machine's environment variable; a proxy secret is
// added to HTTPS requests to its hosts, `*` being every public host.
function availableAs(s: Secret) {
  if (s.delivery === 'env') return 'Variable'
  if (s.hosts.includes('*')) return 'Sent to any host'
  return `Sent to ${s.hosts.join(', ')}`
}

function CreateSecretDialog({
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
        <DialogHeader>
          <DialogTitle>New secret</DialogTitle>
        </DialogHeader>
        {/* The form unmounts when the dialog closes, so the value goes with it. */}
        <CreateSecretForm org={org} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

/** The two ways a machine gets a secret. */
const WAYS: Array<{ value: Secret['delivery']; label: string; hint: string }> = [
  {
    value: 'proxy',
    label: 'Sent to hosts',
    hint: 'Added to HTTPS requests to these hosts. Programs on the machine never see it.',
  },
  {
    value: 'env',
    label: 'Variable',
    hint: 'Programs on the machine read it as an environment variable.',
  },
]

function CreateSecretForm({ org, onDone }: { org: Org; onDone: () => void }) {
  const put = usePutSecret()
  const [name, setName] = useState('')
  const [value, setValue] = useState('')
  const [hosts, setHosts] = useState('')
  const [delivery, setDelivery] = useState<Secret['delivery']>('proxy')

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!name) return
    const list = hosts
      .split(',')
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean)
    put.mutate(
      {
        orgId: org.id,
        name,
        body:
          delivery === 'env'
            ? { delivery, value }
            : // Proxy delivery needs hosts; `*` is every public HTTPS host.
              { delivery, hosts: list.length > 0 ? list : ['*'], value },
      },
      {
        onSuccess: () => {
          toast(`Saved ${name}`)
          onDone()
        },
        onError: (error) =>
          toast.error(`Could not save ${name}`, {
            description: errorMessage(error),
          }),
      },
    )
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="secret-name">Name</Label>
        <Input
          id="secret-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          autoFocus
          pattern="[A-Za-z_][A-Za-z0-9_]{0,127}"
          placeholder="OPENAI_API_KEY"
          autoComplete="off"
          spellCheck={false}
          className="font-mono"
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="secret-value">Value</Label>
        <Input
          id="secret-value"
          type="password"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          className="font-mono"
        />
      </div>
      <div className="grid gap-2">
        <Label id="secret-delivery">Available as</Label>
        <RadioGroup.Root
          aria-labelledby="secret-delivery"
          value={delivery}
          onValueChange={(next) => setDelivery(next as Secret['delivery'])}
          className="grid gap-2"
        >
          {WAYS.map((w) => (
            <RadioGroup.Item
              key={w.value}
              value={w.value}
              aria-describedby={`secret-${w.value}`}
              className="group flex items-start gap-3 rounded-lg border border-input px-3 py-2.5 text-left transition-colors hover:bg-accent/60 data-[state=checked]:border-brand"
            >
              <span
                aria-hidden
                className="mt-0.75 flex size-4 flex-none items-center justify-center rounded-full border border-line-strong group-data-[state=checked]:border-brand"
              >
                <RadioGroup.Indicator className="size-2 rounded-full bg-brand" />
              </span>
              <span className="min-w-0">
                <span className="block font-medium">{w.label}</span>
                <span id={`secret-${w.value}`} className="mt-0.5 block text-xs text-pretty text-muted-foreground">
                  {w.hint}
                </span>
              </span>
            </RadioGroup.Item>
          ))}
        </RadioGroup.Root>
      </div>
      {delivery === 'proxy' && (
        <div className="grid gap-2">
          <Label htmlFor="secret-hosts">Hosts</Label>
          <Input
            id="secret-hosts"
            value={hosts}
            onChange={(e) => setHosts(e.target.value)}
            placeholder="api.example.com"
            aria-describedby="secret-hosts-help"
            autoComplete="off"
            spellCheck={false}
          />
          {/* An empty field sends the secret to every host: say so. */}
          <p id="secret-hosts-help" className="text-xs text-muted-foreground">
            Separate with commas. Empty: every HTTPS host.
          </p>
        </div>
      )}
      <DialogFooter className="pt-2">
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={!name || put.isPending}
          aria-busy={put.isPending}
        >
          {put.isPending && <Spinner />}
          Save secret
        </Button>
      </DialogFooter>
    </form>
  )
}

function DeleteSecretDialog({
  org,
  secret,
  onClose,
}: {
  org: Org
  secret: Secret | null
  onClose: () => void
}) {
  const remove = useDeleteSecret()
  // The last secret stays on screen while the dialog fades out.
  const [shown, setShown] = useState<Secret | null>(null)
  if (secret && secret !== shown) setShown(secret)

  const confirm = async (e: MouseEvent) => {
    // The dialog stays open until the API has answered.
    e.preventDefault()
    if (!shown) return
    try {
      await remove.mutateAsync({ orgId: org.id, name: shown.name })
      toast(`Deleted ${shown.name}`)
    } catch (error) {
      toast.error(`Could not delete ${shown.name}`, {
        description: errorMessage(error),
      })
    }
    onClose()
  }

  return (
    <AlertDialog
      open={!!secret}
      onOpenChange={(next) => !next && !remove.isPending && onClose()}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">
            Delete {shown?.name}?
          </AlertDialogTitle>
          <AlertDialogDescription>Machines stop receiving it.</AlertDialogDescription>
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
            Delete secret
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
