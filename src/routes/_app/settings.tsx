import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import { ArrowUpRight, Download, PackagePlus, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import {
  ConfirmDialog,
  CopyButton,
  ErrorNote,
  Field,
  Fields,
  Page,
  PageHeader,
  RowActions,
  RowButton,
  SettingRow,
  SettingRows,
  SkeletonFields,
  SkeletonRows,
  Spinner,
  TABLE,
  Time,
  Toolbar,
  ToolbarEnd,
  share,
} from '#/components/kit'
import { Tile, Tiles, TilesMenu, useTiles } from '#/components/tiles'
import { Button } from '#/components/ui/button'
import { Checkbox } from '#/components/ui/checkbox'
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import { OFFICIAL } from '#/instabox/billing-queries'
import { ApiError, errorMessage } from '#/instabox/client'
import { orgQuery } from '#/instabox/queries'
import {
  exportDownload,
  exportsQuery,
  grantsQuery,
  identitiesQuery,
  inviteCodeQuery,
  loadSettings,
  manages,
  oauthAppsQuery,
  useCreateExport,
  useCreateOAuthApp,
  useDeleteIdentity,
  useDeleteOAuthApp,
  useInvalidateOAuthApp,
  usePutIdentity,
  useRegenerateInviteCode,
  useRenameOrg,
  useRevokeGrant,
  useRotateOAuthSecret,
  useUpdateOAuthApp,
} from '#/instabox/workspace-queries'
import { useDashboard } from '#/lib/dashboard'
import { bytes, capitalize } from '#/lib/format'
import { cn } from '#/lib/utils'
import type { FormEvent, ReactNode } from 'react'
import type { Me, Org } from '#/instabox/client'
import type {
  ExportList,
  ExportSource,
  Identity,
  OAuthApp,
  OAuthGrant,
  Scope,
} from '#/instabox/workspace-queries'
import type { TileSpec } from '#/components/tiles'

export const Route = createFileRoute('/_app/settings')({
  loader: loadSettings,
  head: () => ({ meta: [{ title: 'Settings · instabox' }] }),
  component: SettingsPage,
})

// Type 4: the workspace and the apps that act for it at the left; the code,
// the access others have and the exports at the right; deleting it last.
const TILES = [
  { id: 'workspace', title: 'Workspace', size: 'fit', span: 6 },
  { id: 'apps', title: 'OAuth apps', size: 'fit', span: 6, grow: true },
  { id: 'identities', title: 'Machine identities', size: 'fit', span: 6, grow: true },
  { id: 'code', title: 'Invite code', size: 'fit', column: 1, span: 6 },
  { id: 'grants', title: 'Apps with access', size: 'fit', column: 1, span: 6, grow: true },
  { id: 'exports', title: 'Exports', size: 'fit', column: 1, span: 6 },
  { id: 'delete', title: 'Delete the workspace', size: 'fit', band: 1 },
] as const satisfies ReadonlyArray<TileSpec>

const ALL_SCOPES: Array<Scope> = [
  'machines:read',
  'machines:write',
  'machines:delete',
  'images:read',
  'images:write',
  'images:delete',
]
/** What an app may ask for when the form names no scopes: the API's own default. */
const DEFAULT_SCOPES: Array<Scope> = [
  'machines:read',
  'machines:write',
  'machines:delete',
  'images:read',
]

const ROLE = { owner: 'Owner', admin: 'Admin', member: 'Member' } as const

/** The status code of a failed read, for the reason it gives. */
const statusOf = (e: unknown) => (e instanceof ApiError ? e.status : 0)

function SettingsPage() {
  const { org: listed, me } = useDashboard()
  const detail = useQuery(orgQuery(listed.id))
  const org = detail.data ?? listed
  // A personal workspace cannot be deleted: it has no delete tile.
  const specs = useMemo(
    () => (org.personal ? TILES.filter((t) => t.id !== 'delete') : TILES),
    [org.personal],
  )
  const tiles = useTiles('settings', specs)
  return (
    <Page>
      <PageHeader title="Settings" />
      <Toolbar>
        <ToolbarEnd>
          <TilesMenu tiles={tiles} />
        </ToolbarEnd>
      </Toolbar>
      <Tiles tiles={tiles}>
        <Tile id="workspace" action={ROLE[org.role ?? 'member']}>
          <WorkspaceTile org={org} />
        </Tile>
        <Tile id="apps">
          <AppsTile org={org} me={me} />
        </Tile>
        <Tile id="identities">
          <IdentitiesTile org={org} />
        </Tile>
        <Tile id="code">
          <InviteCodeTile org={org} />
        </Tile>
        <Tile id="grants">
          <GrantsTile org={org} me={me} />
        </Tile>
        <Tile id="exports">
          <ExportsTile org={org} />
        </Tile>
        <Tile id="delete">
          <DeleteTile org={org} />
        </Tile>
      </Tiles>
    </Page>
  )
}

/** A link to the official dashboard, in a new tab. */
function OfficialLink({
  path,
  className,
  disabled = false,
  children,
}: {
  path: string
  className?: string
  disabled?: boolean
  children: ReactNode
}) {
  if (disabled)
    return (
      <Button variant="outline" className={className} disabled>
        {children}
      </Button>
    )
  return (
    <Button variant="outline" className={className} asChild>
      <a href={`${OFFICIAL}${path}`} target="_blank" rel="noreferrer">
        {children}
        <ArrowUpRight aria-hidden />
        <span className="sr-only">(opens the official dashboard)</span>
      </a>
    </Button>
  )
}

/** A multi-line field, one value on each line, in the look of `Input`. */
function Lines({
  id,
  value,
  onChange,
  placeholder,
  required,
}: {
  id: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  required?: boolean
}) {
  return (
    <textarea
      id={id}
      rows={3}
      value={value}
      required={required}
      placeholder={placeholder}
      spellCheck={false}
      autoComplete="off"
      onChange={(e) => onChange(e.target.value)}
      className="min-h-20 w-full min-w-0 rounded-lg border border-input bg-background px-3 py-2 font-mono text-sm transition-colors placeholder:text-subtle-foreground disabled:cursor-not-allowed disabled:opacity-50 max-md:text-base"
    />
  )
}

const lines = (text: string) =>
  text
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean)

