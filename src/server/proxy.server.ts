// Forwards /api/instabox/* to the instabox API with the CLI's sign-in attached.
//
// The browser calls this server (same origin, no CORS) and never sees the
// access token. Because every forwarded request is authenticated, the guard
// below refuses requests that another site or another local page could send.
//
// While names are masked (the preference `mask`, in the request's cookie),
// every answer passes the mask (src/server/mask.ts), the IDs of a request are
// turned back, and nothing can be changed.
import { getRequest } from '@tanstack/react-start/server'
import {
  API_URL,
  getCredential,
  renewCredential,
} from './credentials.server'
import {
  MASK_OFF,
  maskStateOf,
  maskerFor,
  parseMaskStateText,
  registerPeople,
  switchAddress,
  unmaskUrl,
} from './mask'
import type { Credential } from './credentials.server'
import type { MaskState, Masker } from './mask'

export const PROXY_PREFIX = '/api/instabox'

/** The header the UI sends with every request that is not GET or HEAD. */
export const UI_HEADER = 'x-instabox-ui'

const SAFE_METHODS = new Set(['GET', 'HEAD'])

const ALLOWED_HOSTS = new Set([
  'localhost',
  '127.0.0.1',
  '[::1]',
  ...(process.env.INSTABOX_UI_ALLOWED_HOSTS ?? '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean),
])

// Not forwarded to the API: the browser's own context, and what fetch sets itself.
const DROP_REQUEST_HEADERS = new Set([
  'accept-encoding',
  'authorization',
  'connection',
  'content-length',
  'cookie',
  'host',
  'keep-alive',
  'origin',
  'referer',
  'te',
  'transfer-encoding',
  'upgrade',
  'user-agent',
  'x-api-key',
  UI_HEADER,
])

// Not returned to the browser: fetch already decoded the body, and the API's
// cookies and CORS answers are for its own origin.
const DROP_RESPONSE_HEADERS = new Set([
  'connection',
  'content-encoding',
  'content-length',
  'keep-alive',
  'set-cookie',
  'strict-transport-security',
  'transfer-encoding',
])

function errorResponse(
  status: number,
  code: string,
  message: string,
  extra: Record<string, unknown> = {},
) {
  return Response.json(
    {
      error: {
        code,
        message,
        requestId: '',
        retryable: false,
        operationId: null,
        ...extra,
      },
    },
    { status, headers: { 'cache-control': 'no-store' } },
  )
}

const hostnameOf = (host: string) =>
  host.toLowerCase().replace(/:\d+$/, '')

/** Whether a request's Host is one this server answers for (the guard against DNS rebinding). */
export const hostAllowed = (host: string) => ALLOWED_HOSTS.has(hostnameOf(host))

const hostOf = (request: Request) =>
  request.headers.get('host') ?? new URL(request.url).host

const forbiddenHost = (host: string) =>
  errorResponse(
    403,
    'forbidden_host',
    `this server answers on localhost only, not ${host}; add the host to INSTABOX_UI_ALLOWED_HOSTS to allow it`,
  )

// Refuses what this app's own pages never send. A page of another site cannot
// pass: its request names another Origin and Sec-Fetch-Site, and the custom
// header makes the browser ask first (a CORS preflight this server never
// approves). The Host check stops DNS rebinding. The live stream
// (src/server/live.server.ts) passes the same guard.
export function guard(request: Request): Response | null {
  const host = hostOf(request)
  if (!hostAllowed(host)) return forbiddenHost(host)
  const site = request.headers.get('sec-fetch-site')
  if (site && site !== 'same-origin' && site !== 'none')
    return errorResponse(403, 'cross_site', 'cross-site requests are refused')
  const origin = request.headers.get('origin')
  if (origin) {
    let originHost = ''
    try {
      originHost = new URL(origin).host
    } catch {
      // "null" and other opaque origins
    }
    if (originHost.toLowerCase() !== host.toLowerCase())
      return errorResponse(403, 'cross_site', 'cross-origin requests are refused')
  }
  if (
    !SAFE_METHODS.has(request.method) &&
    request.headers.get(UI_HEADER) !== '1'
  )
    return errorResponse(
      403,
      'missing_ui_header',
      `requests that change something need the "${UI_HEADER}: 1" header`,
    )
  return null
}

// The API URL a request maps to, or null when the path is not forwarded.
function upstreamURL(request: Request): URL | null {
  const { pathname, search } = new URL(request.url)
  if (!pathname.startsWith(PROXY_PREFIX + '/')) return null
  const url = new URL(API_URL + pathname.slice(PROXY_PREFIX.length) + search)
  if (url.origin !== new URL(API_URL).origin) return null
  // Only the versioned API, and not its sign-in routes: signing out or
  // refreshing here would end the CLI's own session.
  if (!url.pathname.startsWith('/v1/')) return null
  if (url.pathname.startsWith('/v1/auth/')) return null
  return url
}

function upstreamHeaders(request: Request, credential: Credential) {
  const headers = new Headers()
  for (const [name, value] of request.headers) {
    if (DROP_REQUEST_HEADERS.has(name)) continue
    if (name.startsWith('sec-') || name.startsWith('x-forwarded-')) continue
    headers.set(name, value)
  }
  headers.set('authorization', `Bearer ${credential.token}`)
  headers.set('user-agent', 'instabox-alternative-ui')
  return headers
}

function toBrowser(upstream: Response, method: string) {
  const headers = new Headers()
  for (const [name, value] of upstream.headers) {
    if (DROP_RESPONSE_HEADERS.has(name)) continue
    if (name.startsWith('access-control-')) continue
    headers.set(name, value)
  }
  headers.set('cross-origin-resource-policy', 'same-origin')
  const empty =
    method === 'HEAD' || upstream.status === 204 || upstream.status === 304
  return new Response(empty ? null : upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers,
  })
}

