// The keyboard of the whole dashboard: `?` opens the sheet of every
// shortcut, `N` makes a machine, `G` then a letter goes to a page. Keys typed
// in a field or in the terminal are the field's own.
import { useNavigate } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import { Kbd } from '#/components/kit'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { TITLE } from '#/components/kit'
import type { ReactNode } from 'react'

/** `G` then one of these keys goes to the page. */
export const GO_TO: Array<[key: string, to: string, label: string]> = [
  ['m', '/machines', 'Machines'],
  ['s', '/snapshots', 'Snapshots'],
  ['p', '/ports', 'Ports'],
  ['u', '/usage', 'Usage'],
  ['k', '/keys', 'API keys'],
  ['c', '/ci', 'CI'],
  ['b', '/billing', 'Billing'],
  [',', '/preferences', 'Preferences'],
]

const SECTIONS: Array<{ title: string; rows: Array<[keys: Array<string>, what: string]> }> = [
  {
    title: 'Everywhere',
    rows: [
      [['⌘', 'K'], 'Jump to a page or machine, or run an action'],
      [['/'], 'Filter the list of the page'],
      [['N'], 'New machine'],
      [['⌘', 'B'], 'Collapse or expand the sidebar'],
      [['?'], 'These shortcuts'],
    ],
  },
  {
    title: 'Go to',
    rows: GO_TO.map(([key, , label]) => [['G', key === ',' ? ',' : key.toUpperCase()], label]),
  },
  {
    title: 'In the search',
    rows: [
      [['↑', '↓'], 'Move'],
      [['↵'], 'Open'],
      [['⌘', '↵'], 'Open a machine with its terminal'],
      [['Esc'], 'Close'],
    ],
  },
  {
    title: 'New machine',
    rows: [
      [['←', '→'], 'Choose a size, a template or a snapshot'],
      [['⌘', '↵'], 'Create'],
    ],
  },
  {
    title: 'Tiles',
    rows: [
      [['Space'], 'Pick up the focused tile, and drop it'],
      [['←', '→', '↑', '↓'], 'Move the tile you hold'],
      [['Esc'], 'Put it back'],
    ],
  },
]

function Keys({ keys }: { keys: Array<string> }) {
  return (
    <span className="flex flex-none items-center gap-1">
      {keys.map((k, i) => (
        <Kbd key={i}>{k}</Kbd>
      ))}
    </span>
  )
}

/** Whether a key press belongs to a field or the terminal, not to the shortcuts. */
export function typingIn(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    target.isContentEditable ||
    Boolean(target.closest('.xterm, [role=dialog], [role=menu], [role=listbox]'))
  )
}

/** The sheet of every shortcut. */
export function ShortcutsSheet({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className={TITLE}>Keyboard shortcuts</DialogTitle>
          <DialogDescription>On Windows and Linux, Ctrl takes the place of ⌘.</DialogDescription>
        </DialogHeader>
        {/* Two columns that fill from the top, so that a short list leaves no hole under it. */}
        <div className="gap-x-8 sm:columns-2">
          {SECTIONS.map((s) => (
            <Section key={s.title} title={s.title}>
              {s.rows.map(([keys, what]) => (
                <li key={what} className="flex min-h-8 items-center justify-between gap-4">
                  <span className="min-w-0">{what}</span>
                  <Keys keys={keys} />
                </li>
              ))}
            </Section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-5 break-inside-avoid last:mb-0">
      <h3 className="mb-1 text-xs font-medium text-muted-foreground">{title}</h3>
      <ul className="divide-y divide-line-subtle">{children}</ul>
    </section>
  )
}

/** `?`, `N` and `G` then a letter, on the whole dashboard. */
export function useGlobalShortcuts(openSheet: () => void) {
  const navigate = useNavigate()
  const pendingG = useRef(0)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return
      if (typingIn(e.target)) return
      const key = e.key.toLowerCase()
      if (e.key === '?') {
        e.preventDefault()
        openSheet()
        return
      }
      if (performance.now() - pendingG.current < 1200) {
        pendingG.current = 0
        const to = GO_TO.find(([k]) => k === key)?.[1]
        if (to) {
          e.preventDefault()
          void navigate({ to })
        }
        return
      }
      if (key === 'g') {
        pendingG.current = performance.now()
        return
      }
      if (key === 'n') {
        e.preventDefault()
        void navigate({ to: '/machines/new' })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [navigate, openSheet])
}
