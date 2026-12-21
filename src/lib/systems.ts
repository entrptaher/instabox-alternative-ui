// The system a machine, a snapshot or a template runs: Linux, macOS, Windows,
// or Linux with GPUs. The API has no such field on a machine: it follows from
// the machine's GPUs, its Mac lease, and its template's `os`.
import { AppWindow, Apple, Microchip, Terminal } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { Machine, Schemas, Template } from '#/instabox/client'

export const SYSTEMS = ['linux', 'macos', 'gpu', 'windows'] as const
export type System = (typeof SYSTEMS)[number]

export const SYSTEM_LABEL: Record<System, string> = {
  linux: 'Linux',
  macos: 'macOS',
  gpu: 'GPU',
  windows: 'Windows',
}

export const SYSTEM_ICON: Record<System, LucideIcon> = {
  linux: Terminal,
  macos: Apple,
  gpu: Microchip,
  windows: AppWindow,
}

/** The system of a template version. */
export function systemOfTemplate(t: Pick<Template, 'os' | 'gpu'>): System {
  if (t.gpu) return 'gpu'
  return t.os ?? 'linux'
}

type TemplatesById = ReadonlyMap<string, Pick<Template, 'os' | 'gpu'>>

/** The templates of a list by ID, for `systemOfMachine` and `systemOfSnapshot`. */
export const templatesById = (list: ReadonlyArray<Template> | undefined): TemplatesById =>
  new Map((list ?? []).map((t) => [t.id, t]))

/** A machine's system: its GPUs, its Mac lease, else its template's. A template not in the list: Linux. */
export function systemOfMachine(m: Machine, templates: TemplatesById): System {
  if (m.spec.gpus || m.spec.gpuType) return 'gpu'
  if (m.lease) return 'macos'
  const t = templates.get(m.template.id)
  if (t) return systemOfTemplate(t)
  // A macOS machine cannot be paused: its hosts keep no memory.
  return m.suspendable === false ? 'macos' : 'linux'
}

/** A snapshot's system: the GPUs of the machine it was saved from, else its template's. */
export function systemOfSnapshot(s: Schemas['Snapshot'], templates: TemplatesById): System {
  if (s.defaultSpec?.gpus || s.defaultSpec?.gpuType) return 'gpu'
  const t = templates.get(s.template.id)
  return t ? systemOfTemplate(t) : 'linux'
}
