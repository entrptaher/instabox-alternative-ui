import { QueryCache, QueryClient } from '@tanstack/react-query'
import { createRouter } from '@tanstack/react-router'
import { setupRouterSsrQueryIntegration } from '@tanstack/react-router-ssr-query'
import { ApiError } from './instabox/client'
import { startLive } from './instabox/live'
import { holdUntilHydrated } from './lib/hydration'
import { freezeNow, unfreezeNow } from './lib/now'
import { routeTree } from './routeTree.gen'

// A new router and a new cache for each request on the server; one of each in the browser.
export function getRouter() {
  const queryClient: QueryClient = new QueryClient({
    defaultOptions: {
      queries: {
        // A window that gets the focus again reads only what is older than this.
        staleTime: 30_000,
      },
      dehydrate: {
        // Only a finished read goes to the browser: one still running would
        // finish there before React hydrates, and the browser's first render
        // would differ from the server's skeleton. An error crosses only as
        // an ApiError (status and body, see apiErrorAdapter), never with a stack.
        shouldDehydrateQuery: (query) =>
          query.state.status === 'success' ||
          (query.state.status === 'error' && query.state.error instanceof ApiError),
        shouldRedactErrors: (error) => !(error instanceof ApiError),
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
    // One instant for the server's render and the browser's hydration: the
    // relative times are the same text on both sides (src/lib/now.ts).
    // On the server the router dehydrates after its loaders, before it renders.
    dehydrate: () => {
      const renderedAt = Date.now()
      freezeNow(renderedAt)
      router.serverSsr?.onRenderFinished(() => unfreezeNow(renderedAt))
      return { renderedAt }
    },
    hydrate: (dehydrated: { renderedAt?: number }) =>
      freezeNow(dehydrated.renderedAt),
  })

  // The queries the server read go to the browser with the page (and stream
  // when they finish later); the cache's provider wraps the app.
  setupRouterSsrQueryIntegration({ router, queryClient })

  // In the browser: the live stream that keeps the cache current, from the
  // end of hydration on (src/instabox/live.ts). The page itself never polls.
  startLive(queryClient)

  // In the browser: a read that finished on the server after the HTML was
  // sent streams in, but it enters the cache only after hydration, for the
  // same reason. Until then the page shows the server's skeleton.
  const hydrateQueries = router.options.hydrate
  if (hydrateQueries && typeof window !== 'undefined')
    router.options.hydrate = (dehydrated) => {
      const query = (dehydrated as { query?: { stream?: ReadableStream } }).query
      if (!query?.stream) return hydrateQueries(dehydrated)
      const held = { ...query, stream: holdUntilHydrated(query.stream) }
      return hydrateQueries({ ...dehydrated, query: held } as typeof dehydrated)
    }

  return router
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
