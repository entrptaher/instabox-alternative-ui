// Small parts the tiles of the machine page share.
import { Link } from '@tanstack/react-router'
import { RefreshCw } from 'lucide-react'
import { createContext, useContext, useEffect, useState } from 'react'
import { Hint } from '#/components/kit'
import { Button } from '#/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '#/components/ui/tooltip'
import { fullTime, stateLabel, timeAgo } from '#/lib/format'
import { isBusy } from '#/lib/health'
import { renderNow } from '#/lib/now'
import { cn } from '#/lib/utils'
import type { ComponentProps, ReactNode } from 'react'
import type { Machine } from '#/instabox/client'
import type { MachineSection } from '#/components/machine/sections'

/** A control in a tile's head: lower than a control of the page, inside the head row. */
export const HEAD_CONTROL =
  'h-7 max-md:h-8 data-[variant=outline]:h-7 max-md:data-[variant=outline]:h-8'

/**
 * "Updated 2m ago": how old a tile's data is, where it changes only on
 * request. It moves on by itself. Nothing while there is no data yet.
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
      {ago === 'now' ? 'Updated now' : `Updated ${ago}`}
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

/** Why there is no live data now, in one line; nothing while the machine runs. */
export function asleepText(m: Machine) {
  if (m.state === 'running') return null
  if (isBusy(m)) return `${stateLabel(m.state)}. Live data shows when it runs.`
  if (m.state === 'suspended') return 'Paused. Live data shows after you resume.'
  return `${m.state === 'stopped' ? 'Stopped' : 'Not running'}. Live data shows after you start it.`
}

/**
 * One setting: its label and its sentence, and the control. Beside each other
 * where the column (`@container/block`) has room, else the control under the
 * sentence.
 */
export function Setting({
  label,
  hint,
  htmlFor,
  children,
}: {
  label: string
  hint?: ReactNode
  htmlFor?: string
  children: ReactNode
}) {
  return (
    <div className="grid min-h-(--row-h) gap-x-6 gap-y-2.5 px-(--pad) py-3 @lg/block:grid-cols-[minmax(0,1fr)_auto] @lg/block:items-center">
      <div className="min-w-0">
        <label htmlFor={htmlFor} className="block font-medium">
          {label}
        </label>
        {hint && (
          <div className="mt-0.5">
            <Hint id={htmlFor && `${htmlFor}-hint`}>{hint}</Hint>
          </div>
        )}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2 @lg/block:justify-end">{children}</div>
    </div>
  )
}

/** A link to a section of the machine's Settings tab; `hash`: the control that gets the focus there. */
export function SettingsLink({
  machine,
  section,
  hash,
  ...props
}: {
  machine: Machine
  section: MachineSection
  hash?: string
} & Pick<ComponentProps<'a'>, 'children' | 'className' | 'title'>) {
  return (
    <Link
      to="/machines/$id"
      params={{ id: machine.id }}
      search={{ tab: 'settings', ...(section !== 'general' && { section }) }}
      hash={hash}
      {...props}
    />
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

/** Data of a machine that sleeps, in place of its content: it waits for the user's click. */
export function LoadRow({
  machine,
  what,
  onLoad,
}: {
  machine: Machine
  /** The object of the button: "Load tokens". */
  what: string
  onLoad: () => void
}) {
  return (
    <ShortRow
      action={
        <Button variant="outline" size="sm" onClick={onLoad}>
          Load {what}
        </Button>
      }
    >
      Not loaded while the machine is{' '}
      {machine.state === 'suspended' ? 'paused' : machine.state === 'stopped' ? 'stopped' : 'not running'}.
    </ShortRow>
  )
}

// ---------------------------------------------------------------------------
// Reads of a machine that is not running.
//
// A read under /v1/machines/{id}/… is sent for a machine that is not running
// only when the API's description says that it never wakes the machine
// (the console and operations: `logs`). Every other read of such a machine
// (metrics, ports, SSH tokens, Secrets, Vault, identities, app) waits for
// the user's click on "Load", once for the machine's page.

const Reads = createContext<{ allowed: boolean; allow: () => void }>({
  allowed: false,
  allow: () => {},
})

/** The route provides it: whether the plain reads of this machine may be sent. */
export const ReadsProvider = Reads.Provider

/** True when the page may read the machine's metrics, ports, tokens and attachments. */
export const useReads = () => useContext(Reads)
