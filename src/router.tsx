import { QueryCache, QueryClient } from '@tanstack/react-query'
import { createRouter } from '@tanstack/react-router'
import { setupRouterSsrQueryIntegration } from '@tanstack/react-router-ssr-query'
import { ApiError } from './instabox/client'
import { freezeNow } from './lib/now'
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
        // An error crosses to the browser only as an ApiError (status and
        // body, see apiErrorAdapter): never another error, with its stack.
        shouldDehydrateQuery: (query) =>
          query.state.status !== 'error' || query.state.error instanceof ApiError,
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
    // The time the server rendered at: the browser shows the same relative
    // times while it hydrates (src/lib/now.ts).
    dehydrate: () => ({ renderedAt: Date.now() }),
    hydrate: (dehydrated: { renderedAt?: number }) =>
      freezeNow(dehydrated.renderedAt),
  })

  // The queries the server read go to the browser with the page (and stream
  // when they finish later); the cache's provider wraps the app.
  setupRouterSsrQueryIntegration({ router, queryClient })

  return router
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
