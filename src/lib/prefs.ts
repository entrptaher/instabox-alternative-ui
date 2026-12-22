// The user's preferences for this dashboard. They live in one cookie, so that
// the server renders the page the way the browser will show it: the same
// theme, density, sidebar and workspace, with no flash and no shift.
import { createIsomorphicFn } from '@tanstack/react-start'
import { createContext, useContext, useSyncExternalStore } from 'react'
import { followFilter, followMask, openAgain } from './mask-stored'

export type Prefs = {
  /** `system` follows the operating system; the CSS resolves it. */
  theme: 'dark' | 'light' | 'system'
  /** `comfortable`: larger text and rows. `compact`: more on a screen. */
  density: 'comfortable' | 'compact'
  /** `fit`: a page is as wide as its content needs. `full`: it uses the window. */
  width: 'fit' | 'full'
  /** The navigation: with words, or the rail of icons. */
  sidebar: 'open' | 'rail'
  /** "3d ago", or the date and the time. */
  time: 'relative' | 'absolute'
  /** The workspace (org) the dashboard shows; null: the personal one. */
  workspace: string | null
  machines: {
    /** The keys of the table columns the user has hidden. */
    hidden: Array<string>
    /**
     * Seconds between two reads of the list by this app's server, while no
     * machine changes state (then every 2.5 s) and a tab is visible; 0: only
     * when a page opens or the user acts.
     */
    refresh: 5 | 15 | 30 | 60 | 0
  }
  machine: {
    /** What a machine opens on: its overview, or the view the user had last. */
    open: 'overview' | 'last'
    /** The keys of the overview's cards the user has hidden. */
    hidden: Array<string>
  }
  dock: {
    /** `auto`: at the right when the window has the width, else at the bottom. */
    side: 'auto' | 'bottom' | 'right' | 'left'
  }
  terminal: {
    /** A key of `TERMINAL_THEMES`. */
    theme: string
    font: 'system' | 'jetbrains-mono'
    size: 12 | 13 | 14 | 15 | 16
    cursor: 'block' | 'bar' | 'underline'
    blink: boolean
    scrollback: 1000 | 5000 | 20000
    /** `open`: connect when a running machine opens. `click`: wait for the user. */
    connect: 'open' | 'click'
    /**
     * Seconds the connection to the machine stays open while the terminal is
     * not visible (the dock closed, another page, the tab hidden, a refresh);
     * 0: it closes at once. The shell on the machine keeps running in every case.
     */
    keep: 0 | 30 | 120 | 600 | 1800
  }
  desktop: {
    /** False: the desktop is shown view-only until the user takes control. */
    control: boolean
  }
  /**
   * Names, IDs and emails show as invented ones that look real, for a
   * screenshot to share. The server masks every answer (src/server/mask.ts)
   * and refuses every change while it is on.
   */
  mask: boolean
  /** The set of invented names; "Shuffle names" picks another. */
  maskSeed: number
  /** The tile layout of a page that has none of its own (see `#/lib/layouts`). */
  layout: 'bento' | 'columns' | 'tabbed'
}

export const DEFAULT_PREFS: Prefs = {
  theme: 'dark',
  density: 'comfortable',
  width: 'fit',
  sidebar: 'open',
  time: 'relative',
  workspace: null,
  machines: { hidden: [], refresh: 30 },
  machine: { open: 'overview', hidden: [] },
  dock: { side: 'auto' },
  terminal: {
    theme: 'instabox',
    font: 'system',
    size: 13,
    cursor: 'block',
    blink: true,
    scrollback: 5000,
    connect: 'open',
    keep: 120,
  },
  desktop: { control: false },
  mask: false,
  maskSeed: 0,
  layout: 'bento',
}

export const PREFS_COOKIE = 'instabox-ui'

type Json = Record<string, unknown>

