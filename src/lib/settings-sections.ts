// The sections of each page of settings: the list at the left of the page, and
// what the search (⌘K) finds. `words`: what a user may type for a section and
// that its label does not say. Those of a machine: `components/machine/sections.ts`.
import type { Section } from '#/components/sections'

/** A section with the words that find it. */
export interface FoundSection extends Section {
  words: string
}

export const SETTINGS = [
  { id: 'general', label: 'General', words: 'workspace name rename id plan role delete' },
  { id: 'invite', label: 'Invite code', words: 'join members people' },
  { id: 'apps', label: 'Apps', words: 'oauth client secret access scopes' },
  { id: 'identities', label: 'Service identities', words: 'oidc jwt token hosts' },
  { id: 'export', label: 'Data export', words: 'download backup archive disk' },
] as const satisfies ReadonlyArray<FoundSection>

export const BILLING = [
  { id: 'overview', label: 'Overview', words: 'this month cost price plan upgrade change cancel subscription included' },
  { id: 'limits', label: 'Limits', words: 'spend cap spending maximum extra machine starts daily' },
  { id: 'payment', label: 'Payment', words: 'invoices receipts card credits balance stripe' },
  { id: 'alerts', label: 'Alerts', words: 'email usage notifications warning' },
] as const satisfies ReadonlyArray<FoundSection>

export const PROFILE = [
  { id: 'account', label: 'Account', words: 'name login email user id sign out logout' },
  { id: 'signins', label: 'Sign-ins', words: 'sessions devices browser cli sign out' },
  { id: 'discord', label: 'Discord', words: 'link chat support' },
] as const satisfies ReadonlyArray<FoundSection>

export const PREFERENCES = [
  { id: 'appearance', label: 'Appearance', words: 'theme dark light density compact page width sidebar times layout' },
  { id: 'machines', label: 'Machines', words: 'refresh open default view' },
  { id: 'terminal', label: 'Terminal', words: 'font size theme colors colours cursor blink scrollback position connect' },
  { id: 'desktop', label: 'Desktop', words: 'control view only keyboard pointer' },
  { id: 'reset', label: 'Reset', words: 'default layouts preferences' },
] as const satisfies ReadonlyArray<FoundSection>
