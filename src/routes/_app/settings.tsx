import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import { ArrowUpRight, Download, PackagePlus, Plus } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import {
  ConfirmDialog,
  CopyButton,
  Empty,
  ErrorNote,
  Field,
  Fields,
  Hint,
  Page,
  PageHeader,
  RowActions,
  RowButton,
  SettingRow,
  SettingsCard,
  SkeletonFields,
  SkeletonRows,
  Spinner,
  TABLE,
  Time,
  share,
} from '#/components/kit'
import { ScopeList } from '#/components/scope-list'
import { Sections, sectionOf } from '#/components/sections'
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import { ALL_SCOPES, accessWords } from '#/instabox/account-queries'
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
import type { FormEvent } from 'react'
import type { Me, Org } from '#/instabox/client'
import type {
  ExportList,
  ExportSource,
  Identity,
  OAuthApp,
  OAuthGrant,
  Scope,
} from '#/instabox/workspace-queries'

const SECTIONS = [
  { id: 'general', label: 'General' },
  { id: 'invite', label: 'Invite code' },
  { id: 'apps', label: 'Apps' },
  { id: 'identities', label: 'Service identities' },
  { id: 'export', label: 'Data export' },
] as const
type SectionId = (typeof SECTIONS)[number]['id']

export const Route = createFileRoute('/_app/settings')({
  // The first section is the page's own address.
  validateSearch: (search: Record<string, unknown>): { section?: SectionId } => {
    const section = sectionOf(SECTIONS, search.section)
    return section === SECTIONS[0].id ? {} : { section }
  },
  loader: loadSettings,
  head: () => ({ meta: [{ title: 'Settings · instabox' }] }),
  component: SettingsPage,
})

/** What an app may ask for when the form names no scopes: the API's own default. */
const DEFAULT_SCOPES: Array<Scope> = [
  'machines:read',
  'machines:write',
  'machines:delete',
  'images:read',
]

const MAX_APPS = 10
const MAX_IDENTITIES = 16

const ROLE = { owner: 'Owner', admin: 'Admin', member: 'Member' } as const

/** The status code of a failed read, for the reason it gives. */
const statusOf = (e: unknown) => (e instanceof ApiError ? e.status : 0)

/** The second line of a first cell: the facts of the columns that have no room. */
const UNDER = 'flex flex-wrap gap-x-3 text-xs font-normal whitespace-normal text-muted-foreground'

function SettingsPage() {
  const { org: listed, me } = useDashboard()
  const detail = useQuery(orgQuery(listed.id))
  const org = detail.data ?? listed
  const section = sectionOf(SECTIONS, Route.useSearch().section)
  return (
    <Page>
      <PageHeader title="Settings" />
      <Sections items={SECTIONS} value={section} label="Settings">
        {section === 'general' && (
          <>
            <WorkspaceCard org={org} />
            {/* A personal workspace cannot be deleted. */}
            {!org.personal && <DeleteCard org={org} />}
          </>
        )}
        {section === 'invite' && <InviteCode org={org} />}
        {section === 'apps' && (
          <>
            <AppsCard org={org} me={me} />
            <GrantsCard org={org} me={me} />
          </>
        )}
        {section === 'identities' && <IdentitiesCard org={org} />}
        {section === 'export' && <ExportCard org={org} />}
      </Sections>
    </Page>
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
// General: the name, the ID and the plan; deleting the workspace last.

function WorkspaceCard({ org }: { org: Org }) {
  const rename = useRenameOrg()
  const [draft, setDraft] = useState<string | null>(null)
  const name = draft ?? org.name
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
    <SettingsCard title="Workspace">
      <Fields>
        <Field label="Name">
          {manages(org) ? (
            <form onSubmit={submit} className="flex min-w-0 flex-1 items-center gap-2">
              <Input
                aria-label="Name"
                value={name}
                maxLength={64}
                autoComplete="off"
                spellCheck={false}
                disabled={rename.isPending}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && setDraft(null)}
                className="max-w-72"
              />
              <Button
                type="submit"
                variant="outline"
                disabled={!dirty || rename.isPending}
                aria-busy={rename.isPending}
              >
                {rename.isPending && <Spinner />}
                Save
              </Button>
            </form>
          ) : (
            <>
              <span className="truncate">{org.name}</span>
              <span className="text-xs text-muted-foreground">Only the owner and admins rename it</span>
            </>
          )}
        </Field>
        <Field label="ID">
          <span className="truncate font-mono text-muted-foreground">{org.id}</span>
          <CopyButton text={org.id} label="Copy the ID" />
        </Field>
        <Field label="Plan">
          <Link to="/billing" className="rounded-sm text-brand hover:underline">
            {capitalize(org.tier)}
          </Link>
        </Field>
        {!org.personal && <Field label="Your role">{ROLE[org.role ?? 'member']}</Field>}
        <Field label="Created">
          <Time iso={org.createdAt} />
        </Field>
      </Fields>
    </SettingsCard>
  )
}

