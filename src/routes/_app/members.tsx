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
  SortHead,
  countOf,
  share,
  timeValue,
  useSort,
} from '#/components/kit'
import { Button } from '#/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { membersQuery } from '#/instabox/account-queries'
import { api, unwrap } from '#/instabox/client'
import { useDashboard } from '#/lib/dashboard'
import { renderNow } from '#/lib/now'
import { capitalize } from '#/lib/format'
import { cn } from '#/lib/utils'
import type { UseQueryResult } from '@tanstack/react-query'
import type { OrgMember } from '#/instabox/account-queries'
import type { Schemas } from '#/instabox/client'

export const Route = createFileRoute('/_app/members')({
  loader: loadMembers,
  head: () => ({ meta: [{ title: 'Members · instabox' }] }),
  component: MembersPage,
})

type Invite = Schemas['OrgInvite']

const MEMBER_SORT = {
  member: (m: OrgMember) => m.login,
  role: (m: OrgMember) => m.role,
  joined: (m: OrgMember) => timeValue(m.createdAt),
}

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
  const filtered = members.data?.filter((m) => m.login.toLowerCase().includes(q))
  const { sorted: shown, ...sortProps } = useSort(filtered, MEMBER_SORT, {
    key: 'member',
    dir: 'asc',
  })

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
      <Blocks fill>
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
                    <SortHead label="Member" column="member" style={share(100)} {...sortProps} />
                    <SortHead label="Role" column="role" style={share(40)} {...sortProps} />
                    <SortHead
                      label="Joined"
                      column="joined"
                      className="hidden md:table-cell"
                      style={share(40)}
                      {...sortProps}
                    />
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
                <TableFooter>
                  <TableRow className={TABLE.headRow}>
                    <TableCell className={TABLE.foot}>
                      {countOf(shown.length, members.data.length, 'member')}
                    </TableCell>
                    <TableCell className={TABLE.foot} />
                    <TableCell className={cn(TABLE.foot, 'hidden md:table-cell')} />
                  </TableRow>
                </TableFooter>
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
  const open = invites.data ? pending(invites.data, renderNow()) : []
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
