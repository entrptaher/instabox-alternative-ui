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
// - A name that a user gave always changes, also when it is made of common
//   words only. Its form stays: the separators, the numbers of the same length,
//   and each word becomes another word of its class (always the same one), so
//   that `billing-api-main` still reads as a machine. Two real names never get
//   one invented name. A person gets an invented first and last name.
// - What stays, stays by its origin (the field it comes from): the public
//   templates, plans, sizes, regions, and the API's own enumerations. A secret
//   whose name says only a public service (`GITHUB_TOKEN`) stays too.
// - A known real name or ID inside any other text is replaced too. A name that
//   is also a common word ("web") only where the text says that it is a name.
//
// The module needs only Node, so that the WebSocket bridge (which Node loads
// directly in its test) can import it.
import { createHmac, randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  CLASSES,
  COMMON_FIRST_NAMES,
  COMPANIES,
  DESCRIPTIONS,
  ENV_PUBLIC,
  FIRST_NAMES,
  GLUE,
  HOST_LABELS,
  KEEP,
  LAST_NAMES,
  MAIL_PROVIDERS,
  MESSAGE_SENTENCES,
  PLAIN,
  POOR,
  PUBLIC_BOTS,
  PUBLIC_DOMAINS,
  RESERVED,
  RESPONSES,
  SUBJECTS,
  SUBJECT_ENDINGS,
  SUFFIX_SECOND,
  SYSTEM_USERS,
  SYSTEM_WORDS,
  TENANT_DOMAINS,
  TYPED,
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
const LOWER = 'abcdefghijklmnopqrstuvwxyz'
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

/** A shorter ID (`gq_3a7k`, `pv_mvk6l7zjje`): only the name of its field tells it from a word. */
const SHORT_ID = /^([a-z]{1,8}_)([0-9a-z_]{4,})$/
const ID_KEYS = /^id$|(Id|ID|Ids|IDs)$/

// ---------------------------------------------------------------------------
// The fields of an answer. What a value is comes from its field, never from its words.

// Values of the API's own: an enumeration, a version, a public name. They stay.
const KEEP_KEYS = new Set([
  'state', 'desiredState', 'status', 'kind', 'tier', 'role', 'type', 'trigger', 'access',
  'protocol', 'scopes', 'scope', 'gpuMode', 'pool', 'arch', 'os', 'window',
  'extraStarts', 'funding', 'unlimited', 'capabilities', 'digest', 'kernel', 'version',
  'templateId', 'templateVersion', 'crossModeTemplate', 'gpuType', 'model', 'mode', 'conclusion',
  'eventType', 'eventTypes', 'liveResize', 'diskResize', 'termsVersion', 'visibility', 'forkMade',
  'cooldownReason', 'delivery', 'sha256', 'brand', 'signal', 'completionSource', 'registration',
  'level', 'phase', 'header', 'tool', 'source', 'author_kind',
])
// A public template, by its record or its ID.
const TEMPLATE_KEYS = new Set(['template', 'templates'])
// A label's key says what it is; its value is the user's.
const LABEL_KEYS = new Set(['metadata', 'selector', 'labels'])
const PERSON_KEYS = /^(login|username|user|guestUser|actor|publisherLogin|redeemer|owner|author|committer)$|Login$/
const NAME_KEYS = /^(name|machineName|displayName|title|appTitle|appService|service|label|hostname|workflow|job|account|repo|repository|fullName|branch|ref|headBranch|baseBranch|identity|identities|machine|sandbox|snapshot|volume|ranOn|subjectName)$/
const ENV_KEYS = /^(env|envNames|secrets|envSecrets)$/
const URL_KEYS = /(url|uri|Url|Uri|website|endpoint|docs|logo)s?$/
const HOST_KEYS = /^(host|hosts|moshHost|address|allowDomains|domain|domains)$/
const PATH_KEYS = /^(path|cwd|mountPath|file|fileName|dst|mount|dir|directory|target|removed)$/
// A file that a person sent: its name is theirs, its ending says what it is.
const ATTACHMENT_KEYS = /^attachment_?names?$/i
const HEX_KEYS = /^(commit|sha|headSha|commitSha|fingerprint|hostKeyFingerprint)$/
const NUMBER_ID_KEYS = /^(userId|createdBy|requestedBy|redeemedBy|discordId|installationId|accountId|jobId)$/
// A person's name in the support answers (snake case there).
const PERSON_NAME_KEYS = /^(requester_name|author_name|requesterName|authorName|fullName|displayName)$/
// What a screenshot must not hand on: an invite code, a token, a secret.
const SECRET_KEYS = /^(token|secret|clientSecret|signingSecret|inviteCode|claimToken|csrfToken|accessToken|refreshToken|userCode|deviceCode|publicKey)$/
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/
const IP_KEYS = /^(ip|clientIp|ipAddress|lastIp|remoteAddr|allowCidrs)$/
// What a machine wrote, and not the API: a word of a name is replaced there too.
const RAW_KEYS = /^(console|log|output|stdout|stderr|content)$/
const COMMAND_KEYS = /^(command|cmd|moshCommand|argv)$/
// Texts that people wrote: replaced whole.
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
/** The number of a CI job or an installation, in an answer and in an address. */
const LONG_NUMBER = /^[1-9]\d{5,15}$/
const ID_NUMBER = /^[1-9]\d{3,15}$/

type Fields = Record<string, unknown>
const isPerson = (o: Fields) => 'login' in o || 'userId' in o || ('email' in o && !('tier' in o))

// ---------------------------------------------------------------------------
// The real side is the same for every set: what kind of word a token is, the
// people of the account, the bodies of the IDs seen (to find them in text),
// and the words and names that no invented one may be.
type Category = 'first' | 'last' | 'handle' | 'org' | 'word'
const categories = new Map<string, Category>()
const people: Array<[string, string]> = []
const knownIdBodies = new Set<string>()
const realWords = new Set<string>()
const realNames = new Set<string>()
const publicTemplates = new Set<string>()

const ALPHA = /^[\p{L}\p{M}]+$/u
const tokensOf = (s: string) => s.split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean)
const camelParts = (s: string) => s.split(/(?<=\p{Ll})(?=\p{Lu})/u)

const classOf = new Map<string, ReadonlyArray<string>>()
for (const c of CLASSES) for (const w of c) if (!classOf.has(w)) classOf.set(w, c)
/** A word that a text can use without a thing of this name. */
const isPlain = (k: string): boolean =>
  PLAIN.has(k) || KEEP.has(k) || GLUE.has(k) || (k.length > 3 && k.endsWith('s') && isPlain(k.slice(0, -1)))
/** A word that says what a thing is, and so is not the name of a person. */
const isCommon = (k: string) => isPlain(k) || classOf.has(k)

function setCategory(token: string, category: Category) {
  const k = token.toLowerCase()
  if (k.length < 2 || KEEP.has(k) || classOf.has(k) || !ALPHA.test(k)) return
  const had = categories.get(k)
  // A first or last name is known more surely than a handle; a person more than a company.
  if (!had || (had === 'handle' && category !== 'org') || (had === 'org' && category !== 'word'))
    categories.set(k, category)
}

function addPerson(first: string, last: string) {
  const f = first.toLowerCase()
  const l = last.toLowerCase()
  if (l.length > 1 && !people.some(([a, b]) => a === f && b === l)) people.push([f, l])
}