/** Deleting the workspace: on the official page. */
function DeleteCard({ org }: { org: Org }) {
  const support = org.tier === 'enterprise'
  const may = org.role === 'owner'
  return (
    <SettingsCard title="Delete workspace" destructive>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-(--pad) py-3">
        <p className="max-w-prose text-muted-foreground">
          {!may
            ? 'Only the owner can delete this workspace.'
            : support
              ? 'Support deletes an enterprise workspace for you.'
              : 'Charges what it owes, then deletes its machines, snapshots and secrets and removes its members.'}
        </p>
        {may && support && (
          <Button variant="outline" asChild>
            <Link to="/support">Contact support</Link>
          </Button>
        )}
        {may && !support && (
          <Button
            variant="outline"
            className="text-destructive-text hover:text-destructive-text"
            asChild
          >
            <a href={`${OFFICIAL}/settings`} target="_blank" rel="noreferrer">
              Delete workspace…
              <ArrowUpRight aria-hidden />
              <span className="sr-only">(opens the official dashboard)</span>
            </a>
          </Button>
        )}
      </div>
    </SettingsCard>
  )
}

// ---------------------------------------------------------------------------
// The invite code: lets people outside the workspace make their own account.

function InviteCode({ org }: { org: Org }) {
  const can = manages(org)
  // A workspace without a paid plan has no code (402): it is not asked for.
  const paid = org.tier !== 'free'
  const code = useQuery({ ...inviteCodeQuery(org.id), enabled: can && paid })
  const regenerate = useRegenerateInviteCode()
  const [confirming, setConfirming] = useState(false)

  if (!can || !paid || code.isPending || code.isError)
    return (
      <SettingsCard title="Invite code">
        {!can ? (
          <Empty title="Only the owner and admins see the invite code" />
        ) : !paid || statusOf(code.error) === 402 ? (
          <Empty title="An invite code comes with a paid plan">
            It lets people make their own instabox account.
            <div className="mt-3">
              <Button variant="outline" asChild>
                <Link to="/billing">See the plan</Link>
              </Button>
            </div>
          </Empty>
        ) : code.isPending ? (
          <SkeletonFields rows={3} />
        ) : (
          <ErrorNote error={code.error} onRetry={() => code.refetch()} />
        )}
      </SettingsCard>
    )

  const c = code.data
  const live = c.state !== 'revoked' && c.state !== 'used'
  return (
    <>
      <SettingsCard title="Invite code">
        <SettingRow
          label="Code"
          hint="Lets someone make their own instabox account. They do not join this workspace."
        >
          <code className="font-mono">{c.code}</code>
          <CopyButton text={c.code} label="Copy the code" />
        </SettingRow>
        <SettingRow label="Used">
          <span className="tabular-nums">
            {c.state === 'revoked' && 'Revoked · '}
            {c.useCount} of {c.maxUses} times
          </span>
        </SettingRow>
        <SettingRow
          label="New code"
          hint={
            live
              ? 'For a code that leaked: the current one stops at once.'
              : 'A code that is used up or revoked cannot be replaced.'
          }
        >
          {live && (
            <Button
              variant="outline"
              disabled={regenerate.isPending}
              aria-busy={regenerate.isPending}
              onClick={() => setConfirming(true)}
            >
              {regenerate.isPending && <Spinner />}
              Replace code…
            </Button>
          )}
        </SettingRow>
      </SettingsCard>
      {c.redeemers.length > 0 && (
        <SettingsCard title="Joined with a code">
          <Table className={TABLE.fixed}>
            <TableHeader>
              <TableRow className={TABLE.headRow}>
                <TableHead className={TABLE.head} style={share(80)}>
                  Person
                </TableHead>
                <TableHead className={cn(TABLE.head, 'hidden @lg/block:table-cell')} style={share(100)}>
                  Email
                </TableHead>
                <TableHead className={TABLE.head} style={share(50)}>
                  Joined
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {c.redeemers.map((r) => (
                <TableRow key={`${r.login}-${r.redeemedAt}`} className={TABLE.row}>
                  <TableCell className={cn(TABLE.cell, '@max-lg/block:py-1.5')}>
                    <span className="block truncate font-medium" title={r.login}>
                      {r.login}
                    </span>
                    {r.email && (
                      <span className={cn(UNDER, 'wrap-anywhere @lg/block:hidden')}>{r.email}</span>
                    )}
                  </TableCell>
                  <TableCell
                    className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @lg/block:table-cell')}
                  >
                    {r.email && <span title={r.email}>{r.email}</span>}
                  </TableCell>
                  <TableCell className={cn(TABLE.cell, TABLE.clip, 'text-muted-foreground')}>
                    <Time iso={r.redeemedAt} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </SettingsCard>
      )}
      <ConfirmDialog
        subject={confirming ? c : null}
        title={() => 'Replace the invite code?'}
        description={() => 'The current code stops working at once. The new one gets the uses that are left.'}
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
    </>
  )
}

// ---------------------------------------------------------------------------
// OAuth apps the workspace publishes.

const APP_TYPE: Record<OAuthApp['type'], string> = {
  confidential: 'Server app',
  public: 'Desktop or CLI app',
}

function AppsCard({ org, me }: { org: Org; me: Me }) {
  const reason = !manages(org)
    ? 'Only the owner and admins publish OAuth apps'
    : !me.oauthPublishing
      ? 'OAuth apps are not open to your account yet'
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

  return (
    <SettingsCard
      title="OAuth apps"
      action={
        !reason &&
        apps.data &&
        (apps.data.length >= MAX_APPS ? (
          <span className="text-xs text-muted-foreground">At most {MAX_APPS} apps</span>
        ) : (
          <Button variant="outline" size="sm" onClick={() => setEditing('new')}>
            <Plus aria-hidden />
            New app
          </Button>
        ))
      }
    >
      {reason ? (
        <Empty title={reason} />
      ) : apps.isPending ? (
        <SkeletonRows rows={2} />
      ) : apps.isError ? (
        <ErrorNote error={apps.error} onRetry={() => apps.refetch()} />
      ) : apps.data.length === 0 ? (
        <Empty title="No OAuth apps">
          An app signs people in with instabox and acts for them.
        </Empty>
      ) : (
        <Table className={TABLE.fixed}>
          <TableHeader>
            <TableRow className={TABLE.headRow}>
              <TableHead className={TABLE.head} style={share(100)}>
                App
              </TableHead>
              <TableHead className={cn(TABLE.head, 'hidden @md/block:table-cell')} style={share(75)}>
                Type
              </TableHead>
              <TableHead className={cn(TABLE.head, 'hidden @xl/block:table-cell')} style={share(50)}>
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
                <TableCell className={cn(TABLE.cell, '@max-xl/block:py-1.5')}>
                  <span className="block truncate" title={a.redirectUris.join('\n')}>
                    <span className="font-medium">{a.name}</span>
                    {a.verified && <span className="text-muted-foreground"> · Verified</span>}
                  </span>
                  <span className={cn(UNDER, '@xl/block:hidden')}>
                    <span className="@md/block:hidden">{APP_TYPE[a.type]}</span>
                    <span>
                      Created <Time iso={a.createdAt} />
                    </span>
                  </span>
                </TableCell>
                <TableCell
                  className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @md/block:table-cell')}
                >
                  {APP_TYPE[a.type]}
                </TableCell>
                <TableCell
                  className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @xl/block:table-cell')}
                >
                  <Time iso={a.createdAt} />
                </TableCell>
                <TableCell className={TABLE.cell}>
                  <RowActions name={a.name}>
                    <DropdownMenuItem disabled={a.verified} onSelect={() => setEditing(a)}>
                      {a.verified ? 'Verified: support edits it' : 'Edit…'}
                    </DropdownMenuItem>
                    {a.type === 'confidential' && (
                      <DropdownMenuItem onSelect={() => setRotating(a)}>New secret…</DropdownMenuItem>
                    )}
                    <DropdownMenuItem onSelect={() => setEnding(a)}>Sign everyone out…</DropdownMenuItem>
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
      )}

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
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
        title={(a) => `Create a new secret for ${a.name}?`}
        description={() => 'The current secret works for 24 more hours, so you have time to replace it.'}
        action="Create secret"
        destructive={false}
        onClose={() => setRotating(null)}
        onConfirm={(a) =>
          rotate.mutateAsync({ orgId: org.id, appId: a.id }).then(
            (r) => setSecret({ app: a, secret: r.clientSecret }),
            (error) =>
              toast.error(`Could not create a new secret for ${a.name}`, {
                description: errorMessage(error),
              }),
          )
        }
      />
      <ConfirmDialog
        subject={ending}
        title={(a) => `Sign everyone out of ${a.name}?`}
        description={() => 'The app loses its access at once. People must approve it again to use it.'}
        action="Sign everyone out"
        onClose={() => setEnding(null)}
        onConfirm={(a) =>
          invalidate.mutateAsync({ orgId: org.id, appId: a.id }).then(
            () => toast(`Signed everyone out of ${a.name}`),
            (error) =>
              toast.error(`Could not sign everyone out of ${a.name}`, {
                description: errorMessage(error),
              }),
          )
        }
      />
      <ConfirmDialog
        subject={deleting}
        title={(a) => `Delete ${a.name}?`}
        description={() => 'It loses its access to every workspace at once.'}
        action="Delete app"
        onClose={() => setDeleting(null)}
        onConfirm={(a) =>
          remove.mutateAsync({ orgId: org.id, appId: a.id }).catch((error) =>
            toast.error(`Could not delete ${a.name}`, { description: errorMessage(error) }),
          )
        }
      />
    </SettingsCard>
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
      toast.error(app ? `Could not save ${app.name}` : `Could not create ${body.name}`, {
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
            ? 'Changes apply to new sign-ins. People who approved it keep their access as it is.'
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
            One on each line, at most 10. Use http only for 127.0.0.1.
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
              <ToggleGroupItem value="confidential">{APP_TYPE.confidential}</ToggleGroupItem>
              <ToggleGroupItem value="public">{APP_TYPE.public}</ToggleGroupItem>
            </ToggleGroup>
            <p className="text-xs text-muted-foreground">
              {type === 'confidential'
                ? 'Your server keeps a client secret.'
                : 'It runs on the device of the user, so it has no secret.'}
            </p>
          </div>
        )}
        <fieldset className="grid gap-2">
          <legend className="mb-2 text-sm font-medium">Access it may ask for</legend>
          <ScopeList value={scopes} onChange={setScopes} />
        </fieldset>
        <DialogFooter className="pt-2">
          <Button type="button" variant="outline" onClick={() => onDone()}>
            Cancel
          </Button>
          <Button type="submit" disabled={!valid || pending} aria-busy={pending}>
            {pending && <Spinner />}
            {app ? 'Save app' : 'Create app'}
          </Button>
        </DialogFooter>
      </form>
    </>
  )
}

// ---------------------------------------------------------------------------
// The apps that have access to the workspace.

function GrantsCard({ org, me }: { org: Org; me: Me }) {
  const grants = useQuery(grantsQuery(org.id))
  const revoke = useRevokeGrant()
  const [revoking, setRevoking] = useState<OAuthGrant | null>(null)
  const mayRevoke = (g: OAuthGrant) => manages(org) || g.userId === me.userId
  return (
    <SettingsCard title="Apps with access">
      {grants.isPending ? (
        <SkeletonRows rows={2} />
      ) : grants.isError ? (
        <ErrorNote error={grants.error} onRetry={() => grants.refetch()} />
      ) : grants.data.length === 0 ? (
        <Empty title="No app has access">An app gets access when a member approves it.</Empty>
      ) : (
        <Table className={TABLE.fixed}>
          <TableHeader>
            <TableRow className={TABLE.headRow}>
              <TableHead className={TABLE.head} style={share(100)}>
                App
              </TableHead>
              <TableHead className={cn(TABLE.head, 'hidden @3xl/block:table-cell')} style={share(105)}>
                Access
              </TableHead>
              <TableHead className={cn(TABLE.head, 'hidden @xl/block:table-cell')} style={share(50)}>
                Approved by
              </TableHead>
              <TableHead className={cn(TABLE.head, 'hidden @xl/block:table-cell')} style={share(35)}>
                Since
              </TableHead>
              <TableHead className={cn(TABLE.head, TABLE.actions)}>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {grants.data.map((g) => {
              const access = accessWords(g.scopes, org.personal)
              return (
                <TableRow key={g.id} className={TABLE.row}>
                  <TableCell className={cn(TABLE.cell, '@max-3xl/block:py-1.5')}>
                    <span className="block whitespace-normal">
                      <span className="font-medium">{g.app.name}</span>
                      {g.app.publisher && (
                        <span className="text-muted-foreground"> · {g.app.publisher}</span>
                      )}
                    </span>
                    <span className={cn(UNDER, '@3xl/block:hidden')}>
                      <span title={g.scopes.join(', ')}>{access}</span>
                      <span className="@xl/block:hidden">
                        Approved by {g.userLogin} <Time iso={g.createdAt} />
                      </span>
                    </span>
                  </TableCell>
                  <TableCell
                    className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @3xl/block:table-cell')}
                  >
                    <span title={g.scopes.join(', ')}>{access}</span>
                  </TableCell>
                  <TableCell
                    className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @xl/block:table-cell')}
                  >
                    {g.userLogin}
                  </TableCell>
                  <TableCell
                    className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @xl/block:table-cell')}
                  >
                    <Time iso={g.createdAt} />
                  </TableCell>
                  <TableCell className={TABLE.cell}>
                    <RowActions name={g.app.name}>
                      <DropdownMenuItem
                        variant="destructive"
                        disabled={!mayRevoke(g)}
                        onSelect={() => setRevoking(g)}
                      >
                        {mayRevoke(g) ? 'Revoke access…' : `Only an admin or ${g.userLogin} can revoke it`}
                      </DropdownMenuItem>
                    </RowActions>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      )}
      <ConfirmDialog
        subject={revoking}
        title={(g) => `Revoke the access of ${g.app.name}?`}
        description={() => 'It is signed out at once, and its SSH connections close.'}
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
    </SettingsCard>
  )
}

// ---------------------------------------------------------------------------
// Service identities.

function IdentitiesCard({ org }: { org: Org }) {
  const identities = useQuery(identitiesQuery(org.id))
  const remove = useDeleteIdentity()
  const [editing, setEditing] = useState<Identity | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Identity | null>(null)
  const can = manages(org)
  const off =
    identities.error instanceof ApiError &&
    (identities.error.code === 'feature_disabled' || identities.error.status === 404)

  return (
    <SettingsCard
      title="Service identities"
      action={
        can &&
        identities.data &&
        (identities.data.length >= MAX_IDENTITIES ? (
          <span className="text-xs text-muted-foreground">At most {MAX_IDENTITIES} identities</span>
        ) : (
          <Button variant="outline" size="sm" onClick={() => setEditing('new')}>
            <Plus aria-hidden />
            New identity
          </Button>
        ))
      }
    >
      {identities.isPending ? (
        <SkeletonRows rows={2} />
      ) : off ? (
        <Empty title="Service identities are off for this workspace" />
      ) : identities.isError ? (
        <ErrorNote error={identities.error} onRetry={() => identities.refetch()} />
      ) : identities.data.length === 0 ? (
        <Empty title="No service identities">
          An identity lets a service know which machine calls it.
          {!can && ' The owner and admins create them.'}
        </Empty>
      ) : (
        <>
          <div className="px-(--pad) py-3">
            <Hint>
              Lets a service know which machine calls it.
              {!can && ' Only the owner and admins change them.'}
            </Hint>
          </div>
          <Table className={TABLE.fixed}>
            <TableHeader>
              <TableRow className={TABLE.headRow}>
                <TableHead className={TABLE.head} style={share(70)}>
                  Name
                </TableHead>
                <TableHead className={cn(TABLE.head, 'hidden @xl/block:table-cell')} style={share(110)}>
                  Hosts
                </TableHead>
                <TableHead className={cn(TABLE.head, 'hidden @xl/block:table-cell')} style={share(45)}>
                  Updated
                </TableHead>
                {can && (
                  <TableHead className={cn(TABLE.head, TABLE.actions)}>
                    <span className="sr-only">Actions</span>
                  </TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {identities.data.map((i) => (
                <TableRow key={i.id} className={TABLE.row}>
                  <TableCell className={cn(TABLE.cell, '@max-xl/block:py-1.5')}>
                    <span className="block truncate font-medium" title={`Audience: ${i.audience}`}>
                      {i.name}
                    </span>
                    <span className={cn(UNDER, '@xl/block:hidden')}>
                      <span className="font-mono wrap-anywhere">{i.hosts.join(', ')}</span>
                      <span>
                        Updated <Time iso={i.updatedAt} />
                      </span>
                    </span>
                  </TableCell>
                  <TableCell
                    className={cn(
                      TABLE.cell,
                      TABLE.clip,
                      'hidden font-mono text-muted-foreground @xl/block:table-cell',
                    )}
                  >
                    <span title={i.hosts.join('\n')}>{i.hosts.join(', ')}</span>
                  </TableCell>
                  <TableCell
                    className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @xl/block:table-cell')}
                  >
                    <Time iso={i.updatedAt} />
                  </TableCell>
                  {can && (
                    <TableCell className={TABLE.cell}>
                      <RowActions name={i.name}>
                        <DropdownMenuItem onSelect={() => setEditing(i)}>Edit…</DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(i)}>
                          Delete…
                        </DropdownMenuItem>
                      </RowActions>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </>
      )}
      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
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
          'Machines stop using it within seconds. A request already sent stays valid until it expires.'
        }
        action="Delete identity"
        onClose={() => setDeleting(null)}
        onConfirm={(i) =>
          remove.mutateAsync({ orgId: org.id, name: i.name }).catch((error) =>
            toast.error(`Could not delete ${i.name}`, { description: errorMessage(error) }),
          )
        }
      />
    </SettingsCard>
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
            ? 'Machines that use it get the change within seconds.'
            : 'A machine that uses it sends a signed token to the hosts below.'}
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
          <p className="text-xs text-muted-foreground">What the service checks in the token (<span className="font-mono">aud</span>).</p>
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
            One exact host name on each line, without a port.
          </p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="identity-header">Header (optional)</Label>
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
          <Label htmlFor="identity-claims">Machine labels to include (optional)</Label>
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
            Label names, with commas between them.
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

function ExportCard({ org }: { org: Org }) {
  const list = useQuery(exportsQuery(org.id))
  return (
    <SettingsCard title="Data export">
      {list.isPending ? (
        <SkeletonFields rows={2} />
      ) : list.isError ? (
        <ErrorNote error={list.error} onRetry={() => list.refetch()} />
      ) : (
        <Exports org={org} list={list.data} />
      )}
    </SettingsCard>
  )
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
    <>
      <SettingRow
        label="Your data"
        hint={
          open
            ? 'Each export is a .tar.gz of one disk (/data), kept for 7 days.'
            : 'You can export it only after a failed payment or when the plan ends.'
        }
      >
        <span className="text-muted-foreground tabular-nums">
          {sources.length === 0 ? 'Nothing to export' : `${counted} · ${bytes(size)}`}
        </span>
      </SettingRow>
      {open && list.purgeAt && (
        <SettingRow label="Deleted on" hint="Export what you want to keep before this day.">
          <span className="tabular-nums">
            {new Date(list.purgeAt).toLocaleDateString('en', {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
              timeZone: 'UTC',
            })}
          </span>
        </SettingRow>
      )}
      {open && sources.length > 0 && (
        <Table className={TABLE.fixed}>
          <TableHeader>
            <TableRow className={TABLE.headRow}>
              <TableHead className={TABLE.head} style={share(100)}>
                Name
              </TableHead>
              <TableHead
                className={cn(TABLE.head, TABLE.num, 'hidden @xl/block:table-cell')}
                style={share(35)}
              >
                Size
              </TableHead>
              <TableHead className={cn(TABLE.head, 'hidden @xl/block:table-cell')} style={share(45)}>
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
              const state = e && <span title={e.error}>{EXPORT_STATE[e.status]}</span>
              return (
                <TableRow key={`${s.kind}-${s.id}`} className={TABLE.row}>
                  <TableCell className={cn(TABLE.cell, '@max-xl/block:py-1.5')}>
                    <span className="block truncate" title={s.name}>
                      <span className="font-medium">{s.name}</span>
                      {s.kind === 'snapshot' && <span className="text-muted-foreground"> · Snapshot</span>}
                    </span>
                    <span className={cn(UNDER, 'tabular-nums @xl/block:hidden')}>
                      <span>{bytes(s.dataSizeBytes)}</span>
                      {state}
                    </span>
                  </TableCell>
                  <TableCell
                    className={cn(TABLE.cell, TABLE.num, 'hidden text-muted-foreground @xl/block:table-cell')}
                  >
                    {bytes(s.dataSizeBytes)}
                  </TableCell>
                  <TableCell
                    className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @xl/block:table-cell')}
                  >
                    {state}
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
    </>
  )
}
