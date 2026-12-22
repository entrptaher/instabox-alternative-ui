import { QueryCache, QueryClient } from '@tanstack/react-query'
import { createRouter } from '@tanstack/react-router'
import { setupRouterSsrQueryIntegration } from '@tanstack/react-router-ssr-query'
import { ApiError } from './instabox/client'
import { startLive } from './instabox/live'
import { READ_LIMIT_MS, holdUntilHydrated, lateRead } from './lib/hydration'
import { freezeNow, unfreezeNow } from './lib/now'
import { routeTree } from './routeTree.gen'
import type { DehydratedQuery } from './lib/hydration'

// A new router and a new cache for each request on the server; one of each in the browser.
export function getRouter() {
  const queryClient: QueryClient = new QueryClient({
    defaultOptions: {
      queries: {
        // A window that gets the focus again reads only what is older than this.
        staleTime: 30_000,
      },
      dehydrate: {
        // A finished read goes to the browser with the page, and one still
        // running as its promise: the browser waits for that answer and does
        // not ask again. An error crosses only as an ApiError (status and
        // body, see apiErrorAdapter), never with a stack; the error of a
        // running read does not cross at all: the browser then reads itself.
        shouldDehydrateQuery: (query) =>
          query.state.status === 'success' ||
          (query.state.status === 'pending' && query.state.fetchStatus === 'fetching') ||
          (query.state.status === 'error' && query.state.error instanceof ApiError),
        shouldRedactErrors: () => true,
      },
    },
    queryCache: new QueryCache({
      // Any 401 means the sign-in ended: ask `me` again, which shows the
      // signed-out page.
      onError: (error, query) => {
        if (
          error instanceof ApiError &&
          error.status === 401 &&
          query.queryKey[0] !== 'me'
        )
          queryClient.invalidateQueries({ queryKey: ['me'] })
      },
    }),
  })

  const router = createRouter({
    routeTree,
    context: { queryClient },
    // A link loads its page's data while the pointer rests on it. The loaders
    // use the query cache, which decides what is fresh.
    defaultPreload: 'intent',
    defaultPreloadStaleTime: 0,
    scrollRestoration: true,
    // On a wide screen the page scrolls in the frame, not in the window, and a
    // machine in its pane: a new page starts at its top there too.
    scrollToTopSelectors: ['[data-slot=sidebar-inset]', '[data-scroll-restoration-id=machine]'],
    // One instant for the server's render and the browser's hydration: the
    // relative times are the same text on both sides (src/lib/now.ts).
    // On the server the router dehydrates after its loaders, before it renders.
    dehydrate: () => {
      const renderedAt = Date.now()
      freezeNow(renderedAt)
      router.serverSsr?.onRenderFinished(() => unfreezeNow(renderedAt))
      // The reads that go to the browser are fixed here. One that a loader
      // starts later (after a slow account) could not follow: the browser does it.
      queryClient.prefetchQuery = queryClient.prefetchInfiniteQuery = () => Promise.resolve()
      // The document stays open for the running reads, but not for ever.
      const limit = setTimeout(() => void queryClient.cancelQueries(), READ_LIMIT_MS)
      router.serverSsr?.onCleanup(() => clearTimeout(limit))
      return { renderedAt }
    },
    hydrate: (dehydrated: { renderedAt?: number }) =>
      freezeNow(dehydrated.renderedAt),
  })

  // The queries the server read go to the browser with the page (the answers
  // that come later follow in the same document); the cache's provider wraps the app.
  setupRouterSsrQueryIntegration({ router, queryClient })

  // In the browser: the live stream that keeps the cache current, from the
  // end of hydration on (src/instabox/live.ts). The page itself never polls.
  startLive(queryClient)

  // In the browser: the answer of a read that finished on the server after the
  // HTML was sent enters the cache only after hydration, so that the first
  // render equals the server's skeleton.
  const hydrateQueries = router.options.hydrate
  if (hydrateQueries && typeof window !== 'undefined')
    router.options.hydrate = (dehydrated) => {
      const query = (dehydrated as { query?: { stream?: ReadableStream; initial?: Array<DehydratedQuery> } }).query
      if (!query?.stream) return hydrateQueries(dehydrated)
      const held = {
        ...query,
        initial: query.initial?.map((q) => (q.promise ? { ...q, promise: lateRead(queryClient, q) } : q)),
        stream: holdUntilHydrated(query.stream),
      }
      return hydrateQueries({ ...dehydrated, query: held } as typeof dehydrated)
    }

  return router
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
