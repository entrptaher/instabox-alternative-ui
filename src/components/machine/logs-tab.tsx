import { useQuery } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { useLayoutEffect, useRef } from 'react'
import {
  Empty,
  ErrorNote,
  Loading,
  Panel,
  SectionTitle,
  TABLE,
  Time,
} from '#/components/kit'
import { TabActions } from '#/components/machine/tab-actions'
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
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#/components/ui/tooltip'
import { logsQuery } from '#/instabox/machine-queries'
import { capitalize } from '#/lib/format'
import { cn } from '#/lib/utils'
import type { Machine, Operation } from '#/instabox/client'

// "max_run" → "Max run".
const words = (s: string) => capitalize(s.replaceAll('_', ' '))

// The API's "suspend" is "Pause" everywhere in this dashboard.
const opType = (type: string) => words(type.replace(/suspend/g, 'pause'))

// The console follows new output only while the reader is this close to its end.
const FOLLOW_PX = 40

export function LogsTab({ machine }: { machine: Machine }) {
  const logs = useQuery(logsQuery(machine.id, machine.state === 'running'))

  return (
    <div className="@container">
      <TabActions>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Refresh"
              className="text-muted-foreground hover:text-foreground"
              onClick={() => logs.refetch()}
            >
              <RefreshCw
                aria-hidden
                className={cn(logs.isFetching && 'animate-spin')}
              />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Refresh</TooltipContent>
        </Tooltip>
      </TabActions>

      {logs.isPending ? (
        <Panel className="mt-0">
          <Loading />
        </Panel>
      ) : logs.isError ? (
        <Panel className="mt-0">
          <ErrorNote error={logs.error} onRetry={() => logs.refetch()} />
        </Panel>
      ) : (
        // Operations as wide as their columns; from 48rem the console sits at
        // their right, tops aligned, and takes the rest of the width.
        <div className="grid gap-6 @3xl:grid-cols-[fit-content(60%)_minmax(0,1fr)] @3xl:items-start">
          <section className="min-w-0">
            <SectionTitle>Operations</SectionTitle>
            <Panel className="mt-0 w-fit max-w-full min-w-80">
              {logs.data.operations.length === 0 ? (
                <Empty title="No operations" />
              ) : (
                <Operations operations={logs.data.operations} />
              )}
            </Panel>
          </section>

          <section className="min-w-0">
            <SectionTitle>Console</SectionTitle>
            <Panel className="mt-0">
              {logs.data.consoleUnavailable ? (
                <Empty title="No console">{logs.data.consoleUnavailable}</Empty>
              ) : !logs.data.console ? (
                <Empty title="No console output" />
              ) : (
                <Console text={logs.data.console} />
              )}
            </Panel>
          </section>
        </div>
      )}
    </div>
  )
}

function Console({ text }: { text: string }) {
  const ref = useRef<HTMLDivElement>(null)
  // True at the first load, so that it opens at the newest output.
  const atEnd = useRef(true)

  useLayoutEffect(() => {
    const el = ref.current
    if (el && atEnd.current) el.scrollTop = el.scrollHeight
  }, [text])

  return (
    <div
      ref={ref}
      onScroll={(e) => {
        const el = e.currentTarget
        atEnd.current =
          el.scrollHeight - el.scrollTop - el.clientHeight <= FOLLOW_PX
      }}
      className="max-h-[28rem] overflow-auto p-4 font-mono text-xs/5 text-muted-foreground"
    >
      {/* One block for each line, so that a wrapped line hangs two characters in. */}
      {text.split('\n').map((line, i) => (
        <div
          key={i}
          className="pl-[2ch] -indent-[2ch] break-words whitespace-pre-wrap"
        >
          {line || '\u00a0'}
        </div>
      ))}
    </div>
  )
}

function Operations({ operations }: { operations: Array<Operation> }) {
  // The API lists them oldest first.
  const newest = [...operations].reverse()
  // No flexible column: the table is as wide as its values. The error has a
  // column only when an operation has one.
  const errors = operations.some((op) => op.error?.message)
  return (
    <Table className={TABLE.table}>
      <TableHeader>
        <TableRow className={TABLE.headRow}>
          <TableHead className={TABLE.head}>Type</TableHead>
          <TableHead className={TABLE.head}>State</TableHead>
          <TableHead className={cn(TABLE.head, 'hidden @md:table-cell')}>
            Trigger
          </TableHead>
          <TableHead className={TABLE.head}>Started</TableHead>
          {errors && <TableHead className={TABLE.head}>Error</TableHead>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {newest.map((op) => (
          <TableRow key={op.id} className={TABLE.row}>
            <TableCell className={cn(TABLE.cell, 'whitespace-nowrap')}>
              {opType(op.type)}
            </TableCell>
            <TableCell className={cn(TABLE.cell, 'whitespace-nowrap')}>
              {capitalize(op.state)}
            </TableCell>
            <TableCell
              className={cn(
                TABLE.cell,
                'hidden whitespace-nowrap text-muted-foreground @md:table-cell',
              )}
            >
              {op.trigger ? words(op.trigger) : ''}
            </TableCell>
            <TableCell
              className={cn(
                TABLE.cell,
                'whitespace-nowrap text-muted-foreground',
              )}
            >
              <Time iso={op.createdAt} />
            </TableCell>
            {errors && (
              <TableCell className={cn(TABLE.cell, 'text-muted-foreground')}>
                <span
                  title={op.error?.message}
                  className="block max-w-64 truncate"
                >
                  {op.error?.message}
                </span>
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
