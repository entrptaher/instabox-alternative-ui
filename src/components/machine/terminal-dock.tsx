import '@xterm/xterm/css/xterm.css'
import {
  ChevronDown,
  ChevronUp,
  Maximize2,
  Minimize2,
  PanelBottom,
  PanelRight,
  SquareTerminal,
} from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '#/components/ui/button'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#/components/ui/tooltip'
import { stateLabel } from '#/lib/format'
import { lifecycleOf } from '#/lib/health'
import { cn } from '#/lib/utils'
import type {
  KeyboardEvent,
  PointerEvent,
  ReactNode,
  RefObject,
} from 'react'
import type { Machine } from '#/instabox/client'

type Status =
  | { state: 'connecting' }
  | { state: 'open' }
  | { state: 'closed'; reason: string }

type Size = 'closed' | 'open' | 'full'

/** Where the open dock sits; `auto`: at the right in a wide pane, else at the bottom. */
type Side = 'auto' | 'bottom' | 'right'

/**
 * `height`: the open height in px at the bottom the user dragged to; `null`: a third of the pane.
 * `width`: the open width in px at the right the user dragged to; `null`: 45% of the pane.
 */
interface Dock {
  size: Size
  height: number | null
  side: Side
  width: number | null
}

const STORAGE_KEY = 'instabox-ui:dock'
const MIN = 160
const STEP = 24
// The pane widths in px from which the dock can sit at the right, and from
// which `auto` puts it there.
const RIGHT_POSSIBLE = 1100
const RIGHT_AUTO = 1400
// At the right: the dock is at least 30rem wide and leaves the tabs 40rem.
const MIN_WIDTH_REM = 30
const TABS_MIN_REM = 40

const isSize = (v: unknown): v is Size =>
  v === 'closed' || v === 'open' || v === 'full'
const isSide = (v: unknown): v is Side =>
  v === 'auto' || v === 'bottom' || v === 'right'
const px = (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) ? v : null

function storedDock(): Dock {
  const fallback: Dock = { size: 'open', height: null, side: 'auto', width: null }
  if (typeof window === 'undefined') return fallback
  // On a phone the terminal starts closed: open, it covers most of the tab.
  if (window.matchMedia('(max-width: 767px)').matches) fallback.size = 'closed'
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return fallback
    // Older builds kept the size alone, as a bare word.
    if (isSize(raw)) return { ...fallback, size: raw }
    // Older builds kept no side and no width.
    const v = JSON.parse(raw) as Partial<Dock>
    return {
      size: isSize(v.size) ? v.size : 'open',
      height: px(v.height),
      side: isSide(v.side) ? v.side : 'auto',
      width: px(v.width),
    }
  } catch {
    return fallback
  }
}

/** The open height for a pane: the user's height or a third, kept between MIN and the pane less MIN. */
function clampHeight(height: number | null, pane: number) {
  const max = Math.max(MIN, pane - MIN)
  return Math.min(max, Math.max(MIN, height ?? pane / 3))
}

/** The open width at the right: the user's width or 45% of the pane, kept between 30rem and the pane less 40rem. */
function clampWidth(width: number | null, pane: Pane) {
  const min = MIN_WIDTH_REM * pane.rem
  const max = Math.max(min, pane.width - TABS_MIN_REM * pane.rem)
  return Math.round(Math.min(max, Math.max(min, width ?? pane.width * 0.45)))
}

/** The pane the dock is in; 0 until it is measured. `lg`: the viewport is `lg` or wider. */
interface Pane {
  width: number
  height: number
  rem: number
  lg: boolean
}

/**
 * The terminal of a machine, docked under the tabs or at the right of them.
 * Its root carries `data-dock="full"` when it fills the pane, so the pane can
 * hide its tabs, and `data-side="right"` when it sits at the right, so the
 * pane can put it beside the tabs.
 */
