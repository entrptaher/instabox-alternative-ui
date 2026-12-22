import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import { ChevronLeft, Ellipsis, LogOut, Play, Save } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Empty, ErrorNote, Loading, Spinner, StateDot, TITLE } from '#/components/kit'
import {
  DeleteMachineAlert,
  ForkDialog,
  LABEL,
  LifecycleButton,
  SaveSnapshotDialog,
  blockedStart,
  copyText,
  useLifecycle,
  wakeOf,
} from '#/components/machine/actions'
import { FILES_TILES, FilesView } from '#/components/machine/files'
import { LOGS_TILES, LogsView } from '#/components/machine/logs'
import { Overview, useOverviewTiles } from '#/components/machine/overview'
import { columnsFor } from '#/components/machine/overview-layout'
import { ReadsProvider } from '#/components/machine/parts'
import { isMachineSection } from '#/components/machine/sections'
import { MachineSettings } from '#/components/machine/settings'
import { MachineSwitcher } from '#/components/machine/switcher'
import { DesktopView } from '#/components/machine/desktop-view'
import { TerminalDock } from '#/components/machine/terminal-dock-client'
import { TilesMenu, useTiles } from '#/components/tiles'
import { DockZen, ZenEmpty, useZenPreset } from '#/components/machine/zen'
import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#/components/ui/tabs'
import { Tooltip, TooltipContent, TooltipTrigger } from '#/components/ui/tooltip'
import { ApiError } from '#/instabox/client'
import { machineQuery } from '#/instabox/machine-queries'
import { loadMachinePage } from '#/instabox/machine-overview-queries'
import { actionsFor, machinesQuery } from '#/instabox/queries'
import { useBackToList } from '#/lib/back-to-list'
import { useDashboard } from '#/lib/dashboard'
import { storeValue, useStoredValue } from '#/lib/layouts'
import { useMachinesView } from '#/lib/machines-view'
import { usePref } from '#/lib/prefs'
import { noteRecent } from '#/lib/recent'
import { cn } from '#/lib/utils'
import { selectWorkspace } from '#/lib/workspace'
import type { ReactNode, RefObject } from 'react'
import type { PaneColumns } from '#/components/machine/overview-layout'
import type { Machine } from '#/instabox/client'
import type { MachineSection } from '#/components/machine/sections'
import type { MachineAction } from '#/instabox/queries'

// The views of a machine. The Overview holds what one watches, in tiles;
// Settings what one changes, in sections; the Desktop, Files and Logs need
// the whole pane.
const VIEWS = [
  ['overview', 'Overview'],
  ['desktop', 'Desktop'],
  ['files', 'Files'],
  ['logs', 'Logs'],
  ['settings', 'Settings'],
] as const

export type MachineView = (typeof VIEWS)[number][0]

const isView = (v: unknown): v is MachineView => VIEWS.some(([t]) => t === v)

export const Route = createFileRoute('/_app/machines/$id')({
  loader: loadMachinePage,
  // The Overview is the default and is left out of the address, except where
  // the user opens machines on the view they had last. `terminal` is the tab
  // of old links: the page opens with the terminal open. The old tabs
  // Details, Metrics and Ports are tiles of the Overview. `section`: the open
  // section of Settings; its first one is left out.
  validateSearch: (
    search: Record<string, unknown>,
  ): { tab?: MachineView | 'terminal'; section?: MachineSection } => ({
    ...((isView(search.tab) || search.tab === 'terminal') && { tab: search.tab }),
    ...(search.tab === 'settings' && isMachineSection(search.section) && { section: search.section }),
  }),
  component: MachinePage,
})

