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
  SettingsCard,
  SkeletonFields,
  SkeletonRows,
  SortHead,
  TABLE,
  Time,
  share,
  timeValue,
  useSort,
} from '#/components/kit'
import { Sections, sectionOf } from '#/components/sections'
import { Button } from '#/components/ui/button'
import { DropdownMenuItem } from '#/components/ui/dropdown-menu'
import {
  Table,
  TableBody,
  TableCell,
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

const SECTIONS = [
  { id: 'account', label: 'Account' },
  { id: 'signins', label: 'Sign-ins' },
  { id: 'discord', label: 'Discord' },
] as const
type SectionId = (typeof SECTIONS)[number]['id']

export const Route = createFileRoute('/_app/profile')({
  // The first section is the page's own address.
  validateSearch: (search: Record<string, unknown>): { section?: SectionId } => {
    const section = sectionOf(SECTIONS, search.section)
    return section === SECTIONS[0].id ? {} : { section }
  },
  loader: loadProfile,
  head: () => ({ meta: [{ title: 'Profile · instabox' }] }),
  component: ProfilePage,
})

function ProfilePage() {
  const { me, orgs } = useDashboard()
  const section = sectionOf(SECTIONS, Route.useSearch().section)
  return (
    <Page>
      <PageHeader title="Profile" />
      <Sections items={SECTIONS} value={section} label="Profile">
        {section === 'account' && <AccountCard me={me} workspaces={orgs.length} />}
        {section === 'signins' && <SignInsCard />}
        {section === 'discord' && <DiscordCard />}
      </Sections>
    </Page>
  )
}

function AccountCard({ me, workspaces }: { me: Me; workspaces: number }) {
  return (
    <SettingsCard title="Account">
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
        {me.admin && <Field label="Role">instabox admin</Field>}
      </Fields>
      <SettingRow
        label="Sign out"
        hint="Run this in a terminal. It signs out the instabox CLI too."
      >
        <code className="font-mono whitespace-nowrap">instabox logout</code>
        <CopyButton text="instabox logout" label="Copy the command" />
      </SettingRow>
    </SettingsCard>
  )
}

// ---------------------------------------------------------------------------
// The linked Discord account (signed-in sessions only).

function DiscordCard() {
  const discord = useQuery(discordQuery)
  const unlink = useUnlinkDiscord()
  const [confirming, setConfirming] = useState(false)
  const link = discord.data?.link
  return (
    <SettingsCard title="Discord">
      {discord.isPending ? (
        <SkeletonFields rows={2} />
      ) : discord.isError ? (
        <ErrorNote error={discord.error} onRetry={() => discord.refetch()} />
      ) : !discord.data.configured ? (
        <Empty title="Discord is not available on this server" />
      ) : !link ? (
        <Empty title="No Discord account">
          Link one, so that support finds your account when you ask on Discord.
          <div className="mt-3">
            <Button variant="outline" asChild>
              <a href={`${OFFICIAL}/profile`} target="_blank" rel="noreferrer">
                Link Discord
                <ArrowUpRight aria-hidden />
                <span className="sr-only">(opens the official dashboard)</span>
              </a>
            </Button>
          </div>
        </Empty>
      ) : (
        <SettingRow
          label={link.username}
          hint={
            <>
              Linked <Time iso={link.linkedAt} />. Support finds your account by it.
            </>
          }
        >
          <Button variant="outline" onClick={() => setConfirming(true)}>
            Unlink…
          </Button>
        </SettingRow>
      )}
      <ConfirmDialog
        subject={confirming && link ? link : null}
        title={(l) => `Unlink ${l.username}?`}
        description={() =>
          'Support can no longer find your account from Discord. You can link it again later.'
        }
        action="Unlink Discord"
        onClose={() => setConfirming(false)}
        onConfirm={() =>
          unlink.mutateAsync().catch((error) =>
            toast.error('Could not unlink Discord', { description: errorMessage(error) }),
          )
        }
      />
    </SettingsCard>
  )
}

// ---------------------------------------------------------------------------
// The sign-ins: browser and CLI. The one this app uses is marked and cannot
// be signed out from here.

const SESSION_SORT = {
  kind: (s: Session) => s.kind,
  started: (s: Session) => timeValue(s.createdAt),
  used: (s: Session) => timeValue(s.lastUsedAt),
  expires: (s: Session) => timeValue(s.expiresAt),
}

const KIND = { cli: 'CLI', browser: 'Browser' } as const
const kindOf = (s: Session) => KIND[s.kind] ?? capitalize(s.kind)

function SignInsCard() {
  const sessions = useQuery(sessionsQuery)
  const revoke = useRevokeSession()
  const [ending, setEnding] = useState<Session | null>(null)
  const { sorted, ...sortProps } = useSort(sessions.data, SESSION_SORT, {
    key: 'used',
    dir: 'desc',
  })
  return (
    <SettingsCard title="Sign-ins">
      {sessions.isPending ? (
        <SkeletonRows rows={3} />
      ) : sessions.isError ? (
        <ErrorNote error={sessions.error} onRetry={() => sessions.refetch()} />
      ) : !sorted || sorted.length === 0 ? (
        <Empty title="No sign-ins" />
      ) : (
        <>
          <Table className={TABLE.fixed}>
            <TableHeader>
              <TableRow className={TABLE.headRow}>
                <SortHead label="From" column="kind" style={share(70)} {...sortProps} />
                <SortHead
                  label="Last used"
                  column="used"
                  className="hidden @sm/block:table-cell"
                  style={share(50)}
                  {...sortProps}
                />
                <SortHead
                  label="Started"
                  column="started"
                  className="hidden @xl/block:table-cell"
                  style={share(50)}
                  {...sortProps}
                />
                <SortHead
                  label="Expires"
                  column="expires"
                  className="hidden @xl/block:table-cell"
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
                  <TableCell className={cn(TABLE.cell, '@max-xl/block:py-1.5')}>
                    <span className="block truncate">
                      <span className="font-medium">{kindOf(s)}</span>
                      {s.current && <span className="text-muted-foreground"> · This app</span>}
                    </span>
                    {/* The facts of the columns that have no room. */}
                    <span className="flex flex-wrap gap-x-3 text-xs text-muted-foreground @xl/block:hidden">
                      <span className="@sm/block:hidden">
                        Used <Time iso={s.lastUsedAt} />
                      </span>
                      <span>
                        Started <Time iso={s.createdAt} />
                      </span>
                      <span>
                        Expires <Time iso={s.expiresAt} />
                      </span>
                    </span>
                  </TableCell>
                  <TableCell
                    className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @sm/block:table-cell')}
                  >
                    <Time iso={s.lastUsedAt} />
                  </TableCell>
                  <TableCell
                    className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @xl/block:table-cell')}
                  >
                    <Time iso={s.createdAt} />
                  </TableCell>
                  <TableCell
                    className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @xl/block:table-cell')}
                  >
                    <Time iso={s.expiresAt} />
                  </TableCell>
                  <TableCell className={TABLE.cell}>
                    <RowActions name={`the ${kindOf(s)} sign-in last used ${timeAgo(s.lastUsedAt)}`}>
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
          </Table>
          <div className="px-(--pad) py-3">
            <Hint>Sign out one that you do not know.</Hint>
          </div>
        </>
      )}
      <ConfirmDialog
        subject={ending}
        title={(s) => `Sign out the ${s.kind === 'browser' ? 'browser' : kindOf(s)}?`}
        description={(s) =>
          s.kind === 'cli'
            ? 'It is signed out at once. Run instabox login there to sign in again.'
            : 'It is signed out at once. Sign in there again to use it.'
        }
        action="Sign out"
        onClose={() => setEnding(null)}
        onConfirm={(s) =>
          revoke.mutateAsync(s.id).catch((error) =>
            toast.error('Could not sign it out', { description: errorMessage(error) }),
          )
        }
      />
    </SettingsCard>
  )
}
