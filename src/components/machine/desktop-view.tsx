// The desktop of a machine, in the page: its state, Install and Start, then
// the official full-screen viewer in a frame, from a short-lived desktop link
// (the API permits the embed). View-only until the user takes control. No
// VNC code of our own: the viewer is the official one.
//
// Every state that blocks the desktop says why and offers the way out, and
// the flow goes on after it: Resume, then the desktop shows; Install, then it
// starts by itself.
import { useQuery } from '@tanstack/react-query'
import {
  ArrowUpRight,
  Expand,
  Hand,
  MonitorPlay,
  MousePointer2,
  RefreshCw,
  RotateCw,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import {
  CARD,
  CARD_HEAD,
  Empty,
  ErrorNote,
  Hint,
  Skeleton,
  Spinner,
  StateText,
  Time,
} from '#/components/kit'
import { Button } from '#/components/ui/button'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#/components/ui/tooltip'
import { ApiError, errorMessage } from '#/instabox/client'
import {
  OFFICIAL_MACHINE,
  desktopLinkQuery,
  desktopQuery,
  useDesktopAction,
} from '#/instabox/desktop-queries'
import { useMachinesAction } from '#/instabox/queries'
import { stateLabel } from '#/lib/format'
import { lifecycleOf } from '#/lib/health'
import { switchMask, usePref } from '#/lib/prefs'
import { cn } from '#/lib/utils'
import type { ReactNode } from 'react'
import type { Machine } from '#/instabox/client'
import type { Desktop } from '#/instabox/desktop-queries'

/** The screen a `start` asks for: the viewer's box, within what the API allows. */
function screenFor(el: HTMLElement | null) {
  const clamp = (v: number, min: number, max: number) =>
    Math.round(Math.min(max, Math.max(min, v)) / 2) * 2
  return {
    width: clamp(el?.clientWidth ?? 1280, 800, 2560),
    height: clamp(el?.clientHeight ?? 800, 600, 1600),
  }
}

/** How the user can drive this desktop. */
function controlOf(d: Desktop): 'takeover' | 'direct' | 'always' | 'watch' {
  // A Windows or Mac machine: its own screen, controlled by every viewer.
  if (d.kind === 'vm') return 'always'
  // No agent drives a Wayland desktop: control is only the viewer's input.
  if (d.kind === 'wayland') return 'direct'
  // An older machine's agent would not pause: the API says to offer watching only.
  return d.agentPausable ? 'takeover' : 'watch'
}

export function DesktopView({ machine }: { machine: Machine }) {
  const mask = usePref('mask')
  const wantControl = usePref('desktop').control
  const running = machine.state === 'running'
  const status = useQuery(desktopQuery(machine.id, running && !mask))
  const action = useDesktopAction(machine.id)
  const desktop = status.data
  const body = useRef<HTMLDivElement>(null)
  const frameBox = useRef<HTMLDivElement>(null)

  // The user's control, as the page knows it; the API's word wins below.
  const [control, setControl] = useState(false)
  const how = desktop ? controlOf(desktop) : 'watch'
  const inControl = how === 'always' || control
  // An install the user asked for here goes on to a start when it ends.
  const [startAfterInstall, setStartAfterInstall] = useState(false)
  // A new value loads the viewer again from the newest link.
  const [reconnects, setReconnects] = useState(0)
  const [lost, setLost] = useState(false)

  const live = Boolean(running && !mask && desktop?.running)
  // "The desktop opens in control" (Preferences): the link waits for the
  // takeover, so that no view-only link is made first.
  const [auto, setAuto] = useState<'waiting' | 'done'>(wantControl ? 'waiting' : 'done')
  const link = useQuery(desktopLinkQuery(machine.id, inControl, live && auto === 'done'))
  // The frame keeps the link it opened with: a renewed link serves only a
  // reload, so that a renewal never cuts the viewer.
  const [frame, setFrame] = useState<{ url: string; key: string } | null>(null)
  useEffect(() => {
    if (!live) return setFrame(null)
    if (!link.data) return
    const key = `${inControl}-${reconnects}`
    setFrame((f) => (f?.key === key ? f : { url: link.data.url, key }))
  }, [live, link.data, inControl, reconnects])

  // Control went back to the agent (30 s without a call from this page, or
  // someone else took over): the viewer becomes view-only again.
  useEffect(() => {
    if (how === 'takeover' && control && desktop && !desktop.yours) {
      setControl(false)
      setLost(true)
    }
  }, [desktop, control, how])

  // The install ended (installed, or failed): start, as the user asked.
  useEffect(() => {
    if (!startAfterInstall || !desktop || desktop.installing) return
    if (!desktop.installed && !desktop.failed) return
    setStartAfterInstall(false)
    if (desktop.installed && !desktop.running && !action.isPending)
      action.mutate({ action: 'start', size: screenFor(body.current) })
  }, [desktop, startAfterInstall])

  const take = (then?: () => void) => {
    setLost(false)
    if (how === 'direct') {
      setControl(true)
      return then?.()
    }
    action.mutate(
      { action: 'takeover' },
      { onSuccess: (d) => setControl(Boolean(d.yours)), onSettled: then },
    )
  }
  const handBack = () => {
    if (how === 'direct') return setControl(false)
    action.mutate({ action: 'handback' }, { onSettled: () => setControl(false) })
  }

  // "The desktop opens in control" (Preferences): once, when it first shows.
  const took = useRef(false)
  useEffect(() => {
    if (took.current || auto === 'done' || !live || !desktop) return
    took.current = true
    if (how === 'takeover' || how === 'direct') take(() => setAuto('done'))
    else setAuto('done')
  }, [auto, live, desktop, how])

  const forbidden =
    link.error instanceof ApiError && link.error.status === 403 ? link.error : null

  return (
    <div className="@container/desktop flex min-h-0 flex-1 flex-col">
      <section
        data-slot="panel"
        aria-label="Desktop"
        className={cn(CARD, 'flex min-h-0 flex-1 flex-col')}
      >
        <header className={CARD_HEAD}>
          <div className="flex min-w-0 items-center gap-3">
            <h2 className="font-medium">Desktop</h2>
            {desktop && live && <Driver desktop={desktop} />}
          </div>
          {desktop && live && (
            <div className="flex flex-none items-center gap-1">
              {!forbidden && (how === 'takeover' || how === 'direct') ? (
                inControl ? (
                  <Button variant="outline" size="sm" disabled={action.isPending} onClick={handBack}>
                    {action.isPending && action.variables?.action === 'handback' ? <Spinner /> : <Hand aria-hidden />}
                    Hand back
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    disabled={action.isPending || Boolean(desktop.controlError)}
                    onClick={() => take()}
                  >
                    {action.isPending && action.variables?.action === 'takeover' ? <Spinner /> : <MousePointer2 aria-hidden />}
                    {desktop.controller === 'human' && !desktop.yours ? 'Take over' : 'Take control'}
                  </Button>
                )
              ) : null}
              <IconButton
                label="Read the desktop's state again"
                disabled={status.isFetching}
                onClick={() => void status.refetch()}
              >
                <RefreshCw aria-hidden className={cn(status.isFetching && 'animate-spin')} />
              </IconButton>
              <IconButton
                label="Reload the viewer"
                disabled={!frame}
                onClick={() => {
                  setReconnects((n) => n + 1)
                  void status.refetch()
                }}
              >
                <RotateCw aria-hidden />
              </IconButton>
              <IconButton
                label="Full screen"
                disabled={!frame}
                onClick={() => void frameBox.current?.requestFullscreen?.()}
              >
                <Expand aria-hidden />
              </IconButton>
              {link.data ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button variant="ghost" size="icon-sm" asChild className="text-muted-foreground hover:text-foreground">
                      <a href={link.data.url} target="_blank" rel="noreferrer" aria-label="Open in a new tab">
                        <ArrowUpRight aria-hidden />
                      </a>
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Open in a new tab</TooltipContent>
                </Tooltip>
              ) : (
                <IconButton label="Open in a new tab" disabled onClick={() => {}}>
                  <ArrowUpRight aria-hidden />
                </IconButton>
              )}
            </div>
          )}
        </header>

        <div ref={body} className="relative min-h-0 flex-1">
          {mask ? (
            <Middle>
              <Empty title="The desktop is hidden while names are masked">
                <p>It shows the machine's own screen, which can hold real names.</p>
                <Button variant="outline" className="mt-4" onClick={() => void switchMask('off')}>
                  Show real names
                </Button>
              </Empty>
            </Middle>
          ) : !running ? (
            <NotRunning machine={machine} />
          ) : status.isPending ? (
            <ViewerSkeleton />
          ) : status.isError ? (
            <Middle>
              <Blocked error={status.error} machine={machine} onRetry={() => status.refetch()} />
            </Middle>
          ) : !desktop ? null : !desktop.installed || desktop.installing ? (
            <Middle>
              <Install
                desktop={desktop}
                pending={action.isPending && action.variables?.action === 'install'}
                error={action.isError && action.variables?.action === 'install' ? action.error : null}
                onInstall={() => {
                  setStartAfterInstall(true)
                  action.mutate({ action: 'install' }, { onError: () => setStartAfterInstall(false) })
                }}
              />
            </Middle>
          ) : !desktop.running ? (
            <Middle>
              <Empty title="The desktop is not started">
                <p>It is installed. Starting it takes a few seconds.</p>
                {desktop.hint && <p className="mt-1">{desktop.hint}</p>}
                {action.isError && action.variables?.action === 'start' && (
                  <p role="alert" className="mt-1">
                    Could not start it: {errorMessage(action.error)}
                  </p>
                )}
                <Button
                  className="mt-4"
                  disabled={action.isPending}
                  onClick={() => action.mutate({ action: 'start', size: screenFor(body.current) })}
                >
                  {action.isPending ? <Spinner /> : <MonitorPlay aria-hidden />}
                  {action.isPending ? 'Starting the desktop' : 'Start the desktop'}
                </Button>
              </Empty>
            </Middle>
          ) : forbidden ? (
            <Middle>
              <Empty title="Only the machine's creator can open its desktop here">
                <p>{errorMessage(forbidden)}</p>
                <Button variant="outline" className="mt-4" asChild>
                  <a href={OFFICIAL_MACHINE(machine.id)} target="_blank" rel="noreferrer">
                    Open it in the official dashboard
                    <ArrowUpRight aria-hidden />
                  </a>
                </Button>
              </Empty>
            </Middle>
          ) : link.isError ? (
            <Middle>
              <ErrorNote error={link.error} onRetry={() => link.refetch()} />
            </Middle>
          ) : !frame ? (
            <ViewerSkeleton />
          ) : (
            <div ref={frameBox} className="absolute inset-0 bg-background">
              <iframe
                key={frame.key}
                src={frame.url}
                title={`Desktop of ${machine.name}`}
                allow="fullscreen; clipboard-read; clipboard-write"
                className="size-full border-0"
              />
            </div>
          )}
        </div>

        {desktop && live && (
          <Activity
            desktop={desktop}
            readAt={status.dataUpdatedAt}
            note={
              desktop.controlError
                ? `Control cannot change: ${desktop.controlError}`
                : lost
                  ? 'Control went back to the agent.'
                  : action.isError && (action.variables?.action === 'takeover' || action.variables?.action === 'handback')
                    ? `Could not ${action.variables.action === 'takeover' ? 'take control' : 'hand back'}: ${errorMessage(action.error)}`
                    : how === 'watch'
                      ? 'This machine is older than the desktop control: you can watch its desktop only.'
                      : inControl && how === 'takeover'
                        ? 'You hold control: it keeps the machine in use. Hand back when you are done; it goes back to the agent 30 s after you leave this view.'
                        : null
            }
          />
        )}
      </section>
    </div>
  )
}

