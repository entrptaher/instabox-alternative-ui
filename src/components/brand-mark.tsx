import { useId } from 'react'
import { cn } from '#/lib/utils'

// The mark: four boxes in a 2 by 2 grid, a fleet of machines. Solid, striped
// ("/" stripes, drawn by the pattern below), hollow, solid. It draws in
// `currentColor`, so it follows the theme. It is not the InstaBox cube.
export function BrandMark({ className }: { className?: string }) {
  // React's ids hold ":" or "«»"; keep only characters that are safe in `url(#…)`.
  const id = `mark${useId().replace(/[^\w-]/g, '')}`
  const stripes = `${id}-stripes`
  const clip = `${id}-clip`
  return (
    <svg
      aria-hidden
      viewBox="0 0 20 20"
      fill="none"
      className={cn('size-5 shrink-0', className)}
    >
      <defs>
        {/* A vertical bar turned 45 degrees: "/" stripes. */}
        <pattern
          id={stripes}
          width="3"
          height="3"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <rect width="1.5" height="3" fill="currentColor" />
        </pattern>
        <clipPath id={clip}>
          <rect x="11" y="1" width="8" height="8" rx="1.75" />
        </clipPath>
      </defs>
      <rect x="1" y="1" width="8" height="8" rx="1.75" fill="currentColor" />
      <rect
        x="11"
        y="1"
        width="8"
        height="8"
        fill={`url(#${stripes})`}
        clipPath={`url(#${clip})`}
      />
      <rect
        x="11.5"
        y="1.5"
        width="7"
        height="7"
        rx="1.25"
        stroke="currentColor"
        strokeOpacity="0.6"
      />
      <rect
        x="1.75"
        y="11.75"
        width="6.5"
        height="6.5"
        rx="1"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <rect x="11" y="11" width="8" height="8" rx="1.75" fill="currentColor" />
    </svg>
  )
}
