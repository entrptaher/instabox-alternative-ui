// The address of a list keeps its view: the filter text, the sort, and what
// the page adds (a state, a group, a page number). A link to it, a new load
// and the browser's Back then show the same list. The defaults are left out.
import { useEffect, useRef, useState } from 'react'
import type { SortDir } from './fleet'

export interface ListSearch<K extends string> {
  /** The text in the filter field. */
  q?: string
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
  q: text(search.q),
  sort: oneOf(columns, search.sort),
  dir: oneOf(['asc', 'desc'], search.dir),
})

/** The columns of a table of sort values, for `listSearch`. */
export const columnsOf = <K extends string>(by: Record<K, unknown>) => Object.keys(by) as Array<K>

/**
 * The text of a filter field that the address keeps. The field answers at once
 * and the address follows it; a change of the address from elsewhere (Back, a
 * link) sets the field.
 */
export function useFilterText(kept: string | undefined, keep: (q: string | undefined) => void) {
  const [query, setQuery] = useState(kept ?? '')
  const written = useRef(kept ?? '')
  useEffect(() => {
    if ((kept ?? '') === written.current) return
    written.current = kept ?? ''
    setQuery(written.current)
  }, [kept])
  const change = (value: string) => {
    setQuery(value)
    written.current = value
    keep(value || undefined)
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
