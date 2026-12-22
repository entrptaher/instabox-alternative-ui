// The machines the user opened last, newest first, for the sidebar. They live
// in this browser's `localStorage`. The server renders the sidebar without
// them, and the browser reads them in an effect, so the first render is the
// same on both sides.
import { useEffect, useState } from 'react'
import { RECENT_EVENT, RECENT_KEY, readRecent, writeRecent } from '#/lib/mask-stored'
import type { RecentMachine } from '#/lib/mask-stored'
import { shownNames, switchingNames } from '#/lib/prefs'

const MAX = 5

/**
 * The machine page calls this when a machine opens. It moves the machine to
 * the top. While names are hidden the list holds the invented ones, and a
 * switch converts them (`mask-stored.ts`).
 */
export function noteRecent({ id, name, orgId }: RecentMachine) {
  if (switchingNames()) return
  const names = shownNames()
  writeRecent(names, [{ id, name, orgId }, ...readRecent(names).filter((m) => m.id !== id)])
}

/** The last machines opened in a workspace, at most five; empty during the server render. */
export function useRecent(orgId: string): Array<RecentMachine> {
  const [list, setList] = useState<Array<RecentMachine>>([])
  useEffect(() => {
    const update = () => setList(readRecent(shownNames()))
    update()
    window.addEventListener(RECENT_EVENT, update)
    // Another tab opened a machine.
    const onStorage = (e: StorageEvent) => e.key === RECENT_KEY && update()
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(RECENT_EVENT, update)
      window.removeEventListener('storage', onStorage)
    }
  }, [])
  return list.filter((m) => m.orgId === orgId).slice(0, MAX)
}
