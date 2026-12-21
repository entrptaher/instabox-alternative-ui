// What every dashboard page has once the account is signed in.
import { createContext, useContext } from 'react'
import type { Me, Org } from '#/instabox/client'

export interface Dashboard {
  me: Me
  orgs: Array<Org>
  /** The workspace the dashboard shows. */
  org: Org
}

export const DashboardContext = createContext<Dashboard | null>(null)

export function useDashboard() {
  const dashboard = useContext(DashboardContext)
  if (!dashboard) throw new Error('useDashboard is for pages under /_app')
  return dashboard
}
