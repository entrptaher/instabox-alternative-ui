// The way back from a page to the list that it was opened from: "All jobs",
// "All tickets", "All webhooks" and the arrow of a machine. It is a step back
// in the browser's history, to the list as the user left it: the history entry
// has the filter, the state, the group, the sort and the page, and the router
// brings the scroll position back. The browser's Back does the same. A page that was
// opened from elsewhere goes to the plain list.
import { useLocation, useRouter } from '@tanstack/react-router'
import { useEffect } from 'react'
import { filterOf, filterState } from './list-search'
import { shownNames } from './prefs'
import type { AnyRouter, ParsedLocation } from '@tanstack/react-router'
import type { MouseEvent } from 'react'
import type { MachinesView } from './fleet'

const LISTS = ['/machines', '/ci', '/support', '/webhooks'] as const
export type List = (typeof LISTS)[number]

const pathOf = (l: ParsedLocation) => l.pathname.replace(/(.)\/$/, '$1')
const placeOf = (l: ParsedLocation) => l.state.__TSR_index
const keyOf = (l: ParsedLocation) => l.state.__TSR_key ?? ''
const listOf = (l: ParsedLocation) => LISTS.find((list) => `${pathOf(l)}/`.startsWith(`${list}/`))

// For each page under a list (by the key of its history entry), the place of
// the list in the history. All that is under an entry stays as it is while the
// entry exists, so the place stays right.
let origins = new Map<string, number>()
// What each list showed when the user left it, by its place. Only in memory:
// it can hold a name in the filter.
const views = new Map<number, Record<string, unknown>>()

const STORE = 'instabox-ui:back-to-list'
const MAX = 50

// The places alone survive a new load, for the names that were on the page
// then: after a switch of the mask an older address holds the other names.
function readStore() {
  try {
    const stored = JSON.parse(sessionStorage.getItem(STORE) ?? 'null') as {
      names: string
      origins: Array<[string, number]>
    } | null
    if (stored?.names === shownNames()) origins = new Map(stored.origins)
  } catch {
    // Storage is off, or holds something else: nothing is known.
  }
}

function writeStore() {
  try {
    const kept = [...origins].slice(-MAX)
    sessionStorage.setItem(STORE, JSON.stringify({ names: shownNames(), origins: kept }))
  } catch {
    // Storage is off or full: the places last until the next load.
  }
}

function note(from: ParsedLocation | undefined, to: ParsedLocation) {
  const list = listOf(to)
  if (!list) return
  if (pathOf(to) === list) {
    views.set(placeOf(to), { ...to.search, q: filterOf(to.state) })
    return
  }
  if (!from || origins.has(keyOf(to)) || listOf(from) !== list) return
  // Opened from the list, or from another page that was opened from it (one machine after another).
  const origin = pathOf(from) === list ? placeOf(from) : origins.get(keyOf(from))
  if (origin === undefined || origin >= placeOf(to)) return
  origins.set(keyOf(to), origin)
  writeStore()
}

// A tile takes its place just after the first render, and its table then
// starts at the top again: for a moment, the table keeps the position that the
// router gave it.
function holdTables() {
  const tables = () =>
    [...document.querySelectorAll<HTMLElement>('[data-slot=table-container]')].map(
      (el) => [el.closest<HTMLElement>('[data-tile]')?.dataset.tile ?? '', el] as const,
    )
  const tops = new Map(tables().map(([id, el]) => [id, el.scrollTop]))
  if (![...tops.values()].some(Boolean)) return
  let frames = 20
  const hold = () => {
    for (const [id, el] of tables()) if (el.scrollTop === 0) el.scrollTop = tops.get(id) ?? 0
    if (--frames > 0) requestAnimationFrame(hold)
  }
  requestAnimationFrame(hold)
}

/** Follows the user from a list to its pages. The dashboard's layout runs it once. */
export function useListTrail() {
  const router: AnyRouter = useRouter()
  useEffect(() => {
    readStore()
    note(undefined, router.state.location)
    const stop = [
      router.subscribe('onBeforeLoad', (e) => note(e.fromLocation, e.toLocation)),
      router.subscribe('onRendered', (e) => {
        if (e.pathChanged) holdTables()
      }),
    ]
    return () => stop.forEach((f) => f())
  }, [router])
}

const VIEW_KEYS = ['q', 'state', 'sort', 'dir', 'group'] as const

/**
 * The way back to `list`: `link` for a `Link` (its address is the list's, for
 * a new tab), `go` for an action that ends the page (Delete). `view`: the
 * machines' view, which the list beside a machine can change; then the table
 * opens with the new one.
 */
export function useBackToList(list: List, view?: MachinesView) {
  const router: AnyRouter = useRouter()
  const here = useLocation()
  const origin = origins.get(keyOf(here))
  const left = origin === undefined ? undefined : views.get(origin)
  const { q, ...search } = (view ?? left ?? {}) as MachinesView

  const back = () => {
    const now = router.state.location
    const place = origins.get(keyOf(now))
    if (place === undefined) return false
    const was = views.get(place)
    if (view && !(was && VIEW_KEYS.every((k) => was[k] === view[k]))) return false
    router.history.go(place - placeOf(now))
    return true
  }

  return {
    link: {
      to: list,
      search: search as never,
      state: filterState(q),
      onClick: (e: MouseEvent) => {
        // A click with a key opens a new tab: that is the browser's.
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
        if (back()) e.preventDefault()
      },
    },
    go: () => {
      if (!back()) void router.navigate({ to: list, search: search as never, state: filterState(q) })
    },
  }
}
