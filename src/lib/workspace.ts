// The workspace (org) the dashboard shows: one of the preferences, so that the
// server renders the same workspace as the browser shows.
import { setPrefs, usePref } from './prefs'
import type { Org } from '#/instabox/client'

export function selectWorkspace(orgId: string) {
  setPrefs((prefs) => ({ ...prefs, workspace: orgId }))
}

/** The chosen org when it is still one of the account's, else the personal org (listed first). */
export function workspaceOf(
  orgs: Array<Org> | undefined,
  chosen: string | null,
): Org | undefined {
  return orgs?.find((o) => o.id === chosen) ?? orgs?.[0]
}

export function useWorkspace(orgs: Array<Org> | undefined): Org | undefined {
  return workspaceOf(orgs, usePref('workspace'))
}
