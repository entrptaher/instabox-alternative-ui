import { useQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { loadMembers } from '#/instabox/loaders'
import { Send, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import {
  Block,
  Blocks,
  Card,
  ConfirmDialog,
  Empty,
  ErrorNote,
  FilterInput,
  Loading,
  Page,
  PageHeader,
  Panel,
  RowActions,
  RowButton,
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
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import { invitesQuery, membersQuery } from '#/instabox/account-queries'
import { errorMessage } from '#/instabox/client'
import {
  manages,
  useInvite,
  useRemoveMember,
  useResendInvite,
  useRevokeInvite,
  useSetRole,
} from '#/instabox/workspace-queries'
import { useDashboard } from '#/lib/dashboard'
import { renderNow } from '#/lib/now'
import { capitalize } from '#/lib/format'
import { cn } from '#/lib/utils'
import type { FormEvent } from 'react'
import type { OrgMember } from '#/instabox/account-queries'
import type { Me, Org, Schemas } from '#/instabox/client'

export const Route = createFileRoute('/_app/members')({
  loader: loadMembers,
  head: () => ({ meta: [{ title: 'Members · instabox' }] }),
  component: MembersPage,
})

type Invite = Schemas['OrgInvite']

const MEMBER_SORT = {
  member: (m: OrgMember) => m.login,
  email: (m: OrgMember) => m.email,
  role: (m: OrgMember) => m.role,
  joined: (m: OrgMember) => timeValue(m.createdAt),
}

/** The second line of a first cell: the facts of the columns that have no room. */
const UNDER = 'flex flex-wrap gap-x-3 text-xs font-normal whitespace-normal text-muted-foreground'

// Not taken, not revoked, not expired.
const pending = (invites: Array<Invite>, now: number) =>
  invites.filter(
    (i) => !i.redeemedAt && !i.revokedAt && Date.parse(i.expiresAt) > now,
  )

/** Why the user cannot invite anyone here, or null when they can. */
function inviteBlock(org: Org, me: Me, places: number | null) {
  if (org.personal) return 'A personal workspace has no other members.'
  if (!manages(org)) return 'Only the owner and admins invite people.'
  if (me.emailInvites === false) return 'This server does not send invitations.'
  if (places !== null && places <= 0)
    return 'The plan has no place left. Open invitations count too.'
  return null
}

function MembersPage() {
  const { org, me } = useDashboard()
  const members = useQuery(membersQuery(org.id))
  // A personal org takes no members, so it has no invitations.
  const invites = useQuery({ ...invitesQuery(org.id), enabled: !org.personal && manages(org) })
  const [query, setQuery] = useState('')
  const [inviting, setInviting] = useState(false)
  const open = invites.data ? pending(invites.data, renderNow()) : []
  // Members and open invitations take the plan's places (0: no limit).
  const max = org.limits?.maxMembers ?? 0
  const places =
    max > 0 && members.data ? max - members.data.length - open.length : null
  const block = inviteBlock(org, me, places)

  const q = query.trim().toLowerCase()
  const filtered = members.data?.filter(
    (m) => m.login.toLowerCase().includes(q) || m.email?.toLowerCase().includes(q),
  )
  const { sorted: shown, ...sortProps } = useSort(filtered, MEMBER_SORT, {
    key: 'member',
    dir: 'asc',
  })

  return (
    <Page>
      <PageHeader title="Members">
        {block ? (
          <p className="text-xs text-muted-foreground">{block}</p>
        ) : (
          <Button onClick={() => setInviting(true)}>
            <UserPlus aria-hidden />
            Invite member
          </Button>
        )}
      </PageHeader>
      <Toolbar>
        <FilterInput
          aria-label="Filter members"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </Toolbar>
      <Blocks fill>
        <Block>
          <Panel className="@3xl/page:min-h-44">
            {members.isPending ? (
              <Loading />
            ) : members.isError ? (
              <ErrorNote error={members.error} onRetry={() => members.refetch()} />
            ) : !shown || shown.length === 0 ? (
              <Empty title="No member matches">
                <Button variant="outline" className="mt-3" onClick={() => setQuery('')}>
                  Clear filter
                </Button>
              </Empty>
            ) : (
              <MembersTable
                org={org}
                me={me}
                shown={shown}
                all={members.data.length}
                max={max}
                open={open.length}
                sortProps={sortProps}
              />
            )}
          </Panel>
          {open.length > 0 && <Invitations org={org} open={open} />}
        </Block>
      </Blocks>
      <Dialog open={inviting} onOpenChange={setInviting}>
        <DialogContent>
          {inviting && <InviteForm org={org} onDone={() => setInviting(false)} />}
        </DialogContent>
      </Dialog>
    </Page>
  )
}

type SortProps = Omit<ReturnType<typeof useSort<OrgMember, keyof typeof MEMBER_SORT>>, 'sorted'>

function MembersTable({
  org,
  me,
  shown,
  all,
  max,
  open,
  sortProps,
}: {
  org: Org
  me: Me
  shown: Array<OrgMember>
  all: number
  max: number
  open: number
  sortProps: SortProps
}) {
  const setRole = useSetRole()
  const remove = useRemoveMember()
  const [removing, setRemoving] = useState<OrgMember | null>(null)
  const can = manages(org)
  // The email only where one says more than the login.
  const emails = shown.some((m) => m.email && m.email !== m.login)
  const EMAIL = emails ? 'hidden @2xl/block:table-cell' : 'hidden'
  const JOINED = 'hidden @lg/block:table-cell'

  const changeRole = (m: OrgMember, role: 'admin' | 'member') =>
    setRole.mutate(
      { orgId: org.id, userId: m.userId, role },
      {
        onError: (error) =>
          toast.error(`Could not make ${m.login} ${role === 'admin' ? 'an admin' : 'a member'}`, {
            description: errorMessage(error),
          }),
      },
    )

  return (
    <>
      <Table className={TABLE.fixed}>
        <TableHeader>
          <TableRow className={TABLE.headRow}>
            <SortHead label="Member" column="member" style={share(100)} {...sortProps} />
            <SortHead
              label="Email"
              column="email"
              className={EMAIL}
              style={share(100)}
              {...sortProps}
            />
            <SortHead label="Role" column="role" style={share(50)} {...sortProps} />
            <SortHead
              label="Joined"
              column="joined"
              className={JOINED}
              style={share(40)}
              {...sortProps}
            />
            <TableHead className={cn(TABLE.head, TABLE.actions)}>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {shown.map((m) => {
            const self = m.userId === me.userId
            const changing = setRole.isPending && setRole.variables.userId === m.userId
            return (
              <TableRow key={m.userId} className={TABLE.row}>
                <TableCell className={cn(TABLE.cell, '@max-2xl/block:py-1.5')}>
                  <span className="block truncate" title={m.login}>
                    <span className="font-medium">{m.login}</span>
                    {self && <span className="text-muted-foreground"> · You</span>}
                  </span>
                  <span className={cn(UNDER, '@2xl/block:hidden')}>
                    {emails && m.email && <span className="wrap-anywhere">{m.email}</span>}
                    <span className="@lg/block:hidden">
                      Joined <Time iso={m.createdAt} />
                    </span>
                  </span>
                </TableCell>
                <TableCell
                  className={cn(TABLE.cell, TABLE.clip, 'text-muted-foreground', EMAIL)}
                >
                  {m.email && <span title={m.email}>{m.email}</span>}
                </TableCell>
                <TableCell className={cn(TABLE.cell, TABLE.clip, 'text-muted-foreground')}>
                  <span className="inline-flex items-center gap-2">
                    {changing ? capitalize(setRole.variables.role) : capitalize(m.role)}
                    {changing && <Spinner className="size-3.5" />}
                  </span>
                </TableCell>
                <TableCell
                  className={cn(TABLE.cell, TABLE.clip, 'text-muted-foreground', JOINED)}
                >
                  <Time iso={m.createdAt} />
                </TableCell>
                <TableCell className={TABLE.cell}>
                  <RowActions name={m.login}>
                    {m.role === 'owner' ? (
                      <DropdownMenuItem disabled>The owner cannot be changed</DropdownMenuItem>
                    ) : (
                      <>
                        <DropdownMenuItem
                          disabled={!can || changing}
                          onSelect={() => changeRole(m, m.role === 'admin' ? 'member' : 'admin')}
                        >
                          {!can
                            ? 'Only an admin changes roles'
                            : m.role === 'admin'
                              ? 'Make member'
                              : 'Make admin'}
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant="destructive"
                          disabled={!can && !self}
                          onSelect={() => setRemoving(m)}
                        >
                          {self ? 'Leave workspace…' : can ? 'Remove…' : 'Only an admin removes people'}
                        </DropdownMenuItem>
                      </>
                    )}
                  </RowActions>
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
        <TableFooter>
          <TableRow className={TABLE.headRow}>
            {/* Over the member and the next column, which is Email or, in a narrow table, Role. */}
            <TableCell colSpan={2} className={cn(TABLE.foot, TABLE.clip)}>
              {countOf(shown.length, all, 'member')}
              {max > 0 && !org.personal && `, ${all + open} of ${max} places used`}
            </TableCell>
            <TableCell className={cn(TABLE.foot, EMAIL)} />
            <TableCell className={cn(TABLE.foot, JOINED)} />
            <TableCell className={TABLE.foot} />
          </TableRow>
        </TableFooter>
      </Table>
      <ConfirmDialog
        subject={removing}
        title={(m) => (m.userId === me.userId ? `Leave ${org.name}?` : `Remove ${m.login}?`)}
        description={(m) =>
          m.userId === me.userId
            ? 'You lose access to its machines at once. An admin can invite you again.'
            : 'They lose access to its machines at once, and their open terminals close.'
        }
        action={removing?.userId === me.userId ? 'Leave workspace' : 'Remove member'}
        onClose={() => setRemoving(null)}
        onConfirm={(m) =>
          remove.mutateAsync({ orgId: org.id, userId: m.userId }).then(
            () => m.userId === me.userId && toast(`You left ${org.name}`),
            (error) =>
              toast.error(
                m.userId === me.userId ? `Could not leave ${org.name}` : `Could not remove ${m.login}`,
                { description: errorMessage(error) },
              ),
          )
        }
      />
    </>
  )
}

/** The invitations that nobody has taken yet, under the members. */
function Invitations({ org, open }: { org: Org; open: Array<Invite> }) {
  const resend = useResendInvite()
  const revoke = useRevokeInvite()
  const [revoking, setRevoking] = useState<Invite | null>(null)
  const sendAgain = (i: Invite) =>
    resend.mutate(
      { orgId: org.id, inviteId: i.id },
      {
        onSuccess: () => toast(`Sent the invitation to ${i.email} again`),
        onError: (error) =>
          toast.error(`Could not send the invitation to ${i.email} again`, {
            description: errorMessage(error),
          }),
      },
    )
  return (
    <>
      <Card title="Invitations" className="flex-none @3xl/page:max-h-80">
        <Table className={TABLE.fixed}>
          <TableHeader>
            <TableRow className={TABLE.headRow}>
              <TableHead className={TABLE.head} style={share(200)}>
                Email
              </TableHead>
              <TableHead className={cn(TABLE.head, 'hidden @sm/block:table-cell')} style={share(40)}>
                Role
              </TableHead>
              <TableHead className={cn(TABLE.head, 'hidden @lg/block:table-cell')} style={share(40)}>
                Expires
              </TableHead>
              <TableHead className={cn(TABLE.head, TABLE.actions)}>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {open.map((i) => {
              const sending = resend.isPending && resend.variables.inviteId === i.id
              return (
                <TableRow key={i.id} className={TABLE.row}>
                  <TableCell className={cn(TABLE.cell, '@max-lg/block:py-1.5')}>
                    <span className="block font-medium wrap-anywhere whitespace-normal">
                      {i.email ?? 'A code, without an email'}
                    </span>
                    <span className={cn(UNDER, '@lg/block:hidden')}>
                      <span className="@sm/block:hidden">{capitalize(i.role)}</span>
                      <span>
                        Expires <Time iso={i.expiresAt} />
                      </span>
                    </span>
                  </TableCell>
                  <TableCell
                    className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @sm/block:table-cell')}
                  >
                    {capitalize(i.role)}
                  </TableCell>
                  <TableCell
                    className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @lg/block:table-cell')}
                  >
                    <Time iso={i.expiresAt} />
                  </TableCell>
                  <TableCell className={TABLE.cell}>
                    <RowActions
                      name={i.email ?? 'the code'}
                      primary={
                        sending ? (
                          <span className="flex size-8 items-center justify-center max-md:size-10">
                            <Spinner />
                          </span>
                        ) : (
                          i.email && (
                            <RowButton label="Send again" onClick={() => sendAgain(i)}>
                              <Send aria-hidden />
                            </RowButton>
                          )
                        )
                      }
                    >
                      <DropdownMenuItem variant="destructive" onSelect={() => setRevoking(i)}>
                        Revoke…
                      </DropdownMenuItem>
                    </RowActions>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </Card>
      <ConfirmDialog
        subject={revoking}
        title={(i) => `Revoke the invitation to ${i.email ?? 'this code'}?`}
        description={() => 'Its link stops working at once. You can invite the same email again.'}
        action="Revoke invitation"
        onClose={() => setRevoking(null)}
        onConfirm={(i) =>
          revoke.mutateAsync({ orgId: org.id, inviteId: i.id }).catch((error) =>
            toast.error('Could not revoke the invitation', { description: errorMessage(error) }),
          )
        }
      />
    </>
  )
}

function InviteForm({ org, onDone }: { org: Org; onDone: () => void }) {
  const invite = useInvite()
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<'member' | 'admin'>('member')
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!valid) return
    const to = email.trim()
    invite.mutate(
      { orgId: org.id, body: { email: to, role } },
      {
        onSuccess: onDone,
        onError: (error) =>
          toast.error(`Could not invite ${to}`, { description: errorMessage(error) }),
      },
    )
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle>Invite member</DialogTitle>
        <DialogDescription>
          They get an email with a link to join. It works for 7 days, only for this address.
        </DialogDescription>
      </DialogHeader>
      <form onSubmit={submit} className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="invite-email">Email</Label>
          <Input
            id="invite-email"
            type="email"
            value={email}
            required
            autoFocus
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="grid gap-2">
          <Label id="invite-role">Role</Label>
          <ToggleGroup
            type="single"
            variant="outline"
            aria-labelledby="invite-role"
            value={role}
            onValueChange={(next) => next && setRole(next as 'member' | 'admin')}
          >
            <ToggleGroupItem value="member">Member</ToggleGroupItem>
            <ToggleGroupItem value="admin">Admin</ToggleGroupItem>
          </ToggleGroup>
          <p className="text-xs text-muted-foreground">
            {role === 'admin'
              ? 'Uses the machines, invites and removes people, and changes the settings.'
              : 'Uses the machines of this workspace.'}
          </p>
        </div>
        <DialogFooter className="pt-2">
          <Button type="button" variant="outline" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" disabled={!valid || invite.isPending} aria-busy={invite.isPending}>
            {invite.isPending && <Spinner />}
            Send invitation
          </Button>
        </DialogFooter>
      </form>
    </>
  )
}
