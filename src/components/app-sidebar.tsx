import { useQuery } from '@tanstack/react-query'
import { Link, useLocation } from '@tanstack/react-router'
import { useState } from 'react'
import { toast } from 'sonner'
import {
  ArrowUpRight,
  BookOpen,
  Box,
  Cable,
  Check,
  ChevronsUpDown,
  CreditCard,
  Gauge,
  HardDrive,
  KeyRound,
  LayoutDashboard,
  Layers,
  LifeBuoy,
  PanelLeft,
  Scale,
  Search,
  Settings,
  Shield,
  Shuffle,
  SlidersHorizontal,
  Users,
  UserRound,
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
  DropdownMenuSeparator,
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
import { machinesQuery, orgQuery } from '#/instabox/queries'
import { usageQuery } from '#/instabox/snapshot-usage-queries'
import { useDashboard } from '#/lib/dashboard'
import { capitalize, usd } from '#/lib/format'
import { filterState } from '#/lib/list-search'
import { useMachinesView } from '#/lib/machines-view'
import { switchMask, usePref } from '#/lib/prefs'
import { useRecent } from '#/lib/recent'
import { nearSpendLimit } from '#/lib/spend'
import { cn } from '#/lib/utils'
import { selectWorkspace } from '#/lib/workspace'
import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

export interface NavPage {
  label: string
  to: string
  icon: LucideIcon
}
export interface NavLink {
  label: string
  href: string
  icon: LucideIcon
  /** Where it opens: "the official dashboard", "the instabox site". */
  where: string
}
type NavItem = NavPage | NavLink

export const isLink = (item: NavItem): item is NavLink => 'href' in item

export const DOCS: NavLink = { label: 'Docs', href: 'https://instabox.sh/docs', icon: BookOpen, where: 'the instabox site' }
export const RULES: NavLink = { label: 'Rules', href: 'https://instabox.sh/rules', icon: Scale, where: 'the instabox site' }

// Every page, in the groups of the official dashboard: what runs; what the
// machines are given and what drives them; the workspace and its money;
// help. Volume has no route in the public API: it opens the official page.
export const NAV_GROUPS: Array<Array<NavItem>> = [
  [
    { label: 'Machines', to: '/machines', icon: Box },
    { label: 'Snapshots', to: '/snapshots', icon: Layers },
    { label: 'Ports', to: '/ports', icon: Cable },
    { label: 'Volume', href: 'https://dashboard.instabox.sh/volume', icon: HardDrive, where: 'the official dashboard' },
  ],
  [
    { label: 'Secrets', to: '/secrets', icon: Shield },
    { label: 'API keys', to: '/keys', icon: KeyRound },
    { label: 'Webhooks', to: '/webhooks', icon: Webhook },
    { label: 'CI', to: '/ci', icon: Workflow },
  ],
  [
    { label: 'Members', to: '/members', icon: Users },
    { label: 'Usage', to: '/usage', icon: Gauge },
    { label: 'Billing', to: '/billing', icon: CreditCard },
    { label: 'Settings', to: '/settings', icon: Settings },
    { label: 'Support', to: '/support', icon: LifeBuoy },
  ],
]

/** The links out of this app, in the account's menu and in the command menu. */
export const HELP: Array<NavLink> = [
  DOCS,
  RULES,
  { label: 'Official dashboard', href: 'https://dashboard.instabox.sh', icon: LayoutDashboard, where: 'the official dashboard' },
]

/** The user's own pages, in the account's menu. */
const ACCOUNT: Array<NavPage> = [
  { label: 'Profile', to: '/profile', icon: UserRound },
  { label: 'Preferences', to: '/preferences', icon: SlidersHorizontal },
]

/** Every page of this app, in the navigation's order, then those of the account. */
export const NAV: Array<NavPage> = [
  ...NAV_GROUPS.flat().filter((i): i is NavPage => !isLink(i)),
  ...ACCOUNT,
]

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
          <span className={`min-w-0 flex-1 truncate font-medium tracking-[-0.02em] ${WIDE_ONLY}`}>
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
        {/* One row: the account's menu, and the two switches of this screen. On the rail they stand in a column. */}
        <div className="flex items-center gap-0.5 group-data-[collapsible=icon]:flex-col-reverse">
          <Account />
          <HideNames />
          <WidthToggle />
        </div>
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
  const { q, ...machinesView } = useMachinesView()

  return (
    <>
      {NAV_GROUPS.map((items, g) => (
        <SidebarGroup key={g}>
          <SidebarGroupContent>
            <SidebarMenu>
              {items.map((item) =>
                isLink(item) ? (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton asChild tooltip={`${item.label} (${item.where})`}>
                      <a href={item.href} target="_blank" rel="noreferrer">
                        <item.icon aria-hidden />
                        <span>{item.label}</span>
                        <ArrowUpRight
                          aria-hidden
                          className={`ml-auto text-subtle-foreground ${WIDE_ONLY}`}
                        />
                        <span className="sr-only">(opens {item.where})</span>
                      </a>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ) : (
                  <SidebarMenuItem key={item.to}>
                    <SidebarMenuButton
                      asChild
                      tooltip={item.label}
                      isActive={pathname.startsWith(item.to)}
                    >
                      <Link
                        to={item.to}
                        search={item.to === '/machines' ? machinesView : undefined}
                        state={item.to === '/machines' ? filterState(q) : undefined}
                        // On a phone the sidebar is a sheet over the page: close it once the user has chosen.
                        onClick={() => isMobile && setOpenMobile(false)}
                      >
                        <item.icon aria-hidden />
                        <span>{item.label}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ),
              )}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      ))}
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

/** The month's cost against the included amount; a link to Usage. Not on a free plan. */
function MonthCost() {
  const { org } = useDashboard()
  const usage = useQuery({ ...usageQuery(org.id), enabled: org.tier !== 'free' })
  // The spend cap and the payment state are only here, not in the list of workspaces. Billing reads the same.
  const detail = useQuery({ ...orgQuery(org.id), enabled: org.tier !== 'free' })
  const cost = usage.data?.cost
  if (org.tier === 'free' || !cost) return null
  const near = nearSpendLimit(detail.data ?? org, cost)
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
        label={`This month's cost against the included amount${near ? ', near a limit' : ''}`}
        urgent={near}
        className="mt-2"
      />
      <span className="mt-1.5 block text-xs text-muted-foreground tabular-nums">
        {usd(cost.allowanceUSD)} included
      </span>
    </Link>
  )
}

/** A round icon control of the foot, with its name in a tooltip. */
function FootButton({
  label,
  hint,
  pressed,
  disabled,
  onClick,
  children,
}: {
  label: string
  hint?: string
  pressed?: boolean
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          aria-pressed={pressed}
          disabled={disabled}
          onClick={onClick}
          className={cn(
            'flex size-8 flex-none items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground disabled:opacity-50 max-md:size-10 [&>svg]:size-4',
            pressed && 'bg-sidebar-accent text-foreground',
          )}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side="right">
        <span className="flex items-center gap-2">
          {label}
          {hint && <Kbd>{hint}</Kbd>}
        </span>
      </TooltipContent>
    </Tooltip>
  )
}

/**
 * Puts invented names, IDs and emails in place of the real ones, for a
 * screenshot to share, and brings the real ones back. While they are hidden
 * the control stays pressed, and a second one makes other names.
 */
function HideNames() {
  const mask = usePref('mask')
  const [pending, setPending] = useState(false)
  const run = (to: 'on' | 'off' | 'shuffle') => {
    setPending(true)
    // The page loads again when the switch succeeds.
    switchMask(to).catch((e: unknown) => {
      setPending(false)
      toast.error(to === 'off' ? 'Could not show the names' : 'Could not hide the names', {
        description: errorMessage(e),
      })
    })
  }
  return (
    <>
      {mask && (
        <FootButton label="Other names" disabled={pending} onClick={() => run('shuffle')}>
          <Shuffle aria-hidden />
        </FootButton>
      )}
      <FootButton
        label={mask ? 'Show names' : 'Hide names for a screenshot'}
        pressed={mask}
        disabled={pending}
        onClick={() => run(mask ? 'off' : 'on')}
      >
        <VenetianMask aria-hidden />
      </FootButton>
    </>
  )
}

function WidthToggle() {
  const { isMobile, state, toggleSidebar } = useSidebar()
  // The phone sheet is always wide.
  if (isMobile) return null
  return (
    <FootButton
      label={state === 'expanded' ? 'Collapse the sidebar' : 'Expand the sidebar'}
      hint="⌘B"
      onClick={toggleSidebar}
    >
      <PanelLeft aria-hidden />
    </FootButton>
  )
}

/** The account at the foot: its menu holds the user's own pages and the links out of this app. */
function Account() {
  const { me } = useDashboard()
  const { isMobile, setOpenMobile, state } = useSidebar()
  const pathname = useLocation({ select: (location) => location.pathname })
  const name = me.name || me.login
  const close = () => isMobile && setOpenMobile(false)
  return (
    <SidebarMenu className="min-w-0 flex-1 group-data-[collapsible=icon]:flex-none">
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              tooltip={name}
              aria-label={`Account: ${name}`}
              isActive={/^\/(profile|preferences)/.test(pathname)}
              className="data-[state=open]:bg-sidebar-accent"
            >
              {me.avatarUrl ? (
                <img
                  src={me.avatarUrl}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="size-5 flex-none rounded-full bg-secondary group-data-[collapsible=icon]:-ml-0.5"
                />
              ) : (
                <span
                  aria-hidden
                  className="flex size-5 flex-none items-center justify-center rounded-full bg-secondary text-xs font-medium group-data-[collapsible=icon]:-ml-0.5"
                >
                  {name[0]?.toUpperCase()}
                </span>
              )}
              <span className="min-w-0 truncate">{name}</span>
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side={state === 'collapsed' && !isMobile ? 'right' : 'top'}
            align={state === 'collapsed' && !isMobile ? 'end' : 'start'}
            sideOffset={8}
            className="min-w-56"
          >
            {ACCOUNT.map((page) => (
              <DropdownMenuItem key={page.to} asChild>
                <Link to={page.to} onClick={close}>
                  <page.icon aria-hidden />
                  {page.label}
                </Link>
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            {HELP.map((l) => (
              <DropdownMenuItem key={l.href} asChild>
                <a href={l.href} target="_blank" rel="noreferrer">
                  <l.icon aria-hidden />
                  {l.label}
                  <ArrowUpRight aria-hidden className="ml-auto text-subtle-foreground" />
                  <span className="sr-only">(opens {l.where})</span>
                </a>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
