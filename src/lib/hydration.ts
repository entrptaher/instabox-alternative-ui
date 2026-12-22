// The end of hydration in the browser. Until then the first render must equal
// the server's HTML: data that streams in later waits for this point
// (src/router.tsx), and the clock shows the server's time (src/lib/now.ts).
import { unfreezeNow } from './now'
import type { DehydratedState, QueryClient } from '@tanstack/react-query'

export type DehydratedQuery = DehydratedState['queries'][number]

/** How long the browser waits for a read that the server started, and how long the server keeps the document open for it. */
export const READ_LIMIT_MS = 10_000

let done = false
let resolve: () => void = () => {}
const finished = new Promise<void>((r) => {
  resolve = r
})

/** Resolves when the first browser render has committed. */
export const afterHydration = (): Promise<void> => finished

export const isHydrated = () => done

/** Called by the first effect of the dashboard's layout (src/routes/_app.tsx), or by the root route where that does not render. */
export function markHydrated() {
  if (done) return
  done = true
  unfreezeNow()
  resolve()
}

/** The same stream, but nothing passes before hydration has ended. */
export function holdUntilHydrated<T>(stream: ReadableStream<T>): ReadableStream<T> {
  const reader = stream.getReader()
  return new ReadableStream<T>({
    async pull(controller) {
      await finished
      const { done: end, value } = await reader.read()
      if (end) controller.close()
      else controller.enqueue(value)
    },
    cancel: (reason) => reader.cancel(reason),
  })
}

/**
 * The answer of a read that still runs on the server, given to the cache after
 * hydration. A read that fails there, or takes too long, is read again by the
 * browser, with the page's own rules for retries and errors; until then the
 * page shows its skeleton.
 */
export async function lateRead(
  queryClient: QueryClient,
  { queryHash, queryKey, promise }: DehydratedQuery,
): Promise<unknown> {
  let limit: ReturnType<typeof setTimeout> | undefined
  try {
    const answer = await Promise.race([
      promise,
      new Promise((_, reject) => {
        limit = setTimeout(reject, READ_LIMIT_MS)
      }),
    ])
    await finished
    return answer
  } catch {
    await finished
    await queryClient.getQueryCache().get(queryHash)?.cancel({ revert: true, silent: true })
    void queryClient.refetchQueries({ queryKey, exact: true, type: 'active' })
    // This wait is canceled: nothing listens any more.
    return new Promise(() => {})
  } finally {
    clearTimeout(limit)
  }
}
