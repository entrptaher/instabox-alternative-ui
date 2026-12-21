// The desktop of a machine: its state, the changes to it, and the short-lived
// link to the official full-screen viewer that the page shows in a frame.
//
// The API reads the desktop's state with a POST (`action: status`), so the
// state is a query whose function posts. The status runs inside the machine,
// and the product never costs the user money by itself: nothing on a timer
// may run in a machine. So the state is read when the user opens the Desktop
// view and after the user's own actions (Install, Start, Take control, Hand
// back, Reload, Refresh); never on a timer while the desktop simply runs.
// Two waits the user asked for are the exceptions: an install the user
// started is followed until it ends, and control the user holds is renewed
// (the API gives it back to the agent 30 s after the holder's last call)
// while the tab is visible.
import {
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { ApiError, api, unwrap } from './client'
import type { Schemas } from './client'

export type Desktop = Schemas['Desktop']
export type DesktopLink = Schemas['DesktopStream']
type Action = NonNullable<Schemas['DesktopRequest']['action']>

/** The official dashboard: where a machine's own page is, for what this app cannot do. */
export const OFFICIAL_MACHINE = (id: string) =>
  `https://dashboard.instabox.sh/machines?open=${encodeURIComponent(id)}`

/** How long a link opens the desktop: an hour to watch, a quarter of an hour to control. */
const TTL = { view: 3600, control: 900 } as const
/** A link is renewed this long before it ends, so that a reload of the viewer always works. */
const RENEW_BEFORE_MS = 60_000

// A refusal stays a refusal; only what the API says may help is tried again.
const retry = (failures: number, error: Error) =>
  typeof window !== 'undefined' &&
  failures < 2 &&
  !(error instanceof ApiError && [401, 403, 404, 409].includes(error.status)) &&
  (!(error instanceof ApiError) || error.retryable)

function post(id: string, action: Action, size?: { width: number; height: number }) {
  return unwrap(
    api.POST('/v1/machines/{id}/desktop', {
      // The API takes no Idempotency-Key here: each action is safe to repeat.
      params: { path: { id } },
      body: { action, ...size },
    }),
  )
}

/** How often control the user holds is renewed: within the API's 30 s. */
export const CONTROL_RENEW_MS = 20_000

/**
 * The desktop's state. `enabled`: the view is on screen, the machine runs and
 * names are not masked. Read once when the view opens (a new mount reads
 * again); then only while an install runs (every 2 s) and while the user
 * holds control (every 20 s, which keeps it). Not on focus, not while the tab
 * is hidden.
 */
export const desktopQuery = (id: string, enabled: boolean) =>
  queryOptions({
    queryKey: ['desktop', id],
    queryFn: () => post(id, 'status'),
    enabled,
    retry,
    staleTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchInterval: (query) => {
      const d = query.state.data
      if (!d || query.state.error) return false
      if (d.installing) return 2_000
      if (d.yours && d.kind !== 'vm' && d.kind !== 'wayland') return CONTROL_RENEW_MS
      return false
    },
  })

/** Install, start, take control, hand back. The answer is the new state, shown at once. */
export function useDesktopAction(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      action,
      size,
    }: {
      action: Exclude<Action, 'status'>
      size?: { width: number; height: number }
    }) => post(id, action, size),
    onSuccess: (desktop) => queryClient.setQueryData(['desktop', id], desktop),
  })
}

/**
 * A link to the official viewer: view-only, or with the user's input when
 * `control`. Made once and renewed a minute before it ends. A viewer opened
 * on a link goes on after the link ends; the renewed link serves a reload,
 * a reconnect and "Open in a new tab". Only the machine's creator can make
 * one: anyone else gets 403.
 */
export const desktopLinkQuery = (id: string, control: boolean, enabled: boolean) =>
  queryOptions({
    queryKey: ['desktop-link', id, control ? 'control' : 'view'],
    queryFn: (): Promise<DesktopLink> =>
      unwrap(
        api.POST('/v1/machines/{id}/desktop/stream', {
          params: { path: { id } },
          body: {
            viewOnly: !control,
            ttlSeconds: control ? TTL.control : TTL.view,
          },
        }),
      ),
    enabled,
    retry,
    // A link is good until it is renewed; a focus or a remount makes no new one.
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchInterval: (query) => {
      const link = query.state.data
      if (!link) return false
      const left = new Date(link.expiresAt).getTime() - Date.now() - RENEW_BEFORE_MS
      return Math.max(5_000, left)
    },
    refetchIntervalInBackground: true,
  })
