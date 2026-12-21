// Forwards /api/instabox/* to the instabox API with the CLI's sign-in attached.
//
// The browser calls this server (same origin, no CORS) and never sees the
// access token. Because every forwarded request is authenticated, the guard
// below refuses requests that another site or another local page could send.
import { getRequest } from '@tanstack/react-start/server'
import {
  API_URL,
  getCredential,
  renewCredential,
} from './credentials.server'
import type { Credential } from './credentials.server'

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
// approves). The Host check stops DNS rebinding.
function guard(request: Request): Response | null {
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
  return forward(request)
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
  return forward(request)
}

// The API's answer to a request already allowed: the sign-in attached, renewed once on a 401.
async function forward(request: Request): Promise<Response> {
  const url = upstreamURL(request)
  if (!url)
    return errorResponse(404, 'not_found', 'this path is not forwarded to the instabox API')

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
    return toBrowser(upstream, request.method)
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
