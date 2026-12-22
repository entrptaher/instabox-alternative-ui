// The sections of a machine's Settings tab: the address names one of them
// (`?tab=settings&section=size`).
import type { Section } from '#/components/sections'

export const MACHINE_SECTIONS = [
  { id: 'general', label: 'General' },
  { id: 'auto-pause', label: 'When it pauses' },
  { id: 'size', label: 'Size and disk' },
  { id: 'internet', label: 'Internet access' },
  { id: 'access', label: 'Access' },
  { id: 'services', label: 'Connected services' },
] as const satisfies ReadonlyArray<Section>

export type MachineSection = (typeof MACHINE_SECTIONS)[number]['id']

export const isMachineSection = (v: unknown): v is MachineSection =>
  MACHINE_SECTIONS.some((s) => s.id === v)