function MachinePage() {
  const { id } = Route.useParams()
  const search = Route.useSearch()
  const { org } = useDashboard()
  const back = useBackToList('/machines', useMachinesView())
  const queryClient = useQueryClient()
  const machine = useQuery({
    ...machineQuery(id),
    // From the machine list, so the page shows at once; the machine itself is read too.
    placeholderData: () =>
      queryClient.getQueryData<Array<Machine>>(['machines'])?.find((m) => m.id === id),
  })

  // The view: the address's; else, when the user chose so, the one they had last.
  const open = usePref('machine').open
  const last = useStoredValue('machineview')
  const current: MachineView = isView(search.tab)
    ? search.tab
    : !search.tab && open === 'last' && isView(last)
      ? last
      : 'overview'
  // The view that opened by itself goes into the address, so that Back comes back to it.
  const navigate = Route.useNavigate()
  const unnamed = !search.tab && open === 'last'
  useEffect(() => {
    if (unnamed) navigate({ search: { tab: current }, replace: true, resetScroll: false })
  }, [unnamed, current, navigate])
  useEffect(() => {
    if (!unnamed) storeValue('machineview', current)
  }, [unnamed, current])
  // Deleted while the page is open: the old data must not stay on screen.
  const gone = machine.error instanceof ApiError && machine.error.status === 404

  // A workspace of one machine has nothing to switch to: no list. The
  // machines of the workspace count, not the filtered view. While they load,
  // the list keeps its place, so that a longer list does not move the pane.
  const orgId = machine.data?.orgId ?? org.id
  const machines = useQuery(machinesQuery)
  const list =
    !machines.data ||
    machines.data.filter((m) => m.orgId === orgId && m.state !== 'deleted').length > 1
  const zen = useZenPreset()

  return (
    // 3.5rem: the top bar of the shell below md. From md up it fills the app window.
    <div className="flex h-[calc(100dvh-3.5rem)] md:h-full">
      {/* Zen: the terminal or the desktop alone, without the list. */}
      {list && !zen && <MachineSwitcher currentId={id} orgId={orgId} tab={current} section={search.section} />}
      {/* `group/pane`: a full-size terminal hides the views (see TerminalDock). */}
      <section className="group/pane flex min-w-0 flex-1 flex-col">
        {machine.data && !gone ? (
          <MachineWorkspace
            machine={machine.data}
            view={current}
            section={search.section}
            openTerminal={search.tab === 'terminal'}
            list={list}
          />
        ) : (
          <>
            <PaneHeader list={list} />
            <div className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto">
              {gone ? (
                <Empty title="No such machine">
                  <Link {...back.link} className="rounded-sm text-brand hover:underline">
                    Back to machines
                  </Link>
                </Empty>
              ) : machine.isPending ? (
                <Loading />
              ) : (
                <ErrorNote error={machine.error} onRetry={() => machine.refetch()} />
              )}
            </div>
          </>
        )}
      </section>
    </div>
  )
}

/** The one row at the top of the pane; the back link shows while the list beside it is hidden. */
function PaneHeader({
  list,
  children,
}: {
  /** The list of machines is beside the pane from `lg` up. */
  list: boolean
  children?: ReactNode
}) {
  const back = useBackToList('/machines', useMachinesView())
  return (
    <header className="flex h-14 flex-none items-center border-b border-border px-4">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              asChild
              variant="ghost"
              size="icon-sm"
              className={cn('-ml-2 flex-none text-muted-foreground hover:text-foreground', list && 'lg:hidden')}
            >
              <Link {...back.link} aria-label="Machines">
                <ChevronLeft aria-hidden />
              </Link>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Machines</TooltipContent>
        </Tooltip>
        {children}
      </div>
    </header>
  )
}

/** The width of an element, in px; 0 until it is measured in the browser. */
function useWidth(ref: RefObject<HTMLElement | null>) {
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const check = () => setWidth(el.getBoundingClientRect().width)
    check()
    const observer = new ResizeObserver(check)
    observer.observe(el)
    return () => observer.disconnect()
  }, [ref])
  return width
}

/**
 * The columns of the Overview, from the width of the pane's content (it
 * changes with the dock and the list). The server renders with the count the
 * pane had last, so that nothing moves after the load.
 */
