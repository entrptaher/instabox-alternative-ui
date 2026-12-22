import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import { ArrowLeft, ArrowUpRight } from 'lucide-react'
import {
  Block,
  Blocks,
  Card,
  CopyButton,
  Empty,
  ErrorNote,
  Field,
  Fields,
  Loading,
  Page,
  PageHeader,
  Panel,
  SkeletonFields,
  StateText,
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
import {
  COMPLETION_WORDS,
  between,
  ciJobQuery,
  githubJobUrl,
  jobName,
  jobState,
  loadCiJob,
  seconds,
} from '#/instabox/ci-queries'
import { ApiError } from '#/instabox/client'
import { machinesQuery } from '#/instabox/queries'
import { useDashboard } from '#/lib/dashboard'
import { fullTime, specLabel } from '#/lib/format'
import { renderNow } from '#/lib/now'
import { cn } from '#/lib/utils'
import type { CiJobDetail } from '#/instabox/ci-queries'

export const Route = createFileRoute('/_app/ci/$job')({
  loader: loadCiJob,
  head: () => ({ meta: [{ title: 'Job · CI · instabox' }] }),
  component: JobPage,
})

function JobPage() {
  const { org } = useDashboard()
  const params = Route.useParams()
  const id = Number(params.job)
  const valid = Number.isSafeInteger(id)
  const detail = useQuery({ ...ciJobQuery(org.id, id), enabled: valid })
  const job = detail.data?.job

  const back = (
    <Button variant="ghost" asChild className="-ml-3 text-muted-foreground hover:text-foreground">
      <Link to="/ci">
        <ArrowLeft aria-hidden />
        All jobs
      </Link>
    </Button>
  )

  const missing =
    !valid || (detail.isError && detail.error instanceof ApiError && detail.error.status === 404)
  // A job that did not load is one message, not one in each card.
  if (missing || detail.isError)
    return (
      <Page>
        <PageHeader title="CI job" />
        <Toolbar>{back}</Toolbar>
        <Panel>
          {missing ? (
            <Empty title="No such job">This workspace has no job with this ID.</Empty>
          ) : (
            <ErrorNote error={detail.error} onRetry={() => detail.refetch()} />
          )}
        </Panel>
      </Page>
    )

  return (
    <Page>
      <PageHeader title={job ? jobName(job) : 'CI job'}>
        {job && (
          <Button asChild>
            <a href={githubJobUrl(job)} target="_blank" rel="noreferrer">
              Open log on GitHub
              <ArrowUpRight aria-hidden />
            </a>
          </Button>
        )}
      </PageHeader>
      <Toolbar>{back}</Toolbar>
      <Blocks>
        <Block span={8}>
          {detail.data ? (
            <Timeline detail={detail.data} />
          ) : (
            <Card title="Timeline">
              <Loading />
            </Card>
          )}
        </Block>
        <Block span={4}>
          <Card title="Run">
            {detail.data ? <RunFields detail={detail.data} /> : <SkeletonFields rows={6} />}
          </Card>
          <Card title="Machine">
            {detail.data ? <MachineFields detail={detail.data} /> : <SkeletonFields rows={3} />}
          </Card>
        </Block>
      </Blocks>
    </Page>
  )
}

const clock = new Intl.DateTimeFormat('en', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

interface Step {
  label: string
  /** Whose part of the time it is. */
  who: string
  at?: string
}

/** Why a job waits or did not start, as the service says it, as a sentence. */
const sentence = (s: string) => s[0].toUpperCase() + s.slice(1)

/**
 * What came of the job, then each step from queued to ended: when it
 * happened, how long after the job was queued, how long it took, and a bar on
 * one time line, so the long part shows at a glance.
 */
function Timeline({ detail }: { detail: CiJobDetail }) {
  const { job } = detail
  const state = jobState(job)
  const under = job.state === 'starting' || job.state === 'started' || job.state === 'waiting'
  const all: Array<Step> = [
    { label: 'Queued', who: 'GitHub', at: job.createdAt },
    { label: 'Machine created', who: 'instabox', at: detail.boxCreatedAt },
    { label: 'Machine started', who: 'instabox', at: detail.boxRunningAt },
    { label: 'Machine ready', who: 'instabox', at: job.readyAt },
    { label: 'Job started', who: 'GitHub', at: job.startedAt },
    job.state === 'refused' || job.state === 'failed'
      ? { label: 'Ended', who: 'instabox', at: job.completedAt }
      : { label: 'Job ended', who: 'GitHub', at: job.completedAt },
  ]
  // A step that is still to come has a quiet row. One without a time in a job
  // that is past it did not happen, or its time is not known: no row.
  const last = all.reduce((found, s, i) => (s.at ? i : found), 0)
  const steps = all.filter((s, i) => s.at || (under && i > last))
  const start = Date.parse(job.createdAt)
  const known = steps.filter((s) => s.at).map((s) => Date.parse(s.at!))
  const end = Math.max(...known, under ? renderNow() : start)
  const span = Math.max(end - start, 1)
  const reason = job.reason ?? job.wait
  // GitHub tells of the end; another way to learn it is worth a line.
  const ending = job.completionSource && job.completionSource !== 'webhook'
  const who = 'hidden @[36rem]/block:table-cell'
  const at = 'hidden @[29rem]/block:table-cell'
  const bar = 'hidden @[42rem]/block:table-cell'
  // The last column in view keeps the card's inset.
  const took = '@max-[42rem]/block:pr-(--pad)'
  let prev: string | undefined
  return (
    <Card title="Timeline" action={<StateText look={state.look} label={state.label} className="text-foreground" />}>
      {(detail.failedStep || reason || ending) && (
        <Fields className="border-b border-border [--field-label:7rem]">
          {detail.failedStep && (
            <Field label="Failed step">
              <span className="min-w-0 font-medium wrap-anywhere">{detail.failedStep}</span>
            </Field>
          )}
          {reason && (
            <Field label={under ? 'Waits because' : 'Reason'}>
              <span className="min-w-0 text-pretty wrap-anywhere">{sentence(reason)}</span>
            </Field>
          )}
          {ending && (
            <Field label="How it ended">
              <span className="min-w-0 text-pretty">{sentence(COMPLETION_WORDS[job.completionSource!])}</span>
            </Field>
          )}
        </Fields>
      )}
      <Table className={TABLE.fixed}>
        <TableHeader>
          <TableRow className={TABLE.headRow}>
            <TableHead className={TABLE.head} style={share(56)}>
              Step
            </TableHead>
            <TableHead className={cn(TABLE.head, who)} style={share(34)}>
              By
            </TableHead>
            <TableHead className={cn(TABLE.head, at)} style={share(36)}>
              Time
            </TableHead>
            <TableHead className={cn(TABLE.head, TABLE.num)} style={share(46)}>
              After queued
            </TableHead>
            <TableHead className={cn(TABLE.head, TABLE.num, took)} style={share(34)}>
              Took
            </TableHead>
            <TableHead className={cn(TABLE.head, bar)} style={share(80)}>
              <span className="sr-only">On the time line</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {steps.map((s) => {
            const length = s.at && prev ? between(prev, s.at) : undefined
            const from = prev ? Date.parse(prev) : start
            const row = (
              <TableRow key={s.label} className={cn(TABLE.row, !s.at && 'text-subtle-foreground')}>
                <TableCell className={cn(TABLE.cell, TABLE.clip, s.at && 'font-medium')}>{s.label}</TableCell>
                <TableCell className={cn(TABLE.cell, TABLE.clip, who, s.at && 'text-muted-foreground')}>
                  {s.who}
                </TableCell>
                <TableCell className={cn(TABLE.cell, TABLE.clip, at, 'tabular-nums')}>
                  {s.at && <span title={fullTime(s.at)}>{clock.format(Date.parse(s.at))}</span>}
                </TableCell>
                <TableCell className={cn(TABLE.cell, TABLE.num)}>
                  {s.at && s.at !== job.createdAt && seconds(between(job.createdAt, s.at) ?? 0)}
                </TableCell>
                <TableCell className={cn(TABLE.cell, TABLE.num, took, 'text-muted-foreground')}>
                  {length !== undefined && seconds(length)}
                </TableCell>
                <TableCell className={cn(TABLE.cell, bar)}>
                  {s.at && s.at !== job.createdAt && (
                    <div aria-hidden className="relative h-1.5 rounded-full bg-accent">
                      {/* While the job runs, the time line ends now: it may move between the server and the browser. */}
                      <div
                        suppressHydrationWarning
                        className={cn(
                          'absolute inset-y-0 rounded-full',
                          s.label === 'Job ended' && job.conclusion && job.conclusion !== 'success'
                            ? 'bg-urgent'
                            : 'bg-muted-foreground',
                        )}
                        style={{
                          left: `${((from - start) / span) * 100}%`,
                          width: `max(2px, ${((Date.parse(s.at) - from) / span) * 100}%)`,
                        }}
                      />
                    </div>
                  )}
                </TableCell>
              </TableRow>
            )
            if (s.at) prev = s.at
            return row
          })}
        </TableBody>
      </Table>
    </Card>
  )
}

function RunFields({ detail }: { detail: CiJobDetail }) {
  const { job } = detail
  const branch = detail.branch ?? job.branch
  const commit = detail.commit ?? job.commit
  return (
    <Fields className="[--field-label:7rem]">
      <Field label="Repository">
        <span className="truncate" title={job.repo}>
          {job.repo}
        </span>
      </Field>
      {branch && (
        <Field label="Branch">
          <span className="truncate" title={branch}>
            {branch}
          </span>
        </Field>
      )}
      {commit && (
        <Field label="Commit">
          <span className="font-mono" title={commit}>
            {commit.slice(0, 7)}
          </span>
          <CopyButton text={commit} label="Copy the commit" />
        </Field>
      )}
      {job.actor && (
        <Field label="Started by">
          <span className="truncate" title={job.actor}>
            {job.actor}
          </span>
        </Field>
      )}
      <Field label="Queued">
        <Time iso={job.createdAt} />
      </Field>
      {job.completedAt && (
        <Field label="Ended">
          <Time iso={job.completedAt} />
        </Field>
      )}
      <Field label="Job ID">
        <span className="truncate font-mono tabular-nums">{job.id}</span>
        <CopyButton text={String(job.id)} label="Copy the job ID" />
      </Field>
    </Fields>
  )
}

function MachineFields({ detail }: { detail: CiJobDetail }) {
  const { job } = detail
  const machines = useQuery(machinesQuery).data
  const live = machines?.find((m) => m.id === job.machineId && m.state !== 'deleted')
  const spec =
    detail.vcpus && detail.memMiB && specLabel({ vcpus: detail.vcpus, memMiB: detail.memMiB })
  const size = [job.size?.replace(/^instabox-/, ''), spec].filter(Boolean).join(' · ')
  // The labels say more than the size only when there are others among them.
  const more = job.labels.length !== 1 || job.labels[0] !== job.size
  if (!size && !job.machineId && !job.ranOn && !more)
    return <Empty title="No machine">This job did not get one.</Empty>
  return (
    <Fields className="[--field-label:7rem]">
      {size && (
        <Field label="Size">
          <span className="truncate tabular-nums" title={job.size}>
            {size}
          </span>
        </Field>
      )}
      {job.snapshot && (
        <Field label="Snapshot">
          <span className="truncate font-mono" title={job.snapshot}>
            {job.snapshot}
          </span>
        </Field>
      )}
      {job.machineId && (
        <Field label="Machine">
          {live ? (
            <Link
              to="/machines/$id"
              preload={false}
              params={{ id: live.id }}
              title={live.name}
              className="truncate rounded-sm font-medium text-brand hover:underline"
            >
              {live.name}
            </Link>
          ) : machines ? (
            <span className="text-muted-foreground" title={job.machineId}>
              Deleted
            </span>
          ) : (
            <span className="truncate font-mono text-muted-foreground" title={job.machineId}>
              {job.machineId}
            </span>
          )}
        </Field>
      )}
      {job.ranOn && (
        <Field label="Runner">
          <span className="truncate font-mono" title={job.ranOn}>
            {job.ranOn}
          </span>
        </Field>
      )}
      {more && job.labels.length > 0 && (
        <Field label="runs-on">
          <span className="min-w-0 font-mono wrap-anywhere">{job.labels.join(', ')}</span>
        </Field>
      )}
    </Fields>
  )
}
