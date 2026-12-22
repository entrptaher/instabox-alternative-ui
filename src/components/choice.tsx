// Cards of which one is chosen (a template, a size, how a secret is sent): one
// look and one mark in a page, in a step and in a dialog.
//
//   <Choices aria-label="Size" value={size} onValueChange={setSize}>
//     <Choice value="s"> <ChoiceMark /> … </Choice>
//   </Choices>
import { RadioGroup } from 'radix-ui'
import { cn } from '#/lib/utils'
import type { ComponentProps, KeyboardEvent } from 'react'

// The arrow keys move the choice, as in a native radio group. Radix moves only
// the focus there under React 19 (its key listener runs after the focus), so
// the group does it itself.
const arrowKeys = (onPick: (value: string) => void) => (e: KeyboardEvent<HTMLElement>) => {
  const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]
  if (!step || e.metaKey || e.ctrlKey || e.altKey) return
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>('[role=radio]:not([disabled])')].filter(
    (el) => el.offsetParent !== null,
  )
  const at = items.indexOf(document.activeElement as HTMLElement)
  if (at < 0) return
  e.preventDefault()
  e.stopPropagation()
  const next = items[(at + step + items.length) % items.length]
  next.focus()
  const value = next.getAttribute('value')
  if (value) onPick(value)
}

export function Choices({
  onValueChange,
  className,
  ...props
}: ComponentProps<typeof RadioGroup.Root> & { onValueChange: (value: string) => void }) {
  return (
    <RadioGroup.Root
      onValueChange={onValueChange}
      onKeyDownCapture={arrowKeys(onValueChange)}
      className={cn('grid gap-2', className)}
      {...props}
    />
  )
}

export function Choice({ className, ...props }: ComponentProps<typeof RadioGroup.Item>) {
  return (
    <RadioGroup.Item
      className={cn(
        'group/choice relative flex min-w-0 items-start gap-3 rounded-lg bg-background px-3 py-2.5 text-left shadow-[inset_0_0_0_1px_var(--color-input)] transition-colors hover:bg-accent/60 data-[state=checked]:bg-accent data-[state=checked]:shadow-[inset_0_0_0_1px_var(--color-foreground)]',
        className,
      )}
      {...props}
    />
  )
}

/** The round mark of a `Choice`: green when it is the chosen one. */
export function ChoiceMark() {
  return (
    <span
      aria-hidden
      className="mt-0.5 flex size-4 flex-none items-center justify-center rounded-full border border-line-strong group-data-[state=checked]/choice:border-brand group-data-[state=checked]/choice:bg-brand"
    >
      <span className="size-1.5 rounded-full bg-background opacity-0 group-data-[state=checked]/choice:opacity-100" />
    </span>
  )
}
