// The browser's side of the live hub (src/server/live.server.ts): one event
// stream per tab, while the tab is visible, that keeps the query cache
// current. The page itself does not poll: the machine list, the open machine,
// the sidebar and the command menu all read the cache this stream feeds.
//
// - A hidden tab closes its stream, so that this app's server stops reading
//   the API when no one looks. A tab that is visible again opens it, and gets
//   the whole list at once.
// - The browser's own reconnect brings a broken stream back; the list comes
//   in full after it.
// - The stream starts after hydration, so that the first render equals the
//   server's HTML.
import { useSyncExternalStore } from 'react'
import { ApiError } from './client'
import { afterHydration } from '#/lib/hydration'
import { getPrefs, subscribePrefs } from '#/lib/prefs'
import type { QueryClient } from '@tanstack/react-query'
import type { Machine, Operation } from './client'

export const LIVE_STREAM = '/api/live/stream'
export const LIVE_MACHINES = '/api/live/machines'

/** `live`: the stream is open. `waiting`: it broke and the browser tries again. `off`: the tab is hidden, or it has not started. */
export type LiveState = 'live' | 'waiting' | 'off'

let client: QueryClient | null = null
let source: EventSource | null = null
let pace = -1
let state: LiveState = 'off'
let retry: ReturnType<typeof setTimeout> | undefined
const watchers = new Set<() => void>()

function setState(next: LiveState) {
  if (state === next) return
  state = next
  watchers.forEach((w) => w())
}

/** Opens the live stream of this tab, once; the browser only. Idempotent. */
export function startLive(queryClient: QueryClient) {
  if (typeof window === 'undefined' || client) return
  client = queryClient
  void afterHydration().then(() => {
    document.addEventListener('visibilitychange', sync)
    // A new pace in Preferences: the hub hears it with a new stream.
    subscribePrefs(() => {
      if (source && getPrefs().machines.refresh !== pace) {
        close()
        sync()
      }
    })
    sync()
  })
}

function sync() {
  if (document.visibilityState === 'visible') open()
  else close()
}

function close() {
  clearTimeout(retry)
  source?.close()
  source = null
  setState('off')
}

function open() {
  if (source || !client) return
  pace = getPrefs().machines.refresh
  const es = new EventSource(`${LIVE_STREAM}?refresh=${pace}`)
  source = es
  const on = <T,>(event: string, apply: (data: T) => void) =>
    es.addEventListener(event, (e) => {
      try {
        apply(JSON.parse((e as MessageEvent<string>).data) as T)
      } catch {
        // A damaged event: the next full list repairs the cache.
      }
    })
  on<{ machines: Array<Machine> }>('snapshot', ({ machines }) => applySnapshot(machines))
  on<{ changed: Array<Machine>; removed: Array<string> }>('machines', applyChanges)
  on<{ operation: Operation }>('operation', ({ operation }) => applyOperation(operation))
  on<{ status: number; error: unknown }>('failure', ({ status, error }) => {
    // The sign-in ended: `me` shows the signed-out page (src/router.tsx does the same for any 401).
    if (status === 401) void client?.invalidateQueries({ queryKey: ['me'] })
    client?.setQueryData(['live-failure'], new ApiError(status, { error }))
  })
  es.onopen = () => {
    client?.setQueryData(['live-failure'], null)
    setState('live')
  }
  es.onerror = () => {
    if (es.readyState === EventSource.CLOSED) {
      // Refused (not a break): the browser gives up, so try again a little later.
      source = null
      setState('waiting')
      clearTimeout(retry)
      retry = setTimeout(sync, 10_000)
    } else setState('waiting')
  }
}

// ---------------------------------------------------------------------------
// The cache.

function eachMachineQuery(apply: (id: string) => void) {
  for (const query of client?.getQueryCache().findAll({ queryKey: ['machine'] }) ?? []) {
    const id = query.queryKey[1]
    if (query.queryKey.length === 2 && typeof id === 'string') apply(id)
  }
}

function applySnapshot(machines: Array<Machine>) {
  if (!client) return
  client.setQueryData(['machines'], machines)
  const byId = new Map(machines.map((m) => [m.id, m]))
  eachMachineQuery((id) => {
    const m = byId.get(id)
    if (m) client?.setQueryData(['machine', id], m)
    // Not in the list: deleted, or never there. Its own read says which.
    else void client?.invalidateQueries({ queryKey: ['machine', id], exact: true })
  })
}

function applyChanges({ changed, removed }: { changed: Array<Machine>; removed: Array<string> }) {
  if (!client) return
  const list = client.getQueryData<Array<Machine>>(['machines'])
  if (list) {
    const gone = new Set(removed)
    const byId = new Map(changed.map((m) => [m.id, m]))
    const next = list.filter((m) => !gone.has(m.id)).map((m) => byId.get(m.id) ?? m)
    for (const m of changed) if (!list.some((x) => x.id === m.id)) next.push(m)
    client.setQueryData(['machines'], next)
  }
  for (const m of changed)
    if (client.getQueryData(['machine', m.id]) !== undefined) client.setQueryData(['machine', m.id], m)
  for (const id of removed)
    void client.invalidateQueries({ queryKey: ['machine', id], exact: true })
}

function applyOperation(operation: Operation) {
  if (!client) return
  client.setQueryData(['operation', operation.id], operation)
  if (operation.state === 'succeeded' || operation.state === 'failed')
    // The workspace's count of running machines and its cost.
    void client.invalidateQueries({ queryKey: ['org'] })
}

/** Whether the live stream is open: for a quiet note when it broke. */
export function useLiveState(): LiveState {
  return useSyncExternalStore(
    (w) => {
      watchers.add(w)
      return () => watchers.delete(w)
    },
    () => state,
    () => 'off',
  )
}
