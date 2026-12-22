// The Settings tab of a machine: what one changes, in sections. The address
// names the section, and its hash a control that gets the focus (a problem's
// "Set max runtime" opens `?tab=settings&section=auto-pause#max-run`).
import { useRouterState } from '@tanstack/react-router'
import { Plus, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Hint, SettingsCard, Spinner } from '#/components/kit'
import { AccessSection } from '#/components/machine/access'
import { DeleteMachineAlert, LifecycleButton } from '#/components/machine/actions'
import { FORK_OF, ForkOf } from '#/components/machine/details'
import { ServicesSection } from '#/components/machine/integrations'
import { Setting } from '#/components/machine/parts'
import { MACHINE_SECTIONS } from '#/components/machine/sections'
import { Sections, sectionOf } from '#/components/sections'
import { Button } from '#/components/ui/button'
import { Input } from '#/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { Tooltip, TooltipContent, TooltipTrigger } from '#/components/ui/tooltip'
import { errorMessage } from '#/instabox/client'
import { useUpdateMachine } from '#/instabox/machine-queries'
import { useDashboard } from '#/lib/dashboard'
import { autoPauseLabel, duration, specLabel } from '#/lib/format'
import { isBusy } from '#/lib/health'
import type { FormEvent } from 'react'
import type { Machine, MachineSpec, Schemas } from '#/instabox/client'

/** The sections, one open; Internet access only where the workspace has it. */
export function MachineSettings({ machine, section }: { machine: Machine; section?: string }) {
  const { me } = useDashboard()
  const items = MACHINE_SECTIONS.filter((s) => s.id !== 'internet' || me.networkPolicy)
  const open = sectionOf(items, section)

  // A link to one control: it gets the focus once its section is on the page.
  const hash = useRouterState({ select: (s) => s.location.hash })
  useEffect(() => {
    if (!hash) return
    const frame = requestAnimationFrame(() => document.getElementById(hash)?.focus())
    return () => cancelAnimationFrame(frame)
  }, [hash, open])

  return (
    <Sections items={items} value={open} label={`Settings of ${machine.name}`}>
      {/* The cards ask this column for room, not the window: the dock and the list change it. */}
      <div className="@container/block grid min-w-0 gap-6">
        {open === 'general' && <GeneralSection machine={machine} />}
        {open === 'auto-pause' && <AutoPauseSection machine={machine} />}
        {open === 'size' && <SizeSection machine={machine} />}
        {open === 'internet' && <InternetSection machine={machine} />}
        {open === 'access' && <AccessSection machine={machine} />}
        {open === 'services' && <ServicesSection machine={machine} />}
      </div>
    </Sections>
  )
}

function useSave(machine: Machine, what: string) {
  const update = useUpdateMachine()
  const save = (body: Schemas['UpdateMachineRequest'], onSuccess?: () => void) =>
    update.mutate(
      { id: machine.id, body },
      {
        onSuccess: () => onSuccess?.(),
        onError: (error) =>
          toast.error(`Could not change ${what} of ${machine.name}`, {
            description: errorMessage(error),
          }),
      },
    )
  return { save, pending: update.isPending }
}

// ---------------------------------------------------------------------------
// General: name, labels, delete

function GeneralSection({ machine }: { machine: Machine }) {
  const [deleting, setDeleting] = useState(false)
  const labels = JSON.stringify(machine.metadata)
  return (
    <>
      <SettingsCard title="Machine">
        {/* A new name from anywhere starts the field again. */}
        <NameSetting key={machine.name} machine={machine} />
      </SettingsCard>
      <SettingsCard title="Labels">
        <LabelsForm key={labels} machine={machine} />
      </SettingsCard>
      <SettingsCard title="Delete machine" destructive>
        <Setting label={`Delete ${machine.name}`} hint="Its disks are deleted. Its snapshots stay.">
          {/* Red text here; the filled red button is in the confirmation only. */}
          <Button
            variant="outline"
            className="text-destructive-text hover:text-destructive-text"
            onClick={() => setDeleting(true)}
          >
            Delete machine…
          </Button>
        </Setting>
      </SettingsCard>
      <DeleteMachineAlert machine={machine} open={deleting} onOpenChange={setDeleting} />
    </>
  )
}

