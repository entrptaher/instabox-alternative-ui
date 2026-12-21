// The name mask: while the preference `mask` is on, every answer of the
// instabox API shows invented names, IDs and emails that look real, so that a
// screenshot can be shared. It runs in the proxy (src/server/proxy.server.ts),
// the one place every answer passes, for the browser and the server render.
//
// - An ID becomes another ID of the same form through a keyed, reversible
//   transformation (a Feistel cipher over its own alphabet), so that a link
//   with an invented ID still opens the right thing: the proxy turns the ID
//   back for the request. The key is made once on this computer, in the
//   user's config directory, and never leaves it.
// - A name keeps its structure: separators stay, a word becomes another word
//   of the same kind (always the same one), digits stay digits and hex stays
//   hex, of the same length. Common words of infrastructure and public names
//   stay. A person gets an invented first and last name, the same everywhere.
// - A known real name or ID inside any other text is replaced too.
//
// The module needs only Node, so that the WebSocket bridge (which Node loads
// directly in its test) can import it.
import { createHmac, randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  COMMON_FIRST_NAMES,
  COMPANIES,
  DESCRIPTIONS,
  FIRST_NAMES,
  KEEP,
  LAST_NAMES,
  MAIL_PROVIDERS,
  MESSAGE_SENTENCES,
  PUBLIC_DOMAINS,
  RESPONSES,
  SUBJECTS,
  SUFFIX_SECOND,
  URL_SHAPES,
  WORDS,
} from './mask-words.ts'

// ---------------------------------------------------------------------------
// The state: the preference in the request's cookie.

export interface MaskState {
  on: boolean
  /** A new value ("Shuffle names") gives a new set of invented names. */
  seed: number
}

export const MASK_OFF: MaskState = { on: false, seed: 0 }

const PREFS_COOKIE = 'instabox-ui'

/** The mask's state in a `Cookie` header: the `mask` and `maskSeed` of the preferences cookie. */
export function maskStateOf(cookies: string | null | undefined): MaskState {
  const found = (cookies ?? '')
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(PREFS_COOKIE + '='))
  if (!found) return MASK_OFF
  try {
    const prefs = JSON.parse(decodeURIComponent(found.slice(PREFS_COOKIE.length + 1)))
    return toMaskState(prefs?.mask, prefs?.maskSeed)
  } catch {
    return MASK_OFF
  }
}

export function toMaskState(on: unknown, seed: unknown): MaskState {
  return {
    on: on === true,
    seed:
      typeof seed === 'number' && Number.isSafeInteger(seed) && seed >= 0 && seed < 2 ** 31
        ? seed
        : 0,
  }
}

/** `off` or `on.<seed>`: the state in a query parameter. */
export const maskStateText = (s: MaskState) => (s.on ? `on.${s.seed}` : 'off')

export function parseMaskStateText(text: string | null): MaskState | null {
  if (text === 'off') return MASK_OFF
  const m = /^on\.(\d{1,10})$/.exec(text ?? '')
  return m ? toMaskState(true, Number(m[1])) : null
}

// ---------------------------------------------------------------------------
// The key: 32 random bytes, made once, kept in the user's config directory.

function keyFile(env = process.env) {
  const base = env.XDG_CONFIG_HOME || join(env.HOME || homedir(), '.config')
  return join(base, 'instabox-alternative-ui', 'mask.key')
}

let masterKey: Buffer | undefined

function readKey(file: string): Buffer | null {
  try {
    const hex = readFileSync(file, 'utf8').trim()
    return /^[0-9a-f]{64}$/.test(hex) ? Buffer.from(hex, 'hex') : null
  } catch {
    return null
  }
}

function getMasterKey(): Buffer {
  if (masterKey) return masterKey
  const file = keyFile()
  let key = readKey(file)
  if (!key) {
    mkdirSync(join(file, '..'), { recursive: true, mode: 0o700 })
    try {
      writeFileSync(file, randomBytes(32).toString('hex') + '\n', { mode: 0o600, flag: 'wx' })
    } catch {
      // Another process made it first: read that one.
    }
    key = readKey(file)
    if (!key) throw new Error(`could not read or make the mask key at ${file}`)
  }
  masterKey = key
  return key
}

// ---------------------------------------------------------------------------
// Format-preserving encryption: a Feistel cipher over the digits of an alphabet.

const B32 = 'abcdefghijklmnopqrstuvwxyz234567'
const HEX = '0123456789abcdef'
const DEC = '0123456789'
const B36 = '0123456789abcdefghijklmnopqrstuvwxyz'
const ROUNDS = 10

function prf(key: Buffer, tweak: string, round: number, half: Array<number>): bigint {
  const mac = createHmac('sha256', key).update(`${tweak}|${round}|${half.join(',')}`).digest()
  return BigInt('0x' + mac.toString('hex'))
}

const toNum = (digits: Array<number>, radix: number) =>
  digits.reduce((n, d) => n * BigInt(radix) + BigInt(d), 0n)

function toDigits(n: bigint, radix: number, length: number): Array<number> {
  const out = new Array<number>(length)
  const r = BigInt(radix)
  for (let i = length - 1; i >= 0; i--) {
    out[i] = Number(n % r)
    n /= r
  }
  return out
}

