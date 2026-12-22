// ⌘K: jump to a page or a machine, or run an action. Every page first, then
// the machines with their state, then the actions and the workspaces. Type to
// filter all of them, and to find a section of the settings pages or of the
// open machine (after the actions: a group keeps its place, whatever matches);
// Enter opens; ⌘Enter opens a machine with its terminal.
// Nothing here reads a machine: a machine opens only when the user chooses it.
import { useQuery } from '@tanstack/react-query'
import { useMatch, useNavigate } from '@tanstack/react-router'
import { useCommandState } from 'cmdk'
import {
  ArrowUpRight,
  Box,
  Check,
  Keyboard,
  Monitor,
  Moon,
  Plus,
  Rows3,
  Shuffle,
  Sun,
  VenetianMask,
} from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { HELP, NAV, NAV_GROUPS, isLink } from '#/components/app-sidebar'
import { Kbd, StateDot } from '#/components/kit'
import { machineSections } from '#/components/machine/sections'
import { ShortcutsSheet, useGlobalShortcuts } from '#/components/shortcuts'
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from '#/components/ui/command'
import { errorMessage } from '#/instabox/client'
import { machinesQuery } from '#/instabox/queries'
import { useDashboard } from '#/lib/dashboard'
import { applyView, toFleet } from '#/lib/fleet'
import { capitalize } from '#/lib/format'
import { renderNow } from '#/lib/now'
import { setPrefs, switchMask, usePref, usePrefs } from '#/lib/prefs'
import { BILLING, PREFERENCES, PROFILE, SETTINGS } from '#/lib/settings-sections'
import { selectWorkspace } from '#/lib/workspace'
import type { LucideIcon } from 'lucide-react'
import type { KeyboardEvent } from 'react'
import type { FoundSection } from '#/lib/settings-sections'

const THEMES = [
  ['dark', 'Dark', Moon],
  ['light', 'Light', Sun],
  ['system', 'Like the system', Monitor],
] as const

const SETTINGS_PAGES: Array<[to: string, sections: ReadonlyArray<FoundSection>]> = [
  ['/settings', SETTINGS],
  ['/billing', BILLING],
  ['/profile', PROFILE],
  ['/preferences', PREFERENCES],
]

const SECTION = 'section:'

const plain = (text: string) => ` ${text.toLowerCase().replace(/[-_\s]+/g, ' ')}`

/**
 * How well an item matches, 0 to 1: it has each typed word, as in the filter
 * of the Machines page. First the items that start with the text, then those
 * where each word starts a word. A section counts only in these two ways, so
 * that a few letters do not bring in half of the settings; one with the words
 * in its label comes before one with them in its search words.
 */
const score = (value: string, search: string, keywords?: Array<string>) => {
  const section = value.startsWith(SECTION)
  const text = plain(section ? (keywords ?? []).join(' ') : value)
  const words = plain(search).split(' ').filter(Boolean)
  if (text.startsWith(plain(search).trimEnd())) return 1
  if (section && words.every((w) => plain(keywords?.[0] ?? '').includes(` ${w}`))) return 0.9
  if (words.every((w) => text.includes(` ${w}`))) return 0.8
  return !section && words.every((w) => text.includes(w)) ? 0.4 : 0
}