/** `/api/instabox/v1/...` from the browser: the guard, then the API. */
export async function proxyInstabox(request: Request): Promise<Response> {
  const refused = guard(request)
  if (refused) return refused
  if (new URL(request.url).pathname === SWITCH_PATH) return switchMask(request)
  const mask = maskStateOf(request.headers.get('cookie'))
  if (mask.on && !SAFE_METHODS.has(request.method))
    return errorResponse(
      403,
      'names_masked',
      'Nothing can be changed while names are masked.',
      { hint: 'Show real names, then try again.' },
    )
  return forward(request, mask)
}

/**
 * The API client's transport while the server renders a page: the same
 * forwarding, in this process, with no HTTP call to this server. The page's
 * own request decides: another Host gets no data (the proxy's rule), and a
 * render only reads. Nothing of the page's request (cookies, headers) is sent on.
 */
export function fetchForRender(request: Request): Promise<Response> {
  let page: Request | undefined
  try {
    page = getRequest()
  } catch {
    page = undefined
  }
  if (!page)
    return Promise.resolve(
      errorResponse(403, 'no_page', 'the API is read in process only while a page renders'),
    )
  const host = hostOf(page)
  if (!hostAllowed(host)) return Promise.resolve(forbiddenHost(host))
  if (!SAFE_METHODS.has(request.method))
    return Promise.resolve(
      errorResponse(403, 'read_only_render', 'a page render only reads'),
    )
  return forward(request, maskStateOf(page.headers.get('cookie')))
}

// ---------------------------------------------------------------------------
// The name mask.

/** `GET` with `from`, `to` (`off` or `on.<seed>`), `href` and `workspace`: the page's address and workspace under the new state. */
export const SWITCH_PATH = `${PROXY_PREFIX}/_mask`

