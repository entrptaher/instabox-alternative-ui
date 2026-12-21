import { queryOptions, useQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { loadMembers } from '#/instabox/loaders'
import { useState } from 'react'
import {
  Block,
  Blocks,
  Card,
  Empty,
  ErrorNote,
  FilterInput,
  Loading,
  Page,
  PageHeader,
  Panel,
  TABLE,
  Time,
  Toolbar,
  share,
} from '#/components/kit'
import { Button } from '#/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { membersQuery } from '#/instabox/account-queries'
import { api, unwrap } from '#/instabox/client'
import { useDashboard } from '#/lib/dashboard'
import { capitalize } from '#/lib/format'
import { cn } from '#/lib/utils'
import type { UseQueryResult } from '@tanstack/react-query'
import type { Schemas } from '#/instabox/client'

export const Route = createFileRoute('/_app/members')({
  loader: loadMembers,
  head: () => ({ meta: [{ title: 'Members · instabox' }] }),
  component: MembersPage,
})

type Invite = Schemas['OrgInvite']

// The workspace's invitations (owner and admins only). Read only on this page.
const invitesQuery = (orgId: string) =>
  queryOptions({
    queryKey: ['invites', orgId],
    queryFn: () =>
      unwrap(
        api.GET('/v1/orgs/{id}/invites', { params: { path: { id: orgId } } }),
      ).then((r) => r.invites),
    retry: false,
  })

// Not taken, not revoked, not expired.
const pending = (invites: Array<Invite>, now: number) =>
  invites.filter(
    (i) => !i.redeemedAt && !i.revokedAt && Date.parse(i.expiresAt) > now,
  )

function MembersPage() {
  const { org } = useDashboard()
  const members = useQuery(membersQuery(org.id))
  // A personal org takes no members, so it has no invitations.
  const invites = useQuery({ ...invitesQuery(org.id), enabled: !org.personal })
  const [query, setQuery] = useState('')
  // The invitations are the related block beside the members while the API
  // gives them to this account; without them the members span the frame.
  const withInvites = !org.personal && !invites.isError

  const q = query.trim().toLowerCase()
  const shown = members.data?.filter((m) => m.login.toLowerCase().includes(q))

  return (
    <Page>
      <PageHeader title="Members" />
      <Toolbar>
        <FilterInput
          aria-label="Filter members"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </Toolbar>
      <Blocks>
        <Block span={withInvites ? 8 : 12}>
          <Panel>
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
              <Table className={TABLE.fixed}>
                <TableHeader>
                  <TableRow className={TABLE.headRow}>
                    <TableHead className={TABLE.head} style={share(100)}>
                      Member
                    </TableHead>
                    <TableHead className={TABLE.head} style={share(40)}>
                      Role
                    </TableHead>
                    <TableHead
                      className={cn(TABLE.head, 'hidden md:table-cell')}
                      style={share(40)}
                    >
                      Joined
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.map((m) => (
                    <TableRow key={m.userId} className={TABLE.row}>
                      <TableCell className={cn(TABLE.cell, TABLE.clip, 'font-medium')}>
                        <span title={m.login}>{m.login}</span>
                      </TableCell>
                      <TableCell className={cn(TABLE.cell, TABLE.clip, 'text-muted-foreground')}>
                        {capitalize(m.role)}
                      </TableCell>
                      <TableCell
                        className={cn(
                          TABLE.cell,
                          TABLE.clip,
                          'hidden text-muted-foreground md:table-cell',
                        )}
                      >
                        <Time iso={m.createdAt} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Panel>
        </Block>
        {withInvites && (
          <Block span={4}>
            <Invitations invites={invites} />
          </Block>
        )}
      </Blocks>
    </Page>
  )
}

function Invitations({ invites }: { invites: UseQueryResult<Array<Invite>> }) {
  const open = invites.data ? pending(invites.data, Date.now()) : []
  return (
    <Card
      title="Invitations"
      action={
        invites.data && <span className="tabular-nums">{open.length}</span>
      }
    >
      {invites.isPending ? (
        <Loading />
      ) : open.length === 0 ? (
        <Empty title="No open invitations" />
      ) : (
        <Table className={TABLE.fixed}>
          <TableHeader>
            <TableRow className={TABLE.headRow}>
              <TableHead className={TABLE.head} style={share(100)}>
                Sent to
              </TableHead>
              <TableHead className={TABLE.head} style={share(45)}>
                Role
              </TableHead>
              <TableHead className={TABLE.head} style={share(50)}>
                Expires
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {open.map((i) => (
              <TableRow key={i.id} className={TABLE.row}>
                <TableCell className={cn(TABLE.cell, TABLE.clip)}>
                  {i.email ? (
                    <span title={i.email}>{i.email}</span>
                  ) : (
                    <span className="text-muted-foreground">Code</span>
                  )}
                </TableCell>
                <TableCell className={cn(TABLE.cell, TABLE.clip, 'text-muted-foreground')}>
                  {capitalize(i.role)}
                </TableCell>
                <TableCell className={cn(TABLE.cell, TABLE.clip, 'text-muted-foreground')}>
                  <Time iso={i.expiresAt} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Card>
  )
}
