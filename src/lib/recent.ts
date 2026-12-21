// The machines the user opened last, newest first, for the sidebar. They live
// in this browser's `localStorage`. The server renders the sidebar without
// them, and the browser reads them in an effect, so the first render is the
// same on both sides.
import { useEffect, useState } from 'react'
import { getPrefs } from '#/lib/prefs'

export interface RecentMachine {
  id: string
  name: string
  /** The workspace (org) of the machine: the sidebar shows those of the current one. */
  orgId: string
}

const KEY = 'instabox-ui:recent'
const EVENT = 'instabox-ui:recent'
const MAX = 5

function read(): Array<RecentMachine> {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    if (!Array.isArray(list)) return []
    return list
      .filter(
        (m): m is RecentMachine =>
          !!m &&
          typeof m.id === 'string' &&
          typeof m.name === 'string' &&
          typeof m.orgId === 'string',
      )
      .slice(0, MAX * 4)
  } catch {
    return []
  }
}

/**
 * The machine page calls this when a machine opens. It moves the machine to
 * the top. While names are masked it keeps nothing: the name on screen is an
 * invented one, which must not outlive the mask.
 */
export function noteRecent(machine: RecentMachine) {
  if (getPrefs().mask) return
  const { id, name, orgId } = machine
  const next = [{ id, name, orgId }, ...read().filter((m) => m.id !== id)]
  try {
    // A few per workspace, so that switching the workspace keeps its list.
    localStorage.setItem(KEY, JSON.stringify(next.slice(0, MAX * 4)))
  } catch {
    // Storage is off or full: the list stays as it was.
  }
  window.dispatchEvent(new Event(EVENT))
}

/** The last machines opened in a workspace, at most five; empty during the server render. */
export function useRecent(orgId: string): Array<RecentMachine> {
  const [list, setList] = useState<Array<RecentMachine>>([])
  useEffect(() => {
    const update = () => setList(read())
    update()
    window.addEventListener(EVENT, update)
    // Another tab opened a machine.
    const onStorage = (e: StorageEvent) => e.key === KEY && update()
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(EVENT, update)
      window.removeEventListener('storage', onStorage)
    }
  }, [])
  return list.filter((m) => m.orgId === orgId).slice(0, MAX)
}