async function switchMask(request: Request): Promise<Response> {
  if (request.method !== 'GET')
    return errorResponse(405, 'method_not_allowed', 'the switch of the mask is a GET')
  const query = new URL(request.url).searchParams
  const from = parseMaskStateText(query.get('from'))
  const to = parseMaskStateText(query.get('to'))
  if (!from || !to)
    return errorResponse(400, 'bad_request', '"from" and "to" are "off" or "on.<seed>"')
  let href = query.get('href') ?? '/'
  // Only a path of this site.
  if (!href.startsWith('/') || href.startsWith('//') || href.includes('\\')) href = '/'
  for (const state of [from, to]) if (state.on) await primed(maskerFor(state.seed))
  return Response.json(switchAddress(href, query.get('workspace') ?? '', from, to), {
    headers: { 'cache-control': 'no-store' },
  })
}

// The mask learns the account's people, names and IDs before it masks the
// first answer of a set, so that a name is masked the same way whatever page
// reads it first, also inside free text (a log line, an error message).
const PRIME_FOR_MS = 10 * 60_000
const primedAt = new WeakMap<Masker, number>()
const priming = new WeakMap<Masker, Promise<void>>()

async function readRaw(path: string): Promise<unknown> {
  try {
    const res = await forward(new Request(`http://prime.invalid${PROXY_PREFIX}${path}`), MASK_OFF)
    return res.ok ? await res.json() : null
  } catch {
    return null
  }
}

async function prime(masker: Masker) {
  const [me, orgs] = await Promise.all([readRaw('/v1/me'), readRaw('/v1/orgs')])
  const orgIds = ((orgs as { orgs?: Array<{ id?: unknown }> } | null)?.orgs ?? [])
    .map((o) => o.id)
    .filter((id): id is string => typeof id === 'string')
    .slice(0, 20)
  const reads = await Promise.all(
    [
      '/v1/machines',
      '/v1/snapshots',
      '/v1/ports',
      '/v1/support/tickets',
      ...orgIds.flatMap((id) =>
        ['members', 'invites', 'keys', 'secrets', 'github/installations', 'github/jobs', 'webhooks'].map(
          (r) => `/v1/orgs/${id}/${r}`,
        ),
      ),
    ].map(readRaw),
  )
  const all = [me, orgs, ...reads]
  // People first: a person's name inside a machine's name is masked as that person.
  all.forEach(registerPeople)
  for (const answer of all) if (answer) masker.json(answer)
}

function primed(masker: Masker): Promise<void> {
  const at = primedAt.get(masker)
  const running = priming.get(masker)
  if (running) return at ? Promise.resolve() : running
  if (at && Date.now() - at < PRIME_FOR_MS) return Promise.resolve()
  const done = prime(masker)
    .catch(() => {})
    .then(() => {
      primedAt.set(masker, Date.now())
      priming.delete(masker)
    })
  priming.set(masker, done)
  // Once primed, a newer learning runs behind the answers instead of before them.
  return at ? Promise.resolve() : done
}