function NameSetting({ machine }: { machine: Machine }) {
  const { save, pending } = useSave(machine, 'the name')
  const [name, setName] = useState(machine.name)
  return (
    <Setting label="Name" htmlFor="machine-name" hint="Lowercase letters, digits and hyphens.">
      <form
        className="flex min-w-0 flex-1 items-center gap-2 @lg/block:flex-none"
        onSubmit={(e) => {
          e.preventDefault()
          save({ name })
        }}
      >
        <Input
          id="machine-name"
          value={name}
          onChange={(e) => setName(e.target.value.toLowerCase())}
          onKeyDown={(e) => e.key === 'Escape' && setName(machine.name)}
          pattern="[a-z0-9][a-z0-9\-]{0,62}"
          title="1 to 63 lowercase letters, digits or hyphens, starting with a letter or digit"
          aria-describedby="machine-name-hint"
          required
          autoComplete="off"
          spellCheck={false}
          className="min-w-0 flex-1 @lg/block:w-64 @lg/block:flex-none"
        />
        {name !== machine.name && (
          <Button type="submit" disabled={pending} aria-busy={pending}>
            {pending && <Spinner />}
            Rename
          </Button>
        )}
      </form>
    </Setting>
  )
}

const KEY = /^[A-Za-z0-9_.-]{1,64}$/
const MAX_LABELS = 32

type LabelRow = { key: string; value: string }

const rowsOf = (machine: Machine): Array<LabelRow> =>
  Object.entries(machine.metadata)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => ({ key, value }))