/** A person's full name ("Ada Lovelace"): the first word a first name, the last a last name. */
export function registerFullName(name: string) {
  const parts = tokensOf(name).filter((w) => ALPHA.test(w))
  if (parts.length === 0) return
  parts.forEach((w, i) => setCategory(w, i === parts.length - 1 && i > 0 ? 'last' : 'first'))
  if (parts.length > 1) addPerson(parts[0], parts[parts.length - 1])
}

function registerDomain(domain: string) {
  const d = domain.toLowerCase()
  if (MAIL_PROVIDERS.has(d)) return
  const { names } = splitDomain(d)
  const own = names[names.length - 1]
  if (own) for (const t of tokensOf(own)) setCategory(t, 'org')
}

export function registerEmail(email: string): void {
  const at = email.lastIndexOf('@')
  if (at < 0) return registerHandle(email)
  const local = email.slice(0, at)
  registerDomain(email.slice(at + 1))
  const parts = local.split(/[._+-]+/).filter((w) => ALPHA.test(w))
  if (parts.length >= 2) {
    setCategory(parts[0], 'first')
    setCategory(parts[parts.length - 1], 'last')
    addPerson(parts[0], parts[parts.length - 1])
  } else if (parts.length === 1) setCategory(parts[0], 'handle')
}

export function registerHandle(handle: string): void {
  if (EMAIL.test(handle)) return registerEmail(handle)
  if (PUBLIC_BOTS.has(handle)) return
  const alpha = tokensOf(handle).map((w) => w.replace(/\d+$/, '')).filter((w) => ALPHA.test(w))
  // "jo-okafor" is a first and a last name; "acme-ci-bot" is not a person.
  if (alpha.length === 2 && !alpha.some((w) => isCommon(w.toLowerCase()))) {
    setCategory(alpha[0], 'first')
    setCategory(alpha[1], 'last')
    addPerson(alpha[0], alpha[1])
  } else alpha.forEach((w) => setCategory(w, 'handle'))
}

export function registerOrgName(name: string): void {
  if (EMAIL.test(name)) return registerEmail(name)
  for (const t of tokensOf(name)) setCategory(t, 'org')
}

function learnPeople(value: unknown): void {
  if (Array.isArray(value)) return value.forEach(learnPeople)
  if (!value || typeof value !== 'object') {
    if (typeof value === 'string' && EMAIL.test(value)) registerEmail(value)
    return
  }
  const o = value as Fields
  const person = isPerson(o)
  const org = 'tier' in o && 'kind' in o
  for (const [k, v] of Object.entries(o)) {
    if (typeof v === 'string') {
      if (EMAIL.test(v)) registerEmail(v)
      else if (person && k === 'name') registerFullName(v)
      else if (/login$/i.test(k)) registerHandle(v)
      else if (org && k === 'name') registerOrgName(v)
    } else learnPeople(v)
  }
}

/** Learns the words and names of an answer, so that no invented name is a real one of the account. */
function learnReal(v: unknown, k = ''): void {
  if (Array.isArray(v)) return v.forEach((x) => learnReal(x, k))
  if (v && typeof v === 'object') {
    for (const [key, x] of Object.entries(v)) {
      if (TEMPLATE_KEYS.has(key))
        for (const t of Array.isArray(x) ? x : [x]) {
          const id = typeof t === 'string' ? t : (t as { id?: unknown } | null)?.id
          if (typeof id === 'string') publicTemplates.add(id.toLowerCase())
        }
      else learnReal(x, key)
    }
    return
  }
  if (typeof v !== 'string' || !v || v.length > 160) return
  if (KEEP_KEYS.has(k) || k in TEXT_KEYS || RAW_KEYS.test(k) || COMMAND_KEYS.test(k)) return
  if (DATE.test(v) || isIdShaped(v)) return
  realNames.add(v.toLowerCase())
  for (const t of tokensOf(v)) for (const w of camelParts(t)) realWords.add(w.toLowerCase())
}

/** Learns the people, companies, names and words of an answer. The proxy calls it for the whole account first. */
export function registerPeople(value: unknown): void {
  learnPeople(value)
  learnReal(value)
}

