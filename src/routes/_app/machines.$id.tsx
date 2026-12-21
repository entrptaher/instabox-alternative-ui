import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import { loadMachine } from '#/instabox/loaders'
import { ChevronLeft, Ellipsis, Pause, Play, Square } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import {
  Empty,
  ErrorNote,
  Loading,
  MEASURE,
  Spinner,
  StateDot,
  TITLE,
} from '#/components/kit'
import { DetailsTab } from '#/components/machine/details-tab'
import { FilesTab } from '#/components/machine/files-tab'
import { LogsTab } from '#/components/machine/logs-tab'
import { MetricsTab } from '#/components/machine/metrics-tab'
import { PortsTab } from '#/components/machine/ports-tab'
import {
  DeleteMachineAlert,
  SettingsTab,
} from '#/components/machine/settings-tab'
import { MachineSwitcher } from '#/components/machine/switcher'
import { TabActionsTarget } from '#/components/machine/tab-actions'
import { TerminalDock } from '#/components/machine/terminal-dock-client'
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { Input } from '#/components/ui/input'
import { Label } from '#/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#/components/ui/tabs'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#/components/ui/tooltip'
import { ApiError, errorMessage } from '#/instabox/client'
import { machineQuery, useSaveSnapshot } from '#/instabox/machine-queries'
import {
  actionsFor,
  machinesQuery,
  useMachinesAction,
} from '#/instabox/queries'
import { useDashboard } from '#/lib/dashboard'
import { useMachinesView } from '#/lib/machines-view'
import { cn } from '#/lib/utils'
import { selectWorkspace } from '#/lib/workspace'
import type { FormEvent, ReactNode } from 'react'
import type { Machine } from '#/instabox/client'
import type { MachineAction } from '#/instabox/queries'

const TABS = [
  ['details', 'Details'],
  ['metrics', 'Metrics'],
  ['ports', 'Ports'],
  ['files', 'Files'],
  ['logs', 'Logs'],
  ['settings', 'Settings'],
] as const

export type MachineTab = (typeof TABS)[number][0]

const isTab = (v: unknown): v is MachineTab => TABS.some(([t]) => t === v)

export const Route = createFileRoute('/_app/machines/$id')({
  loader: loadMachine,
  // Details is the default, so it is left out of the URL. `terminal` is the
  // tab of old links: the page opens Details with the terminal open.
  validateSearch: (
    search: Record<string, unknown>,
  ): { tab?: MachineTab | 'terminal' } =>
    search.tab === 'terminal'
      ? { tab: 'terminal' }
      : isTab(search.tab) && search.tab !== 'details'
        ? { tab: search.tab }
        : {},
  component: MachinePage,
})

