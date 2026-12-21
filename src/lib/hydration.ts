// The end of hydration in the browser. Until then the first render must equal
// the server's HTML: data that streams in later waits for this point
// (src/router.tsx), and the clock shows the server's time (src/lib/now.ts).
import { unfreezeNow } from './now'

let done = false
let resolve: () => void = () => {}
const finished = new Promise<void>((r) => {
  resolve = r
})

/** Resolves when the first browser render has committed. */
export const afterHydration = (): Promise<void> => finished

export const isHydrated = () => done

/** Called once, by the root route's first effect. */
export function markHydrated() {
  if (done) return
  done = true
  unfreezeNow()
  resolve()
}

/** The same stream, but nothing passes before hydration has ended. */
export function holdUntilHydrated<T>(stream: ReadableStream<T>): ReadableStream<T> {
  const reader = stream.getReader()
  return new ReadableStream<T>({
    async pull(controller) {
      await finished
      const { done: end, value } = await reader.read()
      if (end) controller.close()
      else controller.enqueue(value)
    },
    cancel: (reason) => reader.cancel(reason),
  })
}