function usePaneColumns(width: number): PaneColumns {
  const stored = useStoredValue('machinepane')
  const measured: PaneColumns | null = width ? columnsFor(width) : null
  useEffect(() => {
    if (measured) storeValue('machinepane', String(measured))
  }, [measured])
  return measured ?? (stored === '1' ? 1 : stored === '2' ? 2 : 3)
}

// The header's buttons that go into "More" when the header is narrow.
const HEADER_WIDE = 760
const HEADER_MIDDLE = 600

function MachineWorkspace({
  machine,
  view,
  section,
  openTerminal,
  list,
}: {
  machine: Machine
  view: MachineView
  section?: MachineSection
  openTerminal: boolean
  list: boolean
}) {
  // A machine opened by its address can be of another workspace than the one
  // the sidebar shows: show its workspace, so that "Machines" lists it.
  const { org, orgs } = useDashboard()
  useEffect(() => {
    if (machine.orgId !== org.id && orgs.some((o) => o.id === machine.orgId))
      selectWorkspace(machine.orgId)
  }, [machine.orgId, org.id, orgs])

  // The sidebar's last machines.
  useEffect(() => {
    noteRecent({ id: machine.id, name: machine.name, orgId: machine.orgId })
  }, [machine.id, machine.name, machine.orgId])

  // No reset on leaving: the next page's own title replaces this one.
  useEffect(() => {
    document.title = `${machine.name} · instabox`
  }, [machine.name])

  const navigate = Route.useNavigate()
  // An old link to the terminal tab: the dock opens, and the address drops it.
  useEffect(() => {
    if (openTerminal) navigate({ search: {}, replace: true, resetScroll: false })
  }, [openTerminal, navigate])

  // Each view is a step of the browser's Back.
  const named = usePref('machine').open === 'last'
  const show = (next: MachineView) =>
    navigate({ search: next === 'overview' && !named ? {} : { tab: next }, resetScroll: false })

  // A machine that is not running: its plain reads wait for the user (see `useReads`).
  const [readsFor, setReadsFor] = useState<string | null>(null)
  const reads = useMemo(
    () => ({
      allowed: machine.state === 'running' || readsFor === machine.id,
      allow: () => setReadsFor(machine.id),
    }),
    [machine.state, machine.id, readsFor],
  )

  const content = useRef<HTMLDivElement>(null)
  const columns = usePaneColumns(useWidth(content))
  // Another view starts at its top; after Back, the router then sets the old
  // position. The router does the same for another machine (src/router.tsx).
  const scroller = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0
  }, [view])
  const overview = useOverviewTiles(machine, columns, reads.allowed)
  // The machine's Zen belongs to the page (the Overview's preset): the views below follow it.
  const files = useTiles('machinefiles', FILES_TILES, { shell: false })
  const logs = useTiles('machinelogs', LOGS_TILES, { shell: false })
  const tiles = view === 'files' ? files : view === 'logs' ? logs : overview
  // Zen: the machine's header, then the desktop or the terminal at full size.
  const zen = overview.preset === 'zen'
  const zenDesktop = zen && view === 'desktop'
  const zenMenu = (
    <TilesMenu
      tiles={overview}
      zenItems={
        <>
          <DropdownMenuItem disabled={!zenDesktop} onSelect={() => show('overview')}>
            Terminal
          </DropdownMenuItem>
          <DropdownMenuItem disabled={zenDesktop} onSelect={() => show('desktop')}>
            Desktop
          </DropdownMenuItem>
        </>
      }
    />
  )

  return (
    <>
      <MachineHeader
        machine={machine}
        list={list}
        extra={
          zen && (
            <>
              <Button variant="outline" onClick={() => overview.setPreset(overview.zenFrom)}>
                <LogOut aria-hidden />
                Leave Zen
              </Button>
              {zenMenu}
            </>
          )
        }
      />
      {zen && <DockZen active={!zenDesktop && machine.state === 'running'} />}

      {/* The views and the terminal: a column, or a row when the terminal sits at the right (see TerminalDock). */}
      <div
        className={cn(
          'flex min-h-0 flex-1 flex-col has-[>[data-side=left]]:flex-row has-[>[data-side=right]]:flex-row',
          // Zen on the desktop: no terminal bar under it.
          zenDesktop && '[&>[data-dock]]:hidden',
        )}
      >
        <ReadsProvider value={reads}>
        <Tabs
          value={zen && !zenDesktop ? 'overview' : view}
          onValueChange={(next) => isView(next) && show(next)}
          className={cn(
            'flex min-h-0 min-w-0 flex-1 flex-col gap-0 group-has-[[data-dock=full]]/pane:hidden',
            zen && !zenDesktop && machine.state === 'running' && 'hidden',
          )}
        >
          <div className={cn('flex h-10 flex-none border-b border-border px-4', zen && 'hidden')}>
            <div className="@container/bar flex min-w-0 flex-1 items-stretch gap-2 @max-lg/bar:gap-0">
              {/* -mb-px and pb-1: the active tab's line covers the bar's border, inside the scroll box. */}
              <TabsList
                aria-label="Views"
                variant="line"
                className="-mb-px -ml-3 h-auto min-w-0 flex-nowrap justify-start overflow-x-auto pb-1 [scrollbar-width:none]"
              >
                {VIEWS.map(([value, label]) => (
                  // The focus outline is drawn inside: the scroll box would clip it outside.
                  <TabsTrigger key={value} value={value} className="flex-none focus-visible:-outline-offset-2">
                    {label}
                  </TabsTrigger>
                ))}
              </TabsList>
              {/* A narrow bar has room for the five tabs only if "Layout" is its icon alone. */}
              <div className="ml-auto flex flex-none items-center">
                {(view === 'overview' || view === 'logs' || (view === 'files' && machine.state === 'running')) && (
                  <TilesMenu tiles={tiles} onZen={tiles === overview ? undefined : () => overview.setPreset('zen')} />
                )}
              </div>
            </div>
          </div>
          <div
            ref={scroller}
            data-scroll-restoration-id="machine"
            className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4"
          >
            <div
              ref={content}
              // The tiles fill the pane, whatever its width: they reflow to three columns.
              className="@container/page flex min-h-0 w-full flex-1 flex-col [&_[data-slot=sections]]:mt-0 [&_[data-slot=sections]>nav]:top-0 [&_[data-slot=tiles]]:mt-0"
            >
              {/* Only the shown view is mounted. */}
              <TabsContent value="overview" className="flex min-h-0 flex-1 flex-col">
                {zen && !zenDesktop ? (
                  <ZenEmpty machine={machine} />
                ) : view === 'overview' && (
                  <Overview
                    machine={machine}
                    tiles={overview}
                    onLogs={() => show('logs')}
                  />
                )}
              </TabsContent>
              <TabsContent value="desktop" className="flex min-h-0 flex-1 flex-col">
                {view === 'desktop' && <DesktopView machine={machine} />}
              </TabsContent>
              <TabsContent value="files" className="flex min-h-0 flex-col">
                {view === 'files' && !zen && <FilesView machine={machine} tiles={files} />}
              </TabsContent>
              <TabsContent value="logs" className="flex min-h-0 flex-col">
                {view === 'logs' && !zen && <LogsView machine={machine} tiles={logs} />}
              </TabsContent>
              <TabsContent value="settings" className="flex min-h-0 flex-col">
                {view === 'settings' && !zen && (
                  // Another machine's settings are another form.
                  <MachineSettings key={machine.id} machine={machine} section={section} />
                )}
              </TabsContent>
            </div>
          </div>
        </Tabs>
        </ReadsProvider>

        <TerminalDock machine={machine} openOnMount={openTerminal} />
      </div>
    </>
  )
}