const one = <T,>(value: unknown, allowed: ReadonlyArray<T>, fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback

const keys = (value: unknown): Array<string> =>
  Array.isArray(value)
    ? value.filter((v): v is string => typeof v === 'string').slice(0, 40)
    : []

const part = (value: unknown): Json =>
  value && typeof value === 'object' ? (value as Json) : {}

/** Written into the cookie, so that a later reader can tell which defaults it was made with. */
const STORED_VERSION = 2

/** Any stored value becomes valid preferences: an unknown or damaged value is the default. */
export function toPrefs(stored: unknown): Prefs {
  const s = part(stored)
  const d = DEFAULT_PREFS
  const machines = part(s.machines)
  const machine = part(s.machine)
  const dock = part(s.dock)
  const terminal = part(s.terminal)
  const desktop = part(s.desktop)
  return {
    theme: one(s.theme, ['dark', 'light', 'system'], d.theme),
    density: one(s.density, ['comfortable', 'compact'], d.density),
    width: one(s.width, ['fit', 'full'], d.width),
    sidebar: one(s.sidebar, ['open', 'rail'], d.sidebar),
    time: one(s.time, ['relative', 'absolute'], d.time),
    workspace:
      typeof s.workspace === 'string' && /^[\w-]{1,80}$/.test(s.workspace)
        ? s.workspace
        : null,
    machines: {
      hidden: keys(machines.hidden),
      // A cookie from before the live stream holds the old default of 5 s, which
      // nobody chose: it becomes the new default. A cookie written since then
      // carries `v`, and its 5 s is the user's own choice.
      refresh:
        s.v !== STORED_VERSION && machines.refresh === 5
          ? d.machines.refresh
          : one(machines.refresh, [5, 15, 30, 60, 0], d.machines.refresh),
    },
    machine: {
      open: one(machine.open, ['overview', 'last'], d.machine.open),
      hidden: keys(machine.hidden),
    },
    dock: { side: one(dock.side, ['auto', 'bottom', 'right', 'left'], d.dock.side) },
    terminal: {
      theme:
        typeof terminal.theme === 'string' && /^[\w-]{1,40}$/.test(terminal.theme)
          ? terminal.theme
          : d.terminal.theme,
      font: one(terminal.font, ['system', 'jetbrains-mono'], d.terminal.font),
      size: one(terminal.size, [12, 13, 14, 15, 16], d.terminal.size),
      cursor: one(terminal.cursor, ['block', 'bar', 'underline'], d.terminal.cursor),
      blink: typeof terminal.blink === 'boolean' ? terminal.blink : d.terminal.blink,
      scrollback: one(terminal.scrollback, [1000, 5000, 20000], d.terminal.scrollback),
      connect: one(terminal.connect, ['open', 'click'], d.terminal.connect),
      keep: one(terminal.keep, [0, 30, 120, 600, 1800], d.terminal.keep),
    },
    desktop: {
      control: typeof desktop.control === 'boolean' ? desktop.control : d.desktop.control,
    },
    mask: s.mask === true,
    maskSeed:
      typeof s.maskSeed === 'number' &&
      Number.isSafeInteger(s.maskSeed) &&
      s.maskSeed >= 0 &&
      s.maskSeed < 2 ** 31
        ? s.maskSeed
        : d.maskSeed,
    layout: one(s.layout, ['bento', 'columns', 'tabbed'], d.layout),
  }
}

/** The preferences in a `Cookie` header (or `document.cookie`); the defaults when it has none. */
export function parsePrefs(cookies: string | null | undefined): Prefs {
  const found = (cookies ?? '')
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(PREFS_COOKIE + '='))
  if (!found) return DEFAULT_PREFS
  try {
    return toPrefs(
      JSON.parse(decodeURIComponent(found.slice(PREFS_COOKIE.length + 1))),
    )
  } catch {
    return DEFAULT_PREFS
  }
}