/** The labels, each a key and a value; nothing is sent before "Save". */
function LabelsForm({ machine }: { machine: Machine }) {
  const { save, pending } = useSave(machine, 'the labels')
  const [rows, setRows] = useState(() => rowsOf(machine))
  // The row "Add label" made: its first field takes the focus when it appears.
  const [added, setAdded] = useState(-1)
  const set = (i: number, part: keyof LabelRow, text: string) =>
    setRows((r) => r.map((row, j) => (j === i ? { ...row, [part]: text } : row)))
  const filled = rows.filter((r) => r.key.trim())
  const keys = filled.map((r) => r.key.trim())
  const bad = keys.find((k) => !KEY.test(k)) ?? keys.find((k, i) => keys.indexOf(k) !== i)
  const metadata = Object.fromEntries(filled.map((r) => [r.key.trim(), r.value]))
  const sorted = (o: Record<string, string>) => JSON.stringify(Object.entries(o).sort())
  const changed = sorted(metadata) !== sorted(machine.metadata)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!bad && changed) save({ metadata })
  }

  return (
    <form onSubmit={submit} className="grid gap-3 px-(--pad) py-3">
      <Hint>Labels group and filter machines on the Machines page.</Hint>
      {rows.length > 0 && (
        <div className="grid gap-2">
          {rows.map((row, i) => {
            // Set by a fork: shown as the machine it names, it can only be removed.
            const fork = row.key === FORK_OF && machine.metadata[FORK_OF] === row.value
            return (
              <div key={i} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] items-center gap-2">
                {fork ? (
                  <>
                    <span title={row.key} className="truncate px-3 text-muted-foreground">
                      Fork of
                    </span>
                    <span className="min-w-0 truncate px-3">
                      <ForkOf id={row.value} />
                    </span>
                  </>
                ) : (
                  <>
                    <Input
                      autoFocus={i === added}
                      aria-label={`Label ${i + 1}`}
                      value={row.key}
                      placeholder="team"
                      onChange={(e) => set(i, 'key', e.target.value)}
                      className="font-mono"
                      autoComplete="off"
                      spellCheck={false}
                    />
                    <Input
                      aria-label={`Value ${i + 1}`}
                      value={row.value}
                      placeholder="platform"
                      maxLength={512}
                      onChange={(e) => set(i, 'value', e.target.value)}
                      className="font-mono"
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </>
                )}
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove ${row.key || `label ${i + 1}`}`}
                      className="text-muted-foreground hover:text-foreground"
                      onClick={() => setRows((r) => r.filter((_, j) => j !== i))}
                    >
                      <X aria-hidden />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Remove</TooltipContent>
                </Tooltip>
              </div>
            )
          })}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button
          id="labels"
          type="button"
          variant="outline"
          size="sm"
          disabled={rows.length >= MAX_LABELS}
          onClick={() => {
            setAdded(rows.length)
            setRows((r) => [...r, { key: '', value: '' }])
          }}
        >
          <Plus aria-hidden />
          Add label
        </Button>
        {bad && (
          <Hint>
            {KEY.test(bad)
              ? `The label ${bad} is there twice.`
              : `The label ${bad} can have only letters, digits, '.', '_' and '-'.`}
          </Hint>
        )}
        {(changed || pending) && (
          <div className="ml-auto flex items-center gap-2">
            <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => setRows(rowsOf(machine))}>
              Discard
            </Button>
            <Button type="submit" size="sm" disabled={!!bad || pending} aria-busy={pending}>
              {pending && <Spinner />}
              Save labels
            </Button>
          </div>
        )}
      </div>
    </form>
  )
}

// ---------------------------------------------------------------------------
// Auto-pause and max runtime

const IDLE_FALLBACK = [300, 600, 900, 1200, 1500, 1800]
// A free machine takes only this idle time.
const FREE_IDLE = 1800

const MAX_RUN = [-1, 60, 120, 240, 480, 720, 1440]
const maxRunLabel = (minutes: number) =>
  minutes === -1 ? 'No limit' : minutes === 0 ? 'Pauses at once' : duration(minutes * 60_000)

function AutoPauseSection({ machine }: { machine: Machine }) {
  const { me } = useDashboard()
  const idle = useSave(machine, 'auto-pause')
  const run = useSave(machine, 'the max runtime')
  const current = machine.autoSuspendAfterSeconds
  // A Mac: it runs until somebody stops it.
  const noPause = machine.suspendable === false

  const fixed = me.fixedAutoSuspendSeconds
  const choices = machine.free
    ? [FREE_IDLE]
    : fixed !== undefined
      ? [fixed]
      : [...(me.alwaysOnAllowed ? [0] : []), ...(me.idleChoicesSeconds ?? IDLE_FALLBACK)]
  // The machine's own value shows even when it is no longer offered.
  if (current !== null && !choices.includes(current)) choices.push(current)
  choices.sort((a, b) => a - b)

  const runChoices = [...MAX_RUN]
  if (!runChoices.includes(machine.maxRunMinutes)) runChoices.push(machine.maxRunMinutes)
  runChoices.sort((a, b) => (a === -1 ? 1 : b === -1 ? -1 : a - b))

  return (
    <SettingsCard title="When it pauses">
      <Setting
        label="Auto-pause"
        htmlFor="auto-pause"
        hint={
          noPause
            ? 'This machine cannot pause. Stop it when you are done.'
            : choices.length < 2
              ? `Fixed ${machine.free ? 'on a free machine' : 'by your plan'}. SSH or a visit resumes it.`
              : 'Pauses after this long without work. SSH or a visit resumes it.'
        }
      >
        {noPause ? (
          <span className="text-muted-foreground">Off</span>
        ) : choices.length < 2 ? (
          <span className="text-muted-foreground">{autoPauseLabel(current)}</span>
        ) : (
          <>
            {idle.pending && <Spinner />}
            <Select
              value={current === null ? '' : String(current)}
              onValueChange={(v) => idle.save({ autoSuspendAfterSeconds: Number(v) })}
              disabled={idle.pending}
            >
              <SelectTrigger id="auto-pause" aria-describedby="auto-pause-hint" className="w-48">
                <SelectValue placeholder={autoPauseLabel(null)} />
              </SelectTrigger>
              <SelectContent>
                {choices.map((s) => (
                  <SelectItem key={s} value={String(s)}>
                    {autoPauseLabel(s)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </>
        )}
      </Setting>
      <Setting
        label="Max runtime"
        htmlFor="max-run"
        hint={
          machine.free
            ? 'Fixed on a free machine: 2 hours at first, up to 8 with use.'
            : `${noPause ? 'Ends a run' : 'Pauses'} after this long, also while it works.`
        }
      >
        {machine.free ? (
          <span className="text-muted-foreground">{maxRunLabel(machine.maxRunMinutes)}</span>
        ) : (
          <>
            {run.pending && <Spinner />}
            <Select
              value={String(machine.maxRunMinutes)}
              onValueChange={(v) => run.save({ maxRunMinutes: Number(v) })}
              disabled={run.pending}
            >
              <SelectTrigger id="max-run" aria-describedby="max-run-hint" className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {runChoices.map((m) => (
                  <SelectItem key={m} value={String(m)}>
                    {maxRunLabel(m)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </>
        )}
      </Setting>
    </SettingsCard>
  )
}

// ---------------------------------------------------------------------------
// Internet access

type Policy = Schemas['NetworkPolicy']

const lines = (text: string) =>
  text
    .split(/[\s,]+/)
    .map((x) => x.trim())
    .filter(Boolean)

function InternetSection({ machine }: { machine: Machine }) {
  const policy: Policy = machine.networkPolicy ?? { outbound: 'open' }
  // The form starts from the machine's policy each time the policy changes.
  return <NetworkForm key={JSON.stringify(policy)} machine={machine} policy={policy} />
}

function NetworkForm({ machine, policy }: { machine: Machine; policy: Policy }) {
  const { save, pending } = useSave(machine, 'the internet access')
  const [outbound, setOutbound] = useState(policy.outbound)
  const [domains, setDomains] = useState((policy.allowDomains ?? []).join('\n'))
  const [cidrs, setCidrs] = useState((policy.allowCidrs ?? []).join('\n'))

  const next: Policy =
    outbound === 'open'
      ? { outbound: 'open' }
      : { outbound: 'restricted', allowDomains: lines(domains), allowCidrs: lines(cidrs) }
  const changed =
    JSON.stringify(next) !==
    JSON.stringify(
      policy.outbound === 'open'
        ? { outbound: 'open' }
        : {
            outbound: 'restricted',
            allowDomains: policy.allowDomains ?? [],
            allowCidrs: policy.allowCidrs ?? [],
          },
    )
  const nothing = outbound === 'restricted' && lines(domains).length + lines(cidrs).length === 0

  const submit = (e: FormEvent) => {
    e.preventDefault()
    save({ networkPolicy: next })
  }

  return (
    <SettingsCard title="Internet access">
      <form onSubmit={submit} className="divide-y divide-line-subtle">
        <Setting
          label="Connects to"
          htmlFor="outbound"
          hint="A change applies at once, without a restart."
        >
          <Select value={outbound} onValueChange={(v) => setOutbound(v as Policy['outbound'])}>
            <SelectTrigger id="outbound" aria-describedby="outbound-hint" className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="open">Anywhere</SelectItem>
              <SelectItem value="restricted">Only listed hosts</SelectItem>
            </SelectContent>
          </Select>
        </Setting>
        {outbound === 'restricted' && (
          <div className="grid gap-4 px-(--pad) py-3 @lg/block:grid-cols-2">
            <ListField
              id="allow-domains"
              label="Host names"
              hint="One on each line. *.github.com allows every name under github.com."
              value={domains}
              onChange={setDomains}
              placeholder={'github.com\n*.npmjs.org'}
            />
            <ListField
              id="allow-cidrs"
              label="IP ranges"
              hint="One on each line, IPv4 or IPv6."
              value={cidrs}
              onChange={setCidrs}
              placeholder="140.82.112.0/20"
            />
          </div>
        )}
        {(changed || pending) && (
          <div className="flex flex-wrap items-center justify-end gap-3 px-(--pad) py-2.5">
            {nothing && <Hint>The lists are empty: the machine connects to nothing.</Hint>}
            <Button type="submit" size="sm" disabled={pending} aria-busy={pending}>
              {pending && <Spinner />}
              Save
            </Button>
          </div>
        )}
      </form>
    </SettingsCard>
  )
}

function ListField({
  id,
  label,
  hint,
  value,
  onChange,
  placeholder,
}: {
  id: string
  label: string
  hint: string
  value: string
  onChange: (value: string) => void
  placeholder: string
}) {
  return (
    <div className="grid content-start gap-1.5">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <textarea
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        rows={4}
        spellCheck={false}
        aria-describedby={`${id}-hint`}
        className="min-h-24 w-full resize-y rounded-lg border border-input bg-background px-3 py-2 font-mono text-sm placeholder:text-subtle-foreground"
      />
      <Hint id={`${id}-hint`}>{hint}</Hint>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Size and disk

/** A size as a select's value: "4-8192". */
const specToString = (s: Pick<MachineSpec, 'vcpus' | 'memMiB'>) => `${s.vcpus}-${s.memMiB}`

const sameSize = (a: Pick<MachineSpec, 'vcpus' | 'memMiB'>, b: Pick<MachineSpec, 'vcpus' | 'memMiB'>) =>
  a.vcpus === b.vcpus && a.memMiB === b.memMiB

function SizeSection({ machine }: { machine: Machine }) {
  const { me, orgs } = useDashboard()
  const org = orgs.find((o) => o.id === machine.orgId)
  const sizes = org?.allowedSpecs ?? []
  const free = !!machine.free
  const stopped = machine.state === 'stopped'
  // The API resumes a paused machine, stops it, and starts it at the new size: it then runs, and costs.
  const paused = machine.state === 'suspended'
  const busy = isBusy(machine)
  const size = useSave(machine, 'the size')
  const disk = useSave(machine, 'the disk')
  const [chosen, setChosen] = useState(() => specToString(machine.spec))
  const [gib, setGib] = useState(String(machine.storage.sizeGiB))
  const target = sizes.find((s) => specToString(s) === chosen)
  const sizeChanged = !!target && !sameSize(target, machine.spec)
  const maxDisk = org?.limits?.maxDiskGiB || 1024
  const n = Number(gib)
  const diskChanged = Number.isInteger(n) && n > 0 && n !== machine.storage.sizeGiB
  const shrink = diskChanged && n < machine.storage.sizeGiB
  const options = sizes.some((s) => sameSize(s, machine.spec)) ? sizes : [machine.spec, ...sizes]

  const resize = () => {
    if (!target) return
    const body = { vcpus: target.vcpus, memMiB: target.memMiB }
    size.save(stopped ? body : { ...body, apply: 'restart' }, () =>
      toast(stopped ? `${machine.name} takes the new size at its next start` : `Resizing ${machine.name}`),
    )
  }

  return (
    <SettingsCard title="Size and disk">
      <Setting
        label="Size"
        htmlFor="machine-size"
        hint={
          free
            ? 'Fixed on a free machine.'
            : sizes.length < 2
              ? 'Your plan has one size.'
              : stopped
                ? 'A new size applies at the next start.'
                : me.resizeRestart
                  ? paused
                    ? 'A new size starts the machine: programs end, files stay.'
                    : 'A new size restarts the machine: programs end, files stay.'
                  : 'Stop the machine to change its size.'
        }
      >
        {free || sizes.length < 2 ? (
          <span className="text-muted-foreground tabular-nums">{specLabel(machine.spec)}</span>
        ) : (
          <>
            <Select value={chosen} onValueChange={setChosen} disabled={size.pending || busy}>
              <SelectTrigger id="machine-size" aria-describedby="machine-size-hint" className="w-48 tabular-nums">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {options.map((s) => (
                  <SelectItem key={specToString(s)} value={specToString(s)} className="tabular-nums">
                    {specLabel(s)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {sizeChanged &&
              (stopped || me.resizeRestart ? (
                <Button size="sm" disabled={size.pending || busy} aria-busy={size.pending || busy} onClick={resize}>
                  {(size.pending || busy) && <Spinner />}
                  {stopped ? 'Save size' : paused ? 'Resize and start' : 'Resize and restart'}
                </Button>
              ) : (
                <LifecycleButton machine={machine} action="stop" size="sm" />
              ))}
          </>
        )}
      </Setting>
      <Setting
        label="Disk"
        htmlFor="disk-size"
        hint={
          free
            ? 'Fixed on a free machine.'
            : shrink && !stopped
              ? 'Stop the machine to shrink its disk.'
              : 'Grows without a restart. Shrinks only while the machine is stopped.'
        }
      >
        {free ? (
          <span className="text-muted-foreground tabular-nums">{machine.storage.sizeGiB} GB</span>
        ) : (
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              if (diskChanged) disk.save({ persistentDiskGiB: n })
            }}
          >
            <div className="relative">
              <Input
                id="disk-size"
                type="number"
                inputMode="numeric"
                min={1}
                max={maxDisk}
                step={1}
                value={gib}
                onChange={(e) => setGib(e.target.value)}
                aria-describedby="disk-size-hint"
                className="w-28 pr-10 text-right tabular-nums"
              />
              <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground">
                GB
              </span>
            </div>
            {diskChanged && (
              <Button
                type="submit"
                size="sm"
                disabled={disk.pending || (shrink && !stopped)}
                aria-busy={disk.pending}
              >
                {disk.pending && <Spinner />}
                {shrink ? 'Shrink disk' : 'Grow disk'}
              </Button>
            )}
          </form>
        )}
      </Setting>
    </SettingsCard>
  )
}