/** Who drives the desktop: the agent, you, or someone else. */
function Driver({ desktop }: { desktop: Desktop }) {
  if (desktop.kind === 'vm') return <StateText look="running" label="Every viewer drives" />
  if (desktop.kind === 'wayland') return <StateText look="paused" label="No agent" />
  if (desktop.controller === 'human')
    return <StateText look="running" label={desktop.yours ? 'You drive' : 'Someone else drives'} />
  return <StateText look="paused" label="The agent drives" />
}

function IconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          disabled={disabled}
          className="text-muted-foreground hover:text-foreground"
          onClick={onClick}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

function Middle({ children }: { children: ReactNode }) {
  return <div className="flex h-full min-h-72 items-center justify-center">{children}</div>
}

/** The viewer's place while its state or its link comes. */
function ViewerSkeleton() {
  return (
    <div role="status" aria-label="Loading the desktop" className="absolute inset-0 p-4">
      <Skeleton className="size-full rounded-md" />
    </div>
  )
}

/** The machine does not run: why, and the action that brings the desktop. */
function NotRunning({ machine }: { machine: Machine }) {
  const action = useMachinesAction()
  const lifecycle = lifecycleOf(machine)
  if (lifecycle === 'changing')
    return (
      <Middle>
        <div role="status" className="flex items-center gap-2 text-muted-foreground">
          <Spinner />
          {stateLabel(machine.state)}
        </div>
      </Middle>
    )
  const verb = lifecycle === 'paused' ? 'resume' : 'start'
  const failed = action.data?.failed[0]?.error ?? (action.isError ? action.error : null)
  return (
    <Middle>
      <Empty title={lifecycle === 'paused' ? 'The machine is paused' : 'The machine is stopped'}>
        <p>
          {verb === 'resume' ? 'Resume it' : 'Start it'} to see its desktop; the desktop shows when it runs.
        </p>
        {failed && (
          <p role="alert" className="mt-1">
            Could not {verb} it: {errorMessage(failed)}
          </p>
        )}
        <Button
          className="mt-4"
          disabled={action.isPending}
          onClick={() => action.mutate({ machines: [machine], action: verb })}
        >
          {action.isPending && <Spinner />}
          {action.isPending
            ? verb === 'resume'
              ? 'Resuming'
              : 'Starting'
            : verb === 'resume'
              ? 'Resume'
              : 'Start'}
        </Button>
      </Empty>
    </Middle>
  )
}