/** The whole `document.cookie` assignment that stores the preferences for a year. */
export function prefsCookie(prefs: Prefs): string {
  const value = encodeURIComponent(JSON.stringify({ ...prefs, v: STORED_VERSION }))
  return `${PREFS_COOKIE}=${value}; Path=/; Max-Age=31536000; SameSite=Lax`
}

/** The attributes on `<html>` that the CSS reads. The server and the browser set the same ones. */
export function htmlAttrs(prefs: Prefs) {
  return {
    'data-theme': prefs.theme,
    'data-density': prefs.density,
    'data-width': prefs.width,
  } as const
}

// The browser's copy. The server never touches it: it renders from the request's cookie.
let current: Prefs | undefined
const listeners = new Set<() => void>()
const channel =
  typeof BroadcastChannel === 'undefined'
    ? undefined
    : new BroadcastChannel(PREFS_COOKIE)

function read(): Prefs {
  if (typeof document === 'undefined') return DEFAULT_PREFS
  return (current ??= parsePrefs(document.cookie))
}

function apply(prefs: Prefs) {
  current = prefs
  for (const [name, value] of Object.entries(htmlAttrs(prefs)))
    document.documentElement.setAttribute(name, value)
  listeners.forEach((l) => l())
}

// Another tab changed them: show the same in this one. A switch of the mask
// changes the names on the page and in its address: the page loads again.
if (channel)
  channel.onmessage = (e) => {
    const before = read()
    const next = toPrefs(e.data)
    if (before.mask === next.mask && before.maskSeed === next.maskSeed) return apply(next)
    shownNames()
    current = next
    void Promise.all([
      switchedAddress(before, next),
      followFilter(maskText(next)),
      followMask(maskText(next)),
    ]).then(
      ([{ href }, filter]) => openAgain(href, filter),
      () => location.reload(),
    )
  }