function MachinePage() {
  const { id } = Route.useParams()
  const search = Route.useSearch()
  const { org } = useDashboard()
  const view = useMachinesView()
  const queryClient = useQueryClient()
  const machine = useQuery({
    ...machineQuery(id),
    // From the machine list, so the page shows at once; the machine itself is read too.
    placeholderData: () =>
      queryClient
        .getQueryData<Array<Machine>>(['machines'])
        ?.find((m) => m.id === id),
  })

  const tab: MachineTab =
    search.tab && search.tab !== 'terminal' ? search.tab : 'details'
  // Deleted while the page is open: the old data must not stay on screen.
  const gone = machine.error instanceof ApiError && machine.error.status === 404

  // A workspace of one machine has nothing to switch to: no list. The
  // machines of the workspace count, not the filtered view. While they load,
  // the list keeps its place, so that a longer list does not move the pane.
  const orgId = machine.data?.orgId ?? org.id
  const machines = useQuery(machinesQuery)
  const list =
    !machines.data ||
    machines.data.filter((m) => m.orgId === orgId && m.state !== 'deleted')
      .length > 1

  return (
    // 3.5rem: the top bar of the shell below md. From md up it fills the app window.
    <div className="flex h-[calc(100dvh-3.5rem)] md:h-full">
      {list && <MachineSwitcher currentId={id} orgId={orgId} tab={tab} />}
      {/* `group/pane`: a full-size terminal hides the tabs (see TerminalDock). */}
      <section className="group/pane flex min-w-0 flex-1 flex-col">
        {machine.data && !gone ? (
          <MachineView
            machine={machine.data}
            tab={tab}
            openTerminal={search.tab === 'terminal'}
            list={list}
          />
        ) : (
          <>
            <PaneHeader list={list} />
            <div className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto">
              {gone ? (
                <Empty title="No such machine">
                  <Link
                    to="/machines"
                    search={view}
                    className="rounded-sm text-brand hover:underline"
                  >
                    Back to machines
                  </Link>
                </Empty>
              ) : machine.isPending ? (
                <Loading />
              ) : (
                <ErrorNote
                  error={machine.error}
                  onRetry={() => machine.refetch()}
                />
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
  const view = useMachinesView()
  return (
    <header className="flex h-14 flex-none items-center gap-3 border-b border-border px-4">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            asChild
            variant="ghost"
            size="icon-sm"
            className={cn(
              '-ml-2 flex-none text-muted-foreground hover:text-foreground',
              list && 'lg:hidden',
            )}
          >
            <Link to="/machines" search={view} aria-label="Machines">
              <ChevronLeft aria-hidden />
            </Link>
          </Button>
        </TooltipTrigger>
        <TooltipContent>Machines</TooltipContent>
      </Tooltip>
      {children}
    </header>
  )
}

// Every tab's content starts at the same place under the tab bar.
const TAB = '[&>*:first-child]:mt-0'

const PROGRESS: Record<MachineAction, string> = {
  start: 'Starting',
  resume: 'Resuming',
  suspend: 'Pausing',
  stop: 'Stopping',
}

const VERB: Record<MachineAction, string> = {
  start: 'start',
  resume: 'resume',
  suspend: 'pause',
  stop: 'stop',
}

const LABEL: Record<MachineAction, string> = {
  start: 'Start',
  resume: 'Resume',
  suspend: 'Pause',
  stop: 'Stop',
}

function MachineView({
  machine,
  tab,
  openTerminal,
  list,
}: {
  machine: Machine
  tab: MachineTab
  openTerminal: boolean
  list: boolean
}) {
  // A machine opened by its address can be of another workspace than the one
  // the rail shows: show its workspace, so that "Machines" lists it.
  const { org, orgs } = useDashboard()
  useEffect(() => {
    if (machine.orgId !== org.id && orgs.some((o) => o.id === machine.orgId))
      selectWorkspace(machine.orgId)
  }, [machine.orgId, org.id, orgs])

  // No reset on leaving: the next page's own title replaces this one, and a
  // reset here would run after it and leave "instabox".
  useEffect(() => {
    document.title = `${machine.name} · instabox`
  }, [machine.name])

  const navigate = Route.useNavigate()
  // An old link to the terminal tab: the dock opens, and the address drops it.
  useEffect(() => {
    if (openTerminal) navigate({ search: {}, replace: true })
  }, [openTerminal, navigate])

  const queryClient = useQueryClient()
  const action = useMachinesAction()
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  // The element at the right end of the tab bar, where a tab puts its own controls.
  const [actionsEl, setActionsEl] = useState<HTMLDivElement | null>(null)
  // The cap of the shown tab's panel: the tab bar's content has the same cap.
  const [measure, setMeasure] = useState<string>()
  const target = useMemo(() => ({ el: actionsEl, setMeasure }), [actionsEl])

  const actions = actionsFor(machine)
  const wake = actions.find((a) => a === 'start' || a === 'resume')

  const run = (a: MachineAction) =>
    action.mutate(
      { machines: [machine], action: a },
      {
        onSuccess: ({ failed }) => {
          if (failed.length > 0)
            toast.error(`Could not ${VERB[a]} ${machine.name}`, {
              description: errorMessage(failed[0].error),
            })
          else toast(`${PROGRESS[a]} ${machine.name}`)
        },
        onError: (error) =>
          toast.error(`Could not ${VERB[a]} ${machine.name}`, {
            description: errorMessage(error),
          }),
        onSettled: () =>
          queryClient.invalidateQueries({ queryKey: ['machine', machine.id] }),
      },
    )

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast(`Copied the ${what}`)
    } catch (error) {
      toast.error(`Could not copy the ${what}`, {
        description: errorMessage(error),
      })
    }
  }

  // The order of the header buttons; below sm they are the first items of "More".
  const lifecycle: Array<MachineAction> = [
    ...(wake ? [wake] : []),
    ...actions.filter((a) => a === 'suspend' || a === 'stop'),
  ]

  return (
    <>
      <PaneHeader list={list}>
        <div className="flex min-w-0 flex-1 items-baseline gap-3">
          <h1 title={machine.name} className={`min-w-0 truncate ${TITLE}`}>
            {machine.name}
          </h1>
          {/* Below sm the name needs the width: the dot alone. */}
          <StateDot
            machine={machine}
            pending={action.isPending}
            label={false}
            className="flex-none sm:hidden"
          />
          <StateDot
            machine={machine}
            pending={action.isPending}
            className="flex-none text-muted-foreground max-sm:hidden"
          />
        </div>
        <div className="flex flex-none items-center gap-2">
          {wake && (
            <Button
              className="max-sm:hidden"
              disabled={action.isPending}
              onClick={() => run(wake)}
            >
              {action.isPending ? <Spinner /> : <Play aria-hidden />}
              {LABEL[wake]}
            </Button>
          )}
          {actions.includes('suspend') && (
            <Button
              variant="outline"
              className="max-sm:hidden"
              disabled={action.isPending}
              onClick={() => run('suspend')}
            >
              <Pause aria-hidden />
              Pause
            </Button>
          )}
          {actions.includes('stop') && (
            <Button
              variant="outline"
              className="max-sm:hidden"
              disabled={action.isPending}
              onClick={() => run('stop')}
            >
              <Square aria-hidden />
              Stop
            </Button>
          )}
          <DropdownMenu>
            <Tooltip>
              <TooltipTrigger asChild>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="icon" aria-label="More">
                    <Ellipsis aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
              </TooltipTrigger>
              <TooltipContent>More</TooltipContent>
            </Tooltip>
            <DropdownMenuContent align="end" className="min-w-44">
              {lifecycle.map((a) => (
                <DropdownMenuItem
                  key={a}
                  className="sm:hidden"
                  disabled={action.isPending}
                  onSelect={() => run(a)}
                >
                  {LABEL[a]}
                </DropdownMenuItem>
              ))}
              {lifecycle.length > 0 && (
                <DropdownMenuSeparator className="sm:hidden" />
              )}
              <DropdownMenuItem onSelect={() => setSaving(true)}>
                Save snapshot…
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() =>
                  copy(`instabox ssh ${machine.name}`, 'SSH command')
                }
              >
                Copy SSH command
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => copy(machine.id, 'ID')}>
                Copy ID
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => setDeleting(true)}
              >
                Delete…
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </PaneHeader>

      {/* The tabs and the terminal: a column, or a row when the terminal sits at the right (see TerminalDock). */}
      <div className="flex min-h-0 flex-1 flex-col has-[>[data-side=right]]:flex-row">
        <Tabs
          value={tab}
          onValueChange={(next) =>
            navigate({
              search: isTab(next) && next !== 'details' ? { tab: next } : {},
              replace: true,
            })
          }
          className="min-h-0 min-w-0 flex-1 gap-0 group-has-[[data-dock=full]]/pane:hidden"
        >
          <div className="flex h-10 flex-none border-b border-border px-4">
            {/* The cap of the content under it, so that a tab's controls sit at its right edge. */}
            <div
              className={cn(
                'flex min-w-0 flex-1 items-stretch gap-2',
                measure ?? MEASURE.tab,
              )}
            >
              {/* 4px + the list's 3px + a tab's 1px border and 8px: the first tab's text sits at 16px.
                  -mb-px and pb-1: the active tab's line covers the bar's border, inside the scroll box. */}
              <TabsList
                variant="line"
                className="-mb-px -ml-3 h-auto min-w-0 flex-nowrap justify-start overflow-x-auto pb-1 [scrollbar-width:none]"
              >
                {TABS.map(([value, label]) => (
                  // The focus outline is drawn inside: the scroll box would clip it outside.
                  <TabsTrigger
                    key={value}
                    value={value}
                    className="flex-none focus-visible:-outline-offset-2"
                  >
                    {label}
                  </TabsTrigger>
                ))}
              </TabsList>
              <div
                ref={setActionsEl}
                className="ml-auto flex flex-none items-center gap-2"
              />
            </div>
          </div>
          {/* Only the shown tab is mounted. */}
          <TabActionsTarget value={target}>
            <div className="relative min-h-0 flex-1 overflow-y-auto p-4">
              <div className={MEASURE.tab}>
                <TabsContent value="details" className={TAB}>
                  {tab === 'details' && <DetailsTab machine={machine} />}
                </TabsContent>
                <TabsContent value="metrics" className={TAB}>
                  {tab === 'metrics' && <MetricsTab machine={machine} />}
                </TabsContent>
                <TabsContent value="ports" className={TAB}>
                  {tab === 'ports' && <PortsTab machine={machine} />}
                </TabsContent>
                <TabsContent value="files" className={TAB}>
                  {tab === 'files' && <FilesTab machine={machine} />}
                </TabsContent>
                <TabsContent value="logs" className={TAB}>
                  {tab === 'logs' && <LogsTab machine={machine} />}
                </TabsContent>
                <TabsContent value="settings" className={TAB}>
                  {tab === 'settings' && <SettingsTab machine={machine} />}
                </TabsContent>
              </div>
            </div>
          </TabActionsTarget>
        </Tabs>

        <TerminalDock machine={machine} openOnMount={openTerminal} />
      </div>

      <SaveSnapshotDialog
        machine={machine}
        open={saving}
        onOpenChange={setSaving}
      />
      <DeleteMachineAlert
        machine={machine}
        open={deleting}
        onOpenChange={setDeleting}
      />
    </>
  )
}

