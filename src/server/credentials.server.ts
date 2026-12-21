// The sign-in this server sends to the instabox API.
//
// It is the instabox CLI's own sign-in: `instabox login` writes
// ~/.config/instabox/credentials.json and this server reads it. The file is
// never written here. When the access token is about to expire, the CLI is
// asked to renew it (`instabox whoami`), so the CLI stays the only writer and
// its refresh token is never rotated behind its back.
//
// INSTABOX_API_KEY, when set, is used instead, as the CLI does.
import { execFile } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const trimSlash = (s: unknown) => String(s ?? '').replace(/\/+$/, '')

export const API_URL = trimSlash(
  process.env.INSTABOX_API_URL || 'https://api.instabox.sh',
)

export interface Credential {
  token: string
  source: 'cli' | 'api-key'
  /** Epoch milliseconds; null for an API key, which does not expire here. */
  expiresAt: number | null
}

// The CLI's config directory (the npm package's lib/credentials.mjs).
function configDir(env = process.env) {
  if (env.XDG_CONFIG_HOME) return join(env.XDG_CONFIG_HOME, 'instabox')
  return join(env.HOME || homedir(), '.config', 'instabox')
}

function readCliCredential(): Credential | null {
  try {
    const file = join(configDir(), 'credentials.json')
    const c = JSON.parse(readFileSync(file, 'utf8'))
    if (trimSlash(c.server) !== API_URL || !c.accessToken) return null
    const expiresAt = Date.parse(c.accessExpiresAt)
    return {
      token: c.accessToken,
      source: 'cli',
      expiresAt: Number.isFinite(expiresAt) ? expiresAt : null,
    }
  } catch {
    return null
  }
}

const RENEW_MARGIN_MS = 60_000
const RENEW_COOLDOWN_MS = 10_000

const isFresh = (c: Credential) =>
  c.expiresAt === null || c.expiresAt - Date.now() > RENEW_MARGIN_MS

let renewing: Promise<void> | null = null
let lastFailure: { token: string; at: number } | null = null

// One `instabox whoami` at a time: it renews an expired access token under the
// CLI's own lock and saves it. Its result is read from the file afterwards.
function runCliRenew(): Promise<void> {
  renewing ??= new Promise<void>((resolve) => {
    execFile(
      process.env.INSTABOX_CLI || 'instabox',
      ['whoami'],
      {
        timeout: 20_000,
        windowsHide: true,
        shell: process.platform === 'win32',
        env: { ...process.env, INSTABOX_NO_TELEMETRY: '1' },
      },
      () => resolve(),
    )
  }).finally(() => {
    renewing = null
  })
  return renewing
}

async function renew(stale: Credential): Promise<Credential | null> {
  const recent =
    lastFailure &&
    lastFailure.token === stale.token &&
    Date.now() - lastFailure.at < RENEW_COOLDOWN_MS
  if (!recent) await runCliRenew()
  const next = readCliCredential()
  if (next && next.token !== stale.token) {
    lastFailure = null
    return next
  }
  if (!recent) lastFailure = { token: stale.token, at: Date.now() }
  return null
}

/** The sign-in to use now, renewed when it is about to expire; null when signed out. */
export async function getCredential(): Promise<Credential | null> {
  const apiKey = process.env.INSTABOX_API_KEY
  if (apiKey) return { token: apiKey, source: 'api-key', expiresAt: null }
  const c = readCliCredential()
  if (!c || isFresh(c)) return c
  return (await renew(c)) ?? c
}

/** A different sign-in after the API refused `rejected` with a 401; null when there is none. */
export async function renewCredential(
  rejected: Credential,
): Promise<Credential | null> {
  if (rejected.source !== 'cli') return null
  const c = readCliCredential()
  if (!c) return null
  // The CLI already renewed it between the read and the request.
  if (c.token !== rejected.token) return c
  return renew(c)
}
