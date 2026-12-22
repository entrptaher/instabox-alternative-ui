// What this browser keeps between two pages and that holds names or IDs of the
// account: the machines opened last (`recent.ts`), the view of the machines
// table with its search (`machines-view.ts`), and the filter text of a list in
// its history entry (`list-search.ts`). Each stored value says whose
// names it holds (`names`): the real ones ("off") or an invented set
// ("on.<seed>"). A switch of the mask converts them before the page loads
// again, except in older history entries, which only their own page can write.
// A reader takes only a value of the names that its page shows.

export interface RecentMachine {
  id: string
  name: string
  /** The workspace (org) of the machine: the sidebar shows those of the current one. */
  orgId: string
}

/** The filter text of a list, in the state of its history entry. */
export interface KeptFilter {
  q: string
  names: string
}

const RECENT = 'instabox-ui:recent'
const VIEW = 'instabox-ui:machines-view'
/** Sent on `window` after the stored machines changed in this tab. */
export const RECENT_EVENT = RECENT
export const RECENT_KEY = RECENT
/** A few per workspace, so that switching the workspace keeps its list. */
const MAX = 20

const isMachine = (m: unknown): m is RecentMachine => {
  const r = m as RecentMachine | null
  return !!r && typeof r.id === 'string' && typeof r.name === 'string' && typeof r.orgId === 'string'
}

function parse(text: string | null): unknown {
  try {
    return JSON.parse(text ?? 'null')
  } catch {
    return null
  }
}

function storedRecent(): { names: string; list: Array<RecentMachine> } | null {
  const raw = parse(localStorage.getItem(RECENT))
  // Earlier builds stored the list alone, and only while the real names showed.
  const { names, list } = Array.isArray(raw)
    ? { names: 'off', list: raw as Array<unknown> }
    : ((raw ?? {}) as { names?: unknown; list?: unknown })
  if (typeof names !== 'string' || !Array.isArray(list)) return null
  return { names, list: list.filter(isMachine).slice(0, MAX) }
}

/** The machines opened last, when they are stored with the names that the page shows. */
export function readRecent(names: string): Array<RecentMachine> {
  try {
    const stored = storedRecent()
    return stored?.names === names ? stored.list : []
  } catch {
    return []
  }
}

export function writeRecent(names: string, list: Array<RecentMachine>) {
  try {
    if (list.length) localStorage.setItem(RECENT, JSON.stringify({ names, list: list.slice(0, MAX) }))
    else localStorage.removeItem(RECENT)
  } catch {
    // Storage is off or full: the list stays as it was.
  }
  window.dispatchEvent(new Event(RECENT_EVENT))
}

/** The stored view as text (`''` for none): an object with `names` and the view's own fields. */
export function readView(): string {
  try {
    return sessionStorage.getItem(VIEW) ?? ''
  } catch {
    return ''
  }
}

export function writeView(names: string, view: object) {
  try {
    if (Object.keys(view).length) sessionStorage.setItem(VIEW, JSON.stringify({ ...view, names }))
    else sessionStorage.removeItem(VIEW)
  } catch {
    // Storage is off or full: the view is not kept.
  }
}

/** The parameters as they read under other names: the server converts them, like a page's address. */
async function convert(params: URLSearchParams, from: string, to: string): Promise<URLSearchParams> {
  const query = new URLSearchParams({ from, to, href: `/?${params}`, workspace: '' })
  const response = await fetch(`/api/instabox/_mask?${query}`, { cache: 'no-store' })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const { href } = (await response.json()) as { href: string }
  return new URL(href, 'http://page.invalid').searchParams
}

async function followRecent(to: string) {
  const stored = storedRecent()
  if (!stored || stored.names === to) return
  let list: Array<RecentMachine> = []
  try {
    const params = new URLSearchParams()
    for (const m of stored.list) {
      params.append('machine', m.id)
      params.append('org', m.orgId)
      params.append('name', m.name)
    }
    const out = await convert(params, stored.names, to)
    const [ids, orgs, names] = ['machine', 'org', 'name'].map((k) => out.getAll(k))
    // One that did not change is not known any more (a deleted machine): it would keep its old name.
    list = stored.list
      .map((m, i) => ({ was: m, now: { id: ids[i], orgId: orgs[i], name: names[i] } }))
      .filter(({ was, now }) => isMachine(now) && now.id !== was.id && now.orgId !== was.orgId && now.name !== was.name)
      .map(({ now }) => now)
  } catch {
    // Not converted: an empty list, and not the names of before.
  }
  writeRecent(to, list)
}

async function followView(to: string) {
  const view = parse(readView()) as { names?: unknown; q?: unknown; group?: unknown } | null
  if (!view || typeof view !== 'object') return
  const { names = 'off', ...rest } = view
  if (names === to) return
  const kept: Record<string, unknown> = { ...rest }
  delete kept.q
  delete kept.group
  try {
    const params = new URLSearchParams()
    for (const k of ['q', 'group'] as const) if (typeof rest[k] === 'string') params.set(k, rest[k])
    if (params.size) for (const [k, v] of await convert(params, String(names), to)) kept[k] = v
  } catch {
    // Not converted: the view keeps its order, and not its search.
  }
  writeView(to, kept)
}

/** The filter text of the open page under the names `to`; none when it has none, or cannot be converted. */
export async function followFilter(to: string): Promise<KeptFilter | undefined> {
  const { filter } = (history.state ?? {}) as { filter?: KeptFilter }
  if (!filter) return undefined
  try {
    const q = (await convert(new URLSearchParams({ q: filter.q }), filter.names, to)).get('q')
    return q ? { q, names: to } : undefined
  } catch {
    return undefined
  }
}

/** Loads the page again at `href`, in the same history entry, with this filter text in its list. */
export function openAgain(href: string, filter: KeptFilter | undefined) {
  if (!filter) return location.replace(href)
  // The router watches `history.replaceState` of the page and would open the
  // address in the old page first: this is the browser's own function.
  History.prototype.replaceState.call(history, { ...history.state, filter }, '', href)
  location.reload()
}

/** Converts what the browser keeps to the names `to`; nothing to do when it holds these already. */
export async function followMask(to: string): Promise<void> {
  try {
    await Promise.all([followRecent(to), followView(to)])
  } catch {
    // Storage is off: nothing is kept.
  }
}
