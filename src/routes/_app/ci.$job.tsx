import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import { ArrowLeft, ArrowUpRight } from 'lucide-react'
import {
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
  ToolbarEnd,
  share,
} from '#/components/kit'
import { Tile, Tiles, TilesMenu, useTiles } from '#/components/tiles'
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
import { memLabel } from '#/lib/format'
import { renderNow } from '#/lib/now'
import { cn } from '#/lib/utils'
import type { TileSpec } from '#/components/tiles'
import type { CiJobDetail } from '#/instabox/ci-queries'

export const Route = createFileRoute('/_app/ci/$job')({
  loader: loadCiJob,
  head: () => ({ meta: [{ title: 'Job · CI · instabox' }] }),
  component: JobPage,
})

// Where the time went over the frame's width; under it the result, the run
// and the machine side by side.
const TILES = [
  { id: 'timeline', title: 'Where the time went', size: 'fit', band: 0 },
  { id: 'result', title: 'Result', size: 'fit', band: 1, column: 0, span: 4 },
  { id: 'run', title: 'Run', size: 'fit', band: 1, column: 1, span: 4 },
  { id: 'machine', title: 'Machine', size: 'fit', band: 1, column: 2, span: 4 },
] as const satisfies ReadonlyArray<TileSpec>

function JobPage() {
  const { org } = useDashboard()
  const params = Route.useParams()
  const id = Number(params.job)
  const valid = Number.isSafeInteger(id)
  const detail = useQuery({ ...ciJobQuery(org.id, id), enabled: valid })
  const tiles = useTiles('cijob', TILES)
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
  // A job that did not load is one message, not one in each tile.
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
              Open the log on GitHub
              <ArrowUpRight aria-hidden />
            </a>
          </Button>
        )}
      </PageHeader>
      <Toolbar>
        {back}
        <ToolbarEnd>
          <TilesMenu tiles={tiles} />
        </ToolbarEnd>
      </Toolbar>
      <Tiles tiles={tiles}>
        <Tile id="timeline">
          {detail.data ? <Timeline detail={detail.data} /> : <Loading />}
        </Tile>
        <Tile id="result">
          {detail.data ? <ResultFields detail={detail.data} /> : <SkeletonFields rows={5} />}
        </Tile>
        <Tile id="run">
          {detail.data ? <RunFields detail={detail.data} /> : <SkeletonFields rows={6} />}
        </Tile>
        <Tile id="machine">
          {detail.data ? <MachineFields detail={detail.data} /> : <SkeletonFields rows={6} />}
        </Tile>
      </Tiles>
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

/**
 * Each step of the job, from queued to ended: when it happened, how long
 * after it was queued, how long the step before it took, and a bar on one
 * time line, so the long part shows at a glance.
 */