function feistel(
  key: Buffer,
  tweak: string,
  digits: Array<number>,
  radix: number,
  decrypt: boolean,
): Array<number> {
  const n = digits.length
  const u = Math.floor(n / 2)
  const v = n - u
  if (u === 0) return digits
  const mod = (m: number) => BigInt(radix) ** BigInt(m)
  let a = digits.slice(0, u)
  let b = digits.slice(u)
  if (!decrypt) {
    for (let i = 0; i < ROUNDS; i++) {
      const m = i % 2 === 0 ? u : v
      const c = (toNum(a, radix) + prf(key, tweak, i, b)) % mod(m)
      a = b
      b = toDigits(c, radix, m)
    }
  } else {
    for (let i = ROUNDS - 1; i >= 0; i--) {
      const m = i % 2 === 0 ? u : v
      const prev = a
      const c = (((toNum(b, radix) - prf(key, tweak, i, prev)) % mod(m)) + mod(m)) % mod(m)
      b = prev
      a = toDigits(c, radix, m)
    }
  }
  return [...a, ...b]
}

function cipher(key: Buffer, text: string, alphabet: string, decrypt: boolean): string {
  const digits = [...text].map((c) => alphabet.indexOf(c))
  if (digits.some((d) => d < 0)) return text
  const tweak = `${alphabet.length}:${text.length}`
  return feistel(key, tweak, digits, alphabet.length, decrypt)
    .map((d) => alphabet[d])
    .join('')
}

// ---------------------------------------------------------------------------
// The shapes of IDs.

/** A body of 26 base32 characters: `m_`, `sn_`, `op_`, `key_`, `pv-` and the others. */
const B32_ID = /^([a-z]{1,6}[_-])([a-z2-7]{26})$/
/** `org_` and 32 hex digits. */
const HEX_ID = /^([a-z]{1,6}_)([0-9a-f]{32})$/
/** Any other long lowercase body (`se_` sessions): base 36. */
const B36_ID = /^([a-z]{1,6}_)([0-9a-z]{16,40})$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
// An address, and not a systemd unit (`getty@tty1.service`), which names the system, not a person.
const NOT_UNIT = '(?<!\\.(?:service|socket|target|mount|automount|timer|slice|scope|path|device|swap))'
const EMAIL_TEXT = `[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\\.[A-Za-z0-9-]+)*\\.[A-Za-z]{2,}${NOT_UNIT}`
const EMAIL = new RegExp(`^${EMAIL_TEXT}$`)
const DATE = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/

/** Whether a whole value is an ID of a known shape. */
export const isIdShaped = (s: string) =>
  B32_ID.test(s) || HEX_ID.test(s) || UUID.test(s) || B36_ID.test(s)

// The real side is the same for every set: what kind of word a token is, the
// people of the account, and the bodies of the IDs seen (to find them in text).
type Category = 'first' | 'last' | 'handle' | 'org' | 'word'
const categories = new Map<string, Category>()
const people: Array<[string, string]> = []
const knownIdBodies = new Set<string>()

const ALPHA = /^[\p{L}\p{M}]+$/u
const tokensOf = (s: string) => s.split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean)

function setCategory(token: string, category: Category) {
  const k = token.toLowerCase()
  if (k.length < 2 || KEEP.has(k) || !ALPHA.test(k)) return
  const had = categories.get(k)
  // A first or last name is known more surely than a handle; a person more than a company.
  if (!had || (had === 'handle' && category !== 'org') || (had === 'org' && category !== 'word'))
    categories.set(k, category)
}

function addPerson(first: string, last: string) {
  const f = first.toLowerCase()
  const l = last.toLowerCase()
  if (!people.some(([a, b]) => a === f && b === l)) people.push([f, l])
}

/** A person's full name ("Ada Lovelace"): the first word a first name, the last a last name. */
export function registerFullName(name: string) {
  const words = tokensOf(name).filter((w) => ALPHA.test(w))
  if (words.length === 0) return
  words.forEach((w, i) => setCategory(w, i === words.length - 1 && i > 0 ? 'last' : 'first'))
  if (words.length > 1) addPerson(words[0], words[words.length - 1])
}

function registerDomain(domain: string) {
  const d = domain.toLowerCase()
  if (MAIL_PROVIDERS.has(d)) return
  const { names } = splitDomain(d)
  for (const label of names) for (const t of tokensOf(label)) setCategory(t, 'org')
}

export function registerEmail(email: string): void {
  const at = email.lastIndexOf('@')
  if (at < 0) return registerHandle(email)
  const local = email.slice(0, at)
  registerDomain(email.slice(at + 1))
  const words = local.split(/[._+-]+/).filter((w) => ALPHA.test(w))
  if (words.length >= 2) {
    setCategory(words[0], 'first')
    setCategory(words[words.length - 1], 'last')
    addPerson(words[0], words[words.length - 1])
  } else if (words.length === 1) setCategory(words[0], 'handle')
}

export function registerHandle(handle: string): void {
  if (EMAIL.test(handle)) return registerEmail(handle)
  const words = tokensOf(handle)
  const alpha = words.map((w) => w.replace(/\d+$/, '')).filter((w) => ALPHA.test(w))
  if (alpha.length === 1) setCategory(alpha[0], 'handle')
  else alpha.forEach((w) => setCategory(w, 'handle'))
}

export function registerOrgName(name: string): void {
  if (EMAIL.test(name)) return registerEmail(name)
  for (const t of tokensOf(name)) setCategory(t, 'org')
}

