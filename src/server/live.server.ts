// The live hub: the one reader of the instabox API's machine state, for every
// tab together, and the event stream that carries its changes to the pages.
//
// The API has no push channel for machines, so this server reads for the
// browser, and only while a visible tab listens (a hidden tab closes its
// stream, see src/instabox/live.ts):
// - an operation of a machine is followed with the API's long poll
//   (`GET /v1/operations/{id}?wait=25s`), so its end shows at once;
// - while a machine is between states, the list is read every 2.5 s;
// - otherwise at the slowest pace no listening tab finds too slow
//   (`prefs.machines.refresh`; 0: only when a tab opens or asks);
// - a tab that opens its stream gets the list at once, read again unless a
//   read is younger than 2.5 s;
// - never while no tab listens.
// The stream carries changes only, after one full list. While names are
// masked, each tab gets its events through the same mask as every answer.
// The hub reads the machine list, machine records and operations: nothing
// that runs in a machine, so it never wakes one and is never activity.
import { getRequest } from '@tanstack/react-start/server'
import {
  errorAnswer,
  guard,
  hostAllowed,
  maskForHub,
  readForHub,
} from './proxy.server'
import { maskStateOf, maskStateText } from './mask'
import { isBusy } from '#/lib/health'
import type { MaskState } from './mask'
import type { Machine, Operation } from '#/instabox/client'

/** A read younger than this serves a tab that opens, and a page the server renders. */
const FRESH_MS = 2_500
/** The pace of the list while a machine is between states. */
const BUSY_MS = 2_500
/** The long poll of an operation. The API caps it at 30 s. */
const WAIT = '25s'
/** A comment line on the stream, so that a dead connection is noticed. Local only. */
const HEARTBEAT_MS = 20_000
/** The paces a tab may ask for, in seconds (`prefs.machines.refresh`). */
const PACES = new Set([0, 5, 15, 30, 60])

/** A read of the list: the machines, or the API's error as it came. */
type Answer =
  | { ok: true; machines: Array<Machine> }
  | { ok: false; status: number; body: unknown }

interface Listener {
  mask: MaskState
  /** Seconds between reads this tab asks for; 0: none. */
  pace: number
  send: (event: string, data: unknown) => void
}

export type LiveEvent =
  | { event: 'snapshot'; data: { machines: Array<Machine> } }
  | { event: 'machines'; data: { changed: Array<Machine>; removed: Array<string> } }
  | { event: 'operation'; data: { operation: Omit<Operation, 'machine'> } }
  | { event: 'failure'; data: { status: number; error: unknown } }

const terminalsOfBridge = () =>
  (globalThis as Record<symbol, unknown>)[Symbol.for('instabox-ui.terminals')] as
    | { closeMachine: (id: string) => void }
    | undefined

class Hub {
  private machines = new Map<string, Machine>()
  private known = false
  private readAt = 0
  private reading: Promise<Answer> | null = null
  private timer: ReturnType<typeof setTimeout> | undefined
  private listeners = new Set<Listener>()
  private following = new Map<string, AbortController>()
  // Events leave in the order they happened, also while the mask works on one.
  private queue: Promise<void> = Promise.resolve()
  /** The count of upstream reads, by kind (for the proof of this design). */
  readonly reads = { list: 0, operation: 0 }

  /** The list for a page or a tab: a read younger than `maxAge` serves, else a new one (shared with one that runs). */
  list(maxAge: number): Promise<Answer> {
    if (this.known && !this.reading && Date.now() - this.readAt < maxAge)
      return Promise.resolve({ ok: true, machines: [...this.machines.values()] })
    return this.read()
  }

  add(listener: Listener) {
    this.listeners.add(listener)
    void this.list(FRESH_MS).then((answer) => {
      if (!this.listeners.has(listener)) return
      if (answer.ok) this.sendTo(listener, { event: 'snapshot', data: { machines: answer.machines } })
      else this.sendTo(listener, failure(answer))
      this.schedule()
      this.followAll()
    })
  }

  remove(listener: Listener) {
    this.listeners.delete(listener)
    if (this.listeners.size === 0) this.stop()
    else this.schedule()
  }

  private stop() {
    clearTimeout(this.timer)
    this.timer = undefined
    for (const follow of this.following.values()) follow.abort()
    this.following.clear()
  }

