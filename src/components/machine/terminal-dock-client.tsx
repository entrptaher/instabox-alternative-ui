// The terminal dock, rendered in the browser only: it reads the window's size
// and the browser's storage, and its module (with xterm's CSS) loads only
// when a machine page shows a terminal. The server renders nothing here.
import { ClientOnly } from '@tanstack/react-router'
import { Suspense, lazy } from 'react'
import type { ComponentProps } from 'react'

const Dock = lazy(() =>
  import('./terminal-dock').then((m) => ({ default: m.TerminalDock })),
)

export function TerminalDock(props: ComponentProps<typeof Dock>) {
  return (
    <ClientOnly>
      <Suspense>
        <Dock {...props} />
      </Suspense>
    </ClientOnly>
  )
}
