import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRouteWithContext,
} from '@tanstack/react-router'
import { useEffect } from 'react'
import {
  DEFAULT_PREFS,
  PrefsProvider,
  carryOverLegacyPrefs,
  htmlAttrs,
  loadPrefs,
  usePrefs,
} from '#/lib/prefs'
import { afterHydration, markHydrated } from '#/lib/hydration'
import { LayoutsProvider, loadLayouts } from '#/lib/layouts'
import type { QueryClient } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import appCss from '../styles.css?url'

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  // The preferences of the request's cookie on the server, the current ones
  // in the browser: every loader and the <html> element render with them.
  // The same for the arrangements of the pages' tiles.
  beforeLoad: async () => {
    const [prefs, layouts] = await Promise.all([loadPrefs(), loadLayouts()])
    return { prefs, layouts }
  },
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'instabox' },
    ],
    links: [
      { rel: 'stylesheet', href: appCss },
      { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
    ],
  }),
  shellComponent: RootDocument,
  component: Root,
})

function RootDocument({ children }: { children: ReactNode }) {
  const context = Route.useRouteContext()
  return (
    <PrefsProvider value={context.prefs ?? DEFAULT_PREFS}>
      <LayoutsProvider value={context.layouts ?? {}}>
        <Html>{children}</Html>
      </LayoutsProvider>
    </PrefsProvider>
  )
}

// The attributes follow a change of the preferences at once (setPrefs sets
// them too, so that no render has to happen first).
function Html({ children }: { children: ReactNode }) {
  const prefs = usePrefs()
  return (
    <html lang="en" {...htmlAttrs(prefs)}>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}

/** Where the dashboard's layout does not render, hydration ends this long after the shell's. */
const NO_LAYOUT_MS = 5_000

function Root() {
  useEffect(() => {
    // Only the shell has hydrated here: React hydrates the page inside
    // <Outlet> later, and the layout marks the end (src/routes/_app.tsx).
    // An unknown address, or an error in place of the layout, has no such
    // mark: then this one. It is never cleared before the end, so it also
    // comes after an error that took the shell away.
    const late = setTimeout(markHydrated, NO_LAYOUT_MS)
    void afterHydration().then(() => {
      clearTimeout(late)
      carryOverLegacyPrefs()
    })
  }, [])
  return <Outlet />
}