/** Learns the people and companies of an answer (`/v1/me`, members, invites, orgs). */
export function registerPeople(value: unknown): void {
  if (Array.isArray(value)) return value.forEach(registerPeople)
  if (!value || typeof value !== 'object') {
    if (typeof value === 'string' && EMAIL.test(value)) registerEmail(value)
    return
  }
  const o = value as Record<string, unknown>
  const person = 'login' in o || 'userId' in o || ('email' in o && !('tier' in o))
  const org = 'tier' in o && 'kind' in o
  for (const [k, v] of Object.entries(o)) {
    if (typeof v === 'string') {
      if (EMAIL.test(v)) registerEmail(v)
      else if (person && k === 'name') registerFullName(v)
      else if (person && /login$/i.test(k)) registerHandle(v)
      else if (org && k === 'name') registerOrgName(v)
      else if (/Login$/.test(k)) registerHandle(v)
    } else registerPeople(v)
  }
}

function categoryOf(k: string): Category {
  return categories.get(k) ?? (COMMON_FIRST_NAMES.has(k) ? 'first' : 'word')
}

// ---------------------------------------------------------------------------
// Domains.

function splitDomain(domain: string): { names: Array<string>; suffix: Array<string> } {
  const labels = domain.split('.')
  let n = 1
  if (
    labels.length >= 3 &&
    labels[labels.length - 1].length === 2 &&
    SUFFIX_SECOND.has(labels[labels.length - 2])
  )
    n = 2
  return { names: labels.slice(0, labels.length - n), suffix: labels.slice(labels.length - n) }
}

const words = WORDS.filter((w) => !KEEP.has(w))
const WORDS_BY_LENGTH = new Map<number, Array<string>>()
for (const w of words) {
  const list = WORDS_BY_LENGTH.get(w.length) ?? []
  list.push(w)
  WORDS_BY_LENGTH.set(w.length, list)
}

function wordsNear(length: number): Array<string> {
  for (let d = 0; d < 12; d++)
    for (const l of [length - d, length + d]) {
      const list = WORDS_BY_LENGTH.get(l)
      if (list && list.length >= 8) return list
    }
  return words
}

