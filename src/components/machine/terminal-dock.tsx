import '@xterm/xterm/css/xterm.css'
import '@fontsource-variable/jetbrains-mono'
import { Link } from '@tanstack/react-router'
import {
  ChevronDown,
  ChevronUp,
  Maximize2,
  Minimize2,
  Palette,
  PanelBottom,
  PanelLeft,
  PanelRight,
  SquareTerminal,
} from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#/components/ui/tooltip'
import { errorMessage } from '#/instabox/client'
import { useMachinesAction } from '#/instabox/queries'
import { stateLabel } from '#/lib/format'
import { lifecycleOf } from '#/lib/health'
import { setPrefs, usePref } from '#/lib/prefs'
import {
  TERMINAL_FONTS,
  TERMINAL_THEMES,
  THEME_KEYS,
  terminalTheme,
} from '#/lib/terminal-themes'
import { cn } from '#/lib/utils'
import type {
  KeyboardEvent,
  PointerEvent,
  ReactNode,
  RefObject,
} from 'react'
import type { FitAddon } from '@xterm/addon-fit'
import type { Terminal } from '@xterm/xterm'
import type { Machine } from '#/instabox/client'
import type { Prefs } from '#/lib/prefs'
import type { TerminalTheme } from '#/lib/terminal-themes'

type Status =
  | { state: 'connecting' }
  | { state: 'open' }
  | { state: 'closed'; reason: string }

type Size = 'closed' | 'open' | 'full'

/** Where the open dock sits (`prefs.dock.side`); `auto`: at the right in a wide pane, else at the bottom. */
type Side = Prefs['dock']['side']

/**
 * `height`: the open height in px at the bottom the user dragged to; `null`: a third of the pane.
 * `width`: the open width in px at a side the user dragged to; `null`: 45% of the pane.
 * The side itself is a preference (`prefs.dock.side`), so that the server knows it.
 */
interface Dock {
  size: Size
  height: number | null
  width: number | null
}

const STORAGE_KEY = 'instabox-ui:dock'
const MIN = 160
const STEP = 24
// The pane widths in px from which the dock can sit at a side, and from
// which `auto` puts it at the right.
const SIDE_POSSIBLE = 1100
const RIGHT_AUTO = 1400
// At a side: the dock is at least 30rem wide and leaves the tabs 40rem.
const MIN_WIDTH_REM = 30
const TABS_MIN_REM = 40

const SIDES: Array<{ value: Side; label: string }> = [
  { value: 'auto', label: 'Automatic' },
  { value: 'left', label: 'Left' },
  { value: 'bottom', label: 'Bottom' },
  { value: 'right', label: 'Right' },
]

const isSize = (v: unknown): v is Size =>
  v === 'closed' || v === 'open' || v === 'full'
const px = (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) ? v : null

