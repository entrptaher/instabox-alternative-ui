import { Link, useLocation } from '@tanstack/react-router'
import {
  ArrowUpRight,
  Box,
  Check,
  ChevronsUpDown,
  Gauge,
  KeyRound,
  Layers,
  PanelLeft,
  Search,
  Shield,
  Users,
} from 'lucide-react'
import { BrandMark } from '#/components/brand-mark'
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
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '#/components/ui/sidebar'
import { useDashboard } from '#/lib/dashboard'
import { capitalize } from '#/lib/format'
import { useMachinesView } from '#/lib/machines-view'
import { selectWorkspace } from '#/lib/workspace'
import type { LucideIcon } from 'lucide-react'

export const NAV: Array<{ label: string; to: string; icon: LucideIcon }> = [
  { label: 'Machines', to: '/machines', icon: Box },
  { label: 'Snapshots', to: '/snapshots', icon: Layers },
  { label: 'Secrets', to: '/secrets', icon: Shield },
  { label: 'API keys', to: '/keys', icon: KeyRound },
  { label: 'Members', to: '/members', icon: Users },
  { label: 'Usage', to: '/usage', icon: Gauge },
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
      </SidebarContent>
      <SidebarFooter className="pb-3">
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

  return (
    <SidebarGroup>
      <SidebarGroupContent>
        <SidebarMenu>
          {NAV.map(({ label, to, icon: Icon }) => (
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
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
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
