// The typed client of the instabox API. Its types are generated from the API's
// own OpenAPI document (`pnpm gen:api`), and every call goes to this app's
// server, which forwards it (src/server/proxy.server.ts). While the server
// renders a page, the same forwarding runs in process, with no HTTP call.
import { createSerializationAdapter } from '@tanstack/react-router'
import { createIsomorphicFn } from '@tanstack/react-start'
import createClient from 'openapi-fetch'
import type { components, paths } from './schema'

export type Schemas = components['schemas']
export type Machine = Schemas['Machine']
export type MachineState = Schemas['MachineState']
export type MachineSpec = Schemas['MachineSpec']
export type Me = Schemas['Me']
export type Org = Schemas['Org']
export type Operation = Schemas['Operation']
export type Template = Schemas['Template']

export class ApiError extends Error {
  status: number
  code: string
  hint: string
  requestId: string
  retryable: boolean

  constructor(status: number, body: unknown) {
    const e = ((body as { error?: Partial<Schemas['Error']> } | undefined)
      ?.error ?? {}) as Partial<Schemas['Error']>
    super(e.message || `HTTP ${status}`)
    this.name = 'ApiError'
    this.status = status
    this.code = e.code ?? ''
    this.hint = e.hint ?? ''
    this.requestId = e.requestId ?? ''
    this.retryable = e.retryable === true
  }
}

/** An ApiError crosses from the server render to the browser as its status and body: no stack. */
export const apiErrorAdapter = createSerializationAdapter({
  key: 'instabox-api-error',
  test: (value): value is ApiError => value instanceof ApiError,
  toSerializable: (e: ApiError) => ({
    status: e.status,
    error: {
      code: e.code,
      message: e.message,
      hint: e.hint,
      requestId: e.requestId,
      retryable: e.retryable,
    },
  }),
  fromSerializable: (v) => new ApiError(v.status, { error: v.error }),
})

const PREFIX = '/api/instabox'

// The browser calls this app's proxy. The server calls the forwarding code
// itself (the base URL's host is never contacted); the import stays out of
// the browser's bundle.
const transport = createIsomorphicFn()
  .server(() => ({
    baseUrl: `http://render.invalid${PREFIX}`,
    fetch: (request: Request) =>
      import('#/server/proxy.server').then((m) => m.fetchForRender(request)),
  }))
  .client(() => ({ baseUrl: PREFIX, fetch: undefined }))

export const api = createClient<paths>({
  ...transport(),
  cache: 'no-store',
})

api.use({
  onRequest({ request }) {
    // The server refuses a changing request without it (its cross-site guard).
    if (request.method !== 'GET' && request.method !== 'HEAD')
      request.headers.set('x-instabox-ui', '1')
    return request
  },
  async onResponse({ response }) {
    // While names are masked the server refuses every change: say so once,
    // with the way out, before the page can say that its change failed.
    if (typeof window !== 'undefined' && response.status === 403) {
      const body = (await response.clone().json().catch(() => null)) as {
        error?: { code?: string; message?: string }
      } | null
      if (body?.error?.code === 'names_masked')
        await showMaskedNotice(body.error.message ?? '').catch(() => {})
    }
    return response
  },
})

let quieted = false

/** The one notice of a refused change: the page's own "Could not …" with the same reason does not show. */
async function showMaskedNotice(reason: string) {
  const [{ toast }, { switchMask }] = await Promise.all([
    import('sonner'),
    import('#/lib/prefs'),
  ])
  const id = 'names-masked'
  // Every page reports a failed change with `toast.error` and the server's reason: here is the
  // one place that all of them pass.
  if (!quieted && reason) {
    quieted = true
    const error = toast.error
    toast.error = (title, data) =>
      [title, data?.description].some((text) => typeof text === 'string' && text.includes(reason))
        ? id
        : error(title, data)
  }
  toast('Names are hidden, so nothing can change.', {
    id,
    action: {
      label: 'Show names',
      onClick: () =>
        void switchMask('off').catch((e: unknown) =>
          toast.error('Could not show the names', { description: errorMessage(e) }),
        ),
    },
  })
}

/** The data of an openapi-fetch call, or an ApiError thrown. */
export async function unwrap<T>(
  call: Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<T> {
  let result
  try {
    result = await call
  } catch (e) {
    throw new ApiError(0, {
      error: {
        code: 'network',
        message: `network error: ${e instanceof Error ? e.message : String(e)}`,
        retryable: true,
      },
    })
  }
  if (!result.response.ok)
    throw new ApiError(result.response.status, result.error)
  return result.data as T
}

/**
 * Whether a failed read is tried again: twice, when the API says it may help.
 * Never while the server renders: a page has a budget, and the browser tries
 * again itself.
 */
export const retryRead = (failures: number, error: Error) =>
  typeof window !== 'undefined' &&
  failures < 2 &&
  (!(error instanceof ApiError) || error.retryable)

/** A new `Idempotency-Key`: every request that changes something needs one. */
export const idempotencyKey = () => `altui-${crypto.randomUUID()}`

export const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : String(e)
