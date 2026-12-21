import { useQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { ArrowUpRight } from 'lucide-react'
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
  SettingRow,
  SettingRows,
  SkeletonFields,
  SkeletonRows,
  SortHead,
  TABLE,
  Time,
  Toolbar,
  ToolbarEnd,
  share,
  timeValue,
  useSort,
} from '#/components/kit'
import { Tile, Tiles, TilesMenu, useTiles } from '#/components/tiles'
import { Button } from '#/components/ui/button'
import { DropdownMenuItem } from '#/components/ui/dropdown-menu'
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { OFFICIAL } from '#/instabox/billing-queries'
import { errorMessage } from '#/instabox/client'
import {
  discordQuery,
  loadProfile,
  sessionsQuery,
  useRevokeSession,
  useUnlinkDiscord,
} from '#/instabox/profile-queries'
import { useDashboard } from '#/lib/dashboard'
import { capitalize, timeAgo } from '#/lib/format'
import { cn } from '#/lib/utils'
import type { Me } from '#/instabox/client'
import type { Session } from '#/instabox/profile-queries'
import type { TileSpec } from '#/components/tiles'

export const Route = createFileRoute('/_app/profile')({
  loader: loadProfile,
  head: () => ({ meta: [{ title: 'Profile · instabox' }] }),
  component: ProfilePage,
})

// Type 4: the account and its linked Discord account at the left, the
// sign-in sessions at the right.
const TILES = [
  { id: 'account', title: 'Account', size: 'fit', span: 6 },
  { id: 'discord', title: 'Discord', size: 'fit', span: 6 },
  { id: 'sessions', title: 'Sign-in sessions', size: 'fit', column: 1, span: 6, grow: true },
] as const satisfies ReadonlyArray<TileSpec>

function ProfilePage() {
  const { me, orgs } = useDashboard()
  const tiles = useTiles('profile', TILES)
  return (
    <Page>
      <PageHeader title="Profile" />
      <Toolbar>
        <ToolbarEnd>
          <TilesMenu tiles={tiles} />
        </ToolbarEnd>
      </Toolbar>
      <Tiles tiles={tiles}>
        <Tile id="account" action={me.admin ? 'instabox admin' : undefined}>
          <AccountTile me={me} workspaces={orgs.length} />
        </Tile>
        <Tile id="discord">
          <DiscordTile />
        </Tile>
        <Tile id="sessions">
          <SessionsTile />
        </Tile>
      </Tiles>
    </Page>
  )
}

function AccountTile({ me, workspaces }: { me: Me; workspaces: number }) {
  return (
    <SettingRows>
      <Fields>
        <Field label="Name">
          {me.avatarUrl && (
            <img
              src={me.avatarUrl}
              alt=""
              referrerPolicy="no-referrer"
              width={20}
              height={20}
              className="size-5 flex-none rounded-full bg-accent"
            />
          )}
          <span className="truncate">{me.name || me.login}</span>
        </Field>
        <Field label="Login">
          <span className="truncate">{me.login}</span>
        </Field>
        {me.email && (
          <Field label="Email">
            <span className="truncate">{me.email}</span>
          </Field>
        )}
        <Field label="User ID">
          <span className="font-mono text-muted-foreground tabular-nums">{me.userId}</span>
          <CopyButton text={String(me.userId)} label="Copy the user ID" />
        </Field>
        <Field label="Workspaces">
          <span className="tabular-nums">{workspaces}</span>
        </Field>
      </Fields>
      <SettingRow
        label="Sign out of this app"
        hint="This app uses the sign-in of the instabox CLI on this computer. Run the command in a terminal to end it."
      >
        <code className="font-mono whitespace-nowrap">instabox logout</code>
        <CopyButton text="instabox logout" label="Copy the command" />
      </SettingRow>
    </SettingRows>
  )
}

// ---------------------------------------------------------------------------
// The linked Discord account (signed-in sessions only).

function DiscordTile() {
  const discord = useQuery(discordQuery)
  const unlink = useUnlinkDiscord()
  const [confirming, setConfirming] = useState(false)
  if (discord.isPending) return <SkeletonFields rows={2} />
  if (discord.isError)
    return <ErrorNote error={discord.error} onRetry={() => discord.refetch()} />
  const { configured, link } = discord.data
  if (!configured)
    return (
      <SettingRows>
        <SettingRow label="Discord" hint="This instabox server does not link Discord accounts.">
          <span className="text-muted-foreground">Off</span>
        </SettingRow>
      </SettingRows>
    )
  if (!link)
    return (
      <SettingRows>
        <SettingRow
          label="Link a Discord account"
          hint="Support then finds your account when you ask on Discord. Linking signs in at Discord, so it opens on the official profile page."
        >
          <Button variant="outline" asChild>
            <a href={`${OFFICIAL}/profile`} target="_blank" rel="noreferrer">
              Link Discord
              <ArrowUpRight aria-hidden />
              <span className="sr-only">(opens the official dashboard)</span>
            </a>
          </Button>
        </SettingRow>
      </SettingRows>
    )
  return (
    <SettingRows>
      <Fields>
        <Field label="Account">
          <span className="truncate">{link.username}</span>
        </Field>
        <Field label="Linked">
          <Time iso={link.linkedAt} />
        </Field>
      </Fields>
      <SettingRow
        label="Unlink"
        hint="Support can no longer find your account from Discord. You can link it again later."
      >
        <Button variant="outline" onClick={() => setConfirming(true)}>
          Unlink…
        </Button>
      </SettingRow>
      <ConfirmDialog
        subject={confirming ? link : null}
        title={(l) => `Unlink ${l.username}?`}
        description={() => 'Support can no longer find your instabox account from this Discord account.'}
        action="Unlink Discord"
        onClose={() => setConfirming(false)}
        onConfirm={() =>
          unlink.mutateAsync().catch((error) =>
            toast.error('Could not unlink Discord', { description: errorMessage(error) }),
          )
        }
      />
    </SettingRows>
  )
}

