// The Logs view: the machine's operations beside the end of its console,
// both tiles. Read when the view opens, when the user presses Refresh or
// acts on the machine: never on a timer, so an open tab costs nothing.
import { useQuery } from '@tanstack/react-query'
import { useLayoutEffect, useRef } from 'react'
import {
  Empty,
  ErrorNote,
  Loading,
  SortHead,
  TABLE,
  Time,
  share,
  timeValue,
  useSort,
} from '#/components/kit'
import { LogsReadAt, LogsRefresh, opTrigger, opType } from '#/components/machine/health'
import { Tile, Tiles } from '#/components/tiles'
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { logsQuery } from '#/instabox/machine-queries'
import { capitalize } from '#/lib/format'
import { cn } from '#/lib/utils'
import type { TileSpec, TilesHandle } from '#/components/tiles'
import type { Machine, Operation } from '#/instabox/client'

/** The operations over 5 columns, the console beside them over 7. */
export const LOGS_TILES = [
  { id: 'operations', title: 'Operations', size: 'fill', span: 5 },
  { id: 'console', title: 'Console', size: 'fill', column: 1, span: 7, main: true },
] as const satisfies ReadonlyArray<TileSpec>

// The console follows new output only while the reader is this close to its end.
const FOLLOW_PX = 40

export function LogsView({ machine, tiles }: { machine: Machine; tiles: TilesHandle }) {
  const logs = useQuery(logsQuery(machine.id))
  const tools = <LogsRefresh machine={machine} />
  const at = <LogsReadAt machine={machine} />
  return (
    <Tiles tiles={tiles}>
      <Tile id="operations" action={at} tools={tools}>
        {logs.isPending ? (
          <Loading />
        ) : logs.isError ? (
          <ErrorNote error={logs.error} onRetry={() => logs.refetch()} />
        ) : logs.data.operations.length === 0 ? (
          <Empty title="No operations yet" />
        ) : (
          <Operations operations={logs.data.operations} />
        )}
      </Tile>
      <Tile id="console" action={at} tools={tools}>
        {logs.isPending ? (
          <Loading />
        ) : logs.isError ? (
          <ErrorNote error={logs.error} onRetry={() => logs.refetch()} />
        ) : logs.data.consoleUnavailable ? (
          <Empty title="No console">{logs.data.consoleUnavailable}</Empty>
        ) : !logs.data.console ? (
          <Empty title="No console output" />
        ) : (
          <Console text={logs.data.console} />
        )}
      </Tile>
    </Tiles>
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
        atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight <= FOLLOW_PX
      }}
      className="min-h-0 flex-auto overflow-auto bg-background/40 p-(--pad) font-mono text-xs/5 text-muted-foreground"
    >
      {/* One block for each line, so that a wrapped line hangs two characters in. */}
      {text.split('\n').map((line, i) => (
        <div key={i} className="pl-[2ch] -indent-[2ch] break-words whitespace-pre-wrap">
          {line || '\u00a0'}
        </div>
      ))}
    </div>
  )
}

const OP_SORT = {
  type: (op: Operation) => opType(op.type),
  state: (op: Operation) => op.state,
  trigger: (op: Operation) => opTrigger(op.trigger) || undefined,
  started: (op: Operation) => timeValue(op.createdAt),
}

function Operations({ operations }: { operations: Array<Operation> }) {
  const { sorted, ...sortProps } = useSort(operations, OP_SORT, { key: 'started', dir: 'desc' })
  const failed = operations.filter((op) => op.state === 'failed').length
  return (
    <Table className={TABLE.fixed}>
      <TableHeader>
        <TableRow className={TABLE.headRow}>
          <SortHead label="Operation" column="type" style={share(40)} {...sortProps} />
          <SortHead label="State" column="state" style={share(34)} {...sortProps} />
          <SortHead
            label="Why"
            column="trigger"
            className="hidden @md/tile:table-cell"
            style={share(40)}
            {...sortProps}
          />
          <SortHead label="Started" column="started" style={share(30)} {...sortProps} />
        </TableRow>
      </TableHeader>
      <TableBody>
        {(sorted ?? []).map((op) => (
          <TableRow key={op.id} className={TABLE.row}>
            <TableCell className={cn(TABLE.cell, TABLE.clip)}>{opType(op.type)}</TableCell>
            <TableCell
              className={cn(
                TABLE.cell,
                TABLE.clip,
                op.state === 'failed' ? 'text-destructive-text' : 'text-muted-foreground',
              )}
            >
              <span title={op.error?.message}>
                {capitalize(op.state)}
              </span>
            </TableCell>
            <TableCell className={cn(TABLE.cell, TABLE.clip, 'hidden text-muted-foreground @md/tile:table-cell')}>
              <span title={op.error?.message}>{opTrigger(op.trigger) || op.error?.code}</span>
            </TableCell>
            <TableCell className={cn(TABLE.cell, TABLE.clip, 'text-muted-foreground')}>
              <Time iso={op.createdAt} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
      <TableFooter>
        <TableRow className={TABLE.headRow}>
          <TableCell className={TABLE.foot}>
            {operations.length} {operations.length === 1 ? 'operation' : 'operations'}
          </TableCell>
          <TableCell className={TABLE.foot}>{failed > 0 && `${failed} failed`}</TableCell>
          <TableCell className={cn(TABLE.foot, 'hidden @md/tile:table-cell')} />
          <TableCell className={TABLE.foot} />
        </TableRow>
      </TableFooter>
    </Table>
  )
}
