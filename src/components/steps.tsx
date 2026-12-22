// A flow: a few decisions in the order they are made, in one card. One step is
// open; a closed step is one line with what was chosen, so that the closed
// steps are the summary and nothing is said twice. Every step starts with a
// good value: the user can finish from any step and opens only what they want
// to change.
//
//   <Steps value={step} onChange={setStep}>
//     <Step id="size" title="Size" summary="4 vCPU · 8 GB"> … </Step>
//     <Step id="name" title="Name" summary="api-1" error={bad}> … </Step>
//   </Steps>
//
// Use it for a task with an order (create a machine, connect CI). A page of
// settings has no order: that is `Sections`. Things to watch are `Tiles`.
import { Check } from 'lucide-react'
import { Accordion } from 'radix-ui'
import { Children, createContext, isValidElement, useContext, useRef, useState } from 'react'
import { CARD } from '#/components/kit'
import { Button } from '#/components/ui/button'
import { cn } from '#/lib/utils'
import type { ReactNode } from 'react'

export type StepState = 'todo' | 'now' | 'done' | 'error'

/** The circle of a step: its number, or a check once it is behind. */
export function StepMark({ state, n }: { state: StepState; n?: number }) {
  return (
    <span
      aria-hidden
      className={cn(
        'flex size-5 flex-none items-center justify-center rounded-full text-xs leading-none tabular-nums',
        state === 'todo' && 'text-muted-foreground shadow-[inset_0_0_0_1px_var(--line-strong)]',
        state === 'now' && 'bg-foreground font-medium text-background',
        state === 'done' && 'bg-accent-strong text-foreground',
        state === 'error' && 'bg-destructive-soft font-medium text-destructive-text',
      )}
    >
      {state === 'done' ? <Check className="size-3" /> : state === 'error' ? '!' : n}
    </span>
  )
}

interface Flow {
  value: string
  order: Array<string>
  seen: ReadonlySet<string>
  /** A step was opened by the user: only then does the change move. */
  moved: boolean
  go: (id: string, focus?: boolean) => void
}
const FlowContext = createContext<Flow | null>(null)
const useFlow = () => {
  const flow = useContext(FlowContext)
  if (!flow) throw new Error('A Step is inside Steps.')
  return flow
}

const headId = (id: string) => `step-${id}`

export function Steps({
  value,
  onChange,
  label,
  children,
}: {
  /** The open step's id. */
  value: string
  onChange: (id: string) => void
  /** Names the list of steps for a screen reader. */
  label?: string
  children: ReactNode
}) {
  const order = Children.toArray(children).flatMap((c) =>
    isValidElement<{ id: string }>(c) ? [c.props.id] : [],
  )
  // A step is behind once the user has gone past it.
  const [seen, setSeen] = useState<ReadonlySet<string>>(
    () => new Set(order.slice(0, Math.max(0, order.indexOf(value)))),
  )
  const [moved, setMoved] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  const go = (id: string, focus = false) => {
    if (!order.includes(id)) return
    setMoved(true)
    setSeen((was) => new Set([...was, value, ...order.slice(0, order.indexOf(id))]))
    onChange(id)
    if (!focus) return
    // The opened step takes the focus (its `data-step-focus` field when it has
    // one), and comes into view when it is outside.
    setTimeout(() => {
      const item = root.current?.querySelector<HTMLElement>(`[data-step="${CSS.escape(id)}"]`)
      const head = item?.querySelector<HTMLElement>(`#${CSS.escape(headId(id))}`)
      const field = item?.querySelector<HTMLElement>('[data-step-focus]')
      // The open step shows where the user is: its head has no outline until a key is pressed there.
      if (!field && head) head.dataset.quiet = ''
      ;(field ?? head)?.focus({ preventScroll: true })
      head?.scrollIntoView({ block: 'nearest' })
    }, 0)
  }

  return (
    <FlowContext.Provider value={{ value, order, seen, moved, go }}>
      <Accordion.Root
        ref={root}
        type="single"
        value={value}
        onValueChange={(id) => id && go(id)}
        aria-label={label}
        data-slot="panel"
        className={cn(CARD, 'divide-y divide-border')}
      >
        {children}
      </Accordion.Root>
    </FlowContext.Provider>
  )
}

export function Step({
  id,
  title,
  summary,
  error = false,
  next = 'Continue',
  children,
}: {
  id: string
  title: string
  /** What is chosen, in a few words: the closed step shows it. */
  summary?: ReactNode
  /** Something in this step must change before the end. */
  error?: boolean
  /** The word on the button to the next step. */
  next?: string
  children: ReactNode
}) {
  const { value, order, seen, moved, go } = useFlow()
  const at = order.indexOf(id)
  const open = value === id
  const before = order[at - 1]
  const after = order[at + 1]
  return (
    <Accordion.Item value={id} data-step={id} className="group/step">
      <Accordion.Header asChild>
        <h2>
          <Accordion.Trigger
            id={headId(id)}
            onKeyDown={(e) => delete e.currentTarget.dataset.quiet}
            onBlur={(e) => delete e.currentTarget.dataset.quiet}
            className="data-quiet:outline-none flex min-h-12 w-full items-center gap-3 px-(--pad) py-2.5 text-left transition-colors focus-visible:-outline-offset-2 data-[state=closed]:hover:bg-accent/60"
          >
            <StepMark state={error && !open ? 'error' : open ? 'now' : seen.has(id) ? 'done' : 'todo'} n={at + 1} />
            <span className={cn('flex-none font-medium', !open && !seen.has(id) && 'text-muted-foreground')}>
              {title}
            </span>
            {!open && summary && (
              <span className="ml-auto min-w-0 truncate pl-4 text-right text-muted-foreground tabular-nums">
                {summary}
              </span>
            )}
            {error && !open && <span className="sr-only">(must change)</span>}
          </Accordion.Trigger>
        </h2>
      </Accordion.Header>
      <Accordion.Content
        className={cn(
          'overflow-hidden',
          moved && 'data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down',
        )}
      >
        <div className="@container/step">{children}</div>
        {(before || after) && (
          <div className="flex items-center justify-end gap-2 px-(--pad) pt-2 pb-(--pad)">
            {before && (
              <Button variant="ghost" onClick={() => go(before, true)}>
                Back
              </Button>
            )}
            {after && (
              <Button variant="outline" onClick={() => go(after, true)}>
                {next}
              </Button>
            )}
          </div>
        )}
      </Accordion.Content>
    </Accordion.Item>
  )
}

/** Goes to a step from inside `Steps` (Enter in a field moves on). */
export function useStep() {
  const { value, order, go } = useFlow()
  const after = order[order.indexOf(value) + 1]
  return { go, next: after ? () => go(after, true) : undefined }
}
