// Zen on a machine's page (the preset of `overview`, see `#/components/tiles`):
// the machine's header, then the terminal or the desktop at full size. The
// navigation folds to its rail (the Overview's tiles do that) and the list of
// machines goes away. Escape, "Leave Zen" in the header, or another preset in
// the Layout menu bring everything back.
import { useEffect } from 'react'
import { Empty } from '#/components/kit'
import { LifecycleButton, blockedStart, wakeOf } from '#/components/machine/actions'
import { keysOf, parsePreset, useStoredValue } from '#/lib/layouts'
import type { Machine } from '#/instabox/client'

/** Whether the machine page is in Zen: the server renders it from the stored preset. */
export function useZenPreset() {
  return parsePreset(useStoredValue(keysOf('overview').preset))?.preset === 'zen'
}

const press = (label: string) =>
  document.querySelector<HTMLButtonElement>(`[data-dock] button[aria-label="${label}"]`)?.click()

/**
 * While Zen shows the terminal, the dock is at full size; after Zen it has
 * its size of before again. It drives the dock's own Maximize and Restore
 * controls (the dock renders in the browser only, a moment after the page).
 */
export function DockZen({ active }: { active: boolean }) {
  useEffect(() => {
    if (!active) return
    let was: string | null = null
    let frame = 0
    let tries = 0
    const tick = () => {
      const dock = document.querySelector<HTMLElement>('[data-dock]')
      const control = dock?.querySelector(
        'button[aria-label="Maximize the terminal"], button[aria-label="Restore the terminal"]',
      )
      if (dock && control) {
        was ??= dock.dataset.dock ?? null
        if (dock.dataset.dock !== 'full') press('Maximize the terminal')
        return
      }
      if (tries++ < 240) frame = requestAnimationFrame(tick)
    }
    tick()
    return () => {
      cancelAnimationFrame(frame)
      if (was === null || was === 'full' || !document.querySelector('[data-dock="full"]')) return
      press(was === 'closed' ? 'Close the terminal' : 'Restore the terminal')
    }
  }, [active])
  return null
}

/** Zen on a machine that does not run: the terminal shows once it runs. */
export function ZenEmpty({ machine }: { machine: Machine }) {
  const wake = wakeOf(machine)
  const blocked = wake ? blockedStart(machine) : null
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center">
      <Empty title="The terminal shows while the machine runs">
        {blocked ? (
          <span>{blocked}</span>
        ) : wake ? (
          <LifecycleButton machine={machine} action={wake} />
        ) : null}
      </Empty>
    </div>
  )
}
