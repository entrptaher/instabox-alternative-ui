// The view of a list. Its address keeps the sort and what the page adds (a
// state, a group, a page number); the defaults are left out. The filter text
// can be a name, so it is not in the address: the state of the history entry
// keeps it, with whose names it holds. A new load and the browser's Back show
// the same list; while names are hidden, a text typed before does not show.
import { useLocation, useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { isHydrated } from './hydration'
import { shownNames } from './prefs'
import type { HistoryState } from '@tanstack/react-router'
import type { SortDir } from './fleet'
import type { KeptFilter } from './mask-stored'

declare module '@tanstack/react-router' {
  interface HistoryState {
    filter?: KeptFilter
  }
}

export interface ListSearch<K extends string> {
  /** The column of the sort, and its direction. */
  sort?: K
  dir?: SortDir
}

export const text = (v: unknown) => (typeof v === 'string' && v ? v : undefined)
export const oneOf = <T extends string | number>(list: ReadonlyArray<T>, v: unknown) =>
  list.includes(v as T) ? (v as T) : undefined

/** The good values of an address; `columns`: the ones that the list sorts by. */
export const listSearch = <K extends string>(
  search: Record<string, unknown>,
  columns: ReadonlyArray<K>,
): ListSearch<K> => ({
  sort: oneOf(columns, search.sort),
  dir: oneOf(['asc', 'desc'], search.dir),
})

/** The columns of a table of sort values, for `listSearch`. */
export const columnsOf = <K extends string>(by: Record<K, unknown>) => Object.keys(by) as Array<K>

/** The state of a history entry that keeps the filter text `q`. */
export const filterState = (q: string | undefined): HistoryState =>
  q ? { filter: { q, names: shownNames() } } : {}

/** The filter text of a history entry, when it holds the names that the page shows. */
export const filterOf = ({ filter }: HistoryState) =>
  filter?.names === shownNames() ? filter.q : undefined

/**
 * The text of the filter field of the list at `path`. The field answers at once
 * and the history entry follows it; another entry (Back, a link) sets the
 * field. The server does not know the text: a new load sets it after hydration.
 */
export function useFilterText(path: string) {
  const navigate = useNavigate()
  const kept = useLocation({
    // While another page opens, this list stays as it is.
    select: (l) => (l.pathname.replace(/(.)\/$/, '$1') === path ? (filterOf(l.state) ?? '') : undefined),
  })
  const [query, setQuery] = useState(() => (isHydrated() && kept) || '')
  const written = useRef(query)
  useEffect(() => {
    if (kept === undefined || kept === written.current) return
    written.current = kept
    setQuery(kept)
  }, [kept])
  const change = (value: string) => {
    setQuery(value)
    written.current = value
    void navigate({ to: '.', search: true, state: filterState(value), replace: true, resetScroll: false })
  }
  return [query, change] as const
}

// In memory: a new load starts again, and the server never writes it.
const folds = new Map<string, { group: string; keys: ReadonlySet<string> }>()
const NONE: ReadonlySet<string> = new Set()

/**
 * The folded groups of a list. They stay while the user is on another page, so
 * that the list comes back at its old length. They belong to one grouping:
 * another one starts unfolded.
 */
export function useFolds(list: string, group: string) {
  const [fold, setFold] = useState(() => folds.get(list))
  const folded = fold?.group === group ? fold.keys : NONE
  const toggle = (key: string) => {
    const keys = new Set(folded)
    if (!keys.delete(key)) keys.add(key)
    const next = { group, keys }
    folds.set(list, next)
    setFold(next)
  }
  return [folded, toggle] as const
}
