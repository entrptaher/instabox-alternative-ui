// The time the page shows. While the server renders a page and while the
// browser hydrates it, it is one instant (the router sends it with the page),
// so that "3m ago" is the same text on both sides (a different text is a
// hydration error). Otherwise it is the clock.

let frozen: number | undefined

/** The time to show now, in epoch milliseconds. Use it where a render reads the clock. */
export const renderNow = (): number => frozen ?? Date.now()

/** The render's instant: the router's `dehydrate` sets it on the server, its `hydrate` in the browser. */
export function freezeNow(at: number | undefined) {
  frozen = typeof at === 'number' && Number.isFinite(at) ? at : undefined
}

/** The render (or hydration) is over: the clock again. With `at`, only if that instant is still the one set. */
export function unfreezeNow(at?: number) {
  if (at === undefined || frozen === at) frozen = undefined
}