export function TerminalDock({
  machine,
  openOnMount,
}: {
  machine: Machine
  openOnMount?: boolean
}) {
  const [dock, setDock] = useState<Dock>(() => {
    const stored = storedDock()
    return openOnMount ? { ...stored, size: 'open' } : stored
  })
  const { size } = dock
  const setSize = (next: Size) => setDock((d) => ({ ...d, size: next }))
  const setHeight = (height: number | null) =>
    setDock((d) => ({ ...d, height }))
  const setWidth = (width: number | null) => setDock((d) => ({ ...d, width }))
  const setSide = (side: Side) => setDock((d) => ({ ...d, side }))

  const [status, setStatus] = useState<Status>({ state: 'connecting' })
  // A new value opens a new connection.
  const [attempt, setAttempt] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const firstButton = useRef<HTMLButtonElement>(null)
  const [pane, setPane] = useState<Pane>({
    width: 0,
    height: 0,
    rem: 16,
    lg: false,
  })
  const drag = useRef<{ at: number; size: number } | null>(null)

  useEffect(() => {
    if (openOnMount) setSize('open')
  }, [openOnMount])

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(dock))
    } catch {
      // Private mode or a full store: the size is only not remembered.
    }
  }, [dock])

  // Measured before the first paint, so that a wide pane does not show the
  // dock at the bottom first.
  useLayoutEffect(() => {
    const el = root.current?.parentElement
    if (!el) return
    const measure = () =>
      setPane({
        width: el.clientWidth,
        height: el.clientHeight,
        rem:
          parseFloat(getComputedStyle(document.documentElement).fontSize) || 16,
        lg: window.matchMedia('(min-width: 1024px)').matches,
      })
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    measure()
    return () => observer.disconnect()
  }, [])

  const running = machine.state === 'running'
  const live = running && size !== 'closed'
  // The right side needs room for the tabs and the terminal both.
  const rightPossible = pane.lg && pane.width >= RIGHT_POSSIBLE
  const right =
    rightPossible &&
    (dock.side === 'right' ||
      (dock.side === 'auto' && pane.width >= RIGHT_AUTO))
  // Closed, the dock is the bar at the bottom on either side; full, it covers the tabs.
  const atRight = live && size === 'open' && right
  const height = clampHeight(dock.height, pane.height)
  const width = clampWidth(dock.width, pane)

  const onHandleDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = atRight
      ? { at: e.clientX, size: width }
      : { at: e.clientY, size: height }
  }
  const onHandleMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return
    // The dock grows as its edge moves away from it: to the left or up.
    const { at, size: from } = drag.current
    if (atRight) setWidth(clampWidth(from + at - e.clientX, pane))
    else setHeight(clampHeight(from + at - e.clientY, pane.height))
  }
  const onHandleUp = (e: PointerEvent<HTMLDivElement>) => {
    drag.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId)
  }
  const onHandleKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const [grow, shrink] = atRight
      ? ['ArrowLeft', 'ArrowRight']
      : ['ArrowUp', 'ArrowDown']
    if (e.key !== grow && e.key !== shrink) return
    e.preventDefault()
    const step = e.key === grow ? STEP : -STEP
    if (atRight) setWidth(clampWidth(width + step, pane))
    else setHeight(clampHeight(height + step, pane.height))
  }

  const lifecycle = lifecycleOf(machine)
  const idle =
    lifecycle === 'paused'
      ? 'Paused. Resume it to open a terminal.'
      : lifecycle === 'stopped'
        ? 'Stopped. Start it to open a terminal.'
        : stateLabel(machine.state)

  return (
    <div
      ref={root}
      data-dock={running ? size : 'closed'}
      data-side={atRight ? 'right' : 'bottom'}
      className={cn(
        'relative flex flex-none flex-col',
        live && size === 'full' && 'min-h-0 flex-1',
        // The one hairline between the tabs and the terminal.
        atRight && 'border-l border-border',
      )}
      style={
        !live || size !== 'open'
          ? undefined
          : atRight
            ? { width }
            : // Before the pane is measured: a third of it.
              { height: pane.height ? height : '33.333%' }
      }
    >
      {live && size === 'open' && (
        // Over the line between the tabs and the terminal, so that the line stays where it is.
        <div
          role="separator"
          aria-orientation={atRight ? 'vertical' : 'horizontal'}
          aria-label="Resize the terminal"
          aria-valuenow={Math.round(atRight ? width : height)}
          aria-valuemin={atRight ? MIN_WIDTH_REM * pane.rem : MIN}
          aria-valuemax={
            atRight
              ? Math.round(
                  Math.max(
                    MIN_WIDTH_REM * pane.rem,
                    pane.width - TABS_MIN_REM * pane.rem,
                  ),
                )
              : Math.max(MIN, pane.height - MIN)
          }
          tabIndex={0}
          onPointerDown={onHandleDown}
          onPointerMove={onHandleMove}
          onPointerUp={onHandleUp}
          onPointerCancel={onHandleUp}
          onKeyDown={onHandleKey}
          onDoubleClick={() => (atRight ? setWidth(null) : setHeight(null))}
          className={cn(
            'absolute z-10 touch-none hover:bg-line-strong',
            atRight
              ? 'inset-y-0 -left-0.5 w-1 cursor-col-resize'
              : 'inset-x-0 -top-0.5 h-1 cursor-row-resize',
          )}
        />
      )}
      {/* At the right, the bar is on the line of the tab bar: the two read as one band. */}
      <div
        className={cn(
          'flex h-10 flex-none items-center gap-3 border-border bg-card px-4',
          atRight ? 'border-b' : 'border-t',
        )}
      >
        <button
          type="button"
          tabIndex={-1}
          disabled={!running}
          onClick={() => setSize(size === 'closed' ? 'open' : 'closed')}
          className="flex flex-none items-center gap-2 text-xs font-medium text-muted-foreground enabled:hover:text-foreground"
        >
          <SquareTerminal aria-hidden className="size-4" />
          Terminal
        </button>
        <p
          role="status"
          className="min-w-0 flex-1 truncate text-xs text-muted-foreground"
        >
          {!running && idle}
          {live && status.state === 'connecting' && 'Connecting'}
          {live && status.state === 'closed' && (
            <>
              {status.reason}{' '}
              <button
                type="button"
                className="rounded-sm text-brand hover:underline"
                onClick={() => {
                  setStatus({ state: 'connecting' })
                  setAttempt((n) => n + 1)
                }}
              >
                Reconnect
              </button>
            </>
          )}
        </p>
        {running && (
          <div className="flex flex-none items-center gap-1">
            {rightPossible && size === 'open' && (
              <BarButton
                label={right ? 'Dock at the bottom' : 'Dock at the right'}
                onClick={() => setSide(right ? 'bottom' : 'right')}
              >
                {right ? <PanelBottom aria-hidden /> : <PanelRight aria-hidden />}
              </BarButton>
            )}
            <BarButton
              buttonRef={firstButton}
              label={
                size === 'full' ? 'Restore the terminal' : 'Maximize the terminal'
              }
              onClick={() => setSize(size === 'full' ? 'open' : 'full')}
            >
              {size === 'full' ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}
            </BarButton>
            <BarButton
              label={
                size === 'closed' ? 'Open the terminal' : 'Close the terminal'
              }
              onClick={() => setSize(size === 'closed' ? 'open' : 'closed')}
            >
              {size === 'closed' ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
            </BarButton>
          </div>
        )}
      </div>
      {live && (
        <LiveTerminal
          key={machine.id}
          machineId={machine.id}
          attempt={attempt}
          onStatus={setStatus}
          exitTo={firstButton}
        />
      )}
    </div>
  )
}

