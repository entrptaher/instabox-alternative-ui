// The sections of a machine's Settings tab: the address names one of them
// (`?tab=settings&section=size`), and the search (⌘K) finds them by `words` too.
import type { Me } from '#/instabox/client'
import type { FoundSection } from '#/lib/settings-sections'

export const MACHINE_SECTIONS = [
  { id: 'general', label: 'General', words: 'name rename labels delete' },
  { id: 'auto-pause', label: 'When it pauses', words: 'auto-pause idle max runtime always on' },
  { id: 'size', label: 'Size and disk', words: 'cpu vcpu memory ram storage resize' },
  { id: 'internet', label: 'Internet access', words: 'network firewall hosts ip' },
  { id: 'access', label: 'Access', words: 'ssh mosh tokens command key' },
  { id: 'services', label: 'Connected services', words: 'secrets vault identities app' },
] as const satisfies ReadonlyArray<FoundSection>

/** Those of this account: Internet access only where it may set it. */
export const machineSections = (me: Me) =>
  MACHINE_SECTIONS.filter((s) => s.id !== 'internet' || me.networkPolicy)

export type MachineSection = (typeof MACHINE_SECTIONS)[number]['id']

export const isMachineSection = (v: unknown): v is MachineSection =>
  MACHINE_SECTIONS.some((s) => s.id === v)
