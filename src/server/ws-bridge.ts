// Bridges the browser's terminal and desktop WebSockets to the instabox API
// with the CLI's sign-in attached, so that the browser never sees the token.
//
// A WebSocket has no CORS: any web page can open one to localhost. Because
// this bridge is authenticated, the Host and Origin checks below are its whole
// protection.
//
// The terminal has a connection of its own. The bridge owns the connection
// to the machine, one per machine and session, and the browser's socket
// attaches to it and detaches from it. A page refresh, a move to another page
// and back, or a second look later attach to the connection that is open:
// the bridge keeps the screen in a headless terminal and sends it to the new
// socket, and nothing goes to the machine (a resize only when the visible
// size changed). Why: every new connection replays the shell's output, and
// those bytes restart the machine's idle time.
//
// The browser says when the terminal is visible (`{"type":"visible"}`) and
// how long to keep the connection without a viewer (`keep` in the address,
// `{"type":"keep"}` later; none: at once). When that time passes, the bridge
// closes the machine's connection; the shell on the machine keeps running.
// At most 4 connections are kept without a viewer (the oldest closes first),
// and at most 8 are open, the API's limit. `taken`, `exit`, an error and a
// close from the machine end the kept connection. Nothing is sent to the
// machine on a timer: the API pings, and the socket answers its pings.
import headless from '@xterm/headless'
import { SerializeAddon } from '@xterm/addon-serialize'
import { WebSocket, WebSocketServer } from 'ws'
// The extension lets Node load this file directly (the bridge's test does).
import {
  API_URL,
  getCredential,
  renewCredential,
} from './credentials.server.ts'
import { maskStateOf, maskerFor } from './mask.ts'
import type { IncomingMessage, Server } from 'node:http'
import type { Duplex } from 'node:stream'
import type { RawData } from 'ws'
import type { Plugin } from 'vite'
import type { Credential } from './credentials.server.ts'

const PATH =
  /^\/api\/instabox-ws\/v1\/machines\/([A-Za-z0-9_-]+)\/(terminal|vnc)$/