/** The sections of the settings pages and of the open machine. Only while the user types: they would make the list long. */
function SettingsGroup({ onOpen }: { onOpen: () => void }) {
  const { me } = useDashboard()
  const navigate = useNavigate()
  const typing = useCommandState((s) => s.search.trim() !== '')
  const id = useMatch({ from: '/_app/machines/$id', shouldThrow: false })?.params.id
  // From the list in the cache: this reads nothing.
  const machine = useQuery({ ...machinesQuery, enabled: false }).data?.find((m) => m.id === id)
  if (!typing) return null

  const item = (
    where: string,
    page: string,
    Icon: LucideIcon,
    { id: section, label, words }: FoundSection,
    go: () => void,
  ) => (
    <CommandItem
      key={`${where}:${section}`}
      value={`${SECTION}${where}:${section}`}
      keywords={[label, page, words]}
      onSelect={() => {
        go()
        onOpen()
      }}
    >
      <Icon aria-hidden />
      <span className="flex-none">{label}</span>
      <span className="ml-auto min-w-0 truncate pl-3 text-xs text-muted-foreground">{page}</span>
    </CommandItem>
  )

  return (
    <CommandGroup heading="Settings">
      {machine &&
        machineSections(me).map((s, i) =>
          item(machine.id, machine.name, Box, s, () =>
            void navigate({
              to: '/machines/$id',
              params: { id: machine.id },
              search: { tab: 'settings', section: i === 0 ? undefined : s.id },
            }),
          ),
        )}
      {SETTINGS_PAGES.flatMap(([to, sections]) => {
        const page = NAV.find((p) => p.to === to)!
        return sections.map((s, i) =>
          item(to, page.label, page.icon, s, () =>
            // The first section is the page's own address.
            void navigate({ to, search: (i === 0 ? {} : { section: s.id }) as never }),
          ),
        )
      })}
    </CommandGroup>
  )
}

