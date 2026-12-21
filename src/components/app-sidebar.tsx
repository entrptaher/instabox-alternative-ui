import { useQuery } from '@tanstack/react-query'
import { Link, useLocation } from '@tanstack/react-router'
import { useState } from 'react'
import { toast } from 'sonner'
import {
  ArrowUpRight,
  Box,
  Check,
  ChevronsUpDown,
  CreditCard,
  Gauge,
  HardDrive,
  KeyRound,
  Layers,
  LifeBuoy,
  PanelLeft,
  Search,
  Settings,
  Shield,
  Shuffle,
  SlidersHorizontal,
  Users,
  VenetianMask,
  Webhook,
  Workflow,
} from 'lucide-react'
import { BrandMark } from '#/components/brand-mark'
import { Meter, StateDot } from '#/components/kit'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { Kbd } from '#/components/ui/kbd'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '#/components/ui/sidebar'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#/components/ui/tooltip'
import { errorMessage } from '#/instabox/client'
import { machinesQuery } from '#/instabox/queries'
import { usageQuery } from '#/instabox/snapshot-usage-queries'
import { useDashboard } from '#/lib/dashboard'
import { capitalize, usd } from '#/lib/format'
import { useMachinesView } from '#/lib/machines-view'
import { switchMask, usePref } from '#/lib/prefs'
import { useRecent } from '#/lib/recent'
import { selectWorkspace } from '#/lib/workspace'
import type { LucideIcon } from 'lucide-react'

// The pages, in two groups: what runs, then the workspace's account. A page
// that does not exist yet has no item.
export const NAV: Array<{ label: string; to: string; icon: LucideIcon }> = [
  { label: 'Machines', to: '/machines', icon: Box },
  { label: 'Snapshots', to: '/snapshots', icon: Layers },
  { label: 'CI', to: '/ci', icon: Workflow },
  { label: 'Usage', to: '/usage', icon: Gauge },
  { label: 'API keys', to: '/keys', icon: KeyRound },
  { label: 'Secrets', to: '/secrets', icon: Shield },
  { label: 'Webhooks', to: '/webhooks', icon: Webhook },
  { label: 'Members', to: '/members', icon: Users },
  { label: 'Billing', to: '/billing', icon: CreditCard },
  { label: 'Settings', to: '/settings', icon: Settings },
  { label: 'Preferences', to: '/preferences', icon: SlidersHorizontal },
  { label: 'Support', to: '/support', icon: LifeBuoy },
]

// Pages that only the official dashboard has (the public API has no route
// for them): they open there, in a new tab, after the item named in `after`.
const OFFICIAL_NAV: Array<{ label: string; href: string; icon: LucideIcon; after: string }> = [
  { label: 'Volume', href: 'https://dashboard.instabox.sh/volume', icon: HardDrive, after: '/snapshots' },
]

// Where the second group starts.
const ACCOUNT_FROM = 3

// Hidden on the 48px rail; shown when the navigation is wide and in the phone sheet.
const WIDE_ONLY = 'group-data-[collapsible=icon]:hidden'

// The rail is 48px: 8px of padding and a 32px column. Every icon sits in the
// middle of that column, so that nothing moves when the navigation widens.
export function AppSidebar({ onSearch }: { onSearch: () => void }) {
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="pt-3">
        <div className="flex h-8 items-center">
          <span className="flex size-8 shrink-0 items-center justify-center">
            <BrandMark />
          </span>
          <span className={`truncate font-medium tracking-[-0.02em] ${WIDE_ONLY}`}>
            instabox
          </span>
        </div>
        <SidebarMenu>
          <WorkspaceSwitcher />
          <SidebarMenuItem>
            <SidebarMenuButton tooltip="Search" onClick={onSearch}>
              <Search aria-hidden />
              <span>Search</span>
              <Kbd className={`ml-auto ${WIDE_ONLY}`}>⌘K</Kbd>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <Navigation />
        <Recent />
      </SidebarContent>
      <SidebarFooter className="pb-3">
        <MonthCost />
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              tooltip="Official dashboard"
              className="text-muted-foreground"
            >
              <a
                href="https://dashboard.instabox.sh"
                target="_blank"
                rel="noreferrer"
              >
                <ArrowUpRight aria-hidden />
                <span>Official dashboard</span>
              </a>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <MaskToggle />
          <WidthToggle />
          <Account />
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  )
}