/**
 * Name, state and the actions, with words: Start or Resume first when the
 * machine is off, Pause and Stop when it runs, Save snapshot; Fork, the
 * copies and Delete in "More". Where the header is narrow, the buttons
 * after the first go into "More" too.
 */
function MachineHeader({ machine, list, extra }: { machine: Machine; list: boolean; extra?: ReactNode }) {
  const { run, busy } = useLifecycle(machine)
  const [dialog, setDialog] = useState<'snapshot' | 'fork' | 'delete' | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const width = useWidth(ref)
  const actions = actionsFor(machine)
  const wake = wakeOf(machine)
  const blocked = wake ? blockedStart(machine) : null
  const others: Array<MachineAction> = actions.filter((a) => a === 'suspend' || a === 'stop')
  // In the menu while the header has no room for them (the menu opens only in the browser).
  const lifecycleInMenu = width > 0 && width < HEADER_WIDE
  const snapshotInMenu = width > 0 && width < HEADER_MIDDLE

  return (
    <>
      <PaneHeader list={list}>
        <div ref={ref} className="@container/head flex min-w-0 flex-1 items-center gap-3">
          <div className="flex min-w-0 flex-1 items-baseline gap-3">
            <h1 title={machine.name} className={`min-w-0 truncate ${TITLE}`}>
              {machine.name}
            </h1>
            <StateDot
              machine={machine}
              pending={busy}
              labelClass="@max-sm/head:sr-only"
              className="flex-none text-muted-foreground"
            />
          </div>
          <div className="flex flex-none items-center gap-2">
            {extra}
            {blocked && (
              <span className="hidden max-w-64 truncate text-xs text-muted-foreground @2xl/head:inline" title={blocked}>
                {blocked}
              </span>
            )}
            {wake && (
              <Button
                disabled={busy || !!blocked}
                aria-busy={busy}
                title={blocked ?? undefined}
                onClick={() => run(wake)}
              >
                {busy ? <Spinner /> : <Play aria-hidden />}
                {LABEL[wake]}
              </Button>
            )}
            {others.map((a) => (
              <LifecycleButton
                key={a}
                machine={machine}
                action={a}
                className="hidden @min-[47.5rem]/head:inline-flex"
              />
            ))}
            <Button
              variant="outline"
              className="hidden @min-[37.5rem]/head:inline-flex"
              onClick={() => setDialog('snapshot')}
            >
              <Save aria-hidden />
              Save snapshot…
            </Button>
            <DropdownMenu modal={false}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="icon" aria-label={`More for ${machine.name}`}>
                      <Ellipsis aria-hidden />
                    </Button>
                  </DropdownMenuTrigger>
                </TooltipTrigger>
                <TooltipContent>More</TooltipContent>
              </Tooltip>
              <DropdownMenuContent align="end" className="min-w-48">
                {lifecycleInMenu &&
                  others.map((a) => (
                    <DropdownMenuItem key={a} disabled={busy} onSelect={() => run(a)}>
                      {LABEL[a]}
                    </DropdownMenuItem>
                  ))}
                {snapshotInMenu && (
                  <DropdownMenuItem onSelect={() => setDialog('snapshot')}>Save snapshot…</DropdownMenuItem>
                )}
                {((lifecycleInMenu && others.length > 0) || snapshotInMenu) && <DropdownMenuSeparator />}
                <DropdownMenuItem onSelect={() => setDialog('fork')}>Fork…</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void copyText(`instabox ssh ${machine.name}`, 'SSH command')}>
                  Copy SSH command
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void copyText(machine.id, 'ID')}>Copy ID</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={() => setDialog('delete')}>
                  Delete…
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </PaneHeader>
      <SaveSnapshotDialog
        machine={machine}
        open={dialog === 'snapshot'}
        onOpenChange={(open) => setDialog(open ? 'snapshot' : null)}
      />
      <ForkDialog machine={machine} open={dialog === 'fork'} onOpenChange={(open) => setDialog(open ? 'fork' : null)} />
      <DeleteMachineAlert
        machine={machine}
        open={dialog === 'delete'}
        onOpenChange={(open) => setDialog(open ? 'delete' : null)}
      />
    </>
  )
}