/** The state could not be read: why, and what the user can do. */
function Blocked({
  error,
  machine,
  onRetry,
}: {
  error: unknown
  machine: Machine
  onRetry: () => void
}) {
  if (error instanceof ApiError && error.status === 403)
    return (
      <Empty title="You cannot open this desktop here">
        <p>{errorMessage(error)}</p>
        <Button variant="outline" className="mt-4" asChild>
          <a href={OFFICIAL_MACHINE(machine.id)} target="_blank" rel="noreferrer">
            Open it in the official dashboard
            <ArrowUpRight aria-hidden />
          </a>
        </Button>
      </Empty>
    )
  return <ErrorNote error={error} onRetry={onRetry} />
}

/** Not installed, installing, or the last install failed. */
function Install({
  desktop,
  pending,
  error,
  onInstall,
}: {
  desktop: Desktop
  pending: boolean
  error: unknown
  onInstall: () => void
}) {
  if (desktop.installing)
    return (
      <div role="status" className="flex max-w-sm flex-col items-center gap-2 px-6 text-center">
        <Spinner className="size-5 text-muted-foreground" />
        <p className="font-medium">Installing the desktop</p>
        <Hint>About half a minute. It starts by itself when the install ends.</Hint>
      </div>
    )
  return (
    <div className="flex w-full max-w-md flex-col items-center px-6 text-center">
      <p className="font-medium">
        {desktop.failed ? 'The last install failed' : 'No desktop on this machine yet'}
      </p>
      <p className="mt-1 text-balance text-muted-foreground">
        The install takes about half a minute and about 1.4 GB of the root disk. Snapshots keep it.
      </p>
      {desktop.failed && desktop.log && (
        <pre className="mt-3 max-h-40 w-full overflow-auto rounded-md bg-background p-3 text-left font-mono text-xs text-muted-foreground">
          {desktop.log.trim().split('\n').slice(-12).join('\n')}
        </pre>
      )}
      {Boolean(error) && (
        <p role="alert" className="mt-2 text-muted-foreground">
          Could not install it: {errorMessage(error)}
        </p>
      )}
      <Button className="mt-4" disabled={pending} onClick={onInstall}>
        {pending ? <Spinner /> : <MonitorPlay aria-hidden />}
        {desktop.failed ? 'Install again' : 'Install the desktop'}
      </Button>
    </div>
  )
}