/** A secret that is shown once, with its copy button. */
function Secret({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-input bg-background py-1 pr-1 pl-3">
      <code className="min-w-0 flex-1 font-mono break-all">{value}</code>
      <CopyButton text={value} label={label} />
    </div>
  )
}

// ---------------------------------------------------------------------------
// The workspace: its name, ID, plan and the user's role.

function WorkspaceTile({ org }: { org: Org }) {
  const rename = useRenameOrg()
  const [draft, setDraft] = useState<string | null>(null)
  const name = draft ?? org.name
  const can = manages(org)
  const dirty = name.trim() !== org.name && name.trim() !== ''
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!dirty) return
    const next = name.trim()
    rename.mutate(
      { orgId: org.id, name: next },
      {
        onSuccess: () => setDraft(null),
        onError: (error) =>
          toast.error(`Could not rename ${org.name}`, { description: errorMessage(error) }),
      },
    )
  }
  return (
    <SettingRows>
      <SettingRow
        label="Name"
        htmlFor="workspace-name"
        hint={
          can
            ? 'Every member sees it in the workspace switcher.'
            : 'Only the owner and admins rename the workspace.'
        }
      >
        <form onSubmit={submit} className="flex w-full items-center gap-2 sm:w-auto">
          <Input
            id="workspace-name"
            value={name}
            maxLength={64}
            autoComplete="off"
            spellCheck={false}
            disabled={!can || rename.isPending}
            aria-describedby="workspace-name-hint"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setDraft(null)}
            className="sm:w-56"
          />
          <Button
            type="submit"
            variant="outline"
            disabled={!can || !dirty || rename.isPending}
            aria-busy={rename.isPending}
          >
            {rename.isPending && <Spinner />}
            Rename
          </Button>
        </form>
      </SettingRow>
      <Fields>
        <Field label="ID">
          <span className="truncate font-mono text-muted-foreground">{org.id}</span>
          <CopyButton text={org.id} label="Copy the ID" />
        </Field>
        <Field label="Plan">
          <Link to="/billing" className="rounded-sm text-brand hover:underline">
            {org.tier === 'free' ? 'Free' : capitalize(org.tier)}
          </Link>
        </Field>
        <Field label="Kind">{org.personal ? 'Personal: no other members' : 'Shared'}</Field>
        <Field label="Created">
          <Time iso={org.createdAt} />
        </Field>
      </Fields>
    </SettingRows>
  )
}

// ---------------------------------------------------------------------------
// The invite code: lets people outside the workspace make their own account.

const CODE_STATE = {
  unused: 'Not used yet',
  partially_used: 'In use',
  used: 'Used up',
  revoked: 'Revoked',
} as const