function categoryOf(k: string): Category {
  return categories.get(k) ?? (COMMON_FIRST_NAMES.has(k) && !isCommon(k) ? 'first' : 'word')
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

const WORDS_BY_LENGTH = new Map<number, Array<string>>()
for (const w of WORDS) {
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
  return WORDS
}

const FIRST = FIRST_NAMES.map((n) => n.toLowerCase())
const LAST = LAST_NAMES.map((n) => n.toLowerCase())

/** `out` written in the case of `like`: lower, Capitalized or UPPER. */
function likeCase(like: string, out: string): string {
  if (/\p{Lu}/u.test(like) && like === like.toUpperCase() && like.length > 1)
    // "API" is an abbreviation; a longer word in its place is a word.
    return like.length <= 3 && out.length > 4
      ? out[0].toUpperCase() + out.slice(1).toLowerCase()
      : out.toUpperCase()
  if (/^\p{Lu}/u.test(like)) return out[0].toUpperCase() + out.slice(1).toLowerCase()
  return out.toLowerCase()
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const anyOf = (list: Iterable<string>) =>
  [...list]
    .sort((a, b) => b.length - a.length)
    .slice(0, 4000)
    .map(escapeRegex)
    .join('|')

const EDGE_LEFT = '(?<![\\p{L}\\p{N}])'
const EDGE_RIGHT = '(?![\\p{L}\\p{N}])'

// A value that names nothing: a count, a switch, a version, a date.
const NO_NAME = /^(\d{1,2}|true|false|yes|no|on|off|none|null|v?\d+(\.\d+)+)$/i
/** 20261218: a day in a name. */
const DAY = /^(19|20)\d\d(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/

// ---------------------------------------------------------------------------
// A set of invented names: one per key and seed.

export interface Masker {
  /** An answer of the API, masked. */
  json: (value: unknown) => unknown
  /** Free text: the IDs, emails and known names in it are replaced. */
  text: (s: string) => string
  /** An ID, a name or a number from a path segment of a request, turned back. */
  unmaskToken: (s: string) => string
  /** A text turned back: its IDs and known invented names. */
  unmaskText: (s: string) => string
  /** One value as the mask shows it: an ID, a number of a job, or the name of a thing. */
  token: (s: string) => string
  /** The IDs in a value, and nothing else: masked, and turned back. */
  ids: (s: string) => string
  unmaskIds: (s: string) => string
  /** What a user typed in a filter, a word at a time: masked, and turned back. */
  search: (s: string) => string
  unmaskSearch: (s: string) => string
  /** A path in a machine (`/home/dev/shop`), turned back. */
  unmaskPath: (s: string) => string
  /** The number of a CI job or an installation in an address: masked, and turned back. */
  number: (s: string) => string
  unmaskNumber: (s: string) => string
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

/** What one attempt at a name may still do: change a word that would stay, or take a second choice. */
interface Attempt {
  force: boolean
  salt: number
}

function createMasker(key: Buffer): Masker {
  const hash = (kind: string, s: string) =>
    createHmac('sha256', key).update(`${kind}\0${s}`).digest().readUIntBE(0, 6)
  const pick = <T,>(kind: string, s: string, list: ReadonlyArray<T>): T =>
    list[hash(kind, s) % list.length]
  const stream = (kind: string, s: string, length: number): Buffer => {
    const parts: Array<Buffer> = []
    for (let i = 0; parts.length * 32 < length; i++)
      parts.push(createHmac('sha256', key).update(`${kind}\0${i}\0${s}`).digest())
    return Buffer.concat(parts)
  }

  // --- What the set has invented so far
  // Whole names, real (lowercase) -> invented. `loud`: a text can hold this name only for the
  // thing; `quiet`: the name is also a common word ("web"), so a text must say what it names.
  const loud = new Map<string, string>()
  const quiet = new Map<string, string>()
  const reverse = new Map<string, string>()
  // The same with its case: "api" and "API" can be two things.
  const reverseExact = new Map<string, string>()
  // Words, real (lowercase) -> invented (lowercase), and back.
  const words = new Map<string, string>()
  const wordsBack = new Map<string, string>()
  let patterns: { names?: RegExp; raw?: RegExp; quiet?: Array<[RegExp, number]>; back?: RegExp } = {}

  const remember = (real: string, fake: string) => {
    const r = real.toLowerCase()
    if (r === fake.toLowerCase()) return
    if (!reverseExact.has(fake)) reverseExact.set(fake, real)
    if (r.length < 2) return
    if (!reverse.has(fake.toLowerCase())) {
      reverse.set(fake.toLowerCase(), real)
      patterns.back = undefined
    }
    const parts = tokensOf(r)
    const clear =
      !publicTemplates.has(r) &&
      (parts.length > 1 ? r.length >= 5 : r.length >= 4 && !/^\d+$/.test(r) && !isPlain(r))
    const map = clear ? loud : quiet
    if (map.has(r)) return
    map.set(r, fake)
    patterns = {}
  }

  /**
   * One invention per real value: `build` gives a candidate for each attempt, and the first one
   * that no other real value has, and that is not itself a real name, is it.
   */
  const invented = new Map<string, string>()
  const holders = new Map<string, string>()
  const unique = (
    kind: string,
    real: string,
    build: (salt: number) => string,
    tries = 40,
  ): string => {
    const at = `${kind}\0${real}`
    const had = invented.get(at)
    if (had !== undefined) return had
    const lower = real.toLowerCase()
    let out = real
    for (let salt = 0; salt <= tries; salt++) {
      out = build(salt)
      const o = out.toLowerCase()
      const holder = holders.get(o)
      if (o !== lower && (holder ?? lower) === lower && !realNames.has(o) && !RESERVED.has(o)) break
    }
    if (!holders.has(out.toLowerCase())) holders.set(out.toLowerCase(), lower)
    invented.set(at, out)
    return out
  }

  // The first pass over an answer only collects its names. They are then invented in the order of
  // the alphabet, so that the same account gives the same names, whatever the API lists first.
  let collecting: Map<string, () => void> | null = null
  /** In the first pass: keeps the work for later, and is true. */
  const later = (kind: string, s: string, work: () => void): boolean => {
    if (!collecting) return false
    if (!invented.has(`${kind}\0${s}`)) collecting.set(`${kind}\0${s}`, work)
    return true
  }

  // --- IDs
  const ids = new Map<string, string>()
  const idsBack = new Map<string, string>()
  // A body whose cipher would read as an ID of another shape goes through the cipher again: so
  // the shape of an invented ID always says how to turn it back.
  const otherShape = (s: string, alphabet: string) =>
    alphabet === B36 && (/^[a-z2-7]{26}$/.test(s) || /^[0-9a-f]{32}$/.test(s))
  const walk = (s: string, alphabet: string, back: boolean) => {
    do s = cipher(key, s, alphabet, back)
    while (otherShape(s, alphabet))
    return s
  }
  const body = (real: string, alphabet: string) => {
    let fake = ids.get(real)
    if (fake === undefined) {
      fake = walk(real, alphabet, false)
      ids.set(real, fake)
      idsBack.set(fake, real)
    }
    return fake
  }
  const bodyBack = (fake: string, alphabet: string) => idsBack.get(fake) ?? walk(fake, alphabet, true)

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

  // A short ID has no shape that tells it from a word: the ones seen are kept, to turn them back.
  const shortIds = new Map<string, string>()
  const shortIdsBack = new Map<string, string>()
  const shortId = (s: string): string => {
    const had = shortIds.get(s)
    if (had) return had
    const m = SHORT_ID.exec(s)
    const plain = m?.[2].replace(/_/g, '') ?? ''
    if (!m || plain.length < 4) return s
    const out = cipher(key, plain, B36, false)
    let j = 0
    const fake = m[1] + m[2].replace(/[^_]/g, () => out[j++])
    shortIds.set(s, fake)
    shortIdsBack.set(fake, s)
    patterns = {}
    return fake
  }

  /** Digits become other digits of the same count, and back; a first 0 stays one. */
  const digits = (s: string, back: boolean): string => {
    if (s.length < 2) return s
    const zero = s[0] === '0'
    // Walks the cycle until the first digit is of the same kind: still one number for one number.
    do s = cipher(key, s, DEC, back)
    while ((s[0] === '0') !== zero)
    return s
  }
  const number = (n: number): number =>
    Number.isSafeInteger(n) && Math.abs(n) >= 10
      ? Math.sign(n) * Number(digits(String(Math.abs(n)), false))
      : n

  // --- Words and names
  /** The first word of the lists that is free: no other word has it, and it is no real one. */
  const take = (kind: string, k: string, ...lists: Array<ReadonlyArray<string>>): string => {
    const free = (w: string) =>
      !wordsBack.has(w) && !realWords.has(w) && !RESERVED.has(w) && !POOR.has(w)
    const h = hash(kind, k)
    for (const list of lists)
      for (let i = 0; i < list.length; i++) {
        const w = list[(h + i) % list.length]
        if (free(w)) return w
      }
    // Every single word is in use: two of them make one ("maplecreek").
    for (let i = 0; ; i++) {
      const w = WORDS[(h + i) % WORDS.length] + WORDS[(h + 7 + i * 11) % WORDS.length]
      if (free(w)) return w
    }
  }
  /** A first or last name: of a long list of people two may share one. */
  const takeName = (kind: 'first' | 'last', k: string): string => {
    const list = kind === 'first' ? FIRST : LAST
    const free = list.filter((w) => !wordsBack.has(w) && !realWords.has(w))
    if (free.length) return pick(kind, k, free)
    const other = list.filter((w) => w !== k)
    return pick(kind, k, other)
  }
  const letter = (c: string) => {
    const by = 1 + (hash('letter', '') % 25)
    return String.fromCharCode(97 + ((c.charCodeAt(0) - 97 + by) % 26))
  }

  const invent = (k: string, at: string, category: Category): string => {
    if (k.length === 1) return /[a-z]/.test(k) ? letter(k) : k
    if (category === 'first' || category === 'last') return takeName(category, at)
    if (category === 'handle') {
      for (const [f, l] of people) {
        const ff = invented1(f, 'first')
        const fl = invented1(l, 'last')
        if (k === f + l) return ff + fl
        if (k === l + f) return fl + ff
        if (k === f[0] + l) return ff[0] + fl
        if (k === f + l[0]) return ff + fl[0]
      }
      return takeName('first', at)
    }
    if (category === 'org') return take('org', at, COMPANIES)
    const own = classOf.get(k)
    if (own) return take('class', at, own, wordsNear(k.length))
    // "invoices" goes with "invoice".
    if (k.length > 4 && k.endsWith('s') && classOf.has(k.slice(0, -1)) && at === k) {
      const one = invented1(k.slice(0, -1), 'word')
      const many = one.endsWith('s')
        ? one
        : one.replace(/([^aeiou])y$/, '$1ie').replace(/(ch|sh|x|z)$/, '$1e') + 's'
      if (!wordsBack.has(many) && !realWords.has(many) && !RESERVED.has(many)) return many
    }
    if (k.length === 2) return cipher(key, k, LOWER, false)
    return take('word', at, wordsNear(k.length), WORDS)
  }
  /** The invented word (lowercase) of a real one (lowercase); `salt` asks for another one. */
  const invented1 = (k: string, as?: Category, salt = 0): string => {
    const at = salt ? `${k}\0${salt}` : k
    const had = words.get(at)
    if (had !== undefined) return had
    const known = categories.get(k)
    const person = as === 'first' || as === 'last'
    const category = known ?? (person ? as : classOf.has(k) ? 'word' : (as ?? categoryOf(k)))
    const fake = invent(k, at, category === 'word' && !classOf.has(k) ? categoryOf(k) : category)
    words.set(at, fake)
    if (!wordsBack.has(fake)) wordsBack.set(fake, k)
    if (category !== 'word') categories.set(k, category)
    patterns = {}
    return fake
  }

  const word = (token: string, as: Category | undefined, attempt: Attempt): string => {
    const k = token.toLowerCase()
    if (GLUE.has(k) && !attempt.force && as !== 'first' && as !== 'last') return token
    const out = likeCase(token, invented1(k, as, attempt.salt))
    // Only one word of a name is forced, or takes its second choice.
    attempt.force = false
    attempt.salt = 0
    return out
  }

  /** Characters of the same kind: digits, hex letters (in a hex-looking token), letters; case kept. */
  const chars = (chunk: string, salt = 0): string => {
    const hexish = /^[0-9a-f]+$/i.test(chunk)
    const bytes = stream('chars', salt ? `${chunk}\0${salt}` : chunk, chunk.length)
    const leadingNonZero = /^[1-9]/.test(chunk)
    return [...chunk]
      .map((c, i) => {
        const b = bytes[i]
        // Separators stay: a token keeps its shape.
        if (!/[\p{L}\p{N}]/u.test(c)) return c
        if (/\d/.test(c)) return i === 0 && leadingNonZero ? DEC[1 + (b % 9)] : DEC[b % 10]
        const pool = hexish ? 'abcdef' : LOWER
        const out = pool[b % pool.length]
        return /\p{Lu}/u.test(c) ? out.toUpperCase() : out
      })
      .join('')
  }

  const chunk = (c: string, as: Category | undefined, attempt: Attempt): string => {
    const k = c.toLowerCase()
    if (/^\d+$/.test(c)) {
      // A short number, a year or a day says nothing about whose it is.
      const stays = c.length <= 2 || /^(19|20)\d\d$/.test(c) || DAY.test(c)
      return stays ? c : attempt.salt ? chars(c, attempt.salt) : digits(c, false)
    }
    if (classOf.has(k) || GLUE.has(k)) return word(c, as, attempt)
    if (ALPHA.test(c)) return camelParts(c).map((w) => word(w, as, attempt)).join('')
    // "v2", "l4", "12h": a version, a size.
    if (/^[a-z]{1,2}\d{1,4}$/i.test(c) || /^\d{1,2}[a-z]$/i.test(c)) return c
    let m = /^([\p{L}\p{M}]{3,})(\d+)$/u.exec(c)
    if (m) return word(m[1], as, attempt) + (m[2].length <= 2 ? m[2] : digits(m[2], false))
    m = /^(\d{1,3})([\p{L}\p{M}]{3,})$/u.exec(c)
    if (m && !/^[0-9a-f]+$/.test(c)) return m[1] + word(m[2], as, attempt)
    if (/^[0-9a-f]{3,}$/.test(c)) return cipher(key, c, HEX, false)
    return chars(c, attempt.salt)
  }

  const TOKEN_IN_NAME = /[\p{L}\p{M}\p{N}]+/gu
  /** The name with each of its parts replaced; where every part would stay, its last word changes. */
  const rebuild = (s: string, as: Category | undefined, numbersStay: boolean, salt: number) => {
    const part = (c: string, a: Attempt) => (numbersStay && /^\d+$/.test(c) ? c : chunk(c, as, a))
    const attempt: Attempt = { force: false, salt }
    const out = s.replace(TOKEN_IN_NAME, (c) => part(c, attempt))
    if (out !== s) return out
    const last = [...s.matchAll(TOKEN_IN_NAME)].filter((m) => /\p{L}/u.test(m[0])).pop()
    // A name of digits only.
    if (!last) return s.replace(/\d+/g, (c) => chars(c, salt + 1))
    const end = last.index + last[0].length
    const forced = ALPHA.test(last[0])
      ? word(last[0], as, { force: true, salt })
      : chars(last[0], salt + 1)
    return s.slice(0, last.index) + forced + s.slice(end)
  }

  /** The name that a user gave to a thing. Its separators and its form stay; the name never does. `numbersStay`: a port's name. */
  const name = (s: string, as?: Category, numbersStay = false): string => {
    if (!s || !/[\p{L}\p{N}]/u.test(s)) return s
    if (isIdShaped(s)) return id(s)
    if (EMAIL.test(s)) return email(s)
    const kind = numbersStay ? 'port' : 'name'
    if (later(kind, s, () => name(s, as, numbersStay))) return s
    const out = unique(kind, s, (salt) => rebuild(s, as, numbersStay, salt))
    remember(s, out)
    return out
  }

  const personName = (s: string): string => {
    if (later('person', s, () => personName(s))) return s
    const count = tokensOf(s).filter((w) => ALPHA.test(w)).length
    const out = unique('person', s, (salt) => {
      const attempt: Attempt = { force: false, salt }
      let i = 0
      return s.replace(TOKEN_IN_NAME, (c) => {
        if (!ALPHA.test(c)) return chunk(c, undefined, attempt)
        const at = i++
        return word(c, at === count - 1 && at > 0 ? 'last' : 'first', attempt)
      })
    })
    remember(s, out)
    return out
  }

  /** An account's handle; a public bot and a user of the operating system keep theirs. */
  const login = (s: string): string =>
    /^\d+$/.test(s) || PUBLIC_BOTS.has(s) || SYSTEM_USERS.has(s) ? s : name(s, 'handle')

  /** A secret's name: one that names only a public service (`GITHUB_TOKEN`) says nothing about the user. */
  const envName = (s: string): string => {
    if (!/^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$/.test(s)) return name(s)
    const stays = (p: string) => ENV_PUBLIC.has(p) || /^V?\d+$/.test(p)
    const parts = s.split('_')
    if (parts.every(stays)) return s
    if (later('env', s, () => envName(s))) return s
    const out = unique('env', s, (salt) => {
      const attempt: Attempt = { force: true, salt }
      return parts.map((p) => (stays(p) ? p : chunk(p, undefined, attempt).toUpperCase())).join('_')
    })
    remember(s, out)
    return out
  }

  /** `OWNER/REPO`: the owner is a company or a person, the same as elsewhere. */
  const repo = (s: string): string => {
    const [owner, ...rest] = s.split('/')
    if (rest.length === 0) return name(s)
    const out = [login(owner), ...rest.map((x) => name(x))].join('/')
    if (!collecting) remember(s, out)
    return out
  }

  /** A runner's name is the API's (`instabox-7f2c1a`): only its number changes. */
  const runner = (s: string) =>
    /^instabox-/.test(s) ? s.replace(/[0-9a-f]{4,}$/, (c) => cipher(key, c, HEX, false)) : name(s)

  /** A label of a CI job: the sizes and the systems are public; a snapshot in it is the user's. */
  const runsOn = (s: string): string => {
    const m = /^(instabox-[a-z0-9]+(?:-large)?-snapshot-)(.+)$/.exec(s)
    if (m) return m[1] + name(m[2])
    if (/^instabox-|^(self-hosted|(ubuntu|macos|windows)-[\w.]+|linux|x64|arm64)$/i.test(s)) return s
    return name(s)
  }

  /** A step of a CI job: GitHub's own ("Set up job", "Run actions/checkout@v4") stays; the user's does not. */
  const ciStep = (s: string): string => {
    if (/^(Set up job|Complete job|Initialize containers|Stop containers)$|^(Post )?(Run )?actions\/[\w-]+@[\w.]+$/.test(s))
      return s
    const m = /^((?:Post )?Run )(.+)$/s.exec(s)
    return m ? m[1] + name(m[2]) : name(s)
  }

  const domain = (d: string): string => {
    const lower = d.toLowerCase()
    if (MAIL_PROVIDERS.has(lower)) return d
    const { names, suffix } = splitDomain(lower)
    if (names.length === 0) return d
    if (later('domain', d, () => domain(d))) return d
    const out = unique('domain', lower, (salt) => {
      const attempt: Attempt = { force: true, salt }
      const own = names[names.length - 1].replace(TOKEN_IN_NAME, (c) => chunk(c, 'org', attempt))
      attempt.force = false
      const before = names
        .slice(0, -1)
        .map((label) =>
          HOST_LABELS.has(label) || label === '*'
            ? label
            : label.replace(TOKEN_IN_NAME, (c) => chunk(c, undefined, attempt)),
        )
      return [...before, own, ...suffix].join('.')
    })
    remember(d, out)
    return out
  }

  // A mailbox of a role, not of a person.
  const ROLE_MAIL = /^(admin|info|hello|support|team|billing|dev|ops|contact|sales|hr|jobs|noreply|no|reply|notifications|security|privacy)$/i
  const email = (e: string): string => {
    if (later('email', e, () => email(e))) return e
    const at = e.lastIndexOf('@')
    const host = e.slice(at + 1)
    const provider = MAIL_PROVIDERS.has(host.toLowerCase())
    // `git@github.com`: a service, and not a person.
    if (PUBLIC_DOMAINS.has(host.toLowerCase()) && (SYSTEM_USERS.has(e.slice(0, at)) || ROLE_MAIL.test(e.slice(0, at))))
      return e
    const parts = e.slice(0, at).split(/([._+-]+)/)
    const count = parts.filter((p) => ALPHA.test(p)).length
    const out = unique('email', e, (salt) => {
      const attempt: Attempt = { force: true, salt }
      let i = 0
      const local = parts
        .map((p) => {
          if (/^[._+-]*$/.test(p) || (!provider && ROLE_MAIL.test(p))) return p
          if (!ALPHA.test(p)) return chunk(p, 'handle', attempt)
          const n = i++
          return word(p, count >= 2 ? (n === count - 1 ? 'last' : 'first') : 'handle', attempt)
        })
        .join('')
      return `${local}@${domain(host)}`
    })
    remember(e, out)
    return out
  }

  /** The registrable part of a host, and what stands before it. */
  const hostParts = (host: string) => {
    const { names, suffix } = splitDomain(host.toLowerCase())
    const own = names.length ? 1 : 0
    const registrable = [...names.slice(names.length - own), ...suffix].join('.')
    return { registrable, before: names.slice(0, names.length - own) }
  }

  const host = (h: string): string => {
    const m = /^(\[[^\]]*\]|[^:]+)(:\d+)?$/.exec(h)
    if (!m) return h
    const [, hostname, port = ''] = m
    if (/^[\d.]+$/.test(hostname) || hostname.startsWith('[') || hostname === 'localhost')
      return h
    const { registrable, before } = hostParts(hostname)
    const own = registrable.startsWith('instabox')
    if (!own && !PUBLIC_DOMAINS.has(registrable)) return domain(hostname) + port
    const labels = before.map((l) =>
      // A port's host has the machine in it; a hosting service's has a name that its user chose.
      own ? text(l) : HOST_LABELS.has(l) ? l : TENANT_DOMAINS.has(registrable) ? name(l) : lenient(l),
    )
    return [...labels, registrable].join('.') + port
  }

  // --- URLs
  // The product's own URLs (a port, the docs) keep their path: the API wrote it. Code and issue
  // hosts keep their host, and every part of the path is masked. Any other URL was written by
  // the user or a third party (a webhook endpoint, a redirect, a download link), and its path
  // can hold a token: it is replaced whole by an invented URL of an invented company.
  const STRUCTURED_HOSTS = new Set(['github.com', 'gitlab.com', 'bitbucket.org', 'linear.app'])
  const TOKEN = /^[A-Za-z0-9_-]{16,}$/

  /** One part of a path: IDs by their cipher, numbers and tokens by their characters, words by the name rules. */
  const urlPart = (segment: string, i: number, all: Array<string>): string => {
    if (!segment) return segment
    let decoded: string
    try {
      decoded = decodeURIComponent(segment)
    } catch {
      return chars(segment)
    }
    if (isIdShaped(decoded)) return encodeURIComponent(id(decoded))
    if (/^\d+$/.test(decoded)) return digits(decoded, false)
    // "/OWNER/REPO/…", and a branch after "tree" or "blob".
    if (i === 1) return encodeURIComponent(login(decoded))
    if (i === 2 || /^(tree|blob|commits)$/.test(all[i - 1])) return encodeURIComponent(name(decoded))
    if (KEEP.has(decoded.toLowerCase()) || decoded.length <= 2) return segment
    if (TOKEN.test(decoded) && /\d/.test(decoded)) return chars(decoded)
    return encodeURIComponent(name(decoded))
  }

  /**
   * What a URL is for: by its key when the key says it, else by the URL itself, so that the
   * same URL in a field and in a log line gets the same invention.
   */
  const urlKind = (u: string, k: string): string => {
    if (/^redirect/i.test(k)) return 'callback'
    if (/^metadata/i.test(k)) return 'metadata'
    if (/download|archive/i.test(k)) return 'file'
    if (/^(website|homepage|homeUrl|home|audience)$/i.test(k)) return 'site'
    if (/log|html|link|docs/i.test(k)) return 'link'
    if (/well-known/i.test(u)) return 'metadata'
    if (/callback|\/oauth\b|\/auth\b/i.test(u)) return 'callback'
    if (/\.(tar|zip|gz|zst|tgz)\b|\/(exports?|backups?|download)\//i.test(u)) return 'file'
    if (/^https?:\/\/[^/]+\/?$/i.test(u)) return 'site'
    return 'hook'
  }

  const inventUrl = (u: string, hostname: string, kind: string): string => {
    if (later('url', u, () => inventUrl(u, hostname, kind))) return u
    const { registrable } = hostParts(hostname)
    // A third party's host (a chat service, a storage service) gives no company of its own.
    const third = PUBLIC_DOMAINS.has(registrable) || MAIL_PROVIDERS.has(registrable)
    const ending = registrable.split('.').slice(1).join('.')
    const company =
      third || !ending || ['internal', 'local', 'lan'].includes(ending)
        ? `${pick('url-company', hostname, COMPANIES.filter((c) => !realWords.has(c)))}.${pick('url-ending', hostname, ['com', 'io', 'dev', 'app'])}`
        : domain(registrable)
    const hex = (n: number) =>
      [...stream('url-hex', u, n)].map((b) => HEX[b % 16]).join('').slice(0, n)
    const shapes = URL_SHAPES[kind] ?? URL_SHAPES.link
    const start = hash(`url-shape:${kind}`, u)
    return unique('url', u, (salt) => {
      const shape = shapes[(start + salt) % shapes.length]
      const out = shape
        .replace('{co}', company)
        .replace(/\{hex(\d+)\}/g, (_, n: string) => hex(Number(n)))
      // Every shape is in use for this company: a number tells the next one apart.
      return salt < shapes.length ? out : `${out}/${hex(6)}`
    })
  }

  const url = (u: string, k = ''): string => {
    const m = /^([a-z][a-z0-9+.-]*:\/\/)(?:[^@/?#]*@)?([^/?#]*)([^?#]*)(\?[^#]*)?(#.*)?$/i.exec(u)
    if (!m) return text(u)
    const [, scheme, authority, pathPart, query = '', fragment = ''] = m
    const hostname = authority.replace(/:\d+$/, '').toLowerCase()
    const local = /^[\d.]+$/.test(hostname) || hostname.startsWith('[') || hostname === 'localhost'
    const { registrable } = hostParts(hostname)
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
    return inventUrl(u, hostname, urlKind(u, k))
  }

  // --- Texts that people wrote
  // A ticket, a description or an endpoint's answer would read as nonsense word by word: it is
  // replaced whole by an invented text of the same kind and about the same length, the same
  // one for the same text. A JSON answer keeps its structure and its values are masked.
  const HTTP_WORDS = new Set(
    'ok accepted success created no content not found error internal server bad request unauthorized forbidden gateway timeout service unavailable too many requests received true false'.split(' '),
  )
  const near = (kind: string, s: string, list: ReadonlyArray<string>) => {
    const close = list.filter((x) => Math.abs(x.length - s.length) <= Math.max(12, s.length * 0.4))
    return pick(kind, s, close.length ? close : list)
  }
  /** As `near`, and two different texts never get the same one. */
  const nearUnique = (kind: string, s: string, list: ReadonlyArray<string>): string => {
    if (later(kind, s, () => nearUnique(kind, s, list))) return s
    const start = hash(kind, s) % list.length
    const order = [...list.slice(start), ...list.slice(0, start)]
    const far = (x: string) => (Math.abs(x.length - s.length) <= Math.max(12, s.length * 0.4) ? 0 : 1)
    order.sort((a, b) => far(a) - far(b))
    return unique(
      kind,
      s,
      (salt) => {
        const round = Math.floor(salt / order.length)
        const ending = round ? SUBJECT_ENDINGS[(round - 1) % SUBJECT_ENDINGS.length] : ''
        return order[salt % order.length] + ending
      },
      list.length * (SUBJECT_ENDINGS.length + 1),
    )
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
    return lenient(v)
  }
  const response = (s: string): string => {
    const t = s.trim()
    if (/^[{[]/.test(t))
      try {
        return JSON.stringify(jsonValues(JSON.parse(t)))
      } catch {
        // not JSON after all
      }
    if (/^<(!doctype|html)/i.test(t)) return '<html><body>OK</body></html>'
    const parts = t.toLowerCase().split(/[^a-z]+/).filter(Boolean)
    if (t.length <= 40 && parts.every((w) => HTTP_WORDS.has(w))) return s
    return near('response', s, RESPONSES)
  }
  const inventText = (
    s: string,
    kind: 'subject' | 'message' | 'description' | 'response',
    parent: Fields | null,
  ) => {
    if (kind === 'subject') return nearUnique('subject', s, SUBJECTS)
    if (kind === 'message')
      return message(s, !!parent && typeof parent.author_kind === 'string' && parent.author_kind !== 'user')
    if (kind === 'response') return response(s)
    // A webhook endpoint's, a snapshot's, or another thing's description.
    const of =
      parent && ('events' in parent || 'url' in parent)
        ? 'hook'
        : parent && ('sourceMachineId' in parent || 'sourceSandboxId' in parent || 'rootSizeBytes' in parent)
          ? 'image'
          : 'other'
    return nearUnique(`description:${of}`, s, DESCRIPTIONS[of])
  }

  /** An IPv4 address keeps its first number, an IPv6 address its first group; a network keeps its size. A private one stays. */
  const ip = (s: string): string => {
    const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(\/\d{1,2})?$/.exec(s)
    if (v4) {
      if (/^(0|10|127)\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\.|^169\.254\./.test(s)) return s
      const b = stream('ip', s, 3)
      const size = v4[5]
      const last = size && v4[4] === '0' ? 0 : 1 + (b[2] % 254)
      return [v4[1], b[0] % 256, b[1] % 256, last].join('.') + (size ?? '')
    }
    if (s.includes(':')) {
      const [first, ...rest] = s.split(':')
      return [first, ...rest.map((g) => (/^[0-9a-f]+$/i.test(g) ? chars(g) : g))].join(':')
    }
    return text(s)
  }

  // --- Files, commands and other places where a public word is public
  // "python3" is "python" and a version.
  const isSystemWord = (k: string): boolean =>
    KEEP.has(k) || SYSTEM_WORDS.has(k) || (/[a-z]{3,}\d$/.test(k) && isSystemWord(k.slice(0, -1)))
  /** What no user named as a thing of the account: a known name is replaced, a public word stays, any other word changes. */
  const lenient = (s: string): string =>
    collecting
      ? s
      : pieces(s, namesPattern(false), (part) =>
          part.replace(TOKEN_IN_NAME, (c) => {
            const k = c.toLowerCase()
            if (isSystemWord(k) || (/^[a-z]+$/i.test(c) && c.length <= 2)) return c
            return camelParts(c).every((w) => isSystemWord(w.toLowerCase()))
              ? c
              : chunk(c, undefined, { force: false, salt: 0 })
          }),
        )

  // A masked part of a path, back: a list of files is read by its path.
  const partsBack = new Map<string, string>()
  const pathPart = (part: string): string => {
    if (!part || collecting) return part
    const out = lenient(part)
    if (out !== part) partsBack.set(out, part)
    return out
  }
  const path = (p: string): string => p.split('/').map(pathPart).join('/')
  const pathBack = (p: string): string =>
    p.split('/').map((part) => partsBack.get(part) ?? unmaskText(part)).join('/')

  /** A command line: paths and values by the rule of files; the title of a process ("postgres: writer") is the program's. */
  const command = (s: string): string => {
    if (collecting) return s
    if (/^[\w./-]+: /.test(s)) return rawText(s)
    return s
      .split(/(\s+)/)
      .map((part) => {
        if (!part.trim() || /:\/\/|@|^[\d.:]+$/.test(part)) return rawText(part)
        const flag = /^(--?[\w-]+=)(.+)$/.exec(part)
        if (flag) return flag[1] + (/^[\d.:]+$/.test(flag[2]) ? flag[2] : path(flag[2]))
        return part.startsWith('-') ? part : path(part)
      })
      .join('')
  }

  // --- Free text
  const ID_IN_TEXT =
    'https?:\\/\\/[^\\s"\'<>()\\[\\]{}]+|' +
    '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}' +
    `|${EMAIL_TEXT}` +
    '|[a-z]{1,6}_[0-9a-z]{16,40}' +
    '|[a-z2-7]{26}' +
    '|\\d{1,3}(?:\\.\\d{1,3}){3}(?!\\.\\d)'
  const isPersonal = (k: string) => {
    const c = categories.get(k)
    return c !== undefined && c !== 'word' && k.length >= 3 && !PLAIN.has(k)
  }
  /** IDs, addresses and names; `raw`: in what a machine wrote, the words of the names too. */
  const namesPattern = (raw: boolean): RegExp => {
    const had = raw ? patterns.raw : patterns.names
    if (had) return had
    const list = new Set([...loud.keys(), ...shortIds.keys()])
    for (const k of words.keys())
      if (!k.includes('\0') && (isPersonal(k) || (raw && k.length >= 4 && !isPlain(k) && !SYSTEM_WORDS.has(k)))) list.add(k)
    const known = anyOf(list)
    const all = known ? `${ID_IN_TEXT}|${known}` : ID_IN_TEXT
    const pattern = new RegExp(`${EDGE_LEFT}(?:${all})${EDGE_RIGHT}`, 'giu')
    if (raw) patterns.raw = pattern
    else patterns.names = pattern
    return pattern
  }

  const swap = (match: string): string => {
    if (/^https?:\/\//i.test(match)) {
      // A URL at the end of a sentence: its last stop is the sentence's.
      const [, u, stop] = /^(.*?)([.,;:!?]*)$/s.exec(match) as RegExpExecArray
      return url(u) + stop
    }
    if (IPV4.test(match)) return ip(match)
    if (UUID.test(match)) return uuid(match, false)
    if (EMAIL.test(match)) {
      // `TOKEN@ssh.instabox.example`: a sign-in on a host, and not an address of a person.
      const [who, where] = match.split('@')
      return isIdShaped(who) ? `${id(who)}@${host(where)}` : email(match)
    }
    if (isIdShaped(match) && /\d/.test(match)) return id(match)
    if (/^[a-z2-7]{26}$/.test(match) && (/[2-7]/.test(match) || knownIdBodies.has(match)))
      return body(match, B32)
    const k = match.toLowerCase()
    const whole = shortIds.get(match) ?? loud.get(k)
    // A name of more than one word has a case of its own ("Ada Lovelace").
    if (whole !== undefined && /[^\p{L}]/u.test(k)) return match === k ? whole.toLowerCase() : whole
    const fake = whole ?? words.get(k)
    return fake === undefined ? match : likeCase(match, fake)
  }

  /** `s` with each match of the pattern swapped and `rest` applied to what is between them. */
  const pieces = (s: string, pattern: RegExp, rest: (part: string) => string): string => {
    let out = ''
    let at = 0
    for (const m of s.matchAll(pattern)) {
      out += rest(s.slice(at, m.index)) + swap(m[0])
      at = m.index + m[0].length
    }
    return out + rest(s.slice(at))
  }

  /** A name that is also a common word, where the text says that it is a name. */
  const quietPatterns = (): Array<[RegExp, number]> => {
    if (patterns.quiet) return patterns.quiet
    const known = anyOf(quiet.keys())
    patterns.quiet = known
      ? [
          [new RegExp(`(["'\`“‘])(${known})(?=["'\`”’])`, 'giu'), 2],
          [new RegExp(`(\\b(?:machine|sandbox|box|snapshot|branch|repository|repo|workflow|volume|webhook|secret|identity|label|hostname|host name)[ =:]+)(${known})(?![\\p{L}\\p{N}-])`, 'giu'), 2],
          // A shell's prompt, a login line and a line of the system log.
          [new RegExp(`(\\w@)(${known})(?=[:~\\s\\]$#]|$)`, 'gu'), 2],
          [new RegExp(`(^|\\s)(${known})(?= login: )`, 'gmu'), 2],
          [new RegExp(`(\\d\\d:\\d\\d:\\d\\d(?:\\.\\d+)? )(${known})(?= [\\w./-]+(?:\\[\\d+\\])?:)`, 'gu'), 2],
        ]
      : []
    return patterns.quiet
  }
  const swapText = (s: string, raw: boolean): string => {
    if (!s || collecting) return s
    let out = s
    for (const [pattern] of quietPatterns())
      out = out.replace(pattern, (all, before: string, real: string) => {
        const fake = quiet.get(real.toLowerCase())
        return fake === undefined ? all : before + likeCase(real, fake)
      })
    // "unlinked when alex left the workspace": a person that no list has.
    out = out.replace(/\b(when |by )([\w.-]+)(?= (?:left|joined|was removed)\b)/g, (_, before: string, who: string) =>
      before + login(who),
    )
    return out.replace(namesPattern(raw), swap)
  }
  /** What the API wrote. */
  const text = (s: string): string => swapText(s, false)
  /** What a machine wrote. */
  const rawText = (s: string): string => swapText(s, true)

  // --- Back
  const nameBack = (s: string) => reverseExact.get(s) ?? reverse.get(s.toLowerCase())
  const IDS_BACK =
    '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[a-z]{1,6}_[0-9a-z]{16,40}|[a-z2-7]{26}'
  const onlyIds = (s: string, back: boolean): string =>
    s.replace(new RegExp(`${EDGE_LEFT}(?:${IDS_BACK})${EDGE_RIGHT}`, 'gu'), (match) => {
      if (isIdShaped(match) && /\d/.test(match)) return back ? idBack(match) : id(match)
      if (/^[a-z2-7]{26}$/.test(match) && /[2-7]/.test(match))
        return back ? bodyBack(match, B32) : body(match, B32)
      return match
    })
  const unmaskIds = (s: string): string => shortIdsBack.get(s) ?? onlyIds(s, true)

  const unmaskText = (s: string): string => {
    if (!s) return s
    const whole = shortIdsBack.get(s) ?? nameBack(s)
    if (whole !== undefined) return whole
    if (!patterns.back) {
      const known = anyOf([...reverse.keys()].filter((k) => !isPlain(k)))
      const all = known ? `${IDS_BACK}|${known}` : IDS_BACK
      patterns.back = new RegExp(`${EDGE_LEFT}(?:${all})${EDGE_RIGHT}`, 'giu')
    }
    return s.replace(patterns.back, (match) => {
      const real = reverse.get(match.toLowerCase())
      return real === undefined ? onlyIds(match, true) : likeCase(match, real)
    })
  }

  const unmaskToken = (s: string): string => {
    if (isIdShaped(s)) return idBack(s)
    if (LONG_NUMBER.test(s)) return digits(s, true)
    return shortIdsBack.get(s) ?? nameBack(s) ?? s
  }
  const token = (s: string): string => {
    if (isIdShaped(s)) return id(s)
    if (LONG_NUMBER.test(s)) return digits(s, false)
    if (EMAIL.test(s)) return email(s)
    const k = s.toLowerCase()
    return shortIds.get(s) ?? loud.get(k) ?? quiet.get(k) ?? s
  }

  const search = (s: string): string => {
    const whole = token(s)
    if (whole !== s) return whole
    return s.replace(namesPattern(false), swap).replace(TOKEN_IN_NAME, (c) => {
      const fake = words.get(c.toLowerCase())
      return fake === undefined || GLUE.has(c.toLowerCase()) ? c : likeCase(c, fake)
    })
  }
  const unmaskSearch = (s: string): string => {
    const whole = unmaskToken(s)
    if (whole !== s) return whole
    return unmaskText(s).replace(TOKEN_IN_NAME, (c) => {
      const real = wordsBack.get(c.toLowerCase())
      return real === undefined || realWords.has(c.toLowerCase()) ? c : likeCase(c, real)
    })
  }

  // --- Answers
  const value = (v: unknown, k: string, parent: Fields | null): unknown => {
    if (typeof v === 'number') {
      const job = k === 'id' && !!parent && ('repo' in parent || 'account' in parent)
      const isId = NUMBER_ID_KEYS.test(k) || (k === 'id' && (job ? ID_NUMBER : LONG_NUMBER).test(String(v)))
      return isId ? number(v) : v
    }
    if (typeof v !== 'string') return node(v, k)
    if (!v) return v
    if (k === 'avatarUrl' || k === 'logo' || k === 'logoUrl') return ''
    // An error's code is a word of the API; an invite code is not.
    if (k === 'code')
      return /^[a-z][a-z0-9_.:-]*$/.test(v) && !(parent && 'redeemers' in parent) ? v : chars(v)
    if (KEEP_KEYS.has(k) || DATE.test(v)) return v
    if (isIdShaped(v)) return id(v)
    if (ID_KEYS.test(k) && SHORT_ID.test(v)) return shortId(v)
    if (EMAIL.test(v)) return email(v)
    if (k === 'prefix' || k === 'last4') return chars(v)
    if (k === 'name' && parent) {
      if (isPerson(parent) && !('tier' in parent)) return personName(v)
      if ('tier' in parent) return name(v, 'org')
      if ('port' in parent) return name(v, undefined, true)
      if ('delivery' in parent || parent.kind === 'env') return envName(v)
      if ('modTime' in parent || (parent.kind === 'file' && 'path' in parent)) return pathPart(v)
      // Listed next to the public templates.
      if (parent.visibility === 'official') return v
    }
    // The name of a secret, next to the variable that holds it.
    if (k === 'secret' && parent && ('env' in parent || 'file' in parent)) return envName(v)
    if (SECRET_KEYS.test(k) || (NUMBER_ID_KEYS.test(k) && /^\d+$/.test(v))) return chars(v)
    if (IP_KEYS.test(k) || IPV4.test(v)) return ip(v)
    if (PERSON_NAME_KEYS.test(k)) return personName(v)
    // An app's publisher is a company.
    if (k === 'publisher') return name(v, 'org')
    if (PERSON_KEYS.test(k)) return login(v)
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) return url(v, k)
    if (URL_KEYS.test(k)) return text(v)
    if (RAW_KEYS.test(k)) return rawText(v)
    if (COMMAND_KEYS.test(k)) return command(v)
    if (TEXT_KEYS[k] && !(k === 'title' && parent && !('body' in parent || 'messages' in parent)))
      return inventText(v, TEXT_KEYS[k], parent)
    if (HOST_KEYS.test(k)) return host(v)
    if (PATH_KEYS.test(k)) return path(v)
    if (ATTACHMENT_KEYS.test(k)) return v.replace(/^.+?(?=(\.[a-z0-9]{1,5})*$)/i, (stem) => name(stem))
    // The name of a program, as the kernel gives it.
    if (k === 'process') return lenient(v)
    if (HEX_KEYS.test(k)) return chars(v)
    if (k === 'repo' || k === 'repository') return repo(v)
    if (k === 'account') return name(v, 'org')
    if (k === 'ranOn') return runner(v)
    if (k === 'labels') return runsOn(v)
    if (k === 'failedStep') return ciStep(v)
    // A selection of secrets can be the word "all".
    if (ENV_KEYS.test(k)) return v === 'all' ? v : envName(v)
    if (NAME_KEYS.test(k)) return name(v)
    return text(v)
  }

  /** What an agent did in a desktop: a key and a program stay; what it typed does not. */
  const typed = (v: unknown, k: string): unknown => {
    if (typeof v !== 'string' || k === 'key' || k === 'keys' || k === 'button') return v
    if (k === 'app') return lenient(v)
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) return url(v, k)
    return near('typed', v, TYPED)
  }

  const labelValue = (v: string) => (NO_NAME.test(v) || DATE.test(v) ? v : name(v))

  const node = (v: unknown, k: string): unknown => {
    if (Array.isArray(v)) return v.map((x) => value(x, k, null))
    if (!v || typeof v !== 'object') return v
    // Templates are public: their names, versions and digests stay.
    if (TEMPLATE_KEYS.has(k)) return v
    const o = v as Fields
    const out: Fields = {}
    for (const [field, x] of Object.entries(o)) {
      if (LABEL_KEYS.has(k) && typeof x === 'string') out[text(field)] = labelValue(x)
      else if (k === 'args') out[field] = typed(x, field)
      else if (TEMPLATE_KEYS.has(field)) out[field] = x
      else out[field] = value(x, field, o)
    }
    return out
  }

  return {
    json: (v) => {
      registerPeople(v)
      const found = new Map<string, () => void>()
      collecting = found
      try {
        node(v, '')
      } finally {
        collecting = null
      }
      for (const at of [...found.keys()].sort()) found.get(at)?.()
      return node(v, '')
    },
    text,
    unmaskToken,
    unmaskText,
    token,
    ids: (s) => shortIds.get(s) ?? onlyIds(s, false),
    unmaskIds,
    search,
    unmaskSearch,
    unmaskPath: pathBack,
    number: (s) => digits(s, false),
    unmaskNumber: (s) => digits(s, true),
  }
}

// ---------------------------------------------------------------------------
// A request with invented IDs, turned back; a page address, switched.

// Before these the next part of a path is a number: a CI job's, an installation's, a member's.
const NUMBERED = new Set(['jobs', 'installations', 'members', 'ci'])
// The parts of an address that hold a name, a search or a path; every other one can only hold IDs.
const NAME_PARAMS = new Set(['repo', 'branch', 'workflow', 'name', 'machine', 'snapshot', 'label', 'org'])

/** A path with each part changed; `before` is the part to its left. */
const mapPath = (path: string, change: (part: string, before: string) => string) =>
  path
    .split('/')
    .map((part, i, all) => {
      if (!part) return part
      try {
        const decoded = decodeURIComponent(part)
        const out = change(decoded, all[i - 1] ?? '')
        return out === decoded ? part : encodeURIComponent(out)
      } catch {
        return part
      }
    })
    .join('/')

/** The API URL of a request made while the mask is on: its IDs and known names turned back. */
export function unmaskUrl(url: URL, masker: Masker): URL {
  const out = new URL(url)
  out.pathname = mapPath(url.pathname, (part, before) =>
    NUMBERED.has(before) && ID_NUMBER.test(part) ? masker.unmaskNumber(part) : masker.unmaskToken(part),
  )
  const query = new URLSearchParams()
  for (const [k, v] of url.searchParams)
    query.append(
      k,
      k === 'path'
        ? masker.unmaskPath(v)
        : k === 'q'
          ? masker.unmaskSearch(v)
          : NAME_PARAMS.has(k)
            ? masker.unmaskToken(v)
            : masker.unmaskIds(v),
    )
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
  const old = from.on ? maskerFor(from.seed) : null
  const now = to.on ? maskerFor(to.seed) : null
  const thing = (s: string) => {
    const real = old ? old.unmaskToken(s) : s
    return now ? now.token(real) : real
  }
  const url = new URL(href, 'http://page.invalid')
  // The first part is a page of the app; a thing's ID or name comes after it.
  url.pathname = mapPath(url.pathname, (part, before) => {
    if (!before || RESERVED.has(part)) return part
    if (!NUMBERED.has(before) || !ID_NUMBER.test(part)) return thing(part)
    const real = old ? old.unmaskNumber(part) : part
    return now ? now.number(real) : real
  })
  const query = new URLSearchParams()
  for (const [k, v] of url.searchParams) {
    if (k === 'q') {
      const real = old ? old.unmaskSearch(v) : v
      query.append(k, now ? now.search(real) : real)
    } else if (k === 'group') {
      // "label:<key>": the key is the user's too.
      const real = old ? old.unmaskText(v) : v
      query.append(k, now ? now.text(real) : real)
    } else if (NAME_PARAMS.has(k)) query.append(k, thing(v))
    else {
      const real = old ? old.unmaskIds(v) : v
      query.append(k, now ? now.ids(real) : real)
    }
  }
  url.search = query.toString()
  return {
    href: url.pathname + url.search + url.hash,
    workspace: workspace ? thing(workspace) : '',
  }
}