function storedDock(): Dock {
  const fallback: Dock = { size: 'open', height: null, width: null }
  if (typeof window === 'undefined') return fallback
  // On a phone the terminal starts closed: open, it covers most of the tab.
  if (window.matchMedia('(max-width: 767px)').matches) fallback.size = 'closed'
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return fallback
    // Older builds kept the size alone, as a bare word.
    if (isSize(raw)) return { ...fallback, size: raw }
    const v = JSON.parse(raw) as Partial<Dock>
    return {
      size: isSize(v.size) ? v.size : 'open',
      height: px(v.height),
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

/** The open width at a side: the user's width or 45% of the pane, kept between 30rem and the pane less 40rem. */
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

/** What the terminal looks like: `prefs.terminal`, with a theme the user previews in its place. */
interface Look {
  theme: TerminalTheme['theme']
  fontFamily: string
  fontSize: number
  cursor: Prefs['terminal']['cursor']
  blink: boolean
  scrollback: number
}

function useLook(preview: string | null): Look {
  const t = usePref('terminal')
  const key = preview ?? t.theme
  return useMemo(
    () => ({
      theme: terminalTheme(key).theme,
      fontFamily: TERMINAL_FONTS[t.font].family,
      fontSize: t.size,
      cursor: t.cursor,
      blink: t.blink,
      scrollback: t.scrollback,
    }),
    [key, t.font, t.size, t.cursor, t.blink, t.scrollback],
  )
}

/**
 * The terminal of a machine, docked under the tabs, or at the right or the
 * left of them. Its root carries `data-dock="full"` when it fills the pane, so
 * the pane can hide its tabs, and `data-side="right"` or `"left"` when it sits
 * beside the tabs, so the pane can put it there.
 *
 * One terminal and one connection live as long as the machine's page is open
 * and the machine runs. Closing, opening, maximising or moving the dock, and a
 * change of the terminal's look, only show, hide or restyle that terminal: a
 * new connection would replay the shell's output, which counts as activity on
 * the machine and restarts its idle time.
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
  const side = usePref('dock').side
  const setSide = (next: Side) =>
    setPrefs((prefs) => ({ ...prefs, dock: { ...prefs.dock, side: next } }))

  const [status, setStatus] = useState<Status>({ state: 'connecting' })
  // While names are masked the machine's own screen would show real ones: an
  // invented session takes its place, and no connection is opened. The
  // machine's session itself goes on; it shows again when the mask is off.
  const mask = usePref('mask')
  const connect = usePref('terminal').connect
  // The theme under the pointer in the dock's theme list, shown in the live terminal.
  const [preview, setPreview] = useState<string | null>(null)
  const look = useLook(preview)
  // A new value opens a new connection in the same terminal.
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
  const shown = running && size !== 'closed'
  // `click`: the terminal connects when the user asks; `open`: as soon as it shows.
  const [asked, setAsked] = useState(Boolean(openOnMount))
  const armed = connect === 'open' || asked
  // The terminal is made the first time it shows, at its real size, and
  // then lives on, hidden while the dock is closed, until the machine stops
  // running or the page closes.
  const [made, setMade] = useState(false)
  if (shown && armed && !made) setMade(true)
  const mounted = running && made

  // A side needs room for the tabs and the terminal both.
  const sidePossible = pane.lg && pane.width >= SIDE_POSSIBLE
  const beside =
    sidePossible &&
    (side === 'right' ||
      side === 'left' ||
      (side === 'auto' && pane.width >= RIGHT_AUTO))
  const at: 'left' | 'right' = side === 'left' ? 'left' : 'right'
  // Closed, the dock is the bar at the bottom on every side; full, it covers the tabs.
  const atSide = shown && size === 'open' && beside
  const height = clampHeight(dock.height, pane.height)
  const width = clampWidth(dock.width, pane)

  const onHandleDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = atSide
      ? { at: e.clientX, size: width }
      : { at: e.clientY, size: height }
  }
  const onHandleMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return
    // The dock grows as its edge moves away from it.
    const { at: from, size: start } = drag.current
    if (!atSide) setHeight(clampHeight(start + from - e.clientY, pane.height))
    else if (at === 'right') setWidth(clampWidth(start + from - e.clientX, pane))
    else setWidth(clampWidth(start + e.clientX - from, pane))
  }
  const onHandleUp = (e: PointerEvent<HTMLDivElement>) => {
    drag.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId)
  }
  const onHandleKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const [grow, shrink] = !atSide
      ? ['ArrowUp', 'ArrowDown']
      : at === 'right'
        ? ['ArrowLeft', 'ArrowRight']
        : ['ArrowRight', 'ArrowLeft']
    if (e.key !== grow && e.key !== shrink) return
    e.preventDefault()
    const step = e.key === grow ? STEP : -STEP
    if (atSide) setWidth(clampWidth(width + step, pane))
    else setHeight(clampHeight(height + step, pane.height))
  }

  const ground = look.theme.background
  const sideIcon =
    !beside ? <PanelBottom aria-hidden /> : at === 'left' ? <PanelLeft aria-hidden /> : <PanelRight aria-hidden />

  return (
    <div
      ref={root}
      data-dock={running ? size : 'closed'}
      data-side={atSide ? at : 'bottom'}
      className={cn(
        'relative flex flex-none flex-col',
        shown && size === 'full' && 'min-h-0 flex-1',
        // The one hairline between the tabs and the terminal.
        atSide && at === 'right' && 'border-l border-border',
        atSide && at === 'left' && 'order-first border-r border-border',
      )}
      style={
        !shown || size !== 'open'
          ? undefined
          : atSide
            ? { width }
            : // Before the pane is measured: a third of it.
              { height: pane.height ? height : '33.333%' }
      }
    >
      {shown && size === 'open' && (
        // Over the line between the tabs and the terminal, so that the line stays where it is.
        <div
          role="separator"
          aria-orientation={atSide ? 'vertical' : 'horizontal'}
          aria-label="Resize the terminal"
          aria-valuenow={Math.round(atSide ? width : height)}
          aria-valuemin={atSide ? MIN_WIDTH_REM * pane.rem : MIN}
          aria-valuemax={
            atSide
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
          onDoubleClick={() => (atSide ? setWidth(null) : setHeight(null))}
          className={cn(
            'absolute z-10 touch-none hover:bg-line-strong',
            !atSide
              ? 'inset-x-0 -top-0.5 h-1 cursor-row-resize'
              : at === 'right'
                ? 'inset-y-0 -left-0.5 w-1 cursor-col-resize'
                : 'inset-y-0 -right-0.5 w-1 cursor-col-resize',
          )}
        />
      )}
      {/* At a side, the bar is on the line of the tab bar: the two read as one band. */}
      <div
        className={cn(
          'flex h-10 flex-none items-center gap-3 border-border bg-card px-4',
          atSide ? 'border-b' : 'border-t',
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
          {!running && <IdleText machine={machine} mask={mask} onResume={() => {
            setAsked(true)
            setSize('open')
          }} />}
          {mounted && status.state === 'connecting' && 'Connecting'}
          {mounted && status.state === 'closed' && (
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
            {size !== 'closed' && (
              <ThemeMenu
                onPreview={setPreview}
                onChoose={(theme) =>
                  setPrefs((prefs) => ({
                    ...prefs,
                    terminal: { ...prefs.terminal, theme },
                  }))
                }
              />
            )}
            {sidePossible && size === 'open' && (
              <DropdownMenu>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label="Move the terminal"
                        className="text-muted-foreground hover:text-foreground"
                      >
                        {sideIcon}
                      </Button>
                    </DropdownMenuTrigger>
                  </TooltipTrigger>
                  <TooltipContent>Move the terminal</TooltipContent>
                </Tooltip>
                <DropdownMenuContent align="end" className="w-52">
                  <DropdownMenuLabel>Dock the terminal</DropdownMenuLabel>
                  <DropdownMenuRadioGroup
                    value={side}
                    onValueChange={(v) => setSide(v as Side)}
                  >
                    {SIDES.map((s) => (
                      <DropdownMenuRadioItem key={s.value} value={s.value}>
                        {s.label}
                        {s.value === 'auto' && (
                          <span className="ml-auto text-xs text-subtle-foreground">
                            Right when wide
                          </span>
                        )}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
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
      {shown && !made && (
        // `click`: the terminal waits for the user. The well already has the theme's ground.
        <div
          className="flex min-h-0 flex-1 items-center justify-center"
          style={{ background: ground }}
        >
          <Button
            variant="outline"
            onClick={() => setAsked(true)}
            style={{ color: look.theme.foreground, borderColor: `color-mix(in srgb, ${look.theme.foreground} 25%, transparent)` }}
            className="bg-transparent hover:bg-transparent"
          >
            <SquareTerminal aria-hidden />
            Connect to the terminal
          </Button>
        </div>
      )}
      {mounted && (
        <div
          // Hidden, not removed, while the dock is closed: the terminal and its connection live on.
          className={cn('min-h-0 flex-1 overflow-hidden px-4 py-2', !shown && 'hidden')}
          style={{ background: ground }}
        >
          {mask ? (
            <MaskedTerminal key={machine.id} machine={machine} look={look} onStatus={setStatus} />
          ) : (
            <LiveTerminal
              key={machine.id}
              machineId={machine.id}
              attempt={attempt}
              look={look}
              onStatus={setStatus}
              exitTo={firstButton}
            />
          )}
        </div>
      )}
    </div>
  )
}

/** Why there is no terminal, and the way out: "Paused. Resume and connect". */
function IdleText({
  machine,
  mask,
  onResume,
}: {
  machine: Machine
  mask: boolean
  onResume: () => void
}) {
  const action = useMachinesAction()
  const lifecycle = lifecycleOf(machine)
  const verb =
    lifecycle === 'paused' ? 'resume' : lifecycle === 'stopped' ? 'start' : null
  if (!verb) return <>{stateLabel(machine.state)}</>
  const word = lifecycle === 'paused' ? 'Paused.' : 'Stopped.'
  // While names are masked nothing can be changed (the server refuses it).
  if (mask) return <>{word} Show real names to {verb} it.</>
  const failed =
    action.data?.failed[0]?.error ?? (action.isError ? action.error : null)
  return (
    <>
      {failed ? `Could not ${verb} it: ${errorMessage(failed)}` : word}{' '}
      <button
        type="button"
        disabled={action.isPending}
        className="rounded-sm text-brand hover:underline disabled:text-muted-foreground disabled:no-underline"
        onClick={() => {
          onResume()
          action.mutate({ machines: [machine], action: verb })
        }}
      >
        {action.isPending
          ? verb === 'resume'
            ? 'Resuming'
            : 'Starting'
          : failed
            ? 'Try again'
            : verb === 'resume'
              ? 'Resume and connect'
              : 'Start and connect'}
      </button>
    </>
  )
}

/**
 * The list of themes, in the dock's bar. Moving through the list shows each
 * theme in the live terminal at once; a choice is stored; closing the list
 * without one keeps the theme there was.
 */
function ThemeMenu({
  onPreview,
  onChoose,
}: {
  onPreview: (key: string | null) => void
  onChoose: (key: string) => void
}) {
  const current = usePref('terminal').theme
  const value = TERMINAL_THEMES[current] ? current : 'instabox'
  const item = (key: string) => {
    const t = TERMINAL_THEMES[key]
    return (
      <DropdownMenuRadioItem
        key={key}
        value={key}
        onFocus={() => onPreview(key)}
        className="gap-3"
      >
        <span className="flex-1 truncate">{t.label}</span>
        <Swatch theme={t.theme} />
      </DropdownMenuRadioItem>
    )
  }
  return (
    <DropdownMenu onOpenChange={(open) => !open && onPreview(null)}>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Terminal theme"
              className="text-muted-foreground hover:text-foreground"
            >
              <Palette aria-hidden />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>Terminal theme</TooltipContent>
      </Tooltip>
      <DropdownMenuContent
        align="end"
        className="max-h-(--radix-dropdown-menu-content-available-height) w-64 overflow-y-auto"
      >
        <DropdownMenuRadioGroup value={value} onValueChange={onChoose}>
          <DropdownMenuLabel>Dark</DropdownMenuLabel>
          {THEME_KEYS.filter((k) => TERMINAL_THEMES[k].dark).map(item)}
          <DropdownMenuSeparator />
          <DropdownMenuLabel>Light</DropdownMenuLabel>
          {THEME_KEYS.filter((k) => !TERMINAL_THEMES[k].dark).map(item)}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild onFocus={() => onPreview(null)}>
          <Link to="/preferences" hash="terminal">
            Font, size and cursor…
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** A theme in a glance: its ground with its red, green, yellow and blue. */
export function Swatch({ theme }: { theme: TerminalTheme['theme'] }) {
  return (
    <span
      aria-hidden
      className="flex h-4 flex-none items-center gap-0.5 rounded-sm px-1 shadow-[0_0_0_1px_var(--hairline)]"
      style={{ background: theme.background }}
    >
      {[theme.red, theme.green, theme.yellow, theme.blue].map((c, i) => (
        <span key={i} className="size-1.5 rounded-full" style={{ background: c }} />
      ))}
    </span>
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

/** The first family of a font stack, for `document.fonts.load`. */
const firstFamily = (stack: string) => stack.split(',')[0].trim()

/** Waits for the font, so that the terminal measures its cells in it. */
async function loadFont(look: Look) {
  try {
    await document.fonts.load(`${look.fontSize}px ${firstFamily(look.fontFamily)}`)
  } catch {
    // An unknown font: the stack's next one measures.
  }
}

interface Xterm {
  term: Terminal
  /** Fits the terminal to its box when the box has a size; false while it is hidden. */
  fit: () => boolean
  /** Called after each fit to a visible box. */
  fitted: Set<() => void>
}

/**
 * An xterm in `box`, in `look`, fitted to the box whenever the box has a size
 * (a hidden box has none: the terminal keeps its size and sends nothing). A
 * change of `look` restyles the same terminal and fits it again.
 */
function useXterm(
  box: RefObject<HTMLDivElement | null>,
  look: Look,
  input: boolean,
): Xterm | null {
  const [xterm, setXterm] = useState<Xterm | null>(null)
  const first = useRef(look)

  useEffect(() => {
    const el = box.current
    if (!el) return
    let disposed = false
    let cleanup = () => {}
    void (async () => {
      const initial = first.current
      const [{ Terminal }, { FitAddon }, { WebLinksAddon }] = await Promise.all([
        import('@xterm/xterm'),
        import('@xterm/addon-fit'),
        import('@xterm/addon-web-links'),
        loadFont(initial),
      ])
      // Unmounted while xterm loaded (React strict mode does this once).
      if (disposed) return
      const term = new Terminal({
        fontFamily: initial.fontFamily,
        fontSize: initial.fontSize,
        cursorStyle: initial.cursor,
        cursorBlink: input && initial.blink,
        scrollback: initial.scrollback,
        disableStdin: !input,
        theme: initial.theme,
        // Some published palettes draw dim text in the ground's own colour
        // (Solarized's bright black). The terminal lifts such text until it
        // can be read; colours that already can are not changed.
        minimumContrastRatio: 4.5,
      })
      const fitAddon: FitAddon = new FitAddon()
      term.loadAddon(fitAddon)
      // A link in the output opens in a new tab.
      term.loadAddon(new WebLinksAddon())
      term.open(el)
      // The faster renderer where the browser has WebGL; the default one otherwise.
      try {
        const { WebglAddon } = await import('@xterm/addon-webgl')
        if (disposed) return term.dispose()
        const webgl = new WebglAddon()
        webgl.onContextLoss(() => webgl.dispose())
        term.loadAddon(webgl)
      } catch {
        // No WebGL: the DOM renderer stays.
      }
      const fitted = new Set<() => void>()
      const fit = () => {
        if (!el.isConnected || el.clientWidth === 0 || el.clientHeight === 0)
          return false
        fitAddon.fit()
        fitted.forEach((f) => f())
        return true
      }
      let timer: ReturnType<typeof setTimeout> | undefined
      const observer = new ResizeObserver(() => {
        clearTimeout(timer)
        timer = setTimeout(fit, 100)
      })
      observer.observe(el)
      fit()
      cleanup = () => {
        clearTimeout(timer)
        observer.disconnect()
        term.dispose()
      }
      setXterm({ term, fit, fitted })
    })()
    return () => {
      disposed = true
      cleanup()
    }
    // One terminal for the life of the component; `look` is applied below.
  }, [])

  useEffect(() => {
    if (!xterm) return
    const { term } = xterm
    term.options.theme = look.theme
    term.options.cursorStyle = look.cursor
    term.options.cursorBlink = input && look.blink
    term.options.scrollback = look.scrollback
    if (term.options.fontFamily === look.fontFamily && term.options.fontSize === look.fontSize)
      return
    let cancelled = false
    void loadFont(look).then(() => {
      if (cancelled) return
      term.options.fontFamily = look.fontFamily
      term.options.fontSize = look.fontSize
      xterm.fit()
    })
    return () => {
      cancelled = true
    }
  }, [xterm, look, input])

  return xterm
}

/** A short invented session for the invented machine name: what a masked screenshot shows. */
function inventedSession(machine: Machine): string {
  const user = machine.guestUser || 'dev'
  const prompt = (dir: string) =>
    `\x1b[1;32m${user}@${machine.name}\x1b[0m:\x1b[1;34m${dir}\x1b[0m$ `
  const at = new Date(Date.now() - 42 * 60_000)
  const pad = (n: number) => String(n).padStart(2, '0')
  const when = `${at.toLocaleDateString('en-US', { weekday: 'short' })} ${at.toLocaleDateString('en-US', { month: 'short' })} ${at.getDate()} ${pad(at.getHours())}:${pad(at.getMinutes())}:${pad(at.getSeconds())} ${at.getFullYear()}`
  return [
    `Last login: ${when} from 10.0.2.2`,
    `${prompt('~')}cd ~/app`,
    `${prompt('~/app')}git status -sb`,
    '\x1b[32m## main...origin/main\x1b[0m',
    ' \x1b[31mM\x1b[0m src/routes/index.tsx',
    ' \x1b[31mM\x1b[0m src/lib/format.ts',
    `${prompt('~/app')}pnpm test --run`,
    '',
    ' \x1b[32m✓\x1b[0m src/lib/format.test.ts \x1b[2m(14 tests)\x1b[0m 41ms',
    ' \x1b[32m✓\x1b[0m src/routes/index.test.tsx \x1b[2m(6 tests)\x1b[0m 128ms',
    '',
    ' \x1b[2mTest Files\x1b[0m  \x1b[1;32m2 passed\x1b[0m (2)',
    '      \x1b[2mTests\x1b[0m  \x1b[1;32m20 passed\x1b[0m (20)',
    prompt('~/app'),
  ].join('\r\n')
}

/** The terminal while names are masked: an invented session in the user's theme, no connection, no input. */
function MaskedTerminal({
  machine,
  look,
  onStatus,
}: {
  machine: Machine
  look: Look
  onStatus: (status: Status) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const xterm = useXterm(box, look, false)
  useEffect(() => {
    onStatus({ state: 'open' })
    if (!xterm) return
    xterm.term.reset()
    xterm.term.write(inventedSession(machine))
    // `onStatus` is a state setter; the session is written once per machine.
  }, [xterm, machine.name, machine.guestUser])
  return <div ref={box} className="size-full overflow-hidden" />
}

function LiveTerminal({
  machineId,
  attempt,
  look,
  onStatus,
  exitTo,
}: {
  machineId: string
  attempt: number
  look: Look
  onStatus: (status: Status) => void
  /** Where F6 sends the focus out of the terminal. */
  exitTo: RefObject<HTMLButtonElement | null>
}) {
  const box = useRef<HTMLDivElement>(null)
  const xterm = useXterm(box, look, true)

  // The keys, once per terminal.
  useEffect(() => {
    if (!xterm) return
    const { term } = xterm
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
  }, [xterm])

  // The connection: one for each attempt, in the same terminal. It opens at
  // the terminal's real size (the size goes in its address), and a resize is
  // sent only when the visible size changes. Nothing is sent on a timer.
  useEffect(() => {
    if (!xterm) return
    const { term } = xterm
    const el = box.current
    let socket: WebSocket | null = null
    let reason: string | null = null
    // The size the machine knows.
    let known = { cols: 0, rows: 0 }
    onStatus({ state: 'connecting' })

    const send = (data: string | Uint8Array<ArrayBuffer>) => {
      if (socket?.readyState !== WebSocket.OPEN) return false
      socket.send(data)
      return true
    }
    const sendSize = () => {
      if (term.cols === known.cols && term.rows === known.rows) return
      const size = { cols: term.cols, rows: term.rows }
      if (send(JSON.stringify({ type: 'resize', ...size }))) known = size
    }

    const open = () => {
      const scheme = location.protocol === 'https:' ? 'wss' : 'ws'
      known = { cols: term.cols, rows: term.rows }
      socket = new WebSocket(
        `${scheme}://${location.host}/api/instabox-ws/v1/machines/${machineId}/terminal?cols=${term.cols}&rows=${term.rows}&session=main`,
      )
      socket.binaryType = 'arraybuffer'
      socket.onopen = () => {
        onStatus({ state: 'open' })
        // Only when the size changed while the connection opened.
        sendSize()
        // Take the focus only from the dock itself: a machine opened from the
        // list keeps the focus in the list.
        if (el?.closest('[data-dock]')?.contains(document.activeElement))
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
    }

    // The connection waits for the first visible size: a hidden terminal has none.
    const onFit = () => {
      if (!socket) open()
    }
    xterm.fitted.add(onFit)
    if (xterm.fit()) onFit()

    const encoder = new TextEncoder()
    const subscriptions = [
      term.onData((data) => send(encoder.encode(data))),
      term.onBinary((data) =>
        send(Uint8Array.from(data, (c) => c.charCodeAt(0) & 255)),
      ),
      term.onResize(sendSize),
    ]

    return () => {
      xterm.fitted.delete(onFit)
      for (const s of subscriptions) s.dispose()
      if (socket) {
        socket.onclose = null
        socket.close()
      }
    }
    // `onStatus` is a state setter and `exitTo` a ref, both stable for the life of the dock.
  }, [xterm, machineId, attempt])

  // `overflow-hidden`: xterm starts at 24 rows, taller than the dock. Without
  // the clip its first size pushes the page, and the fit then measures that.
  return <div ref={box} className="size-full overflow-hidden" />
}
