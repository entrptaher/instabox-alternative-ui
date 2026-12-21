import { createContext, useContext, useEffect } from 'react'
import { createPortal } from 'react-dom'
import type { ReactNode } from 'react'

interface Target {
  /** The element at the right end of the workspace's tab bar. */
  el: HTMLElement | null
  /** Sets the cap of the tab bar's content: the cap of the panel under it. */
  setMeasure: (measure: string | undefined) => void
}

const Target = createContext<Target>({ el: null, setMeasure: () => {} })

/** The workspace mounts this around its tabs, with the element at the right end of its tab bar. */
export const TabActionsTarget = Target.Provider

/**
 * A tab's own controls; they show at the right end of the workspace's tab bar.
 * `measure`: the cap of the tab's panel (a `MEASURE` value), so that the
 * controls sit at the panel's right edge. Without it, the cap of the tab.
 */
export function TabActions({
  children,
  measure,
}: {
  children: ReactNode
  measure?: string
}) {
  const { el, setMeasure } = useContext(Target)
  useEffect(() => {
    setMeasure(measure)
    return () => setMeasure(undefined)
  }, [measure, setMeasure])
  return el ? createPortal(children, el) : null
}