function InviteCodeTile({ org }: { org: Org }) {
  const can = manages(org)
  // A workspace without a paid plan has no code (402): it is not asked for.
  const paid = org.tier !== 'free'
  const code = useQuery({ ...inviteCodeQuery(org.id), enabled: can && paid })
  const regenerate = useRegenerateInviteCode()
  const [confirming, setConfirming] = useState(false)

  if (!can)
    return (
      <SettingRows>
        <SettingRow label="Code" hint="Only the owner and admins see the invite code.">
          <span className="text-muted-foreground">Hidden</span>
        </SettingRow>
      </SettingRows>
    )
  if (paid && code.isPending) return <SkeletonFields rows={5} />
  if (!paid || code.isError || !code.data)
    return !paid || statusOf(code.error) === 402 ? (
      <SettingRows>
        <SettingRow
          label="Invite code"
          hint="A paid plan comes with a code that lets people make their own instabox account."
        >
          <Button variant="outline" asChild>
            <Link to="/billing">See the plan</Link>
          </Button>
        </SettingRow>
      </SettingRows>
    ) : (
      <ErrorNote error={code.error} onRetry={() => code.refetch()} />
    )

  const c = code.data
  const live = c.state !== 'revoked' && c.state !== 'used'
  return (
    <SettingRows>
      <SettingRow
        label="Code"
        hint="People who use it get their own instabox account. They do not join this workspace."
      >
        <code className="font-mono">{c.code}</code>
        <CopyButton text={c.code} label="Copy the code" />
      </SettingRow>
      <Fields>
        <Field label="Used" numeric>
          {c.useCount} of {c.maxUses}
        </Field>
        <Field label="State" numeric>
          {CODE_STATE[c.state]}
        </Field>
      </Fields>
      {c.redeemers.length > 0 && (
        <Table className={TABLE.fixed}>
          <TableHeader>
            <TableRow className={TABLE.headRow}>
              <TableHead className={TABLE.head} style={share(100)}>
                Joined with it
              </TableHead>
              <TableHead className={TABLE.head} style={share(50)}>
                When
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {c.redeemers.map((r) => (
              <TableRow key={`${r.login}-${r.redeemedAt}`} className={TABLE.row}>
                <TableCell className={cn(TABLE.cell, TABLE.clip)}>
                  <span title={r.email ?? r.login}>{r.login}</span>
                </TableCell>
                <TableCell className={cn(TABLE.cell, TABLE.clip, 'text-muted-foreground')}>
                  <Time iso={r.redeemedAt} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <SettingRow
        label="New code"
        hint={
          live
            ? 'For a code that leaked: this one stops working at once, and the new one gets the uses that are left.'
            : 'This code cannot be replaced: it is used up or was revoked.'
        }
      >
        <Button
          variant="outline"
          disabled={!live || regenerate.isPending}
          aria-busy={regenerate.isPending}
          onClick={() => setConfirming(true)}
        >
          {regenerate.isPending && <Spinner />}
          New code…
        </Button>
      </SettingRow>
      <ConfirmDialog
        subject={confirming ? c : null}
        title={() => 'Replace the invite code?'}
        description={() => 'The current code stops working at once. Anyone who has it needs the new one.'}
        action="Replace code"
        onClose={() => setConfirming(false)}
        onConfirm={() =>
          regenerate.mutateAsync(org.id).catch((error) =>
            toast.error('Could not replace the invite code', {
              description: errorMessage(error),
            }),
          )
        }
      />
    </SettingRows>
  )
}

// ---------------------------------------------------------------------------
// OAuth apps the workspace publishes.

function AppsTile({ org, me }: { org: Org; me: Me }) {
  const reason = !manages(org)
    ? 'Only the owner and admins publish OAuth apps.'
    : !me.oauthPublishing
      ? 'Publishing OAuth apps is not open to this account.'
      : null
  const apps = useQuery({ ...oauthAppsQuery(org.id), enabled: !reason })
  const [editing, setEditing] = useState<OAuthApp | 'new' | null>(null)
  const [secret, setSecret] = useState<{ app: OAuthApp; secret: string } | null>(null)
  const [rotating, setRotating] = useState<OAuthApp | null>(null)
  const [ending, setEnding] = useState<OAuthApp | null>(null)
  const [deleting, setDeleting] = useState<OAuthApp | null>(null)
  const rotate = useRotateOAuthSecret()
  const invalidate = useInvalidateOAuthApp()
  const remove = useDeleteOAuthApp()
  const full = (apps.data?.length ?? 0) >= 10

  return (
    <SettingRows>
      <SettingRow
        label="Register an app"
        hint={
          reason ??
          (full
            ? 'A workspace has at most 10 apps. Delete one to register another.'
            : 'An app signs people in with instabox and acts for them with the scopes they approve.')
        }
      >
        <Button
          variant="outline"
          disabled={Boolean(reason) || full || apps.isPending}
          onClick={() => setEditing('new')}
        >
          <Plus aria-hidden />
          New app
        </Button>
      </SettingRow>
      {!reason &&
        (apps.isPending ? (
          <SkeletonRows rows={2} />
        ) : apps.isError ? (
          <ErrorNote error={apps.error} onRetry={() => apps.refetch()} />
        ) : (
          apps.data.length > 0 && (
            <Table className={TABLE.fixed}>
              <TableHeader>
                <TableRow className={TABLE.headRow}>
                  <TableHead className={TABLE.head} style={share(100)}>
                    App
                  </TableHead>
                  <TableHead className={TABLE.head} style={share(50)}>
                    Type
                  </TableHead>
                  <TableHead className={cn(TABLE.head, 'hidden md:table-cell')} style={share(50)}>
                    Created
                  </TableHead>
                  <TableHead className={cn(TABLE.head, TABLE.actions)}>
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {apps.data.map((a) => (
                  <TableRow key={a.id} className={TABLE.row}>
                    <TableCell className={cn(TABLE.cell, TABLE.clip)}>
                      <span className="font-medium" title={a.redirectUris.join('\n')}>
                        {a.name}
                      </span>
                      {a.verified && (
                        <span className="text-muted-foreground"> · Verified</span>
                      )}
                    </TableCell>
                    <TableCell className={cn(TABLE.cell, TABLE.clip, 'text-muted-foreground')}>
                      {capitalize(a.type)}
                    </TableCell>
                    <TableCell
                      className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground md:table-cell')}
                    >
                      <Time iso={a.createdAt} />
                    </TableCell>
                    <TableCell className={TABLE.cell}>
                      <RowActions name={a.name}>
                        <DropdownMenuItem disabled={a.verified} onSelect={() => setEditing(a)}>
                          {a.verified ? 'Edit: verified apps change through instabox' : 'Edit…'}
                        </DropdownMenuItem>
                        {a.type === 'confidential' && (
                          <DropdownMenuItem onSelect={() => setRotating(a)}>
                            New secret…
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem onSelect={() => setEnding(a)}>
                          End every sign-in…
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(a)}>
                          Delete…
                        </DropdownMenuItem>
                      </RowActions>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )
        ))}

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          {editing !== null && (
            <AppForm
              org={org}
              app={editing === 'new' ? null : editing}
              onDone={(created) => {
                setEditing(null)
                if (created) setSecret(created)
              }}
            />
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={secret !== null} onOpenChange={(open) => !open && setSecret(null)}>
        <DialogContent>
          {secret && (
            <>
              <DialogHeader>
                <DialogTitle className="wrap-anywhere">{secret.app.name}</DialogTitle>
                <DialogDescription>Copy the secret now. It is not shown again.</DialogDescription>
              </DialogHeader>
              <div className="grid gap-2">
                <Label>Client ID</Label>
                <Secret value={secret.app.id} label="Copy the client ID" />
              </div>
              <div className="grid gap-2">
                <Label>Client secret</Label>
                <Secret value={secret.secret} label="Copy the secret" />
              </div>
              <DialogFooter className="pt-2">
                <Button onClick={() => setSecret(null)}>Done</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        subject={rotating}
        title={(a) => `New secret for ${a.name}?`}
        description={() => 'The current secret keeps working for 24 hours, so the app can change over.'}
        action="Make new secret"
        destructive={false}
        onClose={() => setRotating(null)}
        onConfirm={(a) =>
          rotate.mutateAsync({ orgId: org.id, appId: a.id }).then(
            (r) => setSecret({ app: a, secret: r.clientSecret }),
            (error) =>
              toast.error(`Could not make a new secret for ${a.name}`, {
                description: errorMessage(error),
              }),
          )
        }
      />
      <ConfirmDialog
        subject={ending}
        title={(a) => `End every sign-in of ${a.name}?`}
        description={() =>
          'Every token of the app stops at once. People must approve it again to use it. The app stays.'
        }
        action="End sign-ins"
        onClose={() => setEnding(null)}
        onConfirm={(a) =>
          invalidate.mutateAsync({ orgId: org.id, appId: a.id }).then(
            () => toast(`Ended every sign-in of ${a.name}`),
            (error) =>
              toast.error(`Could not end the sign-ins of ${a.name}`, {
                description: errorMessage(error),
              }),
          )
        }
      />
      <ConfirmDialog
        subject={deleting}
        title={(a) => `Delete ${a.name}?`}
        description={() => 'Its tokens stop at once, and every workspace loses its access.'}
        action="Delete app"
        onClose={() => setDeleting(null)}
        onConfirm={(a) =>
          remove.mutateAsync({ orgId: org.id, appId: a.id }).catch((error) =>
            toast.error(`Could not delete ${a.name}`, { description: errorMessage(error) }),
          )
        }
      />
    </SettingRows>
  )
}

function AppForm({
  org,
  app,
  onDone,
}: {
  org: Org
  app: OAuthApp | null
  onDone: (created?: { app: OAuthApp; secret: string }) => void
}) {
  const create = useCreateOAuthApp()
  const update = useUpdateOAuthApp()
  const [name, setName] = useState(app?.name ?? '')
  const [website, setWebsite] = useState(app?.website ?? '')
  const [uris, setUris] = useState(app?.redirectUris.join('\n') ?? '')
  const [type, setType] = useState<OAuthApp['type']>(app?.type ?? 'confidential')
  const [scopes, setScopes] = useState<Array<Scope>>(app?.scopes ?? DEFAULT_SCOPES)
  const pending = create.isPending || update.isPending
  const redirectUris = lines(uris)
  const valid = name.trim() !== '' && redirectUris.length >= 1 && redirectUris.length <= 10 && scopes.length > 0

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!valid) return
    const body = {
      name: name.trim(),
      website: website.trim(),
      redirectUris,
      scopes: ALL_SCOPES.filter((s) => scopes.includes(s)),
    }
    const fail = (error: unknown) =>
      toast.error(app ? `Could not change ${app.name}` : `Could not register ${body.name}`, {
        description: errorMessage(error),
      })
    if (app)
      update.mutate({ orgId: org.id, appId: app.id, body }, { onSuccess: () => onDone(), onError: fail })
    else
      create.mutate(
        { orgId: org.id, body: { ...body, type } },
        {
          onSuccess: (r) =>
            onDone(r.clientSecret ? { app: r.app, secret: r.clientSecret } : undefined),
          onError: fail,
        },
      )
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="wrap-anywhere">{app ? `Edit ${app.name}` : 'New app'}</DialogTitle>
        <DialogDescription>
          {app
            ? 'A change applies to the next sign-in. Tokens that exist keep their scopes.'
            : 'People see its name and website when they approve it.'}
        </DialogDescription>
      </DialogHeader>
      <form onSubmit={submit} className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="app-name">Name</Label>
          <Input
            id="app-name"
            value={name}
            maxLength={64}
            required
            autoFocus
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="app-website">Website</Label>
          <Input
            id="app-website"
            type="url"
            value={website}
            placeholder="https://"
            autoComplete="off"
            onChange={(e) => setWebsite(e.target.value)}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="app-uris">Redirect URIs</Label>
          <Lines
            id="app-uris"
            value={uris}
            required
            placeholder={'https://example.com/callback\nhttp://127.0.0.1/callback'}
            onChange={setUris}
          />
          <p className="text-xs text-muted-foreground">
            One to ten, one on each line: https for any host, http only for 127.0.0.1.
          </p>
        </div>
        {!app && (
          <div className="grid gap-2">
            <Label id="app-type">Type</Label>
            <ToggleGroup
              type="single"
              variant="outline"
              aria-labelledby="app-type"
              value={type}
              onValueChange={(next) => next && setType(next as OAuthApp['type'])}
            >
              <ToggleGroupItem value="confidential">Confidential</ToggleGroupItem>
              <ToggleGroupItem value="public">Public</ToggleGroupItem>
            </ToggleGroup>
            <p className="text-xs text-muted-foreground">
              {type === 'confidential'
                ? 'A server keeps its client secret.'
                : 'A desktop or browser app: it has no secret.'}
            </p>
          </div>
        )}
        <fieldset className="grid gap-2">
          <legend className="mb-2 text-sm font-medium">Scopes it may ask for</legend>
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
            {ALL_SCOPES.map((s) => (
              <label key={s} className="flex items-center gap-2 font-mono text-xs">
                <Checkbox
                  checked={scopes.includes(s)}
                  onCheckedChange={(on) =>
                    setScopes((prev) => (on ? [...prev, s] : prev.filter((x) => x !== s)))
                  }
                />
                {s}
              </label>
            ))}
          </div>
        </fieldset>
        <DialogFooter className="pt-2">
          <Button type="button" variant="outline" onClick={() => onDone()}>
            Cancel
          </Button>
          <Button type="submit" disabled={!valid || pending} aria-busy={pending}>
            {pending && <Spinner />}
            {app ? 'Save app' : 'Register app'}
          </Button>
        </DialogFooter>
      </form>
    </>
  )
}

// ---------------------------------------------------------------------------
// The apps that have access to the workspace.

function GrantsTile({ org, me }: { org: Org; me: Me }) {
  const grants = useQuery(grantsQuery(org.id))
  const revoke = useRevokeGrant()
  const [revoking, setRevoking] = useState<OAuthGrant | null>(null)
  if (grants.isPending) return <SkeletonRows rows={2} />
  if (grants.isError) return <ErrorNote error={grants.error} onRetry={() => grants.refetch()} />
  if (grants.data.length === 0)
    return (
      <SettingRows>
        <SettingRow
          label="No app has access"
          hint="An app gets access when a member approves it at its sign-in. You can revoke it here."
        >
          <span className="text-muted-foreground tabular-nums">0</span>
        </SettingRow>
      </SettingRows>
    )
  const mayRevoke = (g: OAuthGrant) => manages(org) || g.userId === me.userId
  return (
    <>
      <Table className={TABLE.fixed}>
        <TableHeader>
          <TableRow className={TABLE.headRow}>
            <TableHead className={TABLE.head} style={share(100)}>
              App
            </TableHead>
            <TableHead className={cn(TABLE.head, 'hidden sm:table-cell')} style={share(60)}>
              Approved by
            </TableHead>
            <TableHead className={cn(TABLE.head, 'hidden md:table-cell')} style={share(50)}>
              Since
            </TableHead>
            <TableHead className={cn(TABLE.head, TABLE.actions)}>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {grants.data.map((g) => (
            <TableRow key={g.id} className={TABLE.row}>
              <TableCell className={cn(TABLE.cell, TABLE.clip)}>
                <span className="font-medium" title={g.scopes.join(', ')}>
                  {g.app.name}
                </span>
                {g.app.publisher && (
                  <span className="text-muted-foreground"> · {g.app.publisher}</span>
                )}
              </TableCell>
              <TableCell className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground sm:table-cell')}>
                {g.userLogin}
              </TableCell>
              <TableCell className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground md:table-cell')}>
                <Time iso={g.createdAt} />
              </TableCell>
              <TableCell className={TABLE.cell}>
                <RowActions name={g.app.name}>
                  <DropdownMenuItem
                    variant="destructive"
                    disabled={!mayRevoke(g)}
                    onSelect={() => setRevoking(g)}
                  >
                    {mayRevoke(g)
                      ? 'Revoke access…'
                      : 'Revoke: the owner, admins or the approver'}
                  </DropdownMenuItem>
                </RowActions>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <ConfirmDialog
        subject={revoking}
        title={(g) => `Revoke the access of ${g.app.name}?`}
        description={() => 'Every token of it stops, and its SSH connections close.'}
        action="Revoke access"
        onClose={() => setRevoking(null)}
        onConfirm={(g) =>
          revoke.mutateAsync({ orgId: org.id, grantId: g.id }).catch((error) =>
            toast.error(`Could not revoke the access of ${g.app.name}`, {
              description: errorMessage(error),
            }),
          )
        }
      />
    </>
  )
}

// ---------------------------------------------------------------------------
// Machine identities.

function IdentitiesTile({ org }: { org: Org }) {
  const identities = useQuery(identitiesQuery(org.id))
  const remove = useDeleteIdentity()
  const [editing, setEditing] = useState<Identity | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Identity | null>(null)
  const off =
    identities.error instanceof ApiError &&
    (identities.error.code === 'feature_disabled' || identities.error.status === 404)
  const full = (identities.data?.length ?? 0) >= 16
  const reason = off
    ? 'Machine identities are off for this workspace.'
    : !manages(org)
      ? 'Only the owner and admins create identities.'
      : full
        ? 'A workspace has at most 16 identities.'
        : null

  return (
    <SettingRows>
      <SettingRow
        label="New identity"
        hint={
          reason ??
          "A token that a machine's proxy adds to its requests to one service's API, so that the service knows which machine calls."
        }
      >
        <Button
          variant="outline"
          disabled={Boolean(reason) || identities.isPending}
          onClick={() => setEditing('new')}
        >
          <Plus aria-hidden />
          New identity
        </Button>
      </SettingRow>
      {identities.isPending ? (
        <SkeletonRows rows={2} />
      ) : identities.isError ? (
        !off && <ErrorNote error={identities.error} onRetry={() => identities.refetch()} />
      ) : (
        identities.data.length > 0 && (
          <Table className={TABLE.fixed}>
            <TableHeader>
              <TableRow className={TABLE.headRow}>
                <TableHead className={TABLE.head} style={share(80)}>
                  Name
                </TableHead>
                <TableHead className={TABLE.head} style={share(100)}>
                  Hosts
                </TableHead>
                <TableHead className={cn(TABLE.head, 'hidden md:table-cell')} style={share(45)}>
                  Changed
                </TableHead>
                <TableHead className={cn(TABLE.head, TABLE.actions)}>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {identities.data.map((i) => (
                <TableRow key={i.id} className={TABLE.row}>
                  <TableCell className={cn(TABLE.cell, TABLE.clip, 'font-medium')}>
                    <span title={`Audience: ${i.audience}`}>{i.name}</span>
                  </TableCell>
                  <TableCell className={cn(TABLE.cell, TABLE.clip, 'font-mono text-muted-foreground')}>
                    <span title={i.hosts.join('\n')}>{i.hosts.join(', ')}</span>
                  </TableCell>
                  <TableCell className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground md:table-cell')}>
                    <Time iso={i.updatedAt} />
                  </TableCell>
                  <TableCell className={TABLE.cell}>
                    <RowActions name={i.name}>
                      <DropdownMenuItem disabled={!manages(org)} onSelect={() => setEditing(i)}>
                        Edit…
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        disabled={!manages(org)}
                        onSelect={() => setDeleting(i)}
                      >
                        Delete…
                      </DropdownMenuItem>
                    </RowActions>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )
      )}
      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          {editing !== null && (
            <IdentityForm
              org={org}
              identity={editing === 'new' ? null : editing}
              onDone={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        subject={deleting}
        title={(i) => `Delete ${i.name}?`}
        description={() =>
          'Machines stop sending its token within seconds. A token already sent stays valid until it expires.'
        }
        action="Delete identity"
        onClose={() => setDeleting(null)}
        onConfirm={(i) =>
          remove.mutateAsync({ orgId: org.id, name: i.name }).catch((error) =>
            toast.error(`Could not delete ${i.name}`, { description: errorMessage(error) }),
          )
        }
      />
    </SettingRows>
  )
}

function IdentityForm({
  org,
  identity,
  onDone,
}: {
  org: Org
  identity: Identity | null
  onDone: () => void
}) {
  const put = usePutIdentity()
  const [name, setName] = useState(identity?.name ?? '')
  const [audience, setAudience] = useState(identity?.audience ?? '')
  const [hosts, setHosts] = useState(identity?.hosts.join('\n') ?? '')
  const [header, setHeader] = useState(identity?.header ?? '')
  const [claims, setClaims] = useState(identity?.claimMetadata.join(', ') ?? '')
  const valid = name.trim() !== '' && audience.trim() !== '' && lines(hosts).length > 0

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!valid) return
    const n = name.trim()
    put.mutate(
      {
        orgId: org.id,
        name: n,
        body: {
          audience: audience.trim(),
          hosts: lines(hosts).map((h) => h.toLowerCase()),
          ...(header.trim() && { header: header.trim() }),
          claimMetadata: lines(claims),
        },
      },
      {
        onSuccess: onDone,
        onError: (error) =>
          toast.error(`Could not save ${n}`, { description: errorMessage(error) }),
      },
    )
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="wrap-anywhere">
          {identity ? `Edit ${identity.name}` : 'New identity'}
        </DialogTitle>
        <DialogDescription>
          {identity
            ? 'Machines that use it take the change within seconds.'
            : 'Machines that select it send its token to the hosts below.'}
        </DialogDescription>
      </DialogHeader>
      <form onSubmit={submit} className="grid gap-4">
        {!identity && (
          <div className="grid gap-2">
            <Label htmlFor="identity-name">Name</Label>
            <Input
              id="identity-name"
              value={name}
              required
              autoFocus
              autoComplete="off"
              spellCheck={false}
              className="font-mono"
              onChange={(e) => setName(e.target.value)}
            />
          </div>
        )}
        <div className="grid gap-2">
          <Label htmlFor="identity-audience">Audience</Label>
          <Input
            id="identity-audience"
            value={audience}
            required
            autoFocus={Boolean(identity)}
            autoComplete="off"
            spellCheck={false}
            placeholder="https://api.example.com"
            onChange={(e) => setAudience(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">The token's aud claim: what the service checks.</p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="identity-hosts">Hosts</Label>
          <Lines
            id="identity-hosts"
            value={hosts}
            required
            placeholder="api.example.com"
            onChange={setHosts}
          />
          <p className="text-xs text-muted-foreground">
            Exact host names of the service's API, one on each line: no wildcard, IP or port.
          </p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="identity-header">Header</Label>
          <Input
            id="identity-header"
            value={header}
            autoComplete="off"
            spellCheck={false}
            placeholder="Instabox-Machine-Identity"
            className="font-mono"
            onChange={(e) => setHeader(e.target.value)}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="identity-claims">Labels in the token</Label>
          <Input
            id="identity-claims"
            value={claims}
            autoComplete="off"
            spellCheck={false}
            placeholder="app, env"
            className="font-mono"
            onChange={(e) => setClaims(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            Label keys of the machine to copy into the token, with commas between them.
          </p>
        </div>
        <DialogFooter className="pt-2">
          <Button type="button" variant="outline" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" disabled={!valid || put.isPending} aria-busy={put.isPending}>
            {put.isPending && <Spinner />}
            {identity ? 'Save identity' : 'Create identity'}
          </Button>
        </DialogFooter>
      </form>
    </>
  )
}

// ---------------------------------------------------------------------------
// Exports of /data: open only while the workspace is paused or disabled.

const EXPORT_STATE = {
  queued: 'Queued',
  building: 'Building',
  ready: 'Ready',
  failed: 'Failed',
  expired: 'Expired',
} as const

function ExportsTile({ org }: { org: Org }) {
  const list = useQuery(exportsQuery(org.id))
  if (list.isPending) return <SkeletonFields rows={2} />
  if (list.isError) return <ErrorNote error={list.error} onRetry={() => list.refetch()} />
  return <Exports org={org} list={list.data} />
}

function Exports({ org, list }: { org: Org; list: ExportList }) {
  const create = useCreateExport()
  const [asked, setAsked] = useState<string | null>(null)
  const { sources } = list
  const machines = sources.filter((s) => s.kind === 'machine').length
  const snapshots = sources.length - machines
  const size = sources.reduce((sum, s) => sum + s.dataSizeBytes, 0)
  const open = list.exportable || sources.some((s) => s.exportable || s.export)
  const counted = [
    machines > 0 && `${machines} machine${machines === 1 ? '' : 's'}`,
    snapshots > 0 && `${snapshots} snapshot${snapshots === 1 ? '' : 's'}`,
  ]
    .filter(Boolean)
    .join(', ')

  const start = (s: ExportSource) => {
    setAsked(s.id)
    create.mutate(
      { orgId: org.id, source: s },
      {
        onError: (error) =>
          toast.error(`Could not export ${s.name}`, { description: errorMessage(error) }),
        onSettled: () => setAsked(null),
      },
    )
  }

  return (
    <SettingRows>
      <SettingRow
        label="Export /data"
        hint={
          open
            ? `Each export is a .tar.gz of the saved disk, kept for 7 days.${list.purgeAt ? ` The workspace's data is deleted on ${new Date(list.purgeAt).toLocaleDateString('en', { month: 'short', day: 'numeric', timeZone: 'UTC' })}.` : ''}`
            : 'Exports open only while the workspace is paused for a failed payment or disabled. Until then the data is on the machines.'
        }
      >
        <span className="whitespace-nowrap text-muted-foreground tabular-nums">
          {sources.length === 0 ? 'Nothing to export' : `${counted} · ${bytes(size)}`}
        </span>
      </SettingRow>
      {open && sources.length > 0 && (
        <Table className={TABLE.fixed}>
          <TableHeader>
            <TableRow className={TABLE.headRow}>
              <TableHead className={TABLE.head} style={share(100)}>
                Name
              </TableHead>
              <TableHead className={cn(TABLE.head, TABLE.num, 'hidden sm:table-cell')} style={share(40)}>
                Size
              </TableHead>
              <TableHead className={TABLE.head} style={share(45)}>
                Export
              </TableHead>
              <TableHead className={cn(TABLE.head, TABLE.actions)}>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sources.map((s) => {
              const e = s.export
              const ready = e?.status === 'ready'
              const busy = e?.status === 'queued' || e?.status === 'building'
              return (
                <TableRow key={`${s.kind}-${s.id}`} className={TABLE.row}>
                  <TableCell className={cn(TABLE.cell, TABLE.clip, 'font-medium')}>
                    <span title={s.name}>{s.name}</span>
                    {s.kind === 'snapshot' && <span className="text-muted-foreground"> · Snapshot</span>}
                  </TableCell>
                  <TableCell className={cn(TABLE.cell, TABLE.num, 'hidden text-muted-foreground sm:table-cell')}>
                    {bytes(s.dataSizeBytes)}
                  </TableCell>
                  <TableCell className={cn(TABLE.cell, TABLE.clip, 'text-muted-foreground')}>
                    <span title={e?.error}>{e ? EXPORT_STATE[e.status] : 'None'}</span>
                  </TableCell>
                  <TableCell className={TABLE.cell}>
                    <RowActions
                      name={s.name}
                      primary={
                        ready ? (
                          <RowButton label={`Download ${e.fileName}`} href={exportDownload(e.id)}>
                            <Download aria-hidden />
                          </RowButton>
                        ) : busy || asked === s.id ? (
                          <span className="flex size-8 items-center justify-center max-md:size-10">
                            <Spinner />
                          </span>
                        ) : s.exportable || list.exportable ? (
                          <RowButton label={`Export ${s.name}`} onClick={() => start(s)}>
                            <PackagePlus aria-hidden />
                          </RowButton>
                        ) : undefined
                      }
                    />
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      )}
    </SettingRows>
  )
}

// ---------------------------------------------------------------------------
// Deleting the workspace: on the official page.

function DeleteTile({ org }: { org: Org }) {
  const reason =
    org.tier === 'enterprise'
      ? 'An enterprise workspace is deleted by support.'
      : org.role !== 'owner'
        ? 'Only the owner deletes the workspace.'
        : null
  return (
    <SettingRows>
      <SettingRow
        label={`Delete ${org.name}`}
        hint={
          reason ??
          'What it owes is charged first. Then its machines, snapshots and secrets are deleted and its members removed. This opens the official settings page.'
        }
      >
        <OfficialLink
          path="/settings"
          disabled={Boolean(reason)}
          className="text-destructive-text hover:text-destructive-text"
        >
          Delete workspace…
        </OfficialLink>
      </SettingRow>
    </SettingRows>
  )
}