export function CommandMenu({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { orgs, org } = useDashboard()
  const navigate = useNavigate()
  const prefs = usePrefs()
  const mask = usePref('mask')
  const [sheet, setSheet] = useState(false)
  const openSheet = useCallback(() => setSheet(true), [])
  useGlobalShortcuts(openSheet)

  const switchTo = (to: 'on' | 'off' | 'shuffle') =>
    // The page loads again when the switch succeeds.
    switchMask(to).catch((e: unknown) =>
      toast.error(to === 'off' ? 'Could not show real names' : 'Could not mask names', {
        description: errorMessage(e),
      }),
    )
  // The list already in the cache: opening the search reads nothing new.
  const machines = useQuery({
    ...machinesQuery,
    select: (all) =>
      all.filter((m) => m.orgId === org.id && m.state !== 'deleted'),
  }).data
  // The table's default order: running machines first.
  const rows = useMemo(
    () =>
      machines
        ? applyView(toFleet(machines, undefined, undefined, renderNow()), {}).rows
        : [],
    [machines],
  )

  const run = (action: () => void) => () => {
    action()
    onOpenChange(false)
  }

  const openMachine = (id: string, terminal: boolean) =>
    navigate({ to: '/machines/$id', params: { id }, search: terminal ? { tab: 'terminal' } : {} })

  // ⌘↵ (Ctrl+↵) on a machine: open it with its terminal.
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey)) return
    const id = document
      .querySelector<HTMLElement>('[cmdk-item][data-selected=true][data-machine]')
      ?.getAttribute('data-machine')
    if (!id) return
    e.preventDefault()
    e.stopPropagation()
    void openMachine(id, true)
    onOpenChange(false)
  }

  const pages = [...NAV_GROUPS.flat(), ...HELP]
  const footPages = NAV.filter((p) => !pages.some((i) => !isLink(i) && i.to === p.to))

  return (
    <>
      <CommandDialog
        open={open}
        onOpenChange={onOpenChange}
        title="Jump to a page, machine or setting"
        description="Pages, machines, settings, actions and workspaces"
        filter={score}
        className="sm:max-w-xl"
        showCloseButton={false}
      >
        <CommandInput placeholder="Jump to a page, machine or setting…" onKeyDown={onKeyDown} />
        <CommandList className="max-h-[min(28rem,60vh)]">
          <CommandEmpty>Nothing matches</CommandEmpty>

          <CommandGroup heading="Pages">
            {[...pages, ...footPages].map((item) =>
              isLink(item) ? (
                <CommandItem
                  key={item.href}
                  value={`${item.label} ${item.where}`}
                  onSelect={run(() => window.open(item.href, '_blank', 'noreferrer'))}
                >
                  <item.icon aria-hidden />
                  {item.label}
                  <ArrowUpRight aria-hidden className="ml-auto text-subtle-foreground" />
                  <span className="sr-only">(opens {item.where})</span>
                </CommandItem>
              ) : (
                <CommandItem
                  key={item.to}
                  value={`${item.label} page`}
                  onSelect={run(() => navigate({ to: item.to }))}
                >
                  <item.icon aria-hidden />
                  {item.label}
                </CommandItem>
              ),
            )}
          </CommandGroup>

          {rows.length > 0 && (
            <>
              <CommandSeparator />
              <CommandGroup heading="Machines">
                {rows.map(({ machine: m }) => (
                  <CommandItem
                    key={m.id}
                    data-machine={m.id}
                    value={[m.name, m.id, m.template.id, ...Object.values(m.metadata)].join(' ')}
                    onSelect={run(() => void openMachine(m.id, false))}
                  >
                    <span className="min-w-0 truncate">{m.name}</span>
                    <StateDot
                      machine={m}
                      className="ml-auto shrink-0 pl-3 text-xs text-muted-foreground"
                    />
                  </CommandItem>
                ))}
              </CommandGroup>
            </>
          )}

          <CommandSeparator />
          <CommandGroup heading="Actions">
            <CommandItem
              value="new machine create"
              onSelect={run(() => void navigate({ to: '/machines/new' }))}
            >
              <Plus aria-hidden />
              New machine
              <CommandShortcut>N</CommandShortcut>
            </CommandItem>
            <CommandItem
              value={mask ? 'show real names unmask' : 'hide mask names screenshot'}
              onSelect={run(() => void switchTo(mask ? 'off' : 'on'))}
            >
              <VenetianMask aria-hidden />
              {mask ? 'Show names' : 'Hide names for a screenshot'}
            </CommandItem>
            {mask && (
              <CommandItem value="other shuffle names" onSelect={run(() => void switchTo('shuffle'))}>
                <Shuffle aria-hidden />
                Other names
              </CommandItem>
            )}
            {THEMES.map(([theme, label, Icon]) => (
              <CommandItem
                key={theme}
                value={`theme ${label} appearance`}
                onSelect={run(() => setPrefs((p) => ({ ...p, theme })))}
              >
                <Icon aria-hidden />
                Theme: {label}
                {prefs.theme === theme && (
                  <Check aria-label="Current theme" className="ml-auto" />
                )}
              </CommandItem>
            ))}
            <CommandItem
              value="density compact comfortable rows"
              onSelect={run(() =>
                setPrefs((p) => ({
                  ...p,
                  density: p.density === 'compact' ? 'comfortable' : 'compact',
                })),
              )}
            >
              <Rows3 aria-hidden />
              {prefs.density === 'compact' ? 'Comfortable rows' : 'Compact rows'}
            </CommandItem>
            <CommandItem value="keyboard shortcuts keys help" onSelect={run(openSheet)}>
              <Keyboard aria-hidden />
              Keyboard shortcuts
              <CommandShortcut>?</CommandShortcut>
            </CommandItem>
          </CommandGroup>

          <SettingsGroup onOpen={() => onOpenChange(false)} />

          <CommandSeparator />
          <CommandGroup heading="Workspaces">
            {orgs.map((o) => (
              <CommandItem
                key={o.id}
                value={`workspace ${o.name} ${o.id}`}
                onSelect={run(() => selectWorkspace(o.id))}
              >
                <span className="min-w-0 truncate">{o.name}</span>
                <span className="ml-auto shrink-0 pl-3 text-xs text-subtle-foreground">
                  {capitalize(o.tier)}
                </span>
                <span className="flex size-4 shrink-0 items-center justify-center">
                  {o.id === org.id && <Check aria-label="Current workspace" />}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
        <footer className="flex h-10 flex-none items-center gap-4 border-t border-border px-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd>
            to move
          </span>
          <span className="flex items-center gap-1.5">
            <Kbd>↵</Kbd>
            to open
          </span>
          <span className="hidden items-center gap-1.5 sm:flex">
            <Kbd>⌘</Kbd>
            <Kbd>↵</Kbd>
            machine with its terminal
          </span>
          <span className="ml-auto flex items-center gap-1.5">
            <Kbd>esc</Kbd>
            to close
          </span>
        </footer>
      </CommandDialog>
      <ShortcutsSheet open={sheet} onOpenChange={setSheet} />
    </>
  )
}