/** `out` written in the case of `like`: lower, Capitalized or UPPER. */
function likeCase(like: string, out: string): string {
  if (/\p{Lu}/u.test(like) && like === like.toUpperCase() && like.length > 1)
    return out.toUpperCase()
  if (/^\p{Lu}/u.test(like)) return out[0].toUpperCase() + out.slice(1).toLowerCase()
  return out.toLowerCase()
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// ---------------------------------------------------------------------------
// A set of invented names: one per key and seed.

export interface Masker {
  /** An answer of the API, masked. */
  json: (value: unknown) => unknown
  /** Free text: the IDs, emails and known names in it are replaced. */
  text: (s: string) => string
  /** An ID or a name from a path segment of a request, turned back. */
  unmaskToken: (s: string) => string
  /** A query value, turned back: its IDs and known invented names. */
  unmaskText: (s: string) => string
  /** One value as the mask shows it (for tests and the switch of the address bar). */
  token: (s: string) => string
}

const maskers = new Map<number, Masker>()

/** The masker of a set (`seed`); the same object for the same set while the server runs. */
export function maskerFor(seed: number): Masker {
  let m = maskers.get(seed)
  if (!m) {
    m = createMasker(createHmac('sha256', getMasterKey()).update(`set:${seed}`).digest())
    if (maskers.size >= 4) maskers.delete(maskers.keys().next().value as number)
    maskers.set(seed, m)
  }
  return m
}

function createMasker(key: Buffer): Masker {
  const pick = <T,>(kind: string, s: string, list: ReadonlyArray<T>): T => {
    const mac = createHmac('sha256', key).update(`${kind}\0${s}`).digest()
    return list[mac.readUIntBE(0, 6) % list.length]
  }
  const stream = (kind: string, s: string, length: number): Buffer => {
    const parts: Array<Buffer> = []
    for (let i = 0; parts.length * 32 < length; i++)
      parts.push(createHmac('sha256', key).update(`${kind}\0${i}\0${s}`).digest())
    return Buffer.concat(parts)
  }

  // Real (lowercase) -> invented, and back: what text replacement looks for.
  const known = new Map<string, string>()
  const reverse = new Map<string, string>()
  let knownPattern: RegExp | null = null
  let reversePattern: RegExp | null = null
  // While a third party's text is masked, its words are not learned as names of the account.
  let quiet = false
  const remember = (real: string, fake: string) => {
    if (quiet || real === fake || real.length < 3) return
    const r = real.toLowerCase()
    if (known.has(r)) return
    known.set(r, fake)
    if (!reverse.has(fake.toLowerCase())) reverse.set(fake.toLowerCase(), real)
    knownPattern = null
    reversePattern = null
  }

  // --- IDs
  const ids = new Map<string, string>()
  const idsBack = new Map<string, string>()
  const body = (real: string, alphabet: string) => {
    let fake = ids.get(real)
    if (fake === undefined) {
      fake = cipher(key, real, alphabet, false)
      ids.set(real, fake)
      idsBack.set(fake, real)
    }
    return fake
  }
  const bodyBack = (fake: string, alphabet: string) =>
    idsBack.get(fake) ?? cipher(key, fake, alphabet, true)

  // A UUID keeps its version and variant digits.
  const uuid = (s: string, back: boolean) => {
    const hex = s.replace(/-/g, '')
    const fixed = [12, 16]
    const free = [...hex].filter((_, i) => !fixed.includes(i)).join('')
    const out = back ? bodyBack(free, HEX) : body(free, HEX)
    let j = 0
    const all = [...hex].map((c, i) => (fixed.includes(i) ? c : out[j++])).join('')
    return `${all.slice(0, 8)}-${all.slice(8, 12)}-${all.slice(12, 16)}-${all.slice(16, 20)}-${all.slice(20)}`
  }

  const id = (s: string): string => {
    let m = B32_ID.exec(s)
    if (m) {
      knownIdBodies.add(m[2])
      return m[1] + body(m[2], B32)
    }
    m = HEX_ID.exec(s)
    if (m) return m[1] + body(m[2], HEX)
    if (UUID.test(s)) return uuid(s, false)
    m = B36_ID.exec(s)
    if (m) return m[1] + body(m[2], B36)
    return s
  }
  const idBack = (s: string): string => {
    let m = B32_ID.exec(s)
    if (m) return m[1] + bodyBack(m[2], B32)
    m = HEX_ID.exec(s)
    if (m) return m[1] + bodyBack(m[2], HEX)
    if (UUID.test(s)) return uuid(s, true)
    m = B36_ID.exec(s)
    if (m) return m[1] + bodyBack(m[2], B36)
    return s
  }

  /** Digits of a number (an account, a CI job) become other digits of the same count, and back. */
  const digits = (s: string, back: boolean): string => {
    // Walks the cycle until the first digit is not 0: still a permutation of n-digit numbers.
    do s = cipher(key, s, DEC, back)
    while (s[0] === '0')
    return s
  }
  const number = (n: number): number =>
    Number.isSafeInteger(n) && Math.abs(n) >= 10
      ? Math.sign(n) * Number(digits(String(Math.abs(n)), false))
      : n
  /** A CI job's number in an address (`/github/jobs/123456789012`) is turned back. */
  const LONG_NUMBER = /^[1-9]\d{5,15}$/

  // --- Words and names
  const fakeFirst = (k: string) => pick('first', k, FIRST_NAMES)
  const fakeLast = (k: string) => pick('last', k, LAST_NAMES)

  const handle = (k: string): string => {
    for (const [f, l] of people) {
      const ff = fakeFirst(f).toLowerCase()
      const fl = fakeLast(l).toLowerCase()
      if (k === f + l) return ff + fl
      if (k === l + f) return fl + ff
      if (k === f[0] + l) return ff[0] + fl
      if (k === f + l[0]) return ff + fl[0]
      if (k === f) return ff
      if (k === l) return fl
    }
    return fakeFirst(k).toLowerCase()
  }

  const word = (token: string, as?: Category): string => {
    const k = token.toLowerCase()
    if (k.length <= 2 || KEEP.has(k)) return token
    const category = as && categories.get(k) === undefined ? as : categoryOf(k)
    let fake: string
    if (category === 'first') fake = fakeFirst(k)
    else if (category === 'last') fake = fakeLast(k)
    else if (category === 'handle') fake = handle(k)
    else if (category === 'org') fake = pick('org', k, COMPANIES)
    else {
      const list = wordsNear(k.length)
      fake = pick('word', k, list)
      if (fake === k) fake = list[(list.indexOf(fake) + 1) % list.length]
    }
    const out = likeCase(token, fake)
    if (k.length >= 4 || category !== 'word') remember(token, out)
    return out
  }

  /** Characters of the same kind: digits, hex letters (in a hex-looking token), letters; case kept. */
  const chars = (chunk: string): string => {
    const hexish = /^[0-9a-f]+$/i.test(chunk)
    const bytes = stream('chars', chunk, chunk.length)
    const leadingNonZero = /^[1-9]/.test(chunk)
    return [...chunk]
      .map((c, i) => {
        const b = bytes[i]
        // Separators stay: a token keeps its shape.
        if (!/[\p{L}\p{N}]/u.test(c)) return c
        if (/\d/.test(c)) return i === 0 && leadingNonZero ? DEC[1 + (b % 9)] : DEC[b % 10]
        const pool = hexish ? 'abcdef' : 'abcdefghijklmnopqrstuvwxyz'
        const out = pool[b % pool.length]
        return /\p{Lu}/u.test(c) ? out.toUpperCase() : out
      })
      .join('')
  }

  const chunk = (c: string, as?: Category): string => {
    if (ALPHA.test(c)) return c.split(/(?<=\p{Ll})(?=\p{Lu})/u).map((w) => word(w, as)).join('')
    // Short numbers and years (a date in a name) say nothing about whose it is.
    if (/^\d+$/.test(c)) return c.length <= 2 || /^(19|20)\d\d$/.test(c) ? c : chars(c)
    const k = c.toLowerCase()
    if (KEEP.has(k) || /^[a-z]{1,2}\d{1,4}$/i.test(c) || /^\d{1,2}[a-z]$/i.test(c)) return c
    let m = /^([\p{L}\p{M}]{3,})(\d{1,3})$/u.exec(c)
    if (m) return word(m[1], as) + m[2]
    m = /^(\d{1,3})([\p{L}\p{M}]{3,})$/u.exec(c)
    if (m) return m[1] + word(m[2], as)
    const out = chars(c)
    if (c.length >= 6) remember(c, out)
    return out
  }

  /** A name: the separators stay, each part is replaced by its kind. `digits`: numbers stay (a port's name). */
  const name = (s: string, as?: Category, digits = false): string => {
    if (isIdShaped(s)) return id(s)
    if (EMAIL.test(s)) return email(s)
    const out = s.replace(/[\p{L}\p{M}\p{N}]+/gu, (c) =>
      digits && /^\d+$/.test(c) ? c : chunk(c, as),
    )
    remember(s, out)
    return out
  }

  const personName = (s: string) => {
    const parts = tokensOf(s).filter((w) => ALPHA.test(w))
    let i = 0
    const out = s.replace(/[\p{L}\p{M}\p{N}]+/gu, (c) => {
      if (!ALPHA.test(c)) return chunk(c)
      const at = i++
      const as: Category = at === parts.length - 1 && at > 0 ? 'last' : 'first'
      return word(c, as)
    })
    remember(s, out)
    return out
  }

  const domain = (d: string): string => {
    const lower = d.toLowerCase()
    if (MAIL_PROVIDERS.has(lower)) return d
    const { names, suffix } = splitDomain(lower)
    const out = names.map((label, i) =>
      i === names.length - 1 ? name(label, 'org') : name(label),
    )
    return [...out, ...suffix].join('.')
  }

  const email = (e: string): string => {
    const at = e.lastIndexOf('@')
    const local = e.slice(0, at)
    const parts = local.split(/([._+-]+)/)
    const alpha = parts.filter((p) => ALPHA.test(p))
    let i = 0
    const fakeLocal = parts
      .map((p) => {
        if (/^[._+-]*$/.test(p)) return p
        if (!ALPHA.test(p)) return chunk(p, 'handle')
        const at2 = i++
        const as: Category =
          alpha.length >= 2 ? (at2 === alpha.length - 1 ? 'last' : 'first') : 'handle'
        return word(p, as)
      })
      .join('')
    const out = `${fakeLocal}@${domain(e.slice(at + 1))}`
    remember(e, out)
    return out
  }

  const publicHost = (host: string) => {
    const { names, suffix } = splitDomain(host.toLowerCase())
    const registrable = [names[names.length - 1] ?? '', ...suffix].join('.')
    return PUBLIC_DOMAINS.has(registrable) || registrable.startsWith('instabox')
  }

  const host = (h: string): string => {
    const m = /^(\[[^\]]*\]|[^:]+)(:\d+)?$/.exec(h)
    if (!m) return h
    const [, hostname, port = ''] = m
    if (/^[\d.]+$/.test(hostname) || hostname.startsWith('[') || hostname === 'localhost')
      return h
    if (publicHost(hostname)) {
      const labels = hostname.split('.')
      const { suffix } = splitDomain(hostname.toLowerCase())
      const keep = suffix.length + 1
      return [...labels.slice(0, -keep).map((l) => text(l)), ...labels.slice(-keep)].join('.') + port
    }
    return domain(hostname) + port
  }

  // --- URLs
  // The product's own URLs (a port, the docs) keep their path: the API wrote it. Code and issue
  // hosts keep their host, and every part of the path is masked. Any other URL was written by
  // the user or a third party (a webhook endpoint, a redirect, a download link), and its path
  // can hold a token: it is replaced whole by an invented URL of an invented company.
  const STRUCTURED_HOSTS = new Set(['github.com', 'gitlab.com', 'bitbucket.org', 'linear.app'])
  const TOKEN = /^[A-Za-z0-9_-]{16,}$/

  /** One part of a path: IDs by their cipher, numbers and tokens by their characters, words by the name rules. */
  const urlPart = (segment: string): string => {
    if (!segment) return segment
    let decoded: string
    try {
      decoded = decodeURIComponent(segment)
    } catch {
      return chars(segment)
    }
    if (isIdShaped(decoded)) return encodeURIComponent(id(decoded))
    if (KEEP.has(decoded.toLowerCase()) || decoded.length <= 2) return segment
    if (/^\d+$/.test(decoded) || (TOKEN.test(decoded) && /\d/.test(decoded))) return chars(decoded)
    return encodeURIComponent(name(decoded))
  }

  /**
   * What a URL is for: by its key when the key says it, else by the URL itself, so that the
   * same URL in a field and in a log line gets the same invention.
   */
  const urlKind = (u: string, key: string): string => {
    if (/^redirect/i.test(key)) return 'callback'
    if (/^metadata/i.test(key)) return 'metadata'
    if (/download|archive/i.test(key)) return 'file'
    if (/^(website|homepage|homeUrl|home|audience)$/i.test(key)) return 'site'
    if (/log|html|link|docs/i.test(key)) return 'link'
    if (/well-known/i.test(u)) return 'metadata'
    if (/callback|\/oauth\b|\/auth\b/i.test(u)) return 'callback'
    if (/\.(tar|zip|gz|zst|tgz)\b|\/(exports?|backups?|download)\//i.test(u)) return 'file'
    if (/^https?:\/\/[^/]+\/?$/i.test(u)) return 'site'
    return 'hook'
  }

  const inventUrl = (u: string, hostname: string, kind: string): string => {
    const lower = hostname.toLowerCase()
    const { names, suffix } = splitDomain(lower)
    const label = names[names.length - 1] ?? ''
    const registrable = [label, ...suffix].join('.')
    // A third party's host (a chat service, a storage service) gives no company of its own.
    const third =
      !label || KEEP.has(label) || PUBLIC_DOMAINS.has(registrable) || MAIL_PROVIDERS.has(registrable)
    const company = third
      ? pick('url-company', lower, COMPANIES)
      : name(label, 'org').toLowerCase().replace(/[^a-z0-9-]/g, '')
    const ending =
      third || ['internal', 'local', 'lan'].includes(suffix.join('.'))
        ? pick('url-ending', lower, ['com', 'io', 'dev', 'app'])
        : suffix.join('.')
    const shape = pick(`url-shape:${kind}`, u, URL_SHAPES[kind] ?? URL_SHAPES.link)
    const hex = (n: number) =>
      [...stream('url-hex', u, n)].map((b) => HEX[b % 16]).join('').slice(0, n)
    return shape
      .replace('{co}', `${company}.${ending}`)
      .replace(/\{hex(\d+)\}/g, (_, n: string) => hex(Number(n)))
  }

  const url = (u: string, key = ''): string => {
    const m = /^([a-z][a-z0-9+.-]*:\/\/)(?:[^@/?#]*@)?([^/?#]*)([^?#]*)(\?[^#]*)?(#.*)?$/i.exec(u)
    if (!m) return text(u)
    const [, scheme, authority, pathPart, query = '', fragment = ''] = m
    const hostname = authority.replace(/:\d+$/, '').toLowerCase()
    const local = /^[\d.]+$/.test(hostname) || hostname.startsWith('[') || hostname === 'localhost'
    const { names, suffix } = splitDomain(hostname)
    const registrable = [names[names.length - 1] ?? '', ...suffix].join('.')
    // The product's own (a port, the docs, its GitHub app's install link): the path stays; a
    // query value that is a token does not.
    const productApp = registrable === 'github.com' && /^\/apps\/instabox/i.test(pathPart)
    if (local || registrable.startsWith('instabox') || productApp) {
      const q = query.replace(/=([^&]*)/g, (_, v: string) =>
        `=${isIdShaped(v) ? id(v) : TOKEN.test(v) ? chars(v) : text(v)}`,
      )
      return scheme + host(authority) + text(pathPart) + q + fragment
    }
    if (STRUCTURED_HOSTS.has(registrable))
      return scheme + authority + pathPart.split('/').map(urlPart).join('/')
    if (!/^https?:\/\/$/i.test(scheme)) return text(u)
    return inventUrl(u, hostname, urlKind(u, key))
  }

  // --- Texts that people wrote
  // A ticket, a description or an endpoint's answer would read as nonsense word by word: it is
  // replaced whole by an invented text of the same kind and about the same length, the same
  // one for the same text. A JSON answer keeps its structure and its values are masked.
  const TEXT_KEYS: Record<string, 'subject' | 'message' | 'description' | 'response'> = {
    subject: 'subject',
    title: 'subject',
    body: 'message',
    note: 'message',
    comment: 'message',
    description: 'description',
    summary: 'description',
    response: 'response',
    responseBody: 'response',
  }
  const HTTP_WORDS = new Set(
    'ok accepted success created no content not found error internal server bad request unauthorized forbidden gateway timeout service unavailable too many requests received true false'.split(' '),
  )
  const near = (kind: string, s: string, list: ReadonlyArray<string>) => {
    const close = list.filter((x) => Math.abs(x.length - s.length) <= Math.max(12, s.length * 0.4))
    return pick(kind, s, close.length ? close : list)
  }
  /** A message of a customer or of the support team: a few sentences, about as long as the real one. */
  const message = (s: string, team: boolean): string => {
    if (s.length < 32) return near('message:short', s, MESSAGE_SENTENCES.short)
    const pool = team ? MESSAGE_SENTENCES.team : MESSAGE_SENTENCES.user
    // It starts in the first half of the sentences and goes on in their order, so that it reads as one message.
    const half = pool.slice(0, Math.ceil(pool.length / 2))
    let out = pick('message', s, half)
    for (let i = pool.indexOf(out) + 1; i < pool.length && out.length < s.length * 0.85; i++)
      out += ' ' + pool[i]
    return out
  }
  const jsonValues = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(jsonValues)
    if (v && typeof v === 'object')
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, jsonValues(x)]))
    if (typeof v !== 'string' || !v || DATE.test(v)) return v
    // A code of the third party ("channel_not_found") stays.
    if (/^[a-z]+(_[a-z]+)+$/.test(v)) return v
    if (isIdShaped(v)) return id(v)
    if (EMAIL.test(v)) return email(v)
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) return url(v)
    // A sentence in the answer is replaced whole, as an answer in plain text is.
    if (/\s/.test(v) && v.length > 20) return near('response', v, RESPONSES)
    return name(v)
  }
  const response = (s: string): string => {
    const t = s.trim()
    if (/^[{[]/.test(t))
      try {
        const parsed = JSON.parse(t)
        quiet = true
        try {
          return JSON.stringify(jsonValues(parsed))
        } finally {
          quiet = false
        }
      } catch {
        // not JSON after all
      }
    if (/^<(!doctype|html)/i.test(t)) return '<html><body>OK</body></html>'
    const words = t.toLowerCase().split(/[^a-z]+/).filter(Boolean)
    if (t.length <= 40 && words.every((w) => HTTP_WORDS.has(w))) return s
    return near('response', s, RESPONSES)
  }
  const inventText = (
    s: string,
    kind: 'subject' | 'message' | 'description' | 'response',
    parent: Record<string, unknown> | null,
  ) => {
    if (kind === 'subject') return near('subject', s, SUBJECTS)
    if (kind === 'message')
      return message(s, !!parent && typeof parent.author_kind === 'string' && parent.author_kind !== 'user')
    if (kind === 'response') return response(s)
    // A webhook endpoint's, a snapshot's, or another thing's description.
    const of =
      parent && ('events' in parent || 'url' in parent)
        ? 'hook'
        : parent && ('sourceMachineId' in parent || 'rootSizeBytes' in parent)
          ? 'image'
          : 'other'
    return near(`description:${of}`, s, DESCRIPTIONS[of])
  }

  /** An IPv4 address keeps its first number; an IPv6 address its first group. */
  const ip = (s: string): string => {
    const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s)
    if (v4) {
      const b = stream('ip', s, 3)
      return [v4[1], b[0] % 256, b[1] % 256, 1 + (b[2] % 254)].join('.')
    }
    if (s.includes(':')) {
      const [first, ...rest] = s.split(':')
      return [first, ...rest.map((g) => (g ? chars(g) : g))].join(':')
    }
    return text(s)
  }

  const path = (p: string): string =>
    p
      .split('/')
      .map((seg) => (seg && !KEEP.has(seg.toLowerCase()) ? name(seg) : seg))
      .join('/')

  // --- Free text
  const ID_IN_TEXT =
    'https?:\\/\\/[^\\s"\'<>()\\[\\]{}]+|' +
    '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}' +
    `|${EMAIL_TEXT}` +
    '|[a-z]{1,6}_[0-9a-f]{32}' +
    '|[a-z2-7]{26}'
  const textPattern = () => {
    if (knownPattern) return knownPattern
    const alternatives = [...known.keys()]
      .sort((a, b) => b.length - a.length)
      .slice(0, 4000)
      .map(escapeRegex)
    const all = alternatives.length ? `${ID_IN_TEXT}|${alternatives.join('|')}` : ID_IN_TEXT
    knownPattern = new RegExp(`(?<![\\p{L}\\p{N}])(?:${all})(?![\\p{L}\\p{N}])`, 'giu')
    return knownPattern
  }

  const knownFake = (match: string) => {
    const fake = known.get(match.toLowerCase())
    return fake === undefined ? match : likeCase(match, fake)
  }

  // The first pass over an answer learns its names; the second replaces them in its free text too.
  let learning = false
  const text = (s: string): string => {
    if (!s || learning) return s
    return s.replace(textPattern(), (match) => {
      if (/^https?:\/\//i.test(match)) {
        // A URL at the end of a sentence: its last stop is the sentence's.
        const [, u, stop] = /^(.*?)([.,;:!?]*)$/s.exec(match) as RegExpExecArray
        return url(u) + stop
      }
      if (UUID.test(match)) return uuid(match, false)
      if (EMAIL.test(match)) return known.has(match.toLowerCase()) ? knownFake(match) : email(match)
      if (/^[a-z]{1,6}_[0-9a-f]{32}$/.test(match)) return id(match)
      if (/^[a-z2-7]{26}$/.test(match) && (/[2-7]/.test(match) || knownIdBodies.has(match)))
        return body(match, B32)
      return knownFake(match)
    })
  }

  const unmaskText = (s: string): string => {
    if (!s) return s
    if (!reversePattern) {
      const alternatives = [...reverse.keys()]
        .sort((a, b) => b.length - a.length)
        .slice(0, 4000)
        .map(escapeRegex)
      const ids2 =
        '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[a-z]{1,6}_[0-9a-f]{32}|[a-z2-7]{26}'
      const all = alternatives.length ? `${ids2}|${alternatives.join('|')}` : ids2
      reversePattern = new RegExp(`(?<![\\p{L}\\p{N}])(?:${all})(?![\\p{L}\\p{N}])`, 'giu')
    }
    return s.replace(reversePattern, (match) => {
      if (UUID.test(match)) return uuid(match, true)
      if (/^[a-z]{1,6}_[0-9a-f]{32}$/.test(match)) return idBack(match)
      if (/^[a-z2-7]{26}$/.test(match) && /[2-7]/.test(match)) return bodyBack(match, B32)
      const real = reverse.get(match.toLowerCase())
      return real === undefined ? match : likeCase(match, real)
    })
  }

  const unmaskToken = (s: string): string => {
    if (isIdShaped(s)) return idBack(s)
    if (LONG_NUMBER.test(s)) return digits(s, true)
    const real = reverse.get(s.toLowerCase())
    return real === undefined ? s : real
  }

  // --- Answers
  // Values that are public or an enumeration: they stay.
  const KEEP_KEYS = new Set([
    'state', 'desiredState', 'status', 'kind', 'tier', 'role', 'type', 'trigger', 'access',
    'protocol', 'scopes', 'scope', 'code', 'gpuMode', 'pool', 'arch', 'os', 'window',
    'extraStarts', 'funding', 'unlimited', 'capabilities', 'digest', 'kernel', 'version',
    'templateVersion', 'crossModeTemplate', 'gpuType', 'model', 'mode', 'conclusion',
    'eventType', 'liveResize', 'diskResize', 'termsVersion', 'visibility', 'forkMade',
    'cooldownReason', 'delivery', 'sha256', 'brand', 'signal',
  ])
  // A Linux user (`guestUser`) reads as a person's handle too.
  const PERSON_KEYS = /^(login|username|user|guestUser|actor|publisher|redeemer|owner|author|committer)$|Login$/
  const NAME_KEYS = /^(name|machineName|displayName|title|appTitle|appService|label|hostname|workflow|job|account|repo|repository|fullName|branch|ref|headBranch|baseBranch|identity|sandbox|ranOn|subjectName)$/
  const URL_KEYS = /(url|uri|Url|Uri|website|endpoint|docs|logo)s?$/
  const HOST_KEYS = /^(host|hosts|moshHost|address|allowDomains|domain|domains)$/
  const PATH_KEYS = /^(path|cwd|mountPath|file|fileName|dst|mount|dir|directory|attachment_names|attachmentNames)$/
  const HEX_KEYS = /^(commit|sha|headSha|commitSha|fingerprint|hostKeyFingerprint)$/
  const NUMBER_ID_KEYS = /^(userId|createdBy|redeemedBy|discordId|installationId|accountId)$/
  // A person's name in the support answers (snake case there).
  const PERSON_NAME_KEYS = /^(requester_name|author_name|requesterName|authorName|fullName|displayName)$/
  // What a screenshot must not hand on: an invite code, a token, a secret.
  const SECRET_KEYS = /^(token|secret|clientSecret|signingSecret|inviteCode|claimToken)$/
  const IP_KEYS = /^(ip|clientIp|ipAddress|lastIp|remoteAddr)$/

  const value = (v: unknown, k: string, parent: Record<string, unknown> | null): unknown => {
    if (typeof v === 'number')
      return NUMBER_ID_KEYS.test(k) || (k === 'id' && LONG_NUMBER.test(String(v))) ? number(v) : v
    if (typeof v !== 'string') return node(v, k)
    if (!v) return v
    if (k === 'avatarUrl' || k === 'logo' || k === 'logoUrl') return ''
    // An error's code is a word of the API; an invite code is not.
    if (k === 'code') return /^[a-z][a-z0-9_.:-]*$/.test(v) ? v : chars(v)
    if (KEEP_KEYS.has(k) || DATE.test(v)) return v
    if (isIdShaped(v)) return id(v)
    if (EMAIL.test(v)) return email(v)
    if (k === 'prefix' || k === 'last4') return chars(v)
    if (parent && k === 'name' && ('login' in parent || 'userId' in parent || 'email' in parent) && !('tier' in parent))
      return personName(v)
    if (parent && k === 'name' && 'tier' in parent) return name(v, 'org')
    if (parent && k === 'name' && 'port' in parent) return name(v, undefined, true)
    if (SECRET_KEYS.test(k) || (NUMBER_ID_KEYS.test(k) && /^\d+$/.test(v))) return chars(v)
    if (IP_KEYS.test(k)) return ip(v)
    if (PERSON_NAME_KEYS.test(k)) return personName(v)
    // An app's publisher is a company.
    if (k === 'publisher' && parent && 'redirectUris' in parent) return name(v, 'org')
    // A process's user as a number (a uid) says nothing about whose it is.
    if (PERSON_KEYS.test(k)) return /^\d+$/.test(v) ? v : name(v, 'handle')
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) return url(v, k)
    if (URL_KEYS.test(k)) return text(v)
    if (TEXT_KEYS[k] && !(k === 'title' && parent && !('body' in parent || 'messages' in parent)))
      return inventText(v, TEXT_KEYS[k], parent)
    if (HOST_KEYS.test(k)) return host(v)
    if (PATH_KEYS.test(k)) return path(v)
    if (HEX_KEYS.test(k)) return chars(v)
    if (NAME_KEYS.test(k)) return name(v)
    return text(v)
  }

  const node = (v: unknown, k: string): unknown => {
    if (Array.isArray(v)) return v.map((x) => value(x, k, null))
    if (!v || typeof v !== 'object') return v
    // Templates are public: their names, versions and digests stay.
    if (k === 'template' || k === 'templates') return v
    const o = v as Record<string, unknown>
    const out: Record<string, unknown> = {}
    for (const [key, x] of Object.entries(o)) {
      // A label's key says what it is; its value is the user's.
      if (k === 'metadata' && typeof x === 'string')
        out[key] = isIdShaped(x) ? id(x) : DATE.test(x) ? x : name(x)
      else out[key] = value(x, key, o)
    }
    return out
  }

  return {
    json: (v) => {
      learning = true
      try {
        node(v, '')
      } finally {
        learning = false
      }
      return node(v, '')
    },
    text,
    unmaskToken,
    unmaskText,
    token: (s) => (isIdShaped(s) ? id(s) : EMAIL.test(s) ? email(s) : text(s)),
  }
}

