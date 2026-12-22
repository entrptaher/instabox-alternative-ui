import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Outlet, createFileRoute } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { AppSidebar } from '#/components/app-sidebar'
import { BrandMark } from '#/components/brand-mark'
import { CommandMenu } from '#/components/command-menu'
import { Spinner, TITLE } from '#/components/kit'
import { SignedOut } from '#/components/signed-out'
import { Button } from '#/components/ui/button'
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from '#/components/ui/sidebar'
import { Toaster } from '#/components/ui/sonner'
import { TooltipProvider } from '#/components/ui/tooltip'
import { ApiError, errorMessage } from '#/instabox/client'
import { startForWorkspace, within } from '#/instabox/preload'
import { meQuery, orgsQuery } from '#/instabox/queries'
import { usageQuery } from '#/instabox/snapshot-usage-queries'
import { useListTrail } from '#/lib/back-to-list'
import { DashboardContext } from '#/lib/dashboard'
import { markHydrated } from '#/lib/hydration'
import { setPrefs, usePref } from '#/lib/prefs'
import { useWorkspace } from '#/lib/workspace'

// The layout of every dashboard page: it waits for the account, shows the
// signed-out page while the CLI has no sign-in, and frames the page.
export const Route = createFileRoute('/_app')({
  // The account and its workspaces, for the first paint. A failure stays in
  // the query and renders as the signed-out page or the error below.
  loader: ({ context: { queryClient, prefs } }) => {
    // The month's cost in the navigation: started, not waited for.
    void startForWorkspace(queryClient, prefs, (orgId) =>
      queryClient.prefetchQuery(usageQuery(orgId)),
    )
    return within(
      Promise.all([
        queryClient.prefetchQuery(meQuery),
        queryClient.prefetchQuery(orgsQuery),
      ]),
    )
  },
  component: AppLayout,
})

const changeNavOpen = (open: boolean) =>
  setPrefs((prefs) => ({ ...prefs, sidebar: open ? 'open' : 'rail' }))

function AppLayout() {
  // The layout and its page hydrate as one, after the shell: their first
  // render matched the server's, whatever they show. The clock moves again,
  // and the reads that finished on the server later enter the cache.
  useEffect(markHydrated, [])
  useListTrail()
  return (
    <TooltipProvider delayDuration={200}>
      <AppState />
    </TooltipProvider>
  )
}

function AppState() {
  const queryClient = useQueryClient()
  const me = useQuery(meQuery)
  const orgs = useQuery({ ...orgsQuery, enabled: me.isSuccess })
  const org = useWorkspace(orgs.data)

  const signedOut = me.error instanceof ApiError && me.error.status === 401

  // After a new sign-in, which may be another account, read everything again.
  const wasSignedOut = useRef(false)
  useEffect(() => {
    if (wasSignedOut.current && !signedOut) queryClient.invalidateQueries()
    wasSignedOut.current = signedOut
  }, [signedOut, queryClient])

  const navOpen = usePref('sidebar') === 'open'

  const [commandOpen, setCommandOpen] = useState(false)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey)) return
      // Ctrl+K belongs to the shell (kill to end of line) while the terminal has focus.
      const inTerminal = event.target instanceof Element && event.target.closest('.xterm')
      if (inTerminal && !event.metaKey) return
      event.preventDefault()
      setCommandOpen((open) => !open)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  if (signedOut) return <SignedOut />

  const error = me.error ?? orgs.error
  if (error && !(me.data && orgs.data))
    return (
      <div className="flex min-h-dvh items-center justify-center p-6">
        <div role="alert" className="w-full max-w-sm">
          <h1 className={TITLE}>The dashboard did not load</h1>
          <p className="mt-2 text-muted-foreground">{errorMessage(error)}</p>
          <Button
            variant="outline"
            className="mt-6"
            onClick={() => {
              me.refetch()
              orgs.refetch()
            }}
          >
            Try again
          </Button>
        </div>
      </div>
    )

  if (!me.data || !orgs.data || !org)
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <div role="status" aria-label="Loading" className="flex">
          <Spinner className="size-4 text-subtle-foreground" />
        </div>
      </div>
    )

  return (
    <DashboardContext value={{ me: me.data, orgs: orgs.data, org }}>
      {/* From md up: the rail on the frame, and the page in one window that scrolls inside itself. */}
      <SidebarProvider
        open={navOpen}
        onOpenChange={changeNavOpen}
        className="md:h-dvh md:overflow-hidden"
      >
        <AppSidebar onSearch={() => setCommandOpen(true)} />
        <SidebarInset className="min-w-0 md:my-2 md:mr-2 md:h-[calc(100dvh-1rem)] md:overflow-y-auto md:rounded-(--radius-shell) md:shadow-card">
          <header className="flex h-14 shrink-0 items-center gap-1 border-b border-border px-1 md:hidden">
            <SidebarTrigger aria-label="Open the navigation" className="size-10" />
            <span className="flex items-center gap-2">
              <BrandMark />
              <span className="font-medium tracking-[-0.02em]">instabox</span>
            </span>
          </header>
          <Outlet />
        </SidebarInset>
      </SidebarProvider>
      <CommandMenu open={commandOpen} onOpenChange={setCommandOpen} />
      <Toaster position="bottom-right" />
    </DashboardContext>
  )
}
