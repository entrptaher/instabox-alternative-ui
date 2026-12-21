// The settings of a machine, each in its tile, each with its one sentence:
// auto-pause and max runtime, outbound network, size and disk, delete.
import { useState } from 'react'
import { toast } from 'sonner'
import { Hint, Spinner } from '#/components/kit'
import { LifecycleButton } from '#/components/machine/actions'
import { Button } from '#/components/ui/button'
import { Input } from '#/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { errorMessage } from '#/instabox/client'
import { useUpdateMachine } from '#/instabox/machine-queries'
import { useDashboard } from '#/lib/dashboard'
import { autoPauseLabel, duration, specLabel } from '#/lib/format'
import { cn } from '#/lib/utils'
import type { FormEvent, ReactNode } from 'react'
import type { Machine, MachineSpec, Schemas } from '#/instabox/client'

const IDLE_FALLBACK = [300, 600, 900, 1200, 1500, 1800]
// A free machine takes only this idle time.
const FREE_IDLE = 1800

/**
 * One setting in a tile: its label and its sentence, and the control. Beside
 * each other in a wide tile, the control under the sentence in a narrow one.
 */
function Setting({
  label,
  hint,
  htmlFor,
  children,
  className,
}: {
  label: string
  hint?: ReactNode
  htmlFor?: string
  children: ReactNode
  className?: string
}) {
  const hintId = htmlFor && hint ? `${htmlFor}-hint` : undefined
  return (
    <div
      className={cn(
        'grid gap-x-6 gap-y-2.5 px-(--pad) py-3 @lg/tile:grid-cols-[minmax(0,1fr)_auto] @lg/tile:items-center',
        className,
      )}
    >
      <div className="min-w-0">
        <label htmlFor={htmlFor} className="block font-medium">
          {label}
        </label>
        {hint && (
          <div className="mt-0.5">
            <Hint id={hintId}>{hint}</Hint>
          </div>
        )}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2 @lg/tile:justify-end">{children}</div>
    </div>
  )
}

const ROWS = 'divide-y divide-line-subtle'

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
// Auto-pause and max runtime

const MAX_RUN = [-1, 60, 120, 240, 480, 720, 1440]
const maxRunLabel = (minutes: number) =>
  minutes === -1 ? 'No limit' : minutes === 0 ? 'Ends at once' : duration(minutes * 60_000)

export function AutoPauseBody({ machine }: { machine: Machine }) {
  const { me } = useDashboard()
  const idle = useSave(machine, 'auto-pause')
  const run = useSave(machine, 'the max runtime')
  const current = machine.autoSuspendAfterSeconds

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
    <div className={ROWS}>
      <Setting
        label="Auto-pause"
        htmlFor="auto-pause"
        hint="It pauses after this long without work, and wakes on SSH, a command or a visit to a port."
      >
        {choices.length < 2 ? (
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
            ? 'Set by the service on a free machine: a run starts at 2 hours and grows with use up to 8.'
            : 'It pauses after it has run this long without a pause, even while busy.'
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
    </div>
  )
}

// ---------------------------------------------------------------------------
// Outbound network

type Policy = Schemas['NetworkPolicy']

const lines = (text: string) =>
  text
    .split(/[\s,]+/)
    .map((x) => x.trim())
    .filter(Boolean)

export function NetworkBody({ machine }: { machine: Machine }) {
  const policy: Policy = machine.networkPolicy ?? { outbound: 'open' }
  // The form starts from the machine's policy each time the policy changes.
  return <NetworkForm key={JSON.stringify(policy)} machine={machine} policy={policy} />
}

function NetworkForm({ machine, policy }: { machine: Machine; policy: Policy }) {
  const { save, pending } = useSave(machine, 'the outbound network')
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
    <form onSubmit={submit} className={ROWS}>
      <Setting
        label="Connects to"
        htmlFor="outbound"
        hint="Where this machine can connect. A change applies on save, without a restart."
      >
        <Select value={outbound} onValueChange={(v) => setOutbound(v as Policy['outbound'])}>
          <SelectTrigger id="outbound" aria-describedby="outbound-hint" className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="open">Anywhere</SelectItem>
            <SelectItem value="restricted">Only those listed</SelectItem>
          </SelectContent>
        </Select>
      </Setting>
      {outbound === 'restricted' && (
        <div className="grid gap-4 px-(--pad) py-3 @lg/tile:grid-cols-2">
          <ListField
            id="allow-domains"
            label="Names"
            hint="One a line; *.github.com is every name under github.com."
            value={domains}
            onChange={setDomains}
            placeholder={'github.com\n*.npmjs.org'}
          />
          <ListField
            id="allow-cidrs"
            label="Address ranges"
            hint="One a line, IPv4 or IPv6: 140.82.112.0/20."
            value={cidrs}
            onChange={setCidrs}
            placeholder="140.82.112.0/20"
          />
        </div>
      )}
      {(changed || pending) && (
        <div className="flex items-center justify-end gap-3 px-(--pad) py-2.5">
          {nothing && <Hint>With nothing allowed, the machine connects to nothing.</Hint>}
          <Button type="submit" size="sm" disabled={pending} aria-busy={pending}>
            {pending && <Spinner />}
            Save the network rules
          </Button>
        </div>
      )}
    </form>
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
        className="min-h-24 w-full resize-y rounded-lg border border-input bg-background px-3 py-2 font-mono text-sm outline-none placeholder:text-subtle-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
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

export function ResourcesBody({ machine }: { machine: Machine }) {
  const { me, orgs } = useDashboard()
  const org = orgs.find((o) => o.id === machine.orgId)
  const sizes = org?.allowedSpecs ?? []
  const free = !!machine.free
  const stopped = machine.state === 'stopped'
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
    <div className={ROWS}>
      <Setting
        label="Size"
        htmlFor="machine-size"
        hint={
          free
            ? "A free machine's size is fixed."
            : stopped
              ? 'A new size applies at the next start.'
              : me.resizeRestart
                ? 'A new size needs a restart: its programs end, its files stay.'
                : 'Stop the machine to change its size.'
        }
      >
        {free || sizes.length < 2 ? (
          <span className="text-muted-foreground tabular-nums">{specLabel(machine.spec)}</span>
        ) : (
          <>
            <Select value={chosen} onValueChange={setChosen} disabled={size.pending}>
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
                <Button size="sm" disabled={size.pending} aria-busy={size.pending} onClick={resize}>
                  {size.pending && <Spinner />}
                  {stopped ? 'Save size' : 'Resize and restart'}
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
            ? "A free machine's disk is fixed."
            : shrink && !stopped
              ? 'A disk shrinks only while the machine is stopped.'
              : 'It grows while the machine runs, with no restart. It shrinks only while stopped.'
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
    </div>
  )
}

// ---------------------------------------------------------------------------
// Delete

export function DeleteBody({ onDelete }: { onDelete: () => void }) {
  return (
    <Setting label="Delete this machine" hint="Its disks are deleted. Its snapshots stay.">
      {/* Red text here; the filled red button is in the confirmation only. */}
      <Button
        variant="outline"
        className="text-destructive-text hover:text-destructive-text"
        onClick={onDelete}
      >
        Delete…
      </Button>
    </Setting>
  )
}