/** Calls `listener` after every change of the preferences in this tab. */
export function subscribePrefs(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getPrefs(): Prefs {
  return read()
}

/** Changes preferences. The change shows at once, in every open tab, and is stored. */
export function setPrefs(change: (prefs: Prefs) => Prefs) {
  if (typeof document === 'undefined') return
  const next = toPrefs(change(read()))
  document.cookie = prefsCookie(next)
  apply(next)
  channel?.postMessage(next)
}

const maskText = (prefs: Prefs) => (prefs.mask ? `on.${prefs.maskSeed}` : 'off')

let shown: string | undefined
/** The names on this page: "off" for the real ones, or "on.<seed>". A switch loads the page again, so they stay for its life. */
export const shownNames = (): string =>
  typeof document === 'undefined' ? 'off' : (shown ??= maskText(read()))
/** Between a switch and the page's load: what this page still shows is not to be kept any more. */
export const switchingNames = () => shownNames() !== maskText(read())

/** The page's address and workspace under the mask of `to`: the server converts the IDs and names in them. */
async function switchedAddress(
  from: Prefs,
  to: Prefs,
): Promise<{ href: string; workspace: string }> {
  const query = new URLSearchParams({
    from: maskText(from),
    to: maskText(to),
    // No fragment: an address that differs only there would not load again.
    href: location.pathname + location.search,
    workspace: from.workspace ?? '',
  })
  const response = await fetch(`/api/instabox/_mask?${query}`, { cache: 'no-store' })
  const body = (await response.json().catch(() => null)) as {
    href?: unknown
    workspace?: unknown
    error?: { message?: string }
  } | null
  if (!response.ok || typeof body?.href !== 'string')
    throw new Error(body?.error?.message || `HTTP ${response.status}`)
  return {
    href: body.href,
    workspace: typeof body.workspace === 'string' ? body.workspace : '',
  }
}

/**
 * Masks the names on screen (`on`), shows the real ones (`off`), or picks a
 * new set of invented names (`shuffle`). The server converts the page's
 * address and the workspace to the new names; then the page loads again, so
 * that everything on screen changes at once and the address bar holds the
 * matching IDs. Rejects, and changes nothing, when the server cannot convert.
 */
export async function switchMask(to: 'on' | 'off' | 'shuffle'): Promise<void> {
  if (typeof document === 'undefined') return
  const before = read()
  let seed = before.maskSeed
  if (to === 'shuffle')
    do seed = crypto.getRandomValues(new Uint32Array(1))[0] % 2 ** 31
    while (seed === before.maskSeed)
  const next = toPrefs({ ...before, mask: to !== 'off', maskSeed: seed })
  if (next.mask === before.mask && next.maskSeed === before.maskSeed) return
  shownNames()
  const { href, workspace } = await switchedAddress(before, next)
  const filter = await followFilter(maskText(next))
  await followMask(maskText(next))
  const stored = toPrefs({ ...next, workspace: workspace || null })
  // Stored, and sent to the other tabs, but not shown: the page that loads shows it.
  document.cookie = prefsCookie(stored)
  current = stored
  channel?.postMessage(stored)
  openAgain(href, filter)
}

// The request's cookie on the server (its module stays out of the browser's
// bundle); the browser's own copy in the browser.
const requestPrefs = createIsomorphicFn()
  .server(() =>
    import('#/server/request.server').then((m) =>
      parsePrefs(m.requestCookies()),
    ),
  )
  .client(() => Promise.resolve(read()))

/**
 * The preferences to render with: on the server, those of the request's
 * cookie; in the browser, the current ones. The root route's `beforeLoad`
 * reads them, so that every loader and the `<html>` element have them.
 */
export const loadPrefs = (): Promise<Prefs> => requestPrefs()

// The stores of earlier builds, in this browser's localStorage.
const LEGACY_WORKSPACE = 'instabox-ui:workspace'
const LEGACY_NAV = 'instabox-ui:nav'
// The dock keeps its sizes in pixels there; only its side moves.
const LEGACY_DOCK = 'instabox-ui:dock'
const LEGACY_DOCK_MOVED = 'instabox-ui:dock-side-moved'

/**
 * Carries the choices of earlier builds over into the preferences, once: the
 * workspace, the navigation's width and the terminal dock's side. Runs in the
 * browser after the first render.
 */
export function carryOverLegacyPrefs() {
  if (typeof localStorage === 'undefined') return
  // Names that another set, or an earlier build, left in this browser.
  void followMask(shownNames())
  try {
    const change: Partial<Prefs> = {}
    const workspace = localStorage.getItem(LEGACY_WORKSPACE)
    if (workspace !== null) {
      localStorage.removeItem(LEGACY_WORKSPACE)
      if (workspace) change.workspace = workspace
    }
    const nav = localStorage.getItem(LEGACY_NAV)
    if (nav !== null) {
      localStorage.removeItem(LEGACY_NAV)
      change.sidebar = nav === 'wide' ? 'open' : 'rail'
    }
    if (localStorage.getItem(LEGACY_DOCK_MOVED) === null) {
      localStorage.setItem(LEGACY_DOCK_MOVED, '1')
      const raw = localStorage.getItem(LEGACY_DOCK)
      const side = raw?.startsWith('{')
        ? (JSON.parse(raw) as { side?: unknown }).side
        : undefined
      if (side === 'bottom' || side === 'right' || side === 'auto')
        change.dock = { side }
    }
    if (Object.keys(change).length)
      setPrefs((prefs) => ({ ...prefs, ...change }))
  } catch {
    // Storage is off, or an old value is damaged: the defaults stay.
  }
}

/** The preferences the server rendered this page with; the root route provides them. */
const Rendered = createContext<Prefs>(DEFAULT_PREFS)
export const PrefsProvider = Rendered.Provider

export function usePrefs(): Prefs {
  const rendered = useContext(Rendered)
  return useSyncExternalStore(subscribePrefs, read, () => rendered)
}

export function usePref<K extends keyof Prefs>(key: K): Prefs[K] {
  return usePrefs()[key]
}
