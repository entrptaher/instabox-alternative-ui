// Bridges the browser's terminal and desktop WebSockets to the instabox API
// with the CLI's sign-in attached, so that the browser never sees the token.
//
// A WebSocket has no CORS: any web page can open one to localhost. Because
// this bridge is authenticated, the Host and Origin checks below are its whole
// protection.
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

function closeSocket(ws: WebSocket | undefined, code: number, reason = '') {
  if (!ws) return
  if (ws.readyState === WebSocket.CONNECTING) ws.terminate()
  else if (ws.readyState === WebSocket.OPEN) ws.close(closeCode(code), reason)
}

function fail(client: WebSocket, message: string) {
  if (client.readyState !== WebSocket.OPEN) return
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

function bridge(client: WebSocket, url: string, credential: Credential) {
  const queue: Array<[RawData, boolean]> = []
  let upstream: WebSocket | undefined
  let renewed = false

  client.on('message', (data, isBinary) => {
    if (upstream?.readyState === WebSocket.OPEN)
      upstream.send(data, { binary: isBinary })
    else queue.push([data, isBinary])
  })
  client.on('close', (code, reason) => closeSocket(upstream, code, reason.toString()))
  client.on('error', () => client.terminate())

  const open = (c: Credential) => {
    const up = new WebSocket(url, {
      headers: {
        Authorization: `Bearer ${c.token}`,
        'User-Agent': 'instabox-alternative-ui',
      },
    })
    upstream = up
    let wasOpen = false
    // Set when the handshake was refused: this socket's own close is not the bridge's.
    let refused = false

    up.on('open', () => {
      wasOpen = true
      for (const [data, isBinary] of queue.splice(0))
        up.send(data, { binary: isBinary })
    })
    up.on('message', (data, isBinary) => {
      if (client.readyState === WebSocket.OPEN)
        client.send(data, { binary: isBinary })
    })
    up.on('unexpected-response', async (_req, res) => {
      refused = true
      const message = await errorOf(res)
      up.terminate()
      if (res.statusCode === 401 && !renewed) {
        renewed = true
        const next = await renewCredential(c)
        if (next && client.readyState === WebSocket.OPEN) return open(next)
      }
      fail(client, message)
    })
    // ws closes the socket itself after an error; 'close' follows.
    up.on('error', () => {})
    up.on('close', (code, reason) => {
      if (refused) return
      if (!wasOpen) fail(client, `could not reach ${API_URL}`)
      else closeSocket(client, code, reason.toString())
    })
  }

  open(credential)
}

async function connect(
  req: IncomingMessage,
  socket: Duplex,
  head: Buffer,
  url: string,
) {
  const credential = await getCredential()
  if (!credential) return refuse(socket, '401 Unauthorized')
  wss.handleUpgrade(req, socket, head, (client) =>
    bridge(client, url, credential),
  )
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
  const url = `${API_URL.replace(/^http/, 'ws')}/v1/machines/${id}/${kind}?${upstreamQuery(searchParams)}`
  connect(req, socket, head, url).catch(() => socket.destroy())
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