// ---------------------------------------------------------------------------
// A request with invented IDs, turned back; a page address, switched.

/** The API URL of a request made while the mask is on: its IDs and known names turned back. */
export function unmaskUrl(url: URL, masker: Masker): URL {
  const out = new URL(url)
  out.pathname = url.pathname
    .split('/')
    .map((seg) => {
      if (!seg) return seg
      let decoded: string
      try {
        decoded = decodeURIComponent(seg)
      } catch {
        return seg
      }
      const real = masker.unmaskToken(decoded)
      return real === decoded ? seg : encodeURIComponent(real)
    })
    .join('/')
  const query = new URLSearchParams()
  for (const [k, v] of url.searchParams) query.append(k, masker.unmaskText(v))
  out.search = query.toString()
  return out
}

/**
 * A page address (`/machines/m_...?q=...`) and a workspace (an org ID) as
 * they read under another state of the mask: back to the real values with
 * `from`, then invented with `to`.
 */
export function switchAddress(
  href: string,
  workspace: string,
  from: MaskState,
  to: MaskState,
): { href: string; workspace: string } {
  const back = (s: string) => (from.on ? maskerFor(from.seed).unmaskToken(s) : s)
  const backText = (s: string) => (from.on ? maskerFor(from.seed).unmaskText(s) : s)
  const forth = (s: string) => (to.on ? maskerFor(to.seed).token(s) : s)
  const forthText = (s: string) => (to.on ? maskerFor(to.seed).text(s) : s)
  const url = new URL(href, 'http://page.invalid')
  url.pathname = url.pathname
    .split('/')
    .map((seg) => {
      if (!seg) return seg
      let decoded: string
      try {
        decoded = decodeURIComponent(seg)
      } catch {
        return seg
      }
      return encodeURIComponent(forth(back(decoded)))
    })
    .join('/')
  const query = new URLSearchParams()
  for (const [k, v] of url.searchParams) query.append(k, forthText(backText(v)))
  url.search = query.toString()
  return {
    href: url.pathname + url.search + url.hash,
    workspace: workspace ? forth(back(workspace)) : '',
  }
}