function Timeline({ detail }: { detail: CiJobDetail }) {
  const { job } = detail
  const steps: Array<Step> = [
    { label: 'Queued', who: 'GitHub', at: job.createdAt },
    { label: 'Machine created', who: 'instabox', at: detail.boxCreatedAt },
    { label: 'Machine running', who: 'instabox', at: detail.boxRunningAt },
    { label: 'Runner ready', who: 'instabox', at: job.readyAt },
    { label: 'Job started', who: 'GitHub', at: job.startedAt },
    { label: 'Job ended', who: 'GitHub', at: job.completedAt },
  ]
  const start = Date.parse(job.createdAt)
  const known = steps.filter((s) => s.at).map((s) => Date.parse(s.at!))
  const running = job.state === 'starting' || job.state === 'started' || job.state === 'waiting'
  const end = Math.max(...known, running ? renderNow() : start)
  const span = Math.max(end - start, 1)
  let prev: string | undefined
  return (
    <Table className={TABLE.fixed}>
      <TableHeader>
        <TableRow className={TABLE.headRow}>
          <TableHead className={TABLE.head} style={share(60)}>
            Step
          </TableHead>
          <TableHead className={cn(TABLE.head, 'hidden md:table-cell')} style={share(30)}>
            Part of
          </TableHead>
          <TableHead className={cn(TABLE.head, 'hidden sm:table-cell')} style={share(30)}>
            At
          </TableHead>
          <TableHead className={cn(TABLE.head, TABLE.num)} style={share(30)}>
            After queued
          </TableHead>
          <TableHead className={cn(TABLE.head, TABLE.num)} style={share(30)}>
            Took
          </TableHead>
          <TableHead className={cn(TABLE.head, 'hidden lg:table-cell')} style={share(130)}>
            <span className="sr-only">On the time line</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {steps.map((s) => {
          const took = s.at && prev ? between(prev, s.at) : undefined
          const from = prev ? Date.parse(prev) : start
          const row = (
            <TableRow key={s.label} className={cn(TABLE.row, !s.at && 'text-subtle-foreground')}>
              <TableCell className={cn(TABLE.cell, TABLE.clip, s.at && 'font-medium')}>{s.label}</TableCell>
              <TableCell className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground md:table-cell')}>
                {s.who}
              </TableCell>
              <TableCell className={cn(TABLE.cell, TABLE.clip, 'hidden tabular-nums sm:table-cell')}>
                {s.at ? <span title={s.at}>{clock.format(Date.parse(s.at))}</span> : '–'}
              </TableCell>
              <TableCell className={cn(TABLE.cell, TABLE.num)}>
                {s.at ? (s.at === job.createdAt ? '0s' : `+${seconds(between(job.createdAt, s.at) ?? 0)}`) : '–'}
              </TableCell>
              <TableCell className={cn(TABLE.cell, TABLE.num, 'text-muted-foreground')}>
                {took === undefined ? '' : seconds(took)}
              </TableCell>
              <TableCell className={cn(TABLE.cell, 'hidden lg:table-cell')}>
                {s.at && (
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
  )
}

function ResultFields({ detail }: { detail: CiJobDetail }) {
  const { job } = detail
  const state = jobState(job)
  return (
    <Fields className="[--field-label:8rem]">
      <Field label="State">
        <StateText look={state.look} label={state.label} />
      </Field>
      {detail.failedStep && (
        <Field label="Failed step">
          <span className="truncate font-medium" title={detail.failedStep}>
            {detail.failedStep}
          </span>
        </Field>
      )}
      {(job.reason || job.wait) && (
        <Field label={job.state === 'waiting' || job.state === 'starting' ? 'Waits on' : 'Reason'}>
          <span className="min-w-0 text-pretty">{job.reason ?? job.wait}</span>
        </Field>
      )}
      <Field label="Queued">
        <Time iso={job.createdAt} />
      </Field>
      <Field label="Wait">
        {job.startedAt ? seconds(between(job.createdAt, job.startedAt) ?? 0) : '–'}
      </Field>
      <Field label="Run">
        {job.startedAt && job.completedAt ? seconds(between(job.startedAt, job.completedAt) ?? 0) : '–'}
      </Field>
      {job.completedAt && (
        <Field label="Ended">
          <Time iso={job.completedAt} />
        </Field>
      )}
      {job.completionSource && (
        <Field label="Ended by">
          <span className="min-w-0 text-pretty">{COMPLETION_WORDS[job.completionSource]}</span>
        </Field>
      )}
    </Fields>
  )
}

const dash = <span className="text-subtle-foreground">–</span>

function RunFields({ detail }: { detail: CiJobDetail }) {
  const { job } = detail
  const branch = detail.branch ?? job.branch
  const commit = detail.commit ?? job.commit
  return (
    <Fields className="[--field-label:8rem]">
      <Field label="Repository">
        <span className="truncate" title={job.repo}>
          {job.repo}
        </span>
      </Field>
      <Field label="Workflow">{job.workflow ?? dash}</Field>
      <Field label="Job">{job.job ?? dash}</Field>
      <Field label="Branch">
        {branch ? (
          <span className="truncate" title={branch}>
            {branch}
          </span>
        ) : (
          dash
        )}
      </Field>
      <Field label="Commit">
        {commit ? (
          <>
            <span className="font-mono" title={commit}>
              {commit.slice(0, 7)}
            </span>
            <CopyButton text={commit} label="Copy the commit" />
          </>
        ) : (
          dash
        )}
      </Field>
      <Field label="Actor">{job.actor ?? dash}</Field>
    </Fields>
  )
}

function MachineFields({ detail }: { detail: CiJobDetail }) {
  const { job } = detail
  const machines = useQuery(machinesQuery)
  const live = job.machineId
    ? machines.data?.find((m) => m.id === job.machineId && m.state !== 'deleted')
    : undefined
  return (
    <Fields className="[--field-label:8rem]">
      <Field label="Size">
        <span className="font-mono">{job.size ?? dash}</span>
      </Field>
      <Field label="Resources">
        {detail.vcpus && detail.memMiB ? (
          <span className="tabular-nums">
            {detail.vcpus} vCPU · {memLabel(detail.memMiB)}
          </span>
        ) : (
          dash
        )}
      </Field>
      {job.snapshot && (
        <Field label="Snapshot">
          <span className="truncate font-mono">{job.snapshot}</span>
        </Field>
      )}
      <Field label="Machine">
        {live ? (
          <Link
            to="/machines/$id"
              preload={false}
            params={{ id: live.id }}
            className="truncate rounded-sm font-medium text-brand hover:underline"
          >
            {live.name}
          </Link>
        ) : job.machineId ? (
          <span className="truncate font-mono text-muted-foreground" title="The machine is deleted">
            {job.machineId}
          </span>
        ) : (
          dash
        )}
      </Field>
      <Field label="Runner">
        {job.ranOn ? (
          <span className="truncate font-mono" title={job.ranOn}>
            {job.ranOn}
          </span>
        ) : (
          dash
        )}
      </Field>
      <Field label="Labels">
        <span className="truncate font-mono" title={job.labels.join(', ')}>
          {job.labels.join(', ') || '–'}
        </span>
      </Field>
      <Field label="Job ID">
        <span className="font-mono tabular-nums">{job.id}</span>
        <CopyButton text={String(job.id)} label="Copy the job ID" />
      </Field>
    </Fields>
  )
}