// ---------------------------------------------------------------------------
// The sign-in sessions: browser and CLI. The one this app uses is marked and
// cannot be signed out from here.

const SESSION_SORT = {
  kind: (s: Session) => s.kind,
  started: (s: Session) => timeValue(s.createdAt),
  used: (s: Session) => timeValue(s.lastUsedAt),
  expires: (s: Session) => timeValue(s.expiresAt),
}

const KIND = { cli: 'CLI', browser: 'Browser' } as const

function SessionsTile() {
  const sessions = useQuery(sessionsQuery)
  const revoke = useRevokeSession()
  const [ending, setEnding] = useState<Session | null>(null)
  const { sorted, ...sortProps } = useSort(sessions.data, SESSION_SORT, {
    key: 'used',
    dir: 'desc',
  })
  if (sessions.isPending) return <SkeletonRows rows={3} />
  if (sessions.isError)
    return <ErrorNote error={sessions.error} onRetry={() => sessions.refetch()} />
  if (!sorted || sorted.length === 0) return <Empty title="No sessions" />
  return (
    <>
      <Table className={TABLE.fixed}>
        <TableHeader>
          <TableRow className={TABLE.headRow}>
            <SortHead label="Session" column="kind" style={share(60)} {...sortProps} />
            <SortHead
              label="Started"
              column="started"
              className="hidden sm:table-cell"
              style={share(50)}
              {...sortProps}
            />
            <SortHead label="Last used" column="used" style={share(50)} {...sortProps} />
            <SortHead
              label="Expires"
              column="expires"
              className="hidden md:table-cell"
              style={share(50)}
              {...sortProps}
            />
            <TableHead className={cn(TABLE.head, TABLE.actions)}>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {sorted.map((s) => (
            <TableRow key={s.id} className={TABLE.row}>
              <TableCell className={cn(TABLE.cell, TABLE.clip)}>
                <span className="font-medium">{KIND[s.kind] ?? capitalize(s.kind)}</span>
                {s.current && <span className="text-muted-foreground"> · This app</span>}
              </TableCell>
              <TableCell className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground sm:table-cell')}>
                <Time iso={s.createdAt} />
              </TableCell>
              <TableCell className={cn(TABLE.cell, TABLE.clip, 'text-muted-foreground')}>
                <Time iso={s.lastUsedAt} />
              </TableCell>
              <TableCell className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground md:table-cell')}>
                <Time iso={s.expiresAt} />
              </TableCell>
              <TableCell className={TABLE.cell}>
                <RowActions name={`the ${KIND[s.kind] ?? s.kind} session last used ${timeAgo(s.lastUsedAt)}`}>
                  <DropdownMenuItem
                    variant="destructive"
                    disabled={s.current}
                    onSelect={() => setEnding(s)}
                  >
                    {s.current ? 'This app: run instabox logout' : 'Sign out…'}
                  </DropdownMenuItem>
                </RowActions>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow className={TABLE.headRow}>
            <TableCell className={TABLE.foot}>
              {sorted.length} session{sorted.length === 1 ? '' : 's'}
            </TableCell>
            <TableCell className={cn(TABLE.foot, 'hidden sm:table-cell')} />
            <TableCell className={TABLE.foot} />
            <TableCell className={cn(TABLE.foot, 'hidden md:table-cell')} />
            <TableCell className={TABLE.foot} />
          </TableRow>
        </TableFooter>
      </Table>
      <div className="border-t border-line-subtle px-(--pad) py-3">
        <Hint>Sign out a session you do not know. It ends at once, with every token it holds.</Hint>
      </div>
      <ConfirmDialog
        subject={ending}
        title={(s) => `Sign out the ${KIND[s.kind] ?? s.kind} session?`}
        description={(s) =>
          s.kind === 'cli'
            ? 'The CLI that uses it must sign in again with instabox login.'
            : 'The browser that uses it must sign in again.'
        }
        action="Sign out"
        onClose={() => setEnding(null)}
        onConfirm={(s) =>
          revoke.mutateAsync(s.id).catch((error) =>
            toast.error('Could not sign the session out', { description: errorMessage(error) }),
          )
        }
      />
    </>
  )
}
