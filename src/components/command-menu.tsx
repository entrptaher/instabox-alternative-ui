// Cmd+K: open a machine, make one, go to a page, or switch the workspace.
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { Check, Plus, Shuffle, VenetianMask } from 'lucide-react'
import { useMemo } from 'react'
import { toast } from 'sonner'
import { NAV } from '#/components/app-sidebar'
import { StateDot } from '#/components/kit'
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '#/components/ui/command'
import { errorMessage } from '#/instabox/client'
import { machinesQuery } from '#/instabox/queries'
import { useDashboard } from '#/lib/dashboard'
import { applyView, toFleet } from '#/lib/fleet'
import { capitalize } from '#/lib/format'
import { renderNow } from '#/lib/now'
import { switchMask, usePref } from '#/lib/prefs'
import { selectWorkspace } from '#/lib/workspace'

export function CommandMenu({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { orgs, org } = useDashboard()
  const navigate = useNavigate()
  const mask = usePref('mask')
  const switchTo = (to: 'on' | 'off' | 'shuffle') =>
    // The page loads again when the switch succeeds.
    switchMask(to).catch((e: unknown) =>
      toast.error(to === 'off' ? 'Could not show real names' : 'Could not mask names', {
        description: errorMessage(e),
      }),
    )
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

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Search"
      description="Search machines, pages and workspaces"
      className="sm:max-w-xl"
    >
      <CommandInput placeholder="Search" />
      <CommandList className="max-h-[min(26rem,60vh)]">
        <CommandEmpty>No match</CommandEmpty>

        {rows.length > 0 && (
          <CommandGroup heading="Machines">
            {rows.map(({ machine: m }) => (
              <CommandItem
                key={m.id}
                value={[m.name, m.id, ...Object.values(m.metadata)].join(' ')}
                onSelect={run(() =>
                  navigate({ to: '/machines/$id', params: { id: m.id } }),
                )}
              >
                <span className="min-w-0 truncate">{m.name}</span>
                <StateDot
                  machine={m}
                  className="ml-auto shrink-0 pl-3 text-xs text-muted-foreground"
                />
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        <CommandSeparator />
        <CommandGroup heading="Actions">
          <CommandItem
            value="new machine create"
            onSelect={run(() =>
              navigate({ to: '/machines', search: { new: '1' } }),
            )}
          >
            <Plus aria-hidden />
            New machine
          </CommandItem>
          <CommandItem
            value={mask ? 'show real names unmask' : 'mask names hide screenshot'}
            onSelect={run(() => void switchTo(mask ? 'off' : 'on'))}
          >
            <VenetianMask aria-hidden />
            {mask ? 'Show real names' : 'Mask names'}
          </CommandItem>
          {mask && (
            <CommandItem
              value="shuffle names"
              onSelect={run(() => void switchTo('shuffle'))}
            >
              <Shuffle aria-hidden />
              Shuffle names
            </CommandItem>
          )}
        </CommandGroup>

        <CommandSeparator />
        <CommandGroup heading="Go to">
          {NAV.map(({ label, to, icon: Icon }) => (
            <CommandItem
              key={to}
              value={`go to ${label}`}
              onSelect={run(() => navigate({ to }))}
            >
              <Icon aria-hidden />
              {label}
            </CommandItem>
          ))}
        </CommandGroup>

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
    </CommandDialog>
  )
}