/** The agent's last actions on the desktop (the API gives at most 20), the newest first. */
function Activity({
  desktop,
  note,
  readAt,
}: {
  desktop: Desktop
  note: string | null
  /** When the state on screen was read: it is not read again by itself. */
  readAt: number
}) {
  const [open, setOpen] = useState(false)
  const actions = [...(desktop.actions ?? [])].reverse()
  const last = actions[0]
  return (
    <footer className="flex-none border-t border-border">
      {open && actions.length > 0 && (
        <ol aria-label="Agent activity" className="max-h-56 divide-y divide-line-subtle overflow-y-auto border-b border-border">
          {actions.map((a, i) => (
            <li key={`${a.time}-${i}`} className="flex h-9 items-center gap-4 px-(--pad) text-xs">
              <span className="w-20 flex-none text-muted-foreground tabular-nums">
                <Time iso={a.time} />
              </span>
              <span className="w-32 flex-none truncate font-mono">{a.tool}</span>
              <span className="min-w-0 flex-1 truncate font-mono text-muted-foreground">
                {argsText(a.args)}
              </span>
              {a.refused && <span className="flex-none text-muted-foreground">Refused</span>}
            </li>
          ))}
        </ol>
      )}
      <div className="flex h-10 items-center gap-3 px-(--pad) text-xs text-muted-foreground">
        <p className="min-w-0 flex-1 truncate">
          {note ??
            (last ? (
              <>
                Agent: <span className="font-mono text-foreground">{last.tool}</span>{' '}
                <span className="font-mono">{argsText(last.args)}</span> · <Time iso={last.time} />
              </>
            ) : (
              'No agent activity yet'
            ))}
        </p>
        {readAt > 0 && (
          <span className="flex-none">
            Read <Time iso={new Date(readAt).toISOString()} />
          </span>
        )}
        {actions.length > 0 && (
          <Button
            variant="ghost"
            size="xs"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            Activity
            <span className="text-subtle-foreground tabular-nums">{actions.length}</span>
          </Button>
        )}
      </div>
    </footer>
  )
}

/** `x: 340, y: 22`: an action's arguments in one line. */
function argsText(args: Record<string, unknown> | undefined) {
  if (!args) return ''
  return Object.entries(args)
    .map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`)
    .join(', ')
}
