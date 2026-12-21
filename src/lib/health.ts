// A machine's lifecycle (its state dot) and its problems: the Problem column of
// the table, the Problems filter and the Problems panel of the machine. Every
// problem is read from fields of the machine itself; nothing here is estimated.
import { bytes, duration, fullTime, timeAgo } from './format'
import { renderNow } from './now'
import type { Machine, MachineState } from '#/instabox/client'

const HOUR = 3_600_000
const DAY = 24 * HOUR

/** 0 clear, 1 watch, 2 concern, 3 urgent. */
export type Severity = 0 | 1 | 2 | 3

export type Lifecycle = 'running' | 'paused' | 'stopped' | 'changing' | 'error'

export const LIFECYCLE_LABELS: Record<Lifecycle, string> = {
  running: 'Running',
  paused: 'Paused',
  stopped: 'Stopped',
  changing: 'Changing',
  error: 'Error',
}

// States a machine passes through while an operation runs.
const TRANSITIONAL = new Set<MachineState>([
  'creating',
  'starting',
  'stopping',
  'suspending',
  'resuming',
  'deleting',
])

export const isBusy = (m: Machine) =>
  m.operationId !== null || TRANSITIONAL.has(m.state)

export function lifecycleOf(m: Machine): Lifecycle {
  if (m.state === 'error') return 'error'
  if (isBusy(m)) return 'changing'
  if (m.state === 'running') return 'running'
  if (m.state === 'suspended') return 'paused'
  return 'stopped'
}

// Why a start is locked. No reason: the machine reached its max runtime.
function lockReason(m: Machine) {
  if (m.cooldownReason === 'admin_hold')
    return 'instabox is moving it to another host.'
  // The API says what it did without a subject: "was reaching known abuse addresses".
  const said = m.abuseLock?.explanation.trim().replace(/\.?$/, '.')
  if (said && said !== '.')
    return /^[a-z]/.test(said) ? `The machine ${said}` : said
  if (m.cooldownReason) return 'An automatic abuse check paused it.'
  return 'It reached its max runtime.'
}

// The API's error codes in words. A code that is not here stays as it is.
const ERROR_WORDS: Record<string, string> = {
  host_oom: 'Host out of memory',
  no_capacity: 'No room on a host',
}

/** "Host out of memory" for `host_oom`; "Disk attach failed" for a code without words of its own. */
function errorLabel(code: string) {
  const said = ERROR_WORDS[code] ?? code.replace(/[_-]+/g, ' ')
  return said[0].toUpperCase() + said.slice(1)
}

export interface Finding {
  key: string
  severity: Exclude<Severity, 0>
  /** A few words, for the Problem column. */
  label: string
  /** One or two sentences, for the Problems panel. */
  detail: string
  /** Raw values of the finding, shown apart from the sentence. */
  facts?: Array<{ label: string; value: string }>
}

/** A machine's problems, the most severe first; empty when it has none. */
export function findingsOf(m: Machine, now = renderNow()): Array<Finding> {
  const out: Array<Finding> = []

  if (m.state === 'error')
    out.push({
      key: 'error',
      severity: 3,
      label: m.lastError?.code ? errorLabel(m.lastError.code) : 'Error',
      detail: m.lastError?.message ?? 'It did not start. The log shows why.',
      facts: m.lastError?.code ? [{ label: 'Code', value: m.lastError.code }] : undefined,
    })

  if (m.runtime.hostUnreachable)
    out.push({
      key: 'host',
      severity: 3,
      label: 'Not reachable',
      detail: 'Its host does not answer. SSH, commands and files fail until it does.',
    })

  if (m.deleteAt) {
    const left = Date.parse(m.deleteAt) - now
    if (left > 0)
      out.push({
        key: 'delete',
        severity: left <= HOUR ? 3 : left <= DAY ? 2 : 1,
        label: `Deletes in ${duration(left)}`,
        detail: `It is deleted on ${fullTime(m.deleteAt)}.`,
      })
  }

  if (m.lastOom) {
    const age = now - Date.parse(m.lastOom.at)
    const kills = m.oomKills ?? 1
    if (age <= 30 * DAY)
      out.push({
        key: 'oom',
        // A kill in the last two days is a concern; an older one is on watch.
        severity: age <= 2 * DAY ? 2 : 1,
        label: `Out of memory${kills > 1 ? ` ${kills}×` : ''}, ${timeAgo(m.lastOom.at, now)}`,
        detail: `A program was stopped because ${
          m.lastOom.cgroup ? 'its container ran out of memory' : 'the machine ran out of memory'
        }.`,
        facts: [
          // The kernel cuts the name at 15 bytes.
          { label: 'Program', value: m.lastOom.process },
          { label: 'It used', value: bytes(m.lastOom.rssBytes) },
          { label: 'Last time', value: fullTime(m.lastOom.at) },
        ],
      })
  }

  if (m.cooldownUntil && Date.parse(m.cooldownUntil) > now)
    out.push({
      key: 'lock',
      severity: 2,
      label: 'Cannot start yet',
      detail: [
        `It can start again on ${fullTime(m.cooldownUntil)}.`,
        lockReason(m),
      ]
        .filter(Boolean)
        .join(' '),
    })

  if (m.earlyAllowanceEnded)
    out.push({
      key: 'allowance',
      severity: 2,
      label: 'Cannot start',
      detail:
        'This workspace has more free machines than its plan allows.',
    })

  if (m.state === 'running') {
    if (m.autoSuspendAfterSeconds === 0)
      out.push({
        key: 'always-on',
        severity: 1,
        label: 'Auto-pause off',
        detail: 'It runs, and costs money, until you stop it.',
      })
    const ran = m.runStartedAt ? now - Date.parse(m.runStartedAt) : 0
    if (ran > DAY)
      out.push({
        key: 'long-run',
        severity: 1,
        label: `Running ${duration(ran)}`,
        detail: `It has not paused since ${fullTime(m.runStartedAt!)}.`,
      })
  }

  return out.sort((a, b) => b.severity - a.severity)
}

export const severityOf = (findings: Array<Finding>): Severity =>
  findings.reduce<Severity>((max, f) => (f.severity > max ? f.severity : max), 0)

export interface Health {
  lifecycle: Lifecycle
  findings: Array<Finding>
  severity: Severity
}

export function healthOf(m: Machine, now = renderNow()): Health {
  const findings = findingsOf(m, now)
  return { lifecycle: lifecycleOf(m), findings, severity: severityOf(findings) }
}