function SaveSnapshotDialog({
  machine,
  open,
  onOpenChange,
}: {
  machine: Machine
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card sm:max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Save snapshot</DialogTitle>
        </DialogHeader>
        {/* The form unmounts when the dialog closes, so each open starts fresh. */}
        <SaveSnapshotForm machine={machine} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

const today = () => new Date().toISOString().slice(0, 10).replaceAll('-', '')

function SaveSnapshotForm({
  machine,
  onDone,
}: {
  machine: Machine
  onDone: () => void
}) {
  const save = useSaveSnapshot()
  const [name, setName] = useState(() => `${machine.name}-${today()}`)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    save.mutate(
      { id: machine.id, name },
      {
        onSuccess: () => {
          toast(`Saving snapshot ${name}`)
          onDone()
        },
        onError: (error) =>
          toast.error(`Could not save snapshot ${name}`, {
            description: errorMessage(error),
          }),
      },
    )
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="snapshot-name">Name</Label>
        <Input
          id="snapshot-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          pattern="[A-Za-z0-9][A-Za-z0-9._\-]{0,127}"
          title="1 to 128 letters, digits, '.', '_' or '-', starting with a letter or digit"
          autoComplete="off"
          spellCheck={false}
        />
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={!name || save.isPending}
          aria-busy={save.isPending}
        >
          {save.isPending && <Spinner />}
          Save snapshot
        </Button>
      </DialogFooter>
    </form>
  )
}
