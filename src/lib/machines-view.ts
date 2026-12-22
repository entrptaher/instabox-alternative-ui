// The table's current view, kept for the session, so that the list beside an
// open machine and the links back to the table show the same machines in the
// same order as the table did.
import { useSyncExternalStore } from 'react'
import { SORT_KEYS, STATE_FILTERS } from './fleet'
import { readView, writeView } from './mask-stored'
import { shownNames, switchingNames } from './prefs'
import type { MachinesView, SortDir, SortKey, StateFilter } from './fleet'

const EMPTY: MachinesView = {}

const listeners = new Set<() => void>()

const isString = (v: unknown): v is string => typeof v === 'string'

// What sessionStorage holds may be old or edited by hand: keep the known keys with good values.
function clean(raw: unknown): MachinesView {
  if (!raw || typeof raw !== 'object') return {}
  const r = raw as Record<string, unknown>
  const view: MachinesView = {}
  if (isString(r.q) && r.q) view.q = r.q
  if (STATE_FILTERS.includes(r.state as StateFilter))
    view.state = r.state as StateFilter
  if (SORT_KEYS.includes(r.sort as SortKey)) view.sort = r.sort as SortKey
  if (r.dir === 'asc' || r.dir === 'desc') view.dir = r.dir as SortDir
  if (
    isString(r.group) &&
    (r.group === 'none' ||
      r.group === 'state' ||
      r.group === 'template' ||
      (r.group.startsWith('label:') && r.group.length > 'label:'.length))
  )
    view.group = r.group
  return view
}

function parse(json: string): MachinesView {
  if (!json) return EMPTY
  try {
    const stored = JSON.parse(json) as { names?: unknown } | null
    // A search of another set of names finds nothing here (`mask-stored.ts` converts it).
    return (stored?.names ?? 'off') === shownNames() ? clean(stored) : EMPTY
  } catch {
    return EMPTY
  }
}

/** The saved view; `{}` when there is none. */
export const readMachinesView = (): MachinesView => parse(readView())

/** Keeps the view for the session and tells every reader. */
export function saveMachinesView(view: MachinesView) {
  if (!switchingNames()) writeView(shownNames(), clean(view))
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  // sessionStorage belongs to one tab, so no `storage` event can come from another.
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

// useSyncExternalStore needs the same object until the view changes.
let cachedJson: string | undefined
let cachedView: MachinesView = EMPTY

function getSnapshot(): MachinesView {
  const json = readView()
  if (json !== cachedJson) {
    cachedJson = json
    cachedView = parse(json)
  }
  return cachedView
}

const getServerSnapshot = () => EMPTY

/** The saved view, updated when the table saves another. */
export const useMachinesView = (): MachinesView =>
  useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