const ALLOWED_HOSTS = new Set([
  'localhost',
  '127.0.0.1',
  '[::1]',
  ...(process.env.INSTABOX_UI_ALLOWED_HOSTS ?? '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean),
])

// The only query parameters sent on, and the values they may have.
const FORWARD: Record<string, RegExp> = {
  cols: /^\d{1,4}$/,
  rows: /^\d{1,4}$/,
  session: /^[a-z0-9-]{1,32}$/,
  restart: /^1$/,
}

/** The keep times the browser may ask for, in seconds (`prefs.terminal.keep`). */
const KEEP_SECONDS = new Set([0, 30, 120, 600, 1800])
/** Connections kept without a viewer; the oldest closes first. */
const MAX_UNSEEN = 4
/** Open terminal connections: the API's limit per user. */
const MAX_OPEN = 8
/** How long a `taken` is remembered: a refresh then does not take the session back by itself. */
const TAKEN_FOR_MS = 10 * 60_000
/** The headless screen's scrollback: what a re-attached terminal can scroll back to. */
const SCROLLBACK = 5000

/** The close code with which the bridge ends a connection that was not seen for the keep time. */
export const CLOSE_NOT_SEEN = 4001
/** The close code with which the bridge ends the connections of a machine that no longer runs. */
export const CLOSE_NOT_RUNNING = 4002

const wss = new WebSocketServer({ noServer: true })

function refuse(socket: Duplex, status: string) {
  socket.write(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`)
  socket.destroy()
}

function allowed(req: IncomingMessage) {
  const host = (req.headers.host ?? '').toLowerCase()
  if (!ALLOWED_HOSTS.has(host.replace(/:\d+$/, ''))) return false
  const origin = req.headers.origin
  if (!origin) return false
  try {
    return new URL(origin).host.toLowerCase() === host
  } catch {
    return false
  }
}

function upstreamQuery(search: URLSearchParams) {
  const query = new URLSearchParams()
  for (const [name, pattern] of Object.entries(FORWARD)) {
    const value = search.get(name)
    if (value !== null && pattern.test(value)) query.set(name, value)
  }
  // Opening a terminal never wakes a paused machine.
  query.set('wake', '0')
  return query
}

// 1005 (no code) and 1006 (dropped) are received, never sent.
const closeCode = (code: number) =>
  (code >= 1000 && code <= 1014 && code !== 1004 && code !== 1005 && code !== 1006) ||
  (code >= 3000 && code <= 4999)
    ? code
    : code === 1005
      ? 1000
      : 1011

function closeSocket(ws: WebSocket | null | undefined, code: number, reason = '') {
  if (!ws) return
  if (ws.readyState === WebSocket.CONNECTING) ws.terminate()
  else if (ws.readyState === WebSocket.OPEN) ws.close(closeCode(code), reason)
}

function fail(client: WebSocket | null | undefined, message: string) {
  if (client?.readyState !== WebSocket.OPEN) return
  client.send(JSON.stringify({ type: 'error', message }))
  client.close(1011)
}

// The API's error message from a refused handshake: { error: { message } }.
async function errorOf(res: IncomingMessage) {
  let body = ''
  try {
    for await (const chunk of res) {
      body += chunk
      if (body.length > 65_536) break
    }
    const message = JSON.parse(body)?.error?.message
    if (typeof message === 'string' && message) return message
  } catch {
    // not JSON, or the response was cut off
  }
  return res.statusMessage || `HTTP ${res.statusCode}`
}

/** The upstream socket with the sign-in attached; a 401 renews the token once. */
function openUpstream(
  url: string,
  credential: Credential,
  on: {
    socket: (up: WebSocket) => void
    refused: (message: string) => void
  },
) {
  let renewed = false
  const open = (c: Credential) => {
    const up = new WebSocket(url, {
      headers: {
        Authorization: `Bearer ${c.token}`,
        'User-Agent': 'instabox-alternative-ui',
      },
    })
    up.on('unexpected-response', async (_req, res) => {
      ;(up as WebSocket & { refused?: boolean }).refused = true
      const message = await errorOf(res)
      up.terminate()
      if (res.statusCode === 401 && !renewed) {
        renewed = true
        const next = await renewCredential(c)
        if (next) return open(next)
      }
      on.refused(message)
    })
    // ws closes the socket itself after an error; 'close' follows.
    up.on('error', () => {})
    on.socket(up)
  }
  open(credential)
}

const wasRefused = (up: WebSocket) => (up as WebSocket & { refused?: boolean }).refused === true

// ---------------------------------------------------------------------------
// The desktop (VNC): a plain bridge, for as long as the browser's socket is open.

function bridge(client: WebSocket, url: string, credential: Credential) {
  const queue: Array<[RawData, boolean]> = []
  let upstream: WebSocket | undefined
  let alive = true

  client.on('message', (data, isBinary) => {
    if (upstream?.readyState === WebSocket.OPEN)
      upstream.send(data, { binary: isBinary })
    else queue.push([data, isBinary])
  })
  client.on('close', (code, reason) => {
    alive = false
    closeSocket(upstream, code, reason.toString())
  })
  client.on('error', () => client.terminate())

  openUpstream(url, credential, {
    refused: (message) => fail(client, message),
    socket: (up) => {
      if (!alive) return up.terminate()
      upstream = up
      let wasOpen = false
      up.on('open', () => {
        wasOpen = true
        for (const [data, isBinary] of queue.splice(0))
          up.send(data, { binary: isBinary })
      })
      up.on('message', (data, isBinary) => {
        if (client.readyState === WebSocket.OPEN)
          client.send(data, { binary: isBinary })
      })
      up.on('close', (code, reason) => {
        if (wasRefused(up)) return
        if (!wasOpen) fail(client, `could not reach ${API_URL}`)
        else closeSocket(client, code, reason.toString())
      })
    },
  })
}

// ---------------------------------------------------------------------------
// The terminal: a kept connection per machine and session.

type Frame = [RawData, boolean]

interface Kept {
  key: string
  machine: string
  upstream: WebSocket | null
  /** The upstream socket is open. */
  open: boolean
  /** Ended: closed, or about to close. Nothing more goes through it. */
  ended: boolean
  /** Its screen is gone. */
  disposed: boolean
  /** Browser frames held while the upstream connects. */
  outbox: Array<Frame>
  /** Upstream frames held while a re-attached viewer gets the screen. */
  held: Array<Frame> | null
  viewer: WebSocket | null
  visible: boolean
  keepMs: number
  /** Since when no one sees it; 0 while it is seen. */
  unseenSince: number
  timer: ReturnType<typeof setTimeout> | undefined
  /** The size the machine knows. */
  size: { cols: number; rows: number }
  screen: InstanceType<typeof headless.Terminal>
  serializer: SerializeAddon
  /** The upstream's `session` message, for a viewer that attaches later. */
  session: Record<string, unknown> | null
  /** The program hid the cursor (DECTCEM): the serializer does not carry it. */
  cursorHidden: boolean
}

const kept = new Map<string, Kept>()
const takenAt = new Map<string, number>()

const keyOf = (machine: string, session: string) => `${machine}\n${session}`

function send(ws: WebSocket | null, data: RawData | string, binary: boolean) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(data, { binary })
}

/** Ends a kept connection: the upstream closes (the shell keeps running), and so does the viewer's socket. */
function end(k: Kept, viewerCode: number, reason = '') {
  if (kept.get(k.key) === k) kept.delete(k.key)
  k.ended = true
  clearTimeout(k.timer)
  const up = k.upstream
  k.upstream = null
  closeSocket(up, 1000)
  const viewer = k.viewer
  k.viewer = null
  closeSocket(viewer, viewerCode, reason)
  if (!k.disposed) {
    k.disposed = true
    k.screen.dispose()
  }
}

/** No one sees it: the keep time starts, and the count of unseen connections is kept. */
function unseen(k: Kept) {
  if (k.ended || k.unseenSince) return
  k.unseenSince = Date.now()
  armTimer(k)
  const waiting = [...kept.values()]
    .filter((x) => !x.ended && x.unseenSince)
    .sort((a, b) => a.unseenSince - b.unseenSince)
  for (const x of waiting.slice(0, Math.max(0, waiting.length - MAX_UNSEEN)))
    end(x, CLOSE_NOT_SEEN, 'kept too many')
}

function armTimer(k: Kept) {
  clearTimeout(k.timer)
  if (!k.unseenSince || k.ended) return
  const left = k.unseenSince + k.keepMs - Date.now()
  if (left <= 0) return end(k, CLOSE_NOT_SEEN, 'not seen')
  k.timer = setTimeout(() => end(k, CLOSE_NOT_SEEN, 'not seen'), left)
}

function seen(k: Kept) {
  k.unseenSince = 0
  clearTimeout(k.timer)
}

const writeScreen = (k: Kept, data: RawData) =>
  k.screen.write(
    Buffer.isBuffer(data)
      ? data
      : Array.isArray(data)
        ? Buffer.concat(data)
        : Buffer.from(data),
  )

// What the machine sent: into the screen, then to the viewer.
function fromMachine(k: Kept, data: RawData, isBinary: boolean) {
  if (k.disposed) return
  if (k.held) return void k.held.push([data, isBinary])
  if (isBinary) {
    writeScreen(k, data)
    return send(k.viewer, data, true)
  }
  let msg: { type?: unknown } | null = null
  try {
    msg = JSON.parse(data.toString())
  } catch {
    // not a control: passed on as it is
  }
  if (msg?.type === 'session') {
    k.session = msg as Record<string, unknown>
    // The replay of the shell's output follows: it draws the screen again.
    k.screen.reset()
    k.cursorHidden = false
  } else if (msg?.type === 'taken' || msg?.type === 'exit' || msg?.type === 'error') {
    if (msg.type === 'taken') takenAt.set(k.key, Date.now())
    send(k.viewer, data, false)
    // The machine closes the socket next; the kept connection ends with it.
    k.ended = true
    kept.delete(k.key)
    return
  }
  send(k.viewer, data, false)
}

// What the browser sent: controls for the bridge, the rest to the machine.
function fromViewer(k: Kept, client: WebSocket, data: RawData, isBinary: boolean) {
  if (k.viewer !== client || k.ended) return
  if (!isBinary) {
    let msg: { type?: unknown; visible?: unknown; seconds?: unknown; cols?: unknown; rows?: unknown } | null = null
    try {
      msg = JSON.parse(data.toString())
    } catch {
      // passed on as it is
    }
    if (msg?.type === 'visible') {
      k.visible = msg.visible === true
      if (k.visible) seen(k)
      else unseen(k)
      return
    }
    if (msg?.type === 'keep') {
      if (typeof msg.seconds === 'number' && KEEP_SECONDS.has(msg.seconds)) {
        k.keepMs = msg.seconds * 1000
        armTimer(k)
      }
      return
    }
    if (msg?.type === 'resize') {
      const cols = Number(msg.cols)
      const rows = Number(msg.rows)
      if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 1 || rows < 1 || cols > 9999 || rows > 9999)
        return
      // The machine knows this size: nothing to send.
      if (cols === k.size.cols && rows === k.size.rows) return
      k.size = { cols, rows }
      k.screen.resize(cols, rows)
    }
  }
  toMachine(k, data, isBinary)
}

function toMachine(k: Kept, data: RawData | string, isBinary: boolean) {
  if (k.open && k.upstream?.readyState === WebSocket.OPEN)
    k.upstream.send(data, { binary: isBinary })
  else if (!k.open) k.outbox.push([typeof data === 'string' ? Buffer.from(data) : data, isBinary])
}

/** The browser's socket becomes the viewer. One viewer at a time, as on the API: an earlier one is told `taken`. */
function attach(k: Kept, client: WebSocket, keepMs: number) {
  const before = k.viewer
  k.viewer = client
  k.visible = true
  k.keepMs = keepMs
  seen(k)
  if (before && before !== client) {
    send(before, JSON.stringify({ type: 'taken' }), false)
    closeSocket(before, 1000)
  }
  client.on('message', (data, isBinary) => fromViewer(k, client, data, isBinary))
  client.on('close', () => {
    if (k.viewer !== client) return
    k.viewer = null
    unseen(k)
  })
  client.on('error', () => client.terminate())
}

/** A second look: the screen as it is, at once, and nothing to the machine unless the size changed. */
async function reattach(k: Kept, client: WebSocket, size: { cols: number; rows: number } | null) {
  if (!k.open) return
  // The screen holds every byte it was given; what arrives now waits.
  k.held ??= []
  await new Promise<void>((resolve) => k.screen.write('', resolve))
  if (k.ended || k.viewer !== client) return
  const resized = size !== null && (size.cols !== k.size.cols || size.rows !== k.size.rows)
  if (resized) k.screen.resize(size.cols, size.rows)
  const screen =
    k.serializer.serialize({ scrollback: SCROLLBACK }) + (k.cursorHidden ? '\x1b[?25l' : '')
  // The browser resets its terminal on `session`, as for the API's own replay.
  send(client, JSON.stringify({ ...(k.session ?? { type: 'session' }), replay: true }), false)
  send(client, Buffer.from(screen), true)
  if (resized) {
    k.size = size
    toMachine(k, JSON.stringify({ type: 'resize', ...size }), false)
  }
  const held = k.held ?? []
  k.held = null
  for (const [data, isBinary] of held) fromMachine(k, data, isBinary)
}

function openTerminal(
  client: WebSocket,
  machine: string,
  search: URLSearchParams,
  credential: Credential,
) {
  const query = upstreamQuery(search)
  const session = query.get('session') ?? ''
  const key = keyOf(machine, session)
  const keepRaw = Number(search.get('keep') ?? '0')
  const keepMs = KEEP_SECONDS.has(keepRaw) ? keepRaw * 1000 : 0
  const cols = Number(query.get('cols')) || 0
  const rows = Number(query.get('rows')) || 0
  const size = cols > 0 && rows > 0 ? { cols, rows } : null
  const restart = query.get('restart') === '1'
  // `fresh`: the user asked for this connection (Reconnect), after a `taken` too.
  if (restart || search.get('fresh') === '1') takenAt.delete(key)

  const open = kept.get(key)
  if (open && !open.ended && !restart) {
    attach(open, client, keepMs)
    void reattach(open, client, size)
    return
  }
  if (open) end(open, 1000)

  // Opened in another window a moment ago: a refresh does not take it back by itself.
  const taken = takenAt.get(key)
  if (taken !== undefined && Date.now() - taken < TAKEN_FOR_MS) {
    send(client, JSON.stringify({ type: 'taken' }), false)
    return closeSocket(client, 1000)
  }
  takenAt.delete(key)

  // The API's limit: the oldest unseen connection makes room.
  if (kept.size >= MAX_OPEN) {
    const oldest = [...kept.values()]
      .filter((x) => x.unseenSince)
      .sort((a, b) => a.unseenSince - b.unseenSince)[0]
    if (!oldest)
      return fail(client, `At most ${MAX_OPEN} terminals can be open at once. Close one, then try again.`)
    end(oldest, CLOSE_NOT_SEEN, 'kept too many')
  }

  const screen = new headless.Terminal({
    cols: size?.cols ?? 80,
    rows: size?.rows ?? 24,
    scrollback: SCROLLBACK,
    allowProposedApi: true,
  })
  const serializer = new SerializeAddon()
  screen.loadAddon(serializer as unknown as Parameters<typeof screen.loadAddon>[0])
  const k: Kept = {
    key,
    machine,
    upstream: null,
    open: false,
    ended: false,
    disposed: false,
    outbox: [],
    held: null,
    viewer: null,
    visible: true,
    keepMs,
    unseenSince: 0,
    timer: undefined,
    size: size ?? { cols: 80, rows: 24 },
    screen,
    serializer,
    session: null,
    cursorHidden: false,
  }
  // The cursor's visibility, which the serializer leaves out; the screen's own handlers run too.
  const names25 = (params: Array<number | Array<number>>) =>
    params.some((p) => (Array.isArray(p) ? p[0] : p) === 25)
  screen.parser.registerCsiHandler({ prefix: '?', final: 'h' }, (params) => {
    if (names25(params)) k.cursorHidden = false
    return false
  })
  screen.parser.registerCsiHandler({ prefix: '?', final: 'l' }, (params) => {
    if (names25(params)) k.cursorHidden = true
    return false
  })
  screen.parser.registerEscHandler({ final: 'c' }, () => {
    k.cursorHidden = false
    return false
  })
  kept.set(key, k)
  attach(k, client, keepMs)

  const url = `${API_URL.replace(/^http/, 'ws')}/v1/machines/${machine}/terminal?${query}`
  openUpstream(url, credential, {
    refused: (message) => {
      fail(k.viewer, message)
      end(k, 1011)
    },
    socket: (up) => {
      if (k.ended) return up.terminate()
      k.upstream = up
      up.on('open', () => {
        k.open = true
        for (const [data, isBinary] of k.outbox.splice(0))
          up.send(data, { binary: isBinary })
      })
      up.on('message', (data, isBinary) => fromMachine(k, data, isBinary))
      up.on('close', (code, reason) => {
        if (wasRefused(up) || k.upstream !== up) return
        const viewer = k.viewer
        k.viewer = null
        k.upstream = null
        if (!k.open) fail(viewer, `could not reach ${API_URL}`)
        else closeSocket(viewer, code, reason.toString())
        end(k, code)
      })
    },
  })
}

/** Ends the kept terminals of a machine that no longer runs. The live hub calls it (src/server/live.server.ts). */
export function closeMachineTerminals(machine: string) {
  for (const k of [...kept.values()])
    if (k.machine === machine) end(k, CLOSE_NOT_RUNNING, 'machine not running')
}

// The live hub runs in the server's module graph, this bridge in Vite's own:
// they meet through this one global.
;(globalThis as Record<symbol, unknown>)[Symbol.for('instabox-ui.terminals')] = {
  closeMachine: closeMachineTerminals,
}

async function connect(
  req: IncomingMessage,
  socket: Duplex,
  head: Buffer,
  open: (client: WebSocket, credential: Credential) => void,
) {
  const credential = await getCredential()
  if (!credential) return refuse(socket, '401 Unauthorized')
  wss.handleUpgrade(req, socket, head, (client) => open(client, credential))
}

/** The `upgrade` listener. Returns false, and touches nothing, for a path it does not bridge. */
export function handleUpgrade(
  req: IncomingMessage,
  socket: Duplex,
  head: Buffer,
): boolean {
  const { pathname, searchParams } = new URL(req.url ?? '/', 'http://localhost')
  const match = PATH.exec(pathname)
  if (!match) return false
  socket.on('error', () => socket.destroy())
  if (!allowed(req)) {
    refuse(socket, '403 Forbidden')
    return true
  }
  const [, shown, kind] = match
  // While names are masked the page knows the machine by its invented ID.
  const mask = maskStateOf(req.headers.cookie)
  const id = mask.on ? maskerFor(mask.seed).unmaskToken(shown) : shown
  if (!/^[A-Za-z0-9_-]+$/.test(id)) {
    refuse(socket, '404 Not Found')
    return true
  }
  const open =
    kind === 'terminal'
      ? (client: WebSocket, credential: Credential) =>
          openTerminal(client, id, searchParams, credential)
      : (client: WebSocket, credential: Credential) =>
          bridge(
            client,
            `${API_URL.replace(/^http/, 'ws')}/v1/machines/${id}/${kind}?${upstreamQuery(searchParams)}`,
            credential,
          )
  connect(req, socket, head, open).catch(() => socket.destroy())
  return true
}

export function instaboxWsBridge(): Plugin {
  // The dev and preview servers are plain HTTP servers here (no HTTPS option is set).
  const attach = (server: unknown) =>
    (server as Server | null)?.on('upgrade', handleUpgrade)
  return {
    name: 'instabox-ws-bridge',
    configureServer: (server) => void attach(server.httpServer),
    configurePreviewServer: (server) => void attach(server.httpServer),
  }
}
