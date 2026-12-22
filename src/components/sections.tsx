// A page of settings: a list of sections at the left, one section at the right.
// The address names the section (`?section=alerts`), so a link opens it, the
// browser's Back works, and the server renders the right one.
//
//   const SECTIONS = [{ id: 'general', label: 'General' }, …] as const
//   <Sections items={SECTIONS} value={section}>
//     {section === 'general' && <SettingsCard title="Workspace"> … </SettingsCard>}
//   </Sections>
//
// A section holds one to three `SettingsCard`s, one under the other, each over
// the full width: the label at the left, the control or the value at the right.
// The list names the open section, so a card with that title does not show it. The content is
// `@container/block`, as a `Block` is. Settings are not `Tiles`: nobody rearranges
// a form. A task with an order is `Steps`.
import { Link } from '@tanstack/react-router'
import { createContext, useEffect, useRef } from 'react'
import { cn } from '#/lib/utils'
import type { ReactNode } from 'react'

export interface Section {
  id: string
  label: string
  /** A short value at the right of the label: a count. */
  value?: ReactNode
}

/** The label of the open section: a `SettingsCard` with this title does not repeat it. */
export const OpenSection = createContext<string | undefined>(undefined)

/** The section an address asks for, else the first one. */
export const sectionOf = <T extends ReadonlyArray<Section>>(items: T, asked: unknown): T[number]['id'] =>
  items.find((s) => s.id === asked)?.id ?? items[0].id

export function Sections({
  items,
  value,
  label = 'Sections',
  children,
}: {
  items: ReadonlyArray<Section>
  value: string
  label?: string
  children: ReactNode
}) {
  // Where the list is one row that scrolls, the open section is in view.
  const list = useRef<HTMLElement>(null)
  useEffect(() => {
    const nav = list.current
    const open = nav?.querySelector<HTMLElement>('[aria-current]')
    if (nav && open && nav.scrollWidth > nav.clientWidth)
      nav.scrollTo({ left: open.offsetLeft - (nav.clientWidth - open.offsetWidth) / 2 })
  }, [value])

  return (
    <div
      data-slot="sections"
      className="mt-6 grid flex-none grid-cols-1 items-start gap-x-6 gap-y-4 pb-8 @3xl/page:grid-cols-12"
    >
      <nav
        ref={list}
        aria-label={label}
        className="relative -mx-4 flex gap-1 overflow-x-auto px-4 [scrollbar-width:none] @3xl/page:sticky @3xl/page:top-8 @3xl/page:col-span-3 @3xl/page:mx-0 @3xl/page:flex-col @3xl/page:gap-0.5 @3xl/page:overflow-visible @3xl/page:px-0"
      >
        {items.map((s, i) => {
          const open = s.id === value
          return (
            <Link
              key={s.id}
              to="."
              // The first section is the page's own address.
              search={((prev: Record<string, unknown>) => ({
                ...prev,
                section: i === 0 ? undefined : s.id,
              })) as never}
              resetScroll={false}
              // Exact: the address of the first section has no `section`, so a loose match is true for every section.
              activeOptions={{ exact: true }}
              aria-current={open ? 'page' : undefined}
              className={cn(
                'flex h-(--control-h) flex-none items-center justify-between gap-3 rounded-lg px-3 whitespace-nowrap transition-colors max-md:h-10',
                open
                  ? 'bg-accent text-foreground'
                  : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
              )}
            >
              {s.label}
              {s.value !== undefined && (
                <span className="text-xs text-subtle-foreground tabular-nums">{s.value}</span>
              )}
            </Link>
          )
        })}
      </nav>
      <div className="@container/block grid min-w-0 gap-6 @3xl/page:col-span-9">
        <OpenSection value={items.find((s) => s.id === value)?.label}>{children}</OpenSection>
      </div>
    </div>
  )
}
