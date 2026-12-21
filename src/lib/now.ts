// The time the page shows. While the browser hydrates the server's HTML, it is
// the time the server rendered at, so that "3m ago" is the same text on both
// sides (a different text is a hydration error). After that it is the clock.

let frozen: number | undefined

/** The time to show now, in epoch milliseconds. Use it where a render reads the clock. */
export const renderNow = (): number => frozen ?? Date.now()

/** The server's render time, sent with the page; the router's `hydrate` sets it in the browser. */
export function freezeNow(at: number | undefined) {
  frozen = typeof at === 'number' && Number.isFinite(at) ? at : undefined
}

/** Hydration is over: the clock again. */
export function unfreezeNow() {
  frozen = undefined
}
