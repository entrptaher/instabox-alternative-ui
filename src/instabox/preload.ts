// What the route loaders start, and how long they wait for it.
//
// On the server a loader waits for the data the first paint needs, up to a
// budget; whatever is not ready then renders as a skeleton and streams to
// the browser when it arrives. In the browser (a navigation or a preload on
// intent) a loader waits only briefly: the cache usually has the data, and
// the page's skeleton is better than a page that does not change.
import { orgsQuery } from './queries'
import { workspaceOf } from '#/lib/workspace'
import type { QueryClient } from '@tanstack/react-query'
import type { Prefs } from '#/lib/prefs'

const SERVER_BUDGET_MS = 1500
const BROWSER_BUDGET_MS = 300

const isServer = typeof window === 'undefined'

/** Waits for `work` until the budget ends; never throws (a failed query keeps its error for the page). */
export function within(work: Promise<unknown>, ms?: number): Promise<void> {
  const budget = ms ?? (isServer ? SERVER_BUDGET_MS : BROWSER_BUDGET_MS)
  let timer: ReturnType<typeof setTimeout> | undefined
  return Promise.race([
    work.then(
      () => undefined,
      () => undefined,
    ),
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, budget)
    }),
  ]).finally(() => clearTimeout(timer))
}

/** The ID of the workspace the dashboard shows, once the account's orgs are known; undefined if they fail. */
export async function workspaceIdOf(
  queryClient: QueryClient,
  prefs: Prefs,
): Promise<string | undefined> {
  try {
    const orgs = await queryClient.ensureQueryData(orgsQuery)
    return workspaceOf(orgs, prefs.workspace)?.id
  } catch {
    return undefined
  }
}

/**
 * Starts the reads of a workspace page without waiting for them: the page
 * renders its skeleton, and the data streams in or the browser finishes it.
 */
export function startForWorkspace(
  queryClient: QueryClient,
  prefs: Prefs,
  start: (orgId: string) => Promise<unknown> | Array<Promise<unknown>>,
): Promise<void> {
  return workspaceIdOf(queryClient, prefs).then(async (orgId) => {
    if (orgId) await Promise.all([start(orgId)].flat())
  })
}