function WorkspaceSwitcher() {
  const { orgs, org } = useDashboard()
  const { isMobile, state } = useSidebar()
  return (
    <SidebarMenuItem>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <SidebarMenuButton
            tooltip={org.name}
            aria-label={`Workspace: ${org.name}`}
            className="data-[state=open]:bg-sidebar-accent"
          >
            <span
              aria-hidden
              className="flex size-4 shrink-0 items-center justify-center rounded-sm border border-border text-xs leading-none font-medium"
            >
              {org.name[0]?.toUpperCase()}
            </span>
            <span className="min-w-0 flex-1 truncate font-medium">{org.name}</span>
            <span className="shrink-0 text-xs text-muted-foreground">
              {capitalize(org.tier)}
            </span>
            <ChevronsUpDown aria-hidden className="text-muted-foreground" />
          </SidebarMenuButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side={state === 'collapsed' && !isMobile ? 'right' : 'bottom'}
          align="start"
          sideOffset={8}
          className="w-(--radix-dropdown-menu-trigger-width) min-w-56"
        >
          {orgs.map((o) => (
            <DropdownMenuItem
              key={o.id}
              onSelect={() => selectWorkspace(o.id)}
              className="gap-2"
            >
              <span className="min-w-0 flex-1 truncate">{o.name}</span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {capitalize(o.tier)}
              </span>
              <span className="flex size-4 shrink-0 items-center justify-center">
                {o.id === org.id && (
                  <>
                    <Check aria-hidden className="text-foreground" />
                    <span className="sr-only">(current)</span>
                  </>
                )}
              </span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </SidebarMenuItem>
  )
}

function Navigation() {
  const { isMobile, setOpenMobile } = useSidebar()
  const pathname = useLocation({ select: (location) => location.pathname })
  // The table opens with the filter, sort and grouping it had.
  const machinesView = useMachinesView()

  const group = (items: typeof NAV) => (
    <SidebarGroup>
      <SidebarGroupContent>
        <SidebarMenu>
          {items.flatMap(({ label, to, icon: Icon }) => [
            <SidebarMenuItem key={to}>
              <SidebarMenuButton
                asChild
                tooltip={label}
                isActive={pathname.startsWith(to)}
              >
                <Link
                  to={to}
                  search={to === '/machines' ? machinesView : undefined}
                  // On a phone the sidebar is a sheet over the page: close it once the user has chosen.
                  onClick={() => isMobile && setOpenMobile(false)}
                >
                  <Icon aria-hidden />
                  <span>{label}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>,
            ...OFFICIAL_NAV.filter((o) => o.after === to).map(({ label: name, href, icon: Out }) => (
              <SidebarMenuItem key={href}>
                <SidebarMenuButton asChild tooltip={`${name} (official dashboard)`}>
                  <a href={href} target="_blank" rel="noreferrer">
                    <Out aria-hidden />
                    <span>{name}</span>
                    <ArrowUpRight aria-hidden className={`ml-auto text-subtle-foreground ${WIDE_ONLY}`} />
                    <span className="sr-only">(opens the official dashboard)</span>
                  </a>
                </SidebarMenuButton>
              </SidebarMenuItem>
            )),
          ])}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
  return (
    <>
      {group(NAV.slice(0, ACCOUNT_FROM))}
      {group(NAV.slice(ACCOUNT_FROM))}
    </>
  )
}

/** The machines the user opened last, with their state: one step back to each. */
function Recent() {
  const { org } = useDashboard()
  const { isMobile, setOpenMobile } = useSidebar()
  const recent = useRecent(org.id)
  // The state from the list already in the cache; this part never starts the polling.
  const machines = useQuery({
    ...machinesQuery,
    enabled: recent.length > 0,
    refetchInterval: false,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
  })
  const mask = usePref('mask')
  const byId = new Map((machines.data ?? []).map((m) => [m.id, m]))
  // A machine deleted since then leaves the list. While names are masked,
  // only a machine of the masked list shows: never a name kept from before.
  const shown = recent.filter((r) => (machines.data ? byId.has(r.id) : !mask))
  if (shown.length === 0) return null
  return (
    <SidebarGroup className={WIDE_ONLY}>
      <SidebarGroupLabel>Recent</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {shown.map((r) => {
            const machine = byId.get(r.id)
            return (
              <SidebarMenuItem key={r.id}>
                <SidebarMenuButton asChild>
                  <Link
                    to="/machines/$id"
                    params={{ id: r.id }}
                    onClick={() => isMobile && setOpenMobile(false)}
                  >
                    <span className="flex size-4 shrink-0 items-center justify-center">
                      {machine && <StateDot machine={machine} label={false} />}
                    </span>
                    <span className="truncate">{machine?.name ?? r.name}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            )
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}

/** The month's cost against the plan's allowance; a link to Usage. Not on a free plan. */
function MonthCost() {
  const { org } = useDashboard()
  const usage = useQuery({ ...usageQuery(org.id), enabled: org.tier !== 'free' })
  const cost = usage.data?.cost
  if (org.tier === 'free' || !cost) return null
  return (
    <Link
      to="/usage"
      className={`mx-2 mb-1 block rounded-md px-2 py-2 hover:bg-sidebar-accent ${WIDE_ONLY}`}
    >
      <span className="flex items-baseline justify-between gap-2">
        <span className="text-muted-foreground">This month</span>
        <span className="tabular-nums">{usd(cost.costUSD)}</span>
      </span>
      <Meter
        value={cost.costUSD}
        max={cost.allowanceUSD}
        label="The month's cost against the allowance"
        className="mt-2"
      />
      <span className="mt-1.5 block text-xs text-muted-foreground tabular-nums">
        {usd(cost.allowanceUSD)} included
      </span>
    </Link>
  )
}

/**
 * Masks every name, ID and email on screen with invented ones, for a
 * screenshot to share, and shows the real ones again. While names are masked
 * the control itself says so, quietly, and offers a new set of names.
 */
export function MaskToggle() {
  const mask = usePref('mask')
  const [pending, setPending] = useState(false)
  const run = (to: 'on' | 'off' | 'shuffle') => {
    setPending(true)
    // The page loads again when the switch succeeds.
    switchMask(to).catch((e: unknown) => {
      setPending(false)
      toast.error(to === 'off' ? 'Could not show real names' : 'Could not mask names', {
        description: errorMessage(e),
      })
    })
  }
  const label = mask ? 'Show real names' : 'Mask names'
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        tooltip={label}
        disabled={pending}
        className={mask ? undefined : 'text-muted-foreground'}
        onClick={() => run(mask ? 'off' : 'on')}
      >
        <VenetianMask aria-hidden />
        <span>{label}</span>
      </SidebarMenuButton>
      {mask && (
        <Tooltip>
          <TooltipTrigger asChild>
            <SidebarMenuAction
              aria-label="Shuffle names"
              disabled={pending}
              className="text-muted-foreground"
              onClick={() => run('shuffle')}
            >
              <Shuffle aria-hidden />
            </SidebarMenuAction>
          </TooltipTrigger>
          <TooltipContent side="right">Shuffle names</TooltipContent>
        </Tooltip>
      )}
    </SidebarMenuItem>
  )
}

function WidthToggle() {
  const { isMobile, state, toggleSidebar } = useSidebar()
  // The phone sheet is always wide.
  if (isMobile) return null
  const wide = state === 'expanded'
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        aria-label={wide ? 'Narrow the navigation' : 'Widen the navigation'}
        tooltip={{
          children: (
            <span className="flex items-center gap-2">
              Widen the navigation
              <Kbd>⌘B</Kbd>
            </span>
          ),
        }}
        className="text-muted-foreground"
        onClick={toggleSidebar}
      >
        <PanelLeft aria-hidden />
        <span>Narrow</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}

function Account() {
  const { me } = useDashboard()
  const name = me.name || me.login
  return (
    <SidebarMenuItem className="flex h-8 items-center">
      <span
        title={me.email || me.login}
        className="flex size-8 shrink-0 items-center justify-center"
      >
        {me.avatarUrl ? (
          <img
            src={me.avatarUrl}
            alt=""
            referrerPolicy="no-referrer"
            className="size-6 rounded-full bg-secondary"
          />
        ) : (
          <span
            aria-hidden
            className="flex size-6 items-center justify-center rounded-full bg-secondary text-xs font-medium"
          >
            {name[0]?.toUpperCase()}
          </span>
        )}
      </span>
      <span className={`min-w-0 truncate ${WIDE_ONLY}`}>{name}</span>
    </SidebarMenuItem>
  )
}