  private read(): Promise<Answer> {
    this.reading ??= this.readAll()
      .then((answer) => {
        if (answer.ok) this.apply(answer.machines)
        else this.broadcast(failure(answer))
        return answer
      })
      .finally(() => {
        this.reading = null
        this.readAt = Date.now()
        this.schedule()
      })
    return this.reading
  }

  private async readAll(): Promise<Answer> {
    const machines: Array<Machine> = []
    let cursor: string | undefined
    for (let page = 0; page < 50; page++) {
      this.reads.list++
      const query = new URLSearchParams({ limit: '200' })
      if (cursor) query.set('cursor', cursor)
      let response: Response
      try {
        response = await readForHub(`/v1/machines?${query}`)
      } catch (e) {
        return { ok: false, status: 502, body: networkError(e) }
      }
      const body = (await response.json().catch(() => null)) as {
        machines?: Array<Machine>
        nextCursor?: string | null
      } | null
      if (!response.ok || !Array.isArray(body?.machines))
        return { ok: false, status: response.ok ? 502 : response.status, body }
      machines.push(...body.machines)
      if (!body.nextCursor || body.nextCursor === cursor) return { ok: true, machines }
      cursor = body.nextCursor
    }
    return {
      ok: false,
      status: 502,
      body: { error: { code: 'list_too_long', message: 'the machine list did not end after 50 pages' } },
    }
  }

  /** A new list: what changed goes out, an operation in progress is followed. */
  private apply(list: Array<Machine>) {
    const next = new Map(list.map((m) => [m.id, m]))
    const changed: Array<Machine> = []
    for (const m of list) {
      const before = this.machines.get(m.id)
      if (!before || JSON.stringify(before) !== JSON.stringify(m)) changed.push(m)
    }
    const removed = [...this.machines.keys()].filter((id) => !next.has(id))
    const first = !this.known
    this.machines = next
    this.known = true
    if (!first && (changed.length || removed.length))
      this.broadcast({ event: 'machines', data: { changed, removed } })
    // A machine that no longer runs has no kept terminal (src/server/ws-bridge.ts).
    const bridge = terminalsOfBridge()
    if (bridge) for (const m of list) if (m.state !== 'running') bridge.closeMachine(m.id)
    if (bridge) for (const id of removed) bridge.closeMachine(id)
    this.followAll()
  }

  private schedule() {
    clearTimeout(this.timer)
    this.timer = undefined
    if (this.listeners.size === 0 || this.reading) return
    let pace = 0
    if ([...this.machines.values()].some(isBusy)) pace = BUSY_MS
    else {
      const asked = [...this.listeners].map((l) => l.pace).filter((s) => s > 0)
      if (asked.length) pace = Math.min(...asked) * 1000
    }
    if (!pace) return
    this.timer = setTimeout(() => void this.read(), Math.max(0, this.readAt + pace - Date.now()))
  }

  /** Follows every operation in progress, while a tab listens. */
  private followAll() {
    if (this.listeners.size === 0) return
    for (const m of this.machines.values())
      if (m.operationId && !this.following.has(m.operationId)) this.follow(m.operationId)
  }

  private follow(id: string) {
    const control = new AbortController()
    this.following.set(id, control)
    void (async () => {
      let seen = ''
      try {
        while (!control.signal.aborted && this.listeners.size > 0) {
          this.reads.operation++
          const response = await readForHub(
            `/v1/operations/${encodeURIComponent(id)}?wait=${WAIT}`,
            control.signal,
          )
          if (!response.ok) {
            await response.body?.cancel()
            // Gone or refused: the list's own pace carries on.
            return
          }
          const op = (await response.json()) as Operation
          const { machine, ...operation } = op
          const now = `${op.state}/${op.phase ?? ''}`
          if (now !== seen) {
            seen = now
            this.broadcast({ event: 'operation', data: { operation } })
          }
          if (op.state === 'succeeded' || op.state === 'failed') {
            // The machine as it is now comes with a success; the list confirms it, at once.
            if (machine) this.patch(machine)
            void this.read()
            return
          }
        }
      } catch {
        // Aborted (no tab listens), or the API could not be reached: the list's pace carries on.
      } finally {
        if (this.following.get(id) === control) this.following.delete(id)
      }
    })()
  }

  /** One machine as the API answered it, before the next read of the list. */
  private patch(m: Machine) {
    const before = this.machines.get(m.id)
    if (before && JSON.stringify(before) === JSON.stringify(m)) return
    this.machines.set(m.id, m)
    this.broadcast({ event: 'machines', data: { changed: [m], removed: [] } })
  }