function BarButton({
  label,
  onClick,
  buttonRef,
  children,
}: {
  label: string
  onClick: () => void
  buttonRef?: RefObject<HTMLButtonElement | null>
  children: ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          ref={buttonRef}
          variant="ghost"
          size="icon-xs"
          aria-label={label}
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

/** `color` at `alpha`; a hex colour becomes rgba, any other is mixed with transparent. */
function withAlpha(color: string, alpha: number) {
  let hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color)?.[1]
  if (!hex) return `color-mix(in srgb, ${color} ${alpha * 100}%, transparent)`
  if (hex.length === 3) hex = [...hex].map((c) => c + c).join('')
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16))
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function LiveTerminal({
  machineId,
  attempt,
  onStatus,
  exitTo,
}: {
  machineId: string
  attempt: number
  onStatus: (status: Status) => void
  /** Where F6 sends the focus out of the terminal. */
  exitTo: RefObject<HTMLButtonElement | null>
}) {
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = box.current
    if (!el) return
    let disposed = false
    let cleanup = () => {}
    onStatus({ state: 'connecting' })

    void (async () => {
      const [{ Terminal }, { FitAddon }] = await Promise.all([
        import('@xterm/xterm'),
        import('@xterm/addon-fit'),
      ])
      // Unmounted while xterm loaded (React strict mode does this once).
      if (disposed) return

      const tokens = getComputedStyle(document.documentElement)
      const token = (name: string) => tokens.getPropertyValue(name).trim()
      const background = token('--background')
      const foreground = token('--foreground')
      const term = new Terminal({
        fontFamily: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
        fontSize: 13,
        cursorBlink: true,
        theme: {
          background,
          foreground,
          cursor: foreground,
          cursorAccent: background,
          selectionBackground: withAlpha(token('--select'), 0.35),
        },
      })
      const fit = new FitAddon()
      term.loadAddon(fit)
      term.open(el)
      // The terminal takes every key; F6 is the way out of it, for keyboard users.
      term.attachCustomKeyEventHandler((e) => {
        if (e.key !== 'F6') return true
        if (e.type === 'keydown') {
          term.blur()
          exitTo.current?.focus()
        }
        return false
      })
      term.textarea?.setAttribute('aria-description', 'F6 leaves the terminal')
      fit.fit()

      const scheme = location.protocol === 'https:' ? 'wss' : 'ws'
      const socket = new WebSocket(
        `${scheme}://${location.host}/api/instabox-ws/v1/machines/${machineId}/terminal?cols=${term.cols}&rows=${term.rows}&session=main`,
      )
      socket.binaryType = 'arraybuffer'
      let reason: string | null = null

      const send = (data: string | Uint8Array<ArrayBuffer>) => {
        if (socket.readyState === WebSocket.OPEN) socket.send(data)
      }
      const sendSize = () =>
        send(JSON.stringify({ type: 'resize', cols: term.cols, rows: term.rows }))

      socket.onopen = () => {
        onStatus({ state: 'open' })
        sendSize()
        // Take the focus only from the dock itself: a machine opened from the
        // list keeps the focus in the list.
        if (el.closest('[data-dock]')?.contains(document.activeElement))
          term.focus()
      }
      socket.onmessage = (e: MessageEvent<ArrayBuffer | string>) => {
        if (typeof e.data !== 'string') {
          term.write(new Uint8Array(e.data))
          return
        }
        let msg: { type?: string; message?: unknown }
        try {
          msg = JSON.parse(e.data)
        } catch {
          return
        }
        if (msg.type === 'session') term.reset()
        else if (msg.type === 'exit') reason = 'The shell exited.'
        else if (msg.type === 'taken')
          reason = 'This session was opened in another window.'
        else if (msg.type === 'error')
          reason = typeof msg.message === 'string' && msg.message ? msg.message : null
      }
      socket.onclose = () => {
        onStatus({ state: 'closed', reason: reason ?? 'Disconnected.' })
      }

      const encoder = new TextEncoder()
      const subscriptions = [
        term.onData((data) => send(encoder.encode(data))),
        term.onBinary((data) =>
          send(Uint8Array.from(data, (c) => c.charCodeAt(0) & 255)),
        ),
        term.onResize(sendSize),
      ]

      let timer: ReturnType<typeof setTimeout> | undefined
      const observer = new ResizeObserver(() => {
        clearTimeout(timer)
        timer = setTimeout(() => fit.fit(), 100)
      })
      observer.observe(el)

      cleanup = () => {
        clearTimeout(timer)
        observer.disconnect()
        for (const s of subscriptions) s.dispose()
        socket.onclose = null
        socket.close()
        term.dispose()
      }
    })()

    return () => {
      disposed = true
      cleanup()
    }
    // `onStatus` is a state setter and `exitTo` a ref, both stable for the life of the dock.
  }, [machineId, attempt])

  return (
    // `overflow-hidden`: xterm starts at 24 rows, taller than the dock. Without
    // the clip its first size pushes the page, and the fit then measures that.
    <div className="min-h-0 flex-1 overflow-hidden bg-background px-4 py-2">
      <div ref={box} className="size-full overflow-hidden" />
    </div>
  )
}
