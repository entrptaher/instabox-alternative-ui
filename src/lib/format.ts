import type { MachineSpec, MachineState } from '#/instabox/client'
import { renderNow } from './now'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

const UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ['year', 365 * DAY],
  ['month', 30 * DAY],
  ['day', DAY],
  ['hour', HOUR],
  ['minute', MINUTE],
]

// `always`: "1d ago", never "yesterday".
const relative = new Intl.RelativeTimeFormat('en', {
  numeric: 'always',
  style: 'narrow',
})

/** "3d ago", "1mo ago", "in 2h" or "now", from an RFC 3339 time. */
export function timeAgo(iso: string, now = renderNow()) {
  const ms = Date.parse(iso) - now
  for (const [unit, size] of UNITS)
    if (Math.abs(ms) >= size)
      // Some ICU versions write "1 mo. ago"; drop the full stop.
      return relative.format(Math.trunc(ms / size), unit).replace(/\.(?=\s|$)/g, '')
  return 'now'
}

/** "3d", "2h 10m", "45m": a length of time, in its two largest units. */
export function duration(ms: number) {
  const days = Math.floor(ms / DAY)
  const hours = Math.floor((ms % DAY) / HOUR)
  const minutes = Math.floor((ms % HOUR) / MINUTE)
  if (days >= 2) return `${days}d`
  if (days === 1) return hours ? `1d ${hours}h` : '1d'
  if (hours) return minutes ? `${hours}h ${minutes}m` : `${hours}h`
  return `${Math.max(minutes, 1)}m`
}

export const fullTime = (iso: string) =>
  new Date(iso).toLocaleString('en', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })

// One decimal at most, and none when it is zero: "16", "1.2", "0.5".
const short = (n: number) => String(Math.round(n * 10) / 10)

const gib = (mib: number) => short(mib / 1024)

/** "16 GB", "0.5 GB": memory, from MiB. */
export const memLabel = (memMiB: number) => `${gib(memMiB)} GB`

/** "4 vCPU · 8 GB". */
export const specLabel = (spec: Pick<MachineSpec, 'vcpus' | 'memMiB'>) =>
  `${spec.vcpus} vCPU · ${gib(spec.memMiB)} GB`

/** "5 min", "90 s", "Off" (0) or "Default" (not set). */
export function idleLabel(seconds: number | null) {
  if (seconds === null) return 'Default'
  if (seconds === 0) return 'Off'
  return seconds % 60 === 0 ? `${seconds / 60} min` : `${seconds} s`
}

/** The Auto-pause setting: "After 5 min idle", "Off" or "Default". */
export function autoPauseLabel(seconds: number | null) {
  if (seconds === null || seconds === 0) return idleLabel(seconds)
  return `After ${idleLabel(seconds)} idle`
}

// The API says `suspended`; the product calls it paused.
const STATE_LABELS: Partial<Record<MachineState, string>> = {
  suspended: 'Paused',
  suspending: 'Pausing',
}

export const stateLabel = (state: MachineState) =>
  STATE_LABELS[state] ?? state[0].toUpperCase() + state.slice(1)

export const capitalize = (s: string) => s[0].toUpperCase() + s.slice(1)

const dollars = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
})

/** "$12.40". */
export const usd = (amount: number) => dollars.format(amount)

/** "16 GB", "1.2 GB", "512 B" from bytes. */
export function bytes(n: number) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let i = 0
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024
    i++
  }
  return `${n >= 100 || i === 0 ? Math.round(n) : short(n)} ${units[i]}`
}