  private broadcast(e: LiveEvent) {
    for (const l of this.listeners) this.sendTo(l, e)
  }

  private sendTo(listener: Listener, e: LiveEvent) {
    this.queue = this.queue.then(async () => {
      if (!this.listeners.has(listener)) return
      try {
        listener.send(e.event, await maskForHub(e.data, listener.mask))
      } catch {
        // The tab went away while its event was masked.
      }
    })
  }
}

function networkError(e: unknown) {
  return {
    error: {
      code: 'upstream_unreachable',
      message: `could not reach the instabox API: ${e instanceof Error ? e.message : String(e)}`,
      retryable: true,
    },
  }
}

const failure = (answer: Extract<Answer, { ok: false }>): LiveEvent => ({
  event: 'failure',
  data: { status: answer.status, error: (answer.body as { error?: unknown } | null)?.error ?? null },
})

// One hub for the server's life; kept across a reload of this module in development.
const HUB = Symbol.for('instabox-ui.live-hub')
const hub: Hub = ((globalThis as Record<symbol, unknown>)[HUB] as Hub | undefined) ??
  ((globalThis as Record<symbol, unknown>)[HUB] = new Hub())

/** The upstream reads so far, for tests. */
export const hubReads = () => ({ ...hub.reads })

const noStore = { 'cache-control': 'no-store' }

/** The list as `{ machines }` in the mask of `mask`, or the API's error. */
async function listAnswer(maxAge: number, mask: MaskState): Promise<{ status: number; body: unknown }> {
  const answer = await hub.list(maxAge)
  if (!answer.ok) return { status: answer.status, body: answer.body }
  return { status: 200, body: await maskForHub({ machines: answer.machines }, mask) }
}

/**
 * `GET /api/live/stream`: the event stream of one tab. `refresh` is the
 * tab's `prefs.machines.refresh`. The same guard as the proxy.
 */
export function liveStream(request: Request): Response {
  const refused = guard(request)
  if (refused) return refused
  const pace = Number(new URL(request.url).searchParams.get('refresh'))
  const listener: Listener = {
    mask: maskStateOf(request.headers.get('cookie')),
    pace: PACES.has(pace) ? pace : 30,
    send: () => {},
  }
  let heartbeat: ReturnType<typeof setInterval> | undefined
  let closed = false
  const close = () => {
    if (closed) return
    closed = true
    clearInterval(heartbeat)
    hub.remove(listener)
  }
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const write = (text: string) => {
        if (closed) return
        try {
          controller.enqueue(encoder.encode(text))
        } catch {
          close()
        }
      }
      listener.send = (event, data) => write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
      // The browser tries again after 3 s when the stream breaks.
      write(`retry: 3000\n: ${maskStateText(listener.mask)}\n\n`)
      heartbeat = setInterval(() => write(': \n\n'), HEARTBEAT_MS)
      request.signal.addEventListener('abort', close)
      hub.add(listener)
    },
    cancel: close,
  })
  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'x-accel-buffering': 'no',
      ...noStore,
    },
  })
}

/**
 * `GET /api/live/machines`: the list for the browser's machine query, from
 * the hub. `fresh=1` (the cache asked again, after a change): a new read.
 */
export async function liveMachines(request: Request): Promise<Response> {
  const refused = guard(request)
  if (refused) return refused
  if (request.method !== 'GET')
    return errorAnswer(405, 'method_not_allowed', 'the machine list is a GET')
  const fresh = new URL(request.url).searchParams.get('fresh') === '1'
  const { status, body } = await listAnswer(
    fresh ? 0 : FRESH_MS,
    maskStateOf(request.headers.get('cookie')),
  )
  return Response.json(body, { status, headers: noStore })
}

/** The list while the server renders a page: the page's own request decides, as for the proxy. */
export async function machinesForRender(): Promise<{ status: number; body: unknown }> {
  let page: Request | undefined
  try {
    page = getRequest()
  } catch {
    page = undefined
  }
  if (!page) return { status: 403, body: { error: { code: 'no_page', message: 'the list is read in process only while a page renders' } } }
  const host = page.headers.get('host') ?? new URL(page.url).host
  if (!hostAllowed(host))
    return { status: 403, body: { error: { code: 'forbidden_host', message: `this server answers on localhost only, not ${host}` } } }
  return listAnswer(FRESH_MS, maskStateOf(page.headers.get('cookie')))
}
