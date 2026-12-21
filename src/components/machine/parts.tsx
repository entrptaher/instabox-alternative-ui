// Small parts the tiles of the machine page share.
import { RefreshCw } from 'lucide-react'
import { createContext, useContext, useEffect, useState } from 'react'
import { Hint } from '#/components/kit'
import { Button } from '#/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '#/components/ui/tooltip'
import { fullTime, timeAgo } from '#/lib/format'
import { renderNow } from '#/lib/now'
import { cn } from '#/lib/utils'
import type { ReactNode } from 'react'

/** A control in a tile's head: lower than a control of the page, inside the head row. */
export const HEAD_CONTROL =
  'h-7 max-md:h-8 data-[variant=outline]:h-7 max-md:data-[variant=outline]:h-8'

/**
 * "Read 2m ago": when a tile's data, read on request, was read. It moves on
 * by itself. Nothing while there is no read yet.
 */
export function ReadAt({ at }: { at: number }) {
  const [, tick] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 30_000)
    return () => clearInterval(timer)
  }, [])
  if (!at) return null
  const iso = new Date(at).toISOString()
  const ago = timeAgo(iso, renderNow())
  return (
    <time dateTime={iso} title={fullTime(iso)} className="truncate text-xs whitespace-nowrap">
      {ago === 'now' ? 'Read now' : `Read ${ago}`}
    </time>
  )
}

/** Reads a tile's data again; the icon turns while it reads. */
export function RefreshButton({
  label = 'Refresh',
  busy,
  disabled,
  onClick,
}: {
  label?: string
  busy: boolean
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={label}
          disabled={disabled || busy}
          onClick={onClick}
          className="text-muted-foreground hover:text-foreground"
        >
          <RefreshCw aria-hidden className={cn(busy && 'animate-spin')} />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

/** The one sentence at the foot of a tile, on the rule under its content. */
export function TileNote({ children }: { children: ReactNode }) {
  return (
    <div className="border-t border-line-subtle px-(--pad) py-2.5">
      <Hint>{children}</Hint>
    </div>
  )
}

/**
 * A tile whose data needs the machine to run, while it does not: what is
 * missing and why, and the action that brings it (Resume, Start). As high as
 * the tile's content would be, at most four rows.
 */
export function NeedsRunning({
  title,
  children,
  action,
}: {
  title: string
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="flex min-h-36 flex-col items-center justify-center gap-1 px-6 py-6 text-center">
      <p className="font-medium">{title}</p>
      <div className="max-w-sm text-balance text-muted-foreground">{children}</div>
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}

/**
 * A tile with nothing to show in this state: one row, the sentence at the
 * left and the way on at the right, not a tall card with a centred message.
 */
export function ShortRow({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex min-h-(--row-h) flex-wrap items-center justify-between gap-x-4 gap-y-2 px-(--pad) py-2">
      <p className="min-w-0 text-pretty text-muted-foreground">{children}</p>
      {action && <div className="flex flex-none items-center gap-2">{action}</div>}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Reads of a machine that is not running.
//
// A read under /v1/machines/{id}/… is sent for a machine that is not running
// only when the API's description says that it never wakes the machine
// (the console and operations: `logs`). Every other read of such a machine
// (metrics, ports, SSH tokens, Secrets, Vault, identities, app) waits for
// the user's click on "Read them", once for the machine's page.

const Reads = createContext<{ allowed: boolean; allow: () => void }>({
  allowed: false,
  allow: () => {},
})

/** The route provides it: whether the plain reads of this machine may be sent. */
export const ReadsProvider = Reads.Provider

/** True when the page may read the machine's metrics, ports, tokens and attachments. */
export const useReads = () => useContext(Reads)