/** An answer of the API as the mask shows it: JSON and text are masked, other bodies pass. */
async function maskAnswer(response: Response, masker: Masker): Promise<Response> {
  const headers = new Headers(response.headers)
  // The browser must not match a masked answer with a real one.
  headers.delete('etag')
  headers.delete('last-modified')
  const location = headers.get('location')
  if (location) headers.set('location', masker.text(location))
  const init = { status: response.status, statusText: response.statusText, headers }
  if (!response.body) return new Response(null, init)
  const type = headers.get('content-type') ?? ''
  if (/json/i.test(type)) {
    const text = await response.text()
    try {
      return new Response(JSON.stringify(masker.json(JSON.parse(text))), init)
    } catch {
      return new Response(masker.text(text), init)
    }
  }
  if (/^text\//i.test(type)) return new Response(masker.text(await response.text()), init)
  return new Response(response.body, init)
}

// Reads that run inside the machine: the process list is an exec, and the file
// routes read its disk. The API first resumes a machine that paused itself for
// idleness, and a machine that runs costs money. So such a read goes out only
// when the machine already runs; for any other state, and when the state is
// not known, the dashboard answers 409 itself. A machine is resumed only by
// the user's own Resume or Start.
const WAKES = /^\/v1\/machines\/([^/]+)\/(?:processes|files|files\/content)$/
const STATE_FOR_MS = 2_000
const stateSeen = new Map<string, { running: boolean; at: number }>()

async function runs(machine: string): Promise<boolean> {
  const seen = stateSeen.get(machine)
  if (seen && Date.now() - seen.at < STATE_FOR_MS) return seen.running
  // The machine's own record never wakes it.
  const record = (await readRaw(`/v1/machines/${encodeURIComponent(machine)}`)) as {
    state?: string
  } | null
  const running = record?.state === 'running'
  if (stateSeen.size > 500) stateSeen.clear()
  stateSeen.set(machine, { running, at: Date.now() })
  return running
}

// ---------------------------------------------------------------------------
// For the live hub (src/server/live.server.ts): it reads the machine list,
// machine records and operations, never anything that runs in a machine.

const HUB_READS = /^\/v1\/(?:machines(?:\?.*)?|machines\/[^/?]+|operations\/[^/?]+(?:\?.*)?)$/

/** One read of the API for the live hub, with the sign-in and no mask. Only the list, a machine and an operation. */
export function readForHub(path: string, signal?: AbortSignal): Promise<Response> {
  if (!HUB_READS.test(path))
    return Promise.resolve(errorResponse(404, 'not_found', 'the live hub does not read this path'))
  return forward(new Request(`http://hub.invalid${PROXY_PREFIX}${path}`, { signal }), MASK_OFF)
}

/** A value as the mask of `state` shows it: the same mask as every answer of the proxy. */
export async function maskForHub<T>(value: T, state: MaskState): Promise<T> {
  if (!state.on) return value
  const masker = maskerFor(state.seed)
  await primed(masker)
  return masker.json(value) as T
}

/** An error answer in the proxy's form. */
export const errorAnswer = errorResponse

// The API's answer to a request already allowed: the sign-in attached, renewed once on a 401.
async function forward(request: Request, mask: MaskState): Promise<Response> {
  let url = upstreamURL(request)
  if (!url)
    return errorResponse(404, 'not_found', 'this path is not forwarded to the instabox API')
  const masker = mask.on ? maskerFor(mask.seed) : null
  if (masker) {
    await primed(masker)
    url = unmaskUrl(url, masker)
    // A name turned back must not lead out of the versioned API.
    if (!url.pathname.startsWith('/v1/') || url.pathname.startsWith('/v1/auth/'))
      return errorResponse(404, 'not_found', 'this path is not forwarded to the instabox API')
  }

  // The dashboard never wakes a machine by reading it (see `runs`).
  const wakes = SAFE_METHODS.has(request.method) ? WAKES.exec(url.pathname) : null
  if (wakes && !(await runs(decodeURIComponent(wakes[1]))))
    return errorResponse(
      409,
      'machine_not_running',
      'The machine is not running. This read would resume it, so the dashboard did not send it.',
      { hint: 'Resume the machine, then read again.' },
    )

  let credential = await getCredential()
  if (!credential)
    return errorResponse(
      401,
      'cli_signed_out',
      'the instabox CLI is not signed in on this computer',
      { hint: 'run "instabox login" in a terminal' },
    )

  // Read once so that the request can be sent again after a token renewal.
  const body = SAFE_METHODS.has(request.method)
    ? undefined
    : await request.arrayBuffer()

  const send = (c: Credential) =>
    fetch(url, {
      method: request.method,
      headers: upstreamHeaders(request, c),
      body: body && body.byteLength > 0 ? body : undefined,
      redirect: 'manual',
      signal: request.signal,
    })

  try {
    let upstream = await send(credential)
    if (upstream.status === 401) {
      const renewed = await renewCredential(credential)
      if (renewed) {
        await upstream.body?.cancel()
        credential = renewed
        upstream = await send(credential)
      }
    }
    const answer = toBrowser(upstream, request.method)
    return masker ? await maskAnswer(answer, masker) : answer
  } catch (e) {
    if (request.signal.aborted) return new Response(null, { status: 499 })
    return errorResponse(
      502,
      'upstream_unreachable',
      `could not reach ${API_URL}: ${e instanceof Error ? e.message : String(e)}`,
      { retryable: true },
    )
  }
}
