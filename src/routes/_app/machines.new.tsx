// New machine: a flow of four steps (`Steps`) beside the price. The system and
// what it starts from; the size; the name; the options. Every step has a good
// value, so the machine can be created from any of them: a closed step is one
// line with its choice, and the price follows each change. After the create,
// the steps of the operation take the flow's place, and the machine opens when
// it is ready.
import { useQuery, useQueries } from '@tanstack/react-query'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { Minus, Plus, X } from 'lucide-react'
import { RadioGroup } from 'radix-ui'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type * as React from 'react'
import { toast } from 'sonner'
import {
  Block,
  Blocks,
  CARD,
  Card,
  Empty,
  ErrorNote,
  Field,
  Fields,
  FilterInput,
  Hint,
  Page,
  PageHeader,
  SettingRow,
  SettingRows,
  Skeleton,
  SkeletonFields,
  SkeletonRows,
  Spinner,
  Time,
} from '#/components/kit'
import { Step, StepMark, Steps, useStep } from '#/components/steps'
import { Button } from '#/components/ui/button'
import { Checkbox } from '#/components/ui/checkbox'
import { Input } from '#/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import { secretsQuery } from '#/instabox/account-queries'
import { ApiError, errorMessage } from '#/instabox/client'
import {
  growDisk,
  hourly,
  loadNewMachine,
  operationQuery,
  ratesOf,
  useCreateMachines,
} from '#/instabox/create-queries'
import { machinesQuery, orgQuery, templatesQuery } from '#/instabox/queries'
import { snapshotsQuery } from '#/instabox/snapshot-usage-queries'
import { useDashboard } from '#/lib/dashboard'
import { autoPauseLabel, capitalize, memLabel, specLabel, usd } from '#/lib/format'
import { switchMask, usePref } from '#/lib/prefs'
import {
  SYSTEMS,
  SYSTEM_ICON,
  SYSTEM_LABEL,
  systemOfSnapshot,
  systemOfTemplate,
  templatesById,
} from '#/lib/systems'
import { cn } from '#/lib/utils'
import type { CreateResult, Rates } from '#/instabox/create-queries'
import type { Machine, MachineSpec, Org, Schemas, Template } from '#/instabox/client'
import type { Snapshot } from '#/instabox/snapshot-usage-queries'
import type { StepState } from '#/components/steps'
import type { System } from '#/lib/systems'

const STEP_IDS = ['system', 'size', 'name', 'options'] as const
type StepId = (typeof STEP_IDS)[number]

interface NewMachineSearch {
  template?: string
  snapshot?: string
  system?: System
  /** The open step: the browser's Back goes one step back. */
  step?: StepId
}

export const Route = createFileRoute('/_app/machines/new')({
  validateSearch: (search: Record<string, unknown>): NewMachineSearch => ({
    template: typeof search.template === 'string' && search.template ? search.template : undefined,
    snapshot: typeof search.snapshot === 'string' && search.snapshot ? search.snapshot : undefined,
    system: SYSTEMS.includes(search.system as System) ? (search.system as System) : undefined,
    step: STEP_IDS.includes(search.step as StepId) ? (search.step as StepId) : undefined,
  }),
  loader: loadNewMachine,
  head: () => ({ meta: [{ title: 'New machine · instabox' }] }),
  component: NewMachinePage,
})

const NAME = /^[a-z0-9][a-z0-9-]{0,62}$/
const LABEL_KEY = /^[A-Za-z0-9_.-]{1,64}$/
const MAX_COUNT = 10
const DAYS = 22
const MONTH_HOURS = 730

type Source = { kind: 'template' | 'snapshot'; id: string }

/** One size a card offers: its spec, and for a GPU type, the type. */
interface SizeOption {
  key: string
  spec: Pick<MachineSpec, 'vcpus' | 'memMiB' | 'persistentDiskGiB'>
  /** The API's default size: the first it lists. */
  isDefault: boolean
  /** The template keeps a booted copy of this size: the machine starts faster. */
  fast: boolean
  gpu?: Schemas['TemplateGPUType']
}

// The arrow keys move the choice in a radio group, as in a native one. Radix
// moves only the focus there under React 19 (its key listener runs after the
// focus), so the group does it itself.
function arrowKeys(onPick: (value: string) => void) {
  return (e: React.KeyboardEvent<HTMLElement>) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]
    if (!step || e.metaKey || e.ctrlKey || e.altKey) return
    const items = [...e.currentTarget.querySelectorAll<HTMLElement>('[role=radio]:not([disabled])')]
    const at = items.indexOf(document.activeElement as HTMLElement)
    if (at < 0) return
    e.preventDefault()
    e.stopPropagation()
    const next = items[(at + step + items.length) % items.length]
    next.focus()
    const value = next.getAttribute('value')
    if (value) onPick(value)
  }
}

const sizeKey = (s: Pick<MachineSpec, 'vcpus' | 'memMiB'>) => `${s.vcpus}/${s.memMiB}`

function NewMachinePage() {
  const { org: listed, me } = useDashboard()
  const search = Route.useSearch()
  const navigate = useNavigate()
  const mask = usePref('mask')
  // A link that names a template or a snapshot has made the first decision.
  const step = search.step ?? (search.template || search.snapshot ? 'size' : 'system')
  const setStep = (id: string) =>
    navigate({
      to: '/machines/new',
      search: (prev) => ({ ...prev, step: id as StepId }),
      resetScroll: false,
    })

  const detail = useQuery(orgQuery(listed.id))
  const org: Org = detail.data ?? listed
  const templates = useQuery(templatesQuery(listed.id))
  const snapshots = useQuery({
    ...snapshotsQuery,
    select: (all) => all.filter((s) => s.orgId === listed.id),
  })
  const machines = useQuery({
    ...machinesQuery,
    select: (all) => all.filter((m) => m.orgId === listed.id && m.state !== 'deleted'),
  })
  const secrets = useQuery(secretsQuery(listed.id))
  const byId = useMemo(() => templatesById(templates.data), [templates.data])

  // The system: the address's, else the one of the snapshot or template it names.
  const initialSystem = (): System => {
    if (search.system) return search.system
    const snap = search.snapshot && snapshots.data?.find((s) => s.id === search.snapshot)
    if (snap) return systemOfSnapshot(snap, byId)
    const t = search.template && byId.get(search.template)
    return t ? systemOfTemplate(t) : 'linux'
  }
  const [system, setSystem] = useState<System>(initialSystem)
  const [sourceTab, setSourceTab] = useState<'templates' | 'snapshots'>(
    search.snapshot ? 'snapshots' : 'templates',
  )
  const [source, setSource] = useState<Source | null>(
    search.snapshot
      ? { kind: 'snapshot', id: search.snapshot }
      : search.template
        ? { kind: 'template', id: search.template }
        : null,
  )
  // Data that arrives after the first render settles the system of a linked snapshot or template once.
  const settled = useRef(false)
  useEffect(() => {
    if (settled.current || search.system) return
    if (!templates.data || (search.snapshot && !snapshots.data)) return
    settled.current = true
    setSystem(initialSystem())
  }, [templates.data, snapshots.data])

  const ofSystem = useMemo(
    () => (templates.data ?? []).filter((t) => systemOfTemplate(t) === system),
    [templates.data, system],
  )
  const snapshotsOfSystem = useMemo(
    () =>
      (snapshots.data ?? []).filter(
        (s) => s.status === 'ready' && systemOfSnapshot(s, byId) === system,
      ),
    [snapshots.data, byId, system],
  )
  // The chosen source when it belongs to this system, else its default template.
  const chosenSnapshot =
    source?.kind === 'snapshot' ? snapshotsOfSystem.find((s) => s.id === source.id) : undefined
  const chosenTemplate: Template | undefined = chosenSnapshot
    ? byId.get(chosenSnapshot.template.id) as Template | undefined
    : (source?.kind === 'template' ? ofSystem.find((t) => t.id === source.id) : undefined) ??
      ofSystem.find((t) => t.default) ??
      ofSystem[0]

  const sizes = useMemo(
    () => sizesFor(system, org, chosenTemplate, chosenSnapshot),
    [system, org, chosenTemplate, chosenSnapshot],
  )
  const [chosenSize, setChosenSize] = useState<string | null>(null)
  const size =
    sizes.find((s) => s.key === chosenSize) ?? sizes.find((s) => s.isDefault) ?? sizes[0]
  const [gpuCount, setGpuCount] = useState(1)
  const counts = size?.gpu?.counts ?? [1]
  const gpus = counts.includes(gpuCount) ? gpuCount : counts[0]
  const [queue, setQueue] = useState(false)

  const [name, setName] = useState('')
  const [count, setCount] = useState(1)
  const [network, setNetwork] = useState<'open' | 'restricted'>('open')
  const [allow, setAllow] = useState('')

  const free = org.tier === 'free'
  const idleChoices = useMemo(() => idleOptions(me, org), [me, org])
  const [idle, setIdle] = useState<number>(() => idleChoices.filter((c) => c > 0).at(-1) ?? 1800)
  const [maxRun, setMaxRun] = useState(-1)
  const [disk, setDisk] = useState<number | null>(null)
  const [labels, setLabels] = useState<Array<[string, string]>>([])
  const [chosenSecrets, setChosenSecrets] = useState<ReadonlySet<string>>(new Set())
  const [useHours, setUseHours] = useState('8')
  const [lease, setLease] = useState(false)
  const [stopped, setStopped] = useState(false)

  const rates = ratesOf(detail.data?.usage)
  const baseDisk = (size?.spec.persistentDiskGiB ?? 20) as number
  const diskGiB = disk !== null && disk > baseDisk ? disk : baseDisk

  const create = useCreateMachines()
  const [results, setResults] = useState<Array<CreateResult> | null>(null)

  const nameError = name && !NAME.test(name) ? 'Use lowercase letters, digits and hyphens, 63 at most.' : null
  const names = count > 1 && name ? Array.from({ length: count }, (_, i) => `${name}-${i + 1}`) : name ? [name] : []
  // Once created, the new machines are in the list: their names are not a fault then.
  const taken = results ? undefined : names.find((n) => machines.data?.some((m) => m.name === n))
  const badLabel = labels.find(([k]) => k && !LABEL_KEY.test(k))
  const allowList = allow
    .split(/[\s,]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
  const networkAllowed = system === 'linux' && Boolean(me.networkPolicy)

  const limits = org.limits
  const machineCount = org.usage?.machines ?? machines.data?.length ?? 0
  const overLimit = Boolean(limits?.maxMachines && machineCount + count > limits.maxMachines)
  /** What stops the create, in a sentence, and the step where it is changed. */
  const blocked: { text: string; step?: StepId; fix?: string } | null = mask
    ? { text: 'Names are hidden. Show them to create a machine.' }
    : !chosenTemplate && !chosenSnapshot
      ? templates.isPending
        ? { text: 'Loading the templates.' }
        : { text: `This workspace has no ${SYSTEM_LABEL[system]} template.`, step: 'system', fix: 'Choose another system' }
      : !size
        ? { text: 'This workspace has no size for it.', step: 'system', fix: 'Choose another template' }
        : nameError
          ? { text: 'The name is not valid.', step: 'name', fix: 'Change the name' }
          : taken
            ? { text: `A machine named ${taken} exists.`, step: 'name', fix: 'Change the name' }
            : badLabel
              ? { text: 'A label is not valid.', step: 'options', fix: 'Change the label' }
              : overLimit
                ? { text: `Your plan allows ${counted(limits!.maxMachines!, 'machine')}, and you have ${machineCount}.` }
                : system === 'macos' && chosenTemplate?.minimumLease && !lease
                  ? // The checkbox over the button says it.
                    { text: '' }
                  : null

  const body = (n: string | undefined): Schemas['CreateMachineRequest'] => {
    const sizeNamed = size && !size.isDefault && !chosenTemplate?.ownSize
    const metadata = Object.fromEntries(labels.filter(([k]) => k))
    const proxy = [...chosenSecrets].filter((s) => secrets.data?.find((x) => x.name === s)?.delivery !== 'env')
    const env = [...chosenSecrets].filter((s) => secrets.data?.find((x) => x.name === s)?.delivery === 'env')
    return {
      orgId: org.id,
      ...(n && { name: n }),
      ...(chosenSnapshot ? { snapshotId: chosenSnapshot.id } : { templateId: chosenTemplate!.id }),
      ...(sizeNamed && { vcpus: size.spec.vcpus, memMiB: size.spec.memMiB }),
      ...(size?.gpu && !chosenSnapshot && { gpu: `${size.gpu.type}:${gpus}` }),
      ...(size?.gpu && queue && { queue: {} }),
      ...(system === 'macos' && chosenTemplate?.minimumLease && { acceptMinimumLease: lease }),
      ...(networkAllowed && network === 'restricted' && {
        networkPolicy: {
          outbound: 'restricted',
          allowDomains: allowList.filter((a) => !/^[\d.:/a-f]+$/.test(a) || /[g-z]/.test(a)),
          allowCidrs: allowList.filter((a) => /^[\d.:/a-f]+$/.test(a) && !/[g-z]/.test(a)),
        },
      }),
      ...(!free && system !== 'macos' && { autoSuspendAfterSeconds: idle }),
      ...(!free && maxRun !== -1 && { maxRunMinutes: maxRun }),
      ...(Object.keys(metadata).length > 0 && { metadata }),
      ...(proxy.length > 0 && { secrets: proxy }),
      ...(env.length > 0 && { envSecrets: env }),
      ...(stopped && { desiredState: 'stopped' }),
    }
  }

  const submit = () => {
    if (blocked || create.isPending) return
    const requests = count > 1 ? (name ? names.map((n) => body(n)) : Array.from({ length: count }, () => body(undefined))) : [body(name || undefined)]
    create.mutate(requests, {
      // The review shows the steps: no toast.
      onSuccess: setResults,
      onError: (error) => setResults([{ name, error }]),
    })
  }

  // ⌘↵ creates from anywhere on the page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey)) return
      e.preventDefault()
      submitRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const submitRef = useRef(submit)
  submitRef.current = submit

  const started = results?.filter((r) => r.operation) ?? []
  const refused = results?.find((r) => r.error)

  const changeSystem = (next: System) => {
    setSystem(next)
    setSource(null)
    setChosenSize(null)
    navigate({
      to: '/machines/new',
      search: { system: next === 'linux' ? undefined : next, step: search.step },
      replace: true,
      resetScroll: false,
    })
  }

  const loading = templates.isPending || (detail.isPending && !detail.data)
  const cost = size ? price(system, size, gpus, chosenTemplate, rates, free) : null
  const total = cost?.total ?? null
  const extras = [
    networkAllowed && network === 'restricted' && 'limited internet',
    labels.some(([k]) => k) && counted(labels.filter(([k]) => k).length, 'label'),
    chosenSecrets.size > 0 && counted(chosenSecrets.size, 'secret'),
  ].filter(Boolean)

  return (
    <Page>
      <PageHeader title="New machine" />
      <Blocks>
        <Block span={8}>
          {started.length > 0 ? (
            <Progress
              results={results!}
              diskGiB={diskGiB > baseDisk ? diskGiB : null}
              onAgain={() => {
                setResults(null)
                create.reset()
              }}
            />
          ) : (
            <Steps value={step} onChange={setStep} label="New machine">
              <Step
                id="system"
                title="System and template"
                summary={`${SYSTEM_LABEL[system]} · ${chosenSnapshot?.name ?? chosenTemplate?.id ?? 'no template'}`}
                error={!templates.isPending && !chosenTemplate && !chosenSnapshot}
              >
                <SystemStep
                  system={system}
                  onSystem={changeSystem}
                  tab={sourceTab}
                  onTab={setSourceTab}
                  templates={ofSystem}
                  templatesState={templates}
                  snapshots={snapshotsOfSystem}
                  snapshotsState={snapshots}
                  machines={machines.data ?? []}
                  value={
                    chosenSnapshot
                      ? { kind: 'snapshot', id: chosenSnapshot.id }
                      : chosenTemplate
                        ? { kind: 'template', id: chosenTemplate.id }
                        : null
                  }
                  onChange={(s) => {
                    setSource(s)
                    setChosenSize(null)
                  }}
                />
              </Step>
              <Step
                id="size"
                title="Size"
                summary={
                  size
                    ? `${size.gpu ? `${gpus} × ${size.gpu.model} · ` : ''}${specLabel({ vcpus: size.spec.vcpus * (size.gpu ? gpus : 1), memMiB: size.spec.memMiB * (size.gpu ? gpus : 1) })} · ${diskGiB} GB disk`
                    : undefined
                }
              >
                {loading ? (
                  <SkeletonCards />
                ) : templates.isError ? (
                  <ErrorNote error={templates.error} onRetry={() => templates.refetch()} />
                ) : (
                  <SizeStep
                    system={system}
                    org={org}
                    me={me}
                    template={chosenTemplate}
                    snapshot={chosenSnapshot}
                    sizes={sizes}
                    value={size?.key}
                    onChange={setChosenSize}
                    rates={rates}
                    gpus={gpus}
                    onGpus={setGpuCount}
                    queue={queue}
                    onQueue={setQueue}
                    baseDisk={baseDisk}
                    disk={diskGiB}
                    onDisk={setDisk}
                  />
                )}
              </Step>
              <Step
                id="name"
                title="Name"
                summary={
                  names.length > 1
                    ? `${names[0]} to ${names[names.length - 1]}`
                    : (names[0] ?? (count > 1 ? `${count} machines, automatic names` : 'Automatic'))
                }
                error={Boolean(nameError || taken)}
              >
                <NameStep
                  name={name}
                  onName={setName}
                  error={nameError ?? (taken ? `A machine named ${taken} exists.` : null)}
                  count={count}
                  onCount={setCount}
                  names={names}
                />
              </Step>
              <Step
                id="options"
                title="Options"
                summary={[
                  system === 'macos'
                    ? 'No auto-pause'
                    : idle === 0 && !free
                      ? 'Never pauses'
                      : `Pauses ${autoPauseLabel(free ? 1800 : idle).toLowerCase()}`,
                  ...extras,
                ].join(' · ')}
                error={Boolean(badLabel)}
              >
                <OptionsStep
                  free={free}
                  system={system}
                  network={network}
                  onNetwork={setNetwork}
                  allow={allow}
                  onAllow={setAllow}
                  networkAllowed={networkAllowed}
                  idle={idle}
                  onIdle={setIdle}
                  idleChoices={idleChoices}
                  maxRun={maxRun}
                  onMaxRun={setMaxRun}
                  labels={labels}
                  onLabels={setLabels}
                  secrets={secrets}
                  chosenSecrets={chosenSecrets}
                  onSecrets={setChosenSecrets}
                />
              </Step>
            </Steps>
          )}
        </Block>
        <Block span={4} className="@3xl/page:sticky @3xl/page:top-8">
          {loading ? (
            <div className={CARD}>
              <SkeletonFields rows={5} />
            </div>
          ) : (
            <PriceCard
              price={cost}
              count={count}
              idle={free ? 1800 : idle}
              diskGiB={diskGiB}
              rates={rates}
              useHours={useHours}
              onUseHours={setUseHours}
              macLease={system === 'macos' ? chosenTemplate?.minimumLease : undefined}
            >
              {started.length === 0 && (
                <CreatePart
                  org={org}
                  count={count}
                  macLease={system === 'macos' ? chosenTemplate?.minimumLease : undefined}
                  lease={lease}
                  onLease={setLease}
                  blocked={blocked}
                  onFix={blocked?.step && blocked.step !== step ? () => setStep(blocked.step!) : undefined}
                  mask={mask}
                  overLimit={overLimit}
                  pending={create.isPending}
                  refused={refused?.error}
                  stopped={stopped}
                  onStopped={setStopped}
                  onCreate={submit}
                />
              )}
            </PriceCard>
          )}
        </Block>
      </Blocks>

      {/* On a phone the price and the create stay at the foot of the screen. */}
      {started.length === 0 && (
        <div className="sticky bottom-0 z-20 -mx-4 mt-6 flex items-center justify-between gap-3 border-t border-border bg-card px-4 py-3 md:hidden">
          <span className="min-w-0 truncate tabular-nums">
            {total !== null ? perHour(total * count) : 'No price yet'}
          </span>
          <Button disabled={Boolean(blocked) || create.isPending} aria-busy={create.isPending} onClick={submit}>
            {create.isPending && <Spinner />}
            {createLabel(count)}
          </Button>
        </div>
      )}
    </Page>
  )
}

const counted = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`

/** "$0.034 an hour", or "Free" for a machine that is never billed. */
const perHour = (amount: number) => (amount === 0 ? 'Free' : `${hourly(amount)} an hour`)

const createLabel = (count: number) => (count > 1 ? `Create ${count} machines` : 'Create machine')

// ---------------------------------------------------------------------------
// Sizes and prices.

function sizesFor(
  system: System,
  org: Org,
  template: Template | undefined,
  snapshot: Snapshot | undefined,
): Array<SizeOption> {
  const fastKeys = new Set(
    (template?.preboot ? (template.prebootSpecs ?? [template.defaultSpec]) : []).map(sizeKey),
  )
  const option = (spec: SizeOption['spec'], i: number, gpu?: SizeOption['gpu']): SizeOption => ({
    key: gpu ? `${gpu.type}` : sizeKey(spec),
    spec,
    isDefault: i === 0,
    fast: !gpu && fastKeys.has(sizeKey(spec)),
    gpu,
  })
  if (!template) return []
  if (system === 'gpu') {
    // One card per GPU type; its first size per GPU (a snapshot keeps its own type).
    const types = (template.gpuTypes ?? []).filter(
      (g) => !snapshot?.defaultSpec?.gpuType || g.type === snapshot.defaultSpec.gpuType,
    )
    return types.map((g, i) => option(g.sizes[0] ?? template.defaultSpec, i, g))
  }
  if (snapshot?.sizeLocked && snapshot.defaultSpec) return [option(snapshot.defaultSpec, 0)]
  if (template.pool) return [template.defaultSpec, ...(template.sizes ?? [])].map((s, i) => option(s, i))
  if (template.ownSize) return [option(template.defaultSpec, 0)]
  const plan = org.allowedSpecs ?? []
  // The API's first size is its default; the cards go from the smallest to the largest.
  return plan
    .map((s, i) =>
      option({ ...s, persistentDiskGiB: snapshot?.defaultSpec?.persistentDiskGiB ?? s.persistentDiskGiB }, i),
    )
    .sort((a, b) => a.spec.vcpus - b.spec.vcpus || a.spec.memMiB - b.spec.memMiB)
}

interface Price {
  parts: Array<{ label: string; amount: number | null }>
  total: number | null
  /** What a user must know about the price that its lines do not say. */
  note?: string
}

function price(
  system: System,
  size: SizeOption,
  gpus: number,
  template: Template | undefined,
  rates: Rates | null,
  free = false,
): Price {
  // A machine of the free plan is never billed.
  if (free)
    return {
      parts: [],
      total: 0,
      note: 'The free plan limits the hours a machine runs in a month.',
    }
  const n = size.gpu ? gpus : 1
  const vcpus = size.spec.vcpus * n
  const memGiB = (size.spec.memMiB * n) / 1024
  if (system === 'macos' && template?.minimumLease) {
    const lease = template.minimumLease
    // The lease's minimum is beside its checkbox, where the user accepts it.
    return { parts: [{ label: 'Mac lease', amount: lease.hourUSD }], total: lease.hourUSD }
  }
  const compute: Price['parts'] = [
    { label: `${vcpus} vCPU`, amount: rates ? vcpus * rates.vcpuHour : null },
    { label: `${memLabel(size.spec.memMiB * n)} memory`, amount: rates ? memGiB * rates.memGiBHour : null },
  ]
  const extra: Price['parts'] = []
  if (size.gpu)
    extra.push({
      label: `${gpus} × ${size.gpu.model}`,
      amount: size.gpu.hourUSD !== undefined ? gpus * size.gpu.hourUSD : null,
    })
  if (system === 'windows' && template?.licenseVCPUHourUSD !== undefined)
    extra.push({ label: 'Windows license', amount: vcpus * template.licenseVCPUHourUSD })
  const parts = [...compute, ...extra]
  const total = parts.every((p) => p.amount !== null)
    ? parts.reduce((s, p) => s + (p.amount ?? 0), 0)
    : null
  return {
    parts,
    total,
    note: rates ? undefined : 'The price shows after the first machine of the month has run.',
  }
}

function idleOptions(me: Schemas['Me'], org: Org): Array<number> {
  const choices = me.idleChoicesSeconds?.length ? me.idleChoicesSeconds : [300, 1800]
  const first = choices[0]
  const last = choices[choices.length - 1]
  const minutes = [5, 10, 15, 20, 30, 45, 60].map((m) => m * 60).filter((s) => s >= first && s <= last)
  const list = [...new Set([...minutes, ...choices])].sort((a, b) => a - b)
  return org.limits?.alwaysOn ? [...list, 0] : list
}

// ---------------------------------------------------------------------------
// The parts of a step.

/** A choice among cards: the template, the snapshot, the size. */
const CHOICE =
  'group/choice relative flex min-w-0 rounded-lg bg-background px-3 py-2.5 text-left shadow-[inset_0_0_0_1px_var(--color-input)] transition-colors hover:bg-accent/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand data-[state=checked]:bg-accent data-[state=checked]:shadow-[inset_0_0_0_1px_var(--color-foreground)]'

function Dot() {
  return (
    <span
      aria-hidden
      className="mt-0.5 flex size-4 flex-none items-center justify-center rounded-full border border-line-strong group-data-[state=checked]/choice:border-brand group-data-[state=checked]/choice:bg-brand"
    >
      <span className="size-1.5 rounded-full bg-background opacity-0 group-data-[state=checked]/choice:opacity-100" />
    </span>
  )
}

interface ListState {
  isPending: boolean
  isError: boolean
  error: unknown
  refetch: () => unknown
}

/** Past this many, a list has a filter. */
const FILTER_FROM = 9

function SystemStep({
  system,
  onSystem,
  tab,
  onTab,
  templates,
  templatesState,
  snapshots,
  snapshotsState,
  machines,
  value,
  onChange,
}: {
  system: System
  onSystem: (s: System) => void
  tab: 'templates' | 'snapshots'
  onTab: (tab: 'templates' | 'snapshots') => void
  templates: Array<Template>
  templatesState: ListState
  snapshots: Array<Snapshot>
  snapshotsState: ListState
  machines: Array<Machine>
  value: Source | null
  onChange: (s: Source) => void
}) {
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const machineName = useMemo(() => new Map(machines.map((m) => [m.id, m.name])), [machines])
  // The default template first, then those this workspace uses most.
  const sorted = useMemo(() => {
    const uses = new Map<string, number>()
    for (const m of machines) uses.set(m.template.id, (uses.get(m.template.id) ?? 0) + 1)
    return templates
      .map((t) => ({ t, uses: uses.get(t.id) ?? 0 }))
      .sort((a, b) => Number(b.t.default ?? false) - Number(a.t.default ?? false) || b.uses - a.uses)
  }, [templates, machines])

  const ofTemplates = tab === 'templates'
  const all = ofTemplates ? templates.length : snapshots.length
  const state = ofTemplates ? templatesState : snapshotsState
  const choices = ofTemplates
    ? sorted
        .filter(({ t }) => !q || t.id.includes(q) || (t.description ?? '').toLowerCase().includes(q))
        .map(({ t, uses }) => ({
          kind: 'template' as const,
          id: t.id,
          title: t.id,
          detail: t.description,
          side: uses > 0 ? counted(uses, 'machine') : undefined,
        }))
    : snapshots
        .filter((s) => !q || s.name.toLowerCase().includes(q) || s.template.id.includes(q))
        .map((s) => ({
          kind: 'snapshot' as const,
          id: s.id,
          title: s.name,
          detail: machineName.has(s.sourceMachineId) ? `From ${machineName.get(s.sourceMachineId)}` : s.template.id,
          side: <Time iso={s.createdAt} />,
        }))
  const pick = (v: string) => {
    const at = v.indexOf(':')
    onChange({ kind: v.slice(0, at) as Source['kind'], id: v.slice(at + 1) })
  }

  return (
    <div className="grid grid-cols-1 gap-3 px-(--pad) pt-1 pb-3">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <ToggleGroup
          type="single"
          variant="outline"
          aria-label="System"
          value={system}
          onValueChange={(v) => {
            if (!v) return
            setQuery('')
            onSystem(v as System)
          }}
          className="w-full @lg/step:w-auto [&>*]:flex-auto"
        >
          {SYSTEMS.map((s) => {
            const Icon = SYSTEM_ICON[s]
            return (
              <ToggleGroupItem key={s} value={s} aria-label={SYSTEM_LABEL[s]}>
                <Icon aria-hidden className="@max-md/step:hidden" />
                {SYSTEM_LABEL[s]}
              </ToggleGroupItem>
            )
          })}
        </ToggleGroup>
        {(snapshots.length > 0 || !ofTemplates) && (
          <ToggleGroup
            type="single"
            variant="outline"
            aria-label="Start from"
            value={tab}
            onValueChange={(v) => {
              if (!v) return
              setQuery('')
              onTab(v as typeof tab)
            }}
            className="w-full @lg/step:w-auto [&>*]:flex-auto"
          >
            <ToggleGroupItem value="templates">Templates</ToggleGroupItem>
            <ToggleGroupItem value="snapshots">
              Your snapshots
              <span className="text-xs font-normal text-subtle-foreground tabular-nums">{snapshots.length}</span>
            </ToggleGroupItem>
          </ToggleGroup>
        )}
      </div>
      {all >= FILTER_FROM && (
        <FilterInput
          aria-label={ofTemplates ? 'Filter templates' : 'Filter snapshots'}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="sm:w-full"
        />
      )}
      {state.isPending ? (
        <SkeletonRows rows={4} />
      ) : state.isError ? (
        <ErrorNote error={state.error} onRetry={() => state.refetch()} />
      ) : choices.length === 0 ? (
        <Empty
          title={
            all > 0
              ? 'Nothing matches'
              : ofTemplates
                ? `No ${SYSTEM_LABEL[system]} template`
                : `No ${SYSTEM_LABEL[system]} snapshot`
          }
        >
          {all > 0 && (
            <Button variant="outline" className="mt-3" onClick={() => setQuery('')}>
              Clear the filter
            </Button>
          )}
        </Empty>
      ) : (
        <RadioGroup.Root
          aria-label={ofTemplates ? 'Template' : 'Snapshot'}
          value={value ? `${value.kind}:${value.id}` : ''}
          onValueChange={pick}
          onKeyDownCapture={arrowKeys(pick)}
          // The list scrolls inside the step; the margin keeps the focus ring whole.
          className="-m-1 grid max-h-[26rem] grid-cols-1 gap-2 overflow-y-auto p-1 @xl/step:grid-cols-2"
        >
          {choices.map((c) => (
            <RadioGroup.Item key={c.id} value={`${c.kind}:${c.id}`} className={cn(CHOICE, 'items-start gap-3')}>
              <Dot />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="truncate font-medium">{c.title}</span>
                  {c.side && (
                    <span className="flex-none text-xs text-subtle-foreground tabular-nums">{c.side}</span>
                  )}
                </span>
                {c.detail && (
                  <span className="block truncate text-xs text-muted-foreground" title={c.detail}>
                    {c.detail}
                  </span>
                )}
              </span>
            </RadioGroup.Item>
          ))}
        </RadioGroup.Root>
      )}
    </div>
  )
}

function SizeStep({
  system,
  org,
  me,
  template,
  snapshot,
  sizes,
  value,
  onChange,
  rates,
  gpus,
  onGpus,
  queue,
  onQueue,
  baseDisk,
  disk,
  onDisk,
}: {
  system: System
  org: Org
  me: Schemas['Me']
  template: Template | undefined
  snapshot: Snapshot | undefined
  sizes: Array<SizeOption>
  value: string | undefined
  onChange: (key: string) => void
  rates: Rates | null
  gpus: number
  onGpus: (n: number) => void
  queue: boolean
  onQueue: (on: boolean) => void
  baseDisk: number
  disk: number
  onDisk: (g: number) => void
}) {
  const id = useId()
  if (!template)
    return (
      <Empty title={`No ${SYSTEM_LABEL[system]} template`}>
        This workspace cannot create a {SYSTEM_LABEL[system]} machine.
      </Empty>
    )
  const chosen = sizes.find((s) => s.key === value)
  const larger = (me.plans ?? []).filter((p) => p.maxVCPUs > (org.limits?.maxVCPUs ?? Infinity))
  const maxDisk = org.limits?.maxDiskGiB || 1024
  const disks = [baseDisk, 50, 100, 200, 500, 1024].filter((g, i) => i === 0 || (g > baseDisk && g <= maxDisk))
  // It tells the sizes apart only when some of them start faster than others.
  const someFast = sizes.some((s) => s.fast) && sizes.some((s) => !s.fast)
  return (
    <div>
      <div className="grid gap-3 px-(--pad) pt-1 pb-3">
        <RadioGroup.Root
          aria-label="Size"
          value={value}
          onValueChange={onChange}
          onKeyDownCapture={arrowKeys(onChange)}
          className={cn(
            'grid grid-cols-[repeat(auto-fit,minmax(min(10rem,100%),1fr))] gap-2',
            sizes.length === 1 && 'max-w-64',
          )}
        >
          {sizes.map((s) => {
            const p = perSize(system, s, s.gpu ? gpus : 1, template, rates, org.tier === 'free')
            const note = s.gpu
              ? s.gpu.queued
                ? `${s.gpu.queued} waiting`
                : undefined
              : someFast && s.fast
                ? 'Starts faster'
                : undefined
            return (
              <RadioGroup.Item key={s.key} value={s.key} className={cn(CHOICE, 'flex-col gap-2')}>
                <span className="flex w-full items-start justify-between gap-2">
                  <span className="min-w-0 font-medium">{s.gpu ? s.gpu.model : specLabel(s.spec)}</span>
                  <Dot />
                </span>
                {s.gpu && (
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {s.gpu.memGiB} GB, with {specLabel(s.spec)}
                  </span>
                )}
                <span className="mt-auto flex w-full flex-wrap items-baseline justify-between gap-x-2 text-muted-foreground tabular-nums">
                  <span>{p === null ? 'No price yet' : p === 0 ? 'Free' : `${hourly(p)}/hr`}</span>
                  {note && <span className="text-xs">{note}</span>}
                </span>
              </RadioGroup.Item>
            )
          })}
        </RadioGroup.Root>
        <SizeHint system={system} template={template} snapshot={snapshot} org={org} larger={larger} />
      </div>
      <div className="border-t border-line-subtle">
        <SettingRows>
          {chosen?.gpu && (
            <SettingRow label="GPUs">
              <ToggleGroup
                type="single"
                variant="outline"
                aria-label="GPUs"
                value={String(gpus)}
                onValueChange={(v) => v && onGpus(Number(v))}
              >
                {(chosen.gpu.counts ?? [1]).map((n) => (
                  <ToggleGroupItem key={n} value={String(n)} className="tabular-nums">
                    {n}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </SettingRow>
          )}
          {chosen?.gpu && (chosen.gpu.queued ?? 0) > 0 && (
            <SettingRow
              label="Wait for a free GPU"
              htmlFor={`${id}-queue`}
              hint={`${chosen.gpu.queued} others wait for a ${chosen.gpu.model}. Without this, the machine is not created.`}
            >
              <Checkbox id={`${id}-queue`} checked={queue} onCheckedChange={(v) => onQueue(v === true)} />
            </SettingRow>
          )}
          <SettingRow
            label="Disk"
            htmlFor={disks.length > 1 ? `${id}-disk` : undefined}
            hint={disks.length > 1 ? 'You can grow it later.' : undefined}
          >
            {disks.length > 1 ? (
              <Select value={String(disk)} onValueChange={(v) => onDisk(Number(v))}>
                <SelectTrigger id={`${id}-disk`} className="w-full sm:w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent align="end">
                  {disks.map((g) => (
                    <SelectItem key={g} value={String(g)}>
                      {g} GB
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Fixed>{disk} GB</Fixed>
            )}
          </SettingRow>
        </SettingRows>
      </div>
    </div>
  )
}

/** The price of a size's card. */
const perSize = (...args: Parameters<typeof price>) => price(...args).total

/** A setting that this plan or system does not change: its value, as text. */
function Fixed({ children }: { children: React.ReactNode }) {
  return <span className="text-muted-foreground tabular-nums">{children}</span>
}

function SizeHint({
  system,
  template,
  snapshot,
  org,
  larger,
}: {
  system: System
  template: Template
  snapshot: Snapshot | undefined
  org: Org
  larger: Array<Schemas['PlanOffer']>
}) {
  const plans = (words: string) => (
    <Link to="/billing" className="text-brand hover:underline">
      {words}
    </Link>
  )
  if (system === 'gpu' && org.tier === 'free') return <Hint>GPU machines need a paid plan. {plans('Plans')}</Hint>
  if (snapshot?.sizeLocked) return <Hint>This snapshot keeps the size it was saved with.</Hint>
  if (template.ownSize) return <Hint>This template has one size.</Hint>
  if (system === 'linux' && larger.length > 0) {
    const top = larger[larger.length - 1]
    return (
      <Hint>
        Up to {top.maxVCPUs} vCPU on the {capitalize(top.tier)} plan. {plans('Plans')}
      </Hint>
    )
  }
  return null
}

function SkeletonCards() {
  return (
    <div aria-hidden className="grid grid-cols-2 gap-2 px-(--pad) pt-1 pb-3 @xl/step:grid-cols-4">
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-20 rounded-lg" />
      ))}
    </div>
  )
}

function NameStep({
  name,
  onName,
  error,
  count,
  onCount,
  names,
}: {
  name: string
  onName: (v: string) => void
  error: string | null
  count: number
  onCount: (n: number) => void
  names: Array<string>
}) {
  const id = useId()
  const { next } = useStep()
  return (
    <SettingRows>
      <SettingRow
        label="Name"
        htmlFor={`${id}-name`}
        hint={error ? undefined : names.length > 1 ? `${names[0]} to ${names[names.length - 1]}` : 'Empty: it gets a name by itself.'}
      >
        <div className="w-full sm:w-72">
          <Input
            id={`${id}-name`}
            value={name}
            onChange={(e) => onName(e.target.value.toLowerCase())}
            // ⌘↵ creates; Enter alone goes to the next step.
            onKeyDown={(e) => e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !error && next?.()}
            placeholder="my-machine"
            data-step-focus
            autoComplete="off"
            spellCheck={false}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${id}-name-error` : undefined}
          />
          {error && (
            <p id={`${id}-name-error`} className="mt-1.5 text-xs text-destructive-text">
              {error}
            </p>
          )}
        </div>
      </SettingRow>
      <SettingRow label="How many">
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="One less"
            disabled={count <= 1}
            onClick={() => onCount(count - 1)}
          >
            <Minus aria-hidden />
          </Button>
          <output aria-live="polite" className="w-8 text-center tabular-nums">
            {count}
          </output>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="One more"
            disabled={count >= MAX_COUNT}
            onClick={() => onCount(count + 1)}
          >
            <Plus aria-hidden />
          </Button>
        </div>
      </SettingRow>
    </SettingRows>
  )
}

const MAX_RUN = [
  [-1, 'No limit'],
  [60, '1 hour'],
  [120, '2 hours'],
  [240, '4 hours'],
  [480, '8 hours'],
  [1440, '24 hours'],
] as const

function OptionsStep({
  free,
  system,
  network,
  onNetwork,
  allow,
  onAllow,
  networkAllowed,
  idle,
  onIdle,
  idleChoices,
  maxRun,
  onMaxRun,
  labels,
  onLabels,
  secrets,
  chosenSecrets,
  onSecrets,
}: {
  free: boolean
  system: System
  network: 'open' | 'restricted'
  onNetwork: (v: 'open' | 'restricted') => void
  allow: string
  onAllow: (v: string) => void
  networkAllowed: boolean
  idle: number
  onIdle: (s: number) => void
  idleChoices: Array<number>
  maxRun: number
  onMaxRun: (m: number) => void
  labels: Array<[string, string]>
  onLabels: (l: Array<[string, string]>) => void
  secrets: { data?: Array<Schemas['Secret']>; isPending: boolean; isError: boolean; error: unknown }
  chosenSecrets: ReadonlySet<string>
  onSecrets: (s: ReadonlySet<string>) => void
}) {
  const id = useId()
  return (
    <SettingRows>
      <SettingRow
        label="Auto-pause"
        htmlFor={free || system === 'macos' ? undefined : `${id}-idle`}
        hint={
          system === 'macos'
            ? 'A Mac cannot pause. Stop it when you are done.'
            : 'A paused machine costs no compute, and resumes where it was.'
        }
      >
        {system === 'macos' ? (
          <Fixed>Off</Fixed>
        ) : free ? (
          <Fixed>{autoPauseLabel(1800)}</Fixed>
        ) : (
          <Select value={String(idle)} onValueChange={(v) => onIdle(Number(v))}>
            <SelectTrigger id={`${id}-idle`} className="w-full sm:w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              {idleChoices.map((s) => (
                <SelectItem key={s} value={String(s)}>
                  {autoPauseLabel(s)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </SettingRow>
      <SettingRow
        label="Max runtime"
        htmlFor={free ? undefined : `${id}-run`}
        hint="Ends a run after this long, also while it works."
      >
        {free ? (
          <Fixed>2 to 8 hours</Fixed>
        ) : (
          <Select value={String(maxRun)} onValueChange={(v) => onMaxRun(Number(v))}>
            <SelectTrigger id={`${id}-run`} className="w-full sm:w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              {MAX_RUN.map(([m, label]) => (
                <SelectItem key={m} value={String(m)}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </SettingRow>
      <SettingRow
        label="Internet access"
        htmlFor={networkAllowed ? `${id}-net` : undefined}
        hint={networkAllowed ? undefined : 'Only a Linux machine can limit it.'}
      >
        {networkAllowed ? (
          <Select value={network} onValueChange={(v) => onNetwork(v as 'open' | 'restricted')}>
            <SelectTrigger id={`${id}-net`} className="w-full sm:w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              <SelectItem value="open">Anywhere</SelectItem>
              <SelectItem value="restricted">Only listed hosts</SelectItem>
            </SelectContent>
          </Select>
        ) : (
          <Fixed>Anywhere</Fixed>
        )}
      </SettingRow>
      {networkAllowed && network === 'restricted' && (
        <div className="grid gap-2 px-(--pad) py-3">
          <label htmlFor={`${id}-allow`} className="font-medium">
            Hosts it can reach
          </label>
          <textarea
            id={`${id}-allow`}
            value={allow}
            onChange={(e) => onAllow(e.target.value)}
            rows={3}
            spellCheck={false}
            placeholder={'github.com\n*.npmjs.org\n140.82.112.0/20'}
            className="w-full rounded-lg border border-input bg-background px-3 py-2 font-mono text-sm outline-none placeholder:text-subtle-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          />
          <Hint>One host or address range on each line. Empty: no internet.</Hint>
        </div>
      )}
      <SettingRow label="Labels" hint="To group machines in lists and in Usage.">
        <Button variant="outline" onClick={() => onLabels([...labels, ['', '']])}>
          Add label
        </Button>
      </SettingRow>
      {labels.length > 0 && (
        <div className="grid gap-2 px-(--pad) py-3">
          {labels.map(([k, v], i) => (
            <div key={i} className="flex items-center gap-2">
              <Input
                aria-label={`Label ${i + 1}: key`}
                placeholder="app"
                value={k}
                aria-invalid={Boolean(k) && !LABEL_KEY.test(k)}
                onChange={(e) => onLabels(labels.map((l, j) => (j === i ? [e.target.value, l[1]] : l)))}
                className="min-w-0 flex-1 font-mono"
              />
              <Input
                aria-label={`Label ${i + 1}: value`}
                placeholder="storefront"
                value={v}
                onChange={(e) => onLabels(labels.map((l, j) => (j === i ? [l[0], e.target.value] : l)))}
                className="min-w-0 flex-1 font-mono"
              />
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove label ${i + 1}`}
                className="text-muted-foreground hover:text-foreground"
                onClick={() => onLabels(labels.filter((_, j) => j !== i))}
              >
                <X aria-hidden />
              </Button>
            </div>
          ))}
        </div>
      )}
      <SecretsPart system={system} secrets={secrets} chosen={chosenSecrets} onChange={onSecrets} />
    </SettingRows>
  )
}

function SecretsPart({
  system,
  secrets,
  chosen,
  onChange,
}: {
  system: System
  secrets: { data?: Array<Schemas['Secret']>; isPending: boolean; isError: boolean; error: unknown }
  chosen: ReadonlySet<string>
  onChange: (s: ReadonlySet<string>) => void
}) {
  if (system === 'windows')
    return (
      <SettingRow label="Secrets">
        <Fixed>Not on Windows</Fixed>
      </SettingRow>
    )
  if (!secrets.data?.length)
    return (
      <SettingRow label="Secrets" hint={secrets.isError ? errorMessage(secrets.error) : undefined}>
        {secrets.isPending ? (
          <Skeleton className="h-3 w-24" />
        ) : (
          !secrets.isError && (
            <Button variant="outline" asChild>
              <Link to="/secrets">New secret</Link>
            </Button>
          )
        )}
      </SettingRow>
    )
  return (
    <fieldset className="px-(--pad) py-3">
      <legend className="float-left mb-2 w-full font-medium">Secrets</legend>
      <ul className="clear-both grid gap-x-6 @xl/step:grid-cols-2">
        {secrets.data.map((s) => (
          <li key={s.id} className="min-w-0">
            <label className="flex min-h-8 items-center gap-2">
              <Checkbox
                checked={chosen.has(s.name)}
                onCheckedChange={(on) => {
                  const next = new Set(chosen)
                  if (on === true) next.add(s.name)
                  else next.delete(s.name)
                  onChange(next)
                }}
              />
              <span className="min-w-0 flex-1 truncate font-mono">{s.name}</span>
              <span className="min-w-0 truncate text-xs text-muted-foreground">
                {s.delivery === 'env'
                  ? 'Variable'
                  : s.hosts.length
                    ? s.hosts[0] + (s.hosts.length > 1 ? ` +${s.hosts.length - 1}` : '')
                    : ''}
              </span>
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  )
}

// ---------------------------------------------------------------------------
// The price, the create, and what the API answered.

function PriceCard({
  price: p,
  count,
  idle,
  diskGiB,
  rates,
  useHours,
  onUseHours,
  macLease,
  children,
}: {
  price: Price | null
  count: number
  idle: number
  diskGiB: number
  rates: Rates | null
  useHours: string
  onUseHours: (v: string) => void
  macLease?: Template['minimumLease']
  children?: React.ReactNode
}) {
  // A month: the hours of use on working days, then the idle time until it pauses; always on without auto-pause.
  const always = idle === 0 || useHours === '24'
  const hours = always ? MONTH_HOURS : DAYS * (Number(useHours) + idle / 3600)
  const total = p?.total ?? null
  const compute = total !== null ? total * hours * count : null
  const disk = rates?.diskGiBHour != null ? diskGiB * rates.diskGiBHour * MONTH_HOURS * count : 0
  return (
    <section aria-label="Price" className={CARD}>
      <div className="px-(--pad) pt-4 pb-3">
        <p className="flex items-baseline gap-1.5">
          <span className="text-2xl/8 font-normal tracking-[-0.035em] tabular-nums">
            {total === null ? 'No price yet' : total === 0 ? 'Free' : hourly(total * count)}
          </span>
          {total ? <span className="text-muted-foreground">an hour while it runs</span> : null}
        </p>
        {p?.note && (
          <div className="mt-1">
            <Hint>{p.note}</Hint>
          </div>
        )}
      </div>
      {total !== 0 && p && (p.parts.length > 1 || count > 1) && (
        <Fields className="border-t border-line-subtle">
          {p.parts.map((part) => (
            <Field key={part.label} label={count > 1 ? `${count} × ${part.label}` : part.label} numeric>
              {part.amount !== null ? hourly(part.amount * count) : <span className="text-muted-foreground">–</span>}
            </Field>
          ))}
        </Fields>
      )}
      {total !== null && total > 0 && !macLease && (
        <div className="grid gap-1 border-t border-line-subtle px-(--pad) py-3">
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-muted-foreground">
              A month at
              <Select value={useHours} onValueChange={onUseHours}>
                <SelectTrigger size="sm" aria-label="Hours of use a day">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent align="start">
                  {['2', '4', '8', '12', '24'].map((h) => (
                    <SelectItem key={h} value={h}>
                      {h === '24' ? 'All day' : `${h} h a day`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </span>
            <span className="flex-none tabular-nums">about {usd((compute ?? 0) + disk)}</span>
          </div>
          <Hint>
            {always ? 'It runs all month' : `${DAYS} working days`}
            {disk >= 0.01 && `, with up to ${usd(disk)} of disk`}.
          </Hint>
        </div>
      )}
      {children}
    </section>
  )
}

function CreatePart({
  org,
  count,
  macLease,
  lease,
  onLease,
  blocked,
  onFix,
  mask,
  overLimit,
  pending,
  refused,
  stopped,
  onStopped,
  onCreate,
}: {
  org: Org
  count: number
  macLease?: Template['minimumLease']
  lease: boolean
  onLease: (v: boolean) => void
  blocked: { text: string; fix?: string } | null
  /** Opens the step where the fault is; not given when it is open. */
  onFix?: () => void
  mask: boolean
  overLimit: boolean
  pending: boolean
  refused: unknown
  stopped: boolean
  onStopped: (v: boolean) => void
  onCreate: () => void
}) {
  const [showStopped, setShowStopped] = useState(false)
  const failed = refused !== undefined && !pending
  const maxRunning = org.limits?.maxRunning ?? 0
  const running = org.usage?.running ?? 0
  const full = maxRunning > 0 && running + count > maxRunning && !stopped
  return (
    <div className="grid gap-3 border-t border-border px-(--pad) py-4">
      {macLease && (
        <label className="flex items-start gap-2">
          <Checkbox checked={lease} onCheckedChange={(v) => onLease(v === true)} className="mt-0.5" />
          <span>
            Lease a Mac for at least {macLease.hours} hours, {usd(macLease.minimumUSD)}
          </span>
        </label>
      )}
      {(stopped || showStopped || full) && (
        <label className="flex items-start gap-2">
          <Checkbox checked={stopped} onCheckedChange={(v) => onStopped(v === true)} className="mt-0.5" />
          <span>Create it stopped, and start it later</span>
        </label>
      )}
      {failed ? (
        <Refusal
          error={refused}
          mask={mask}
          onStopped={() => {
            setShowStopped(true)
            onStopped(true)
          }}
        />
      ) : blocked?.text ? (
        <div role="status" className="grid justify-items-start gap-2">
          <Hint>{blocked.text}</Hint>
          {mask ? (
            <Button variant="outline" size="sm" onClick={() => void switchMask('off')}>
              Show names
            </Button>
          ) : overLimit ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" asChild>
                <Link to="/machines">Delete a machine</Link>
              </Button>
              <Button variant="outline" size="sm" asChild>
                <Link to="/billing">Change plan</Link>
              </Button>
            </div>
          ) : (
            onFix && (
              <Button variant="outline" size="sm" onClick={onFix}>
                {blocked.fix}
              </Button>
            )
          )}
        </div>
      ) : (
        full && (
          <Hint>
            {running} of {maxRunning} machines run now, the most your plan allows.
          </Hint>
        )
      )}
      <Button
        className="w-full max-md:hidden"
        disabled={Boolean(blocked) || pending}
        aria-busy={pending}
        aria-keyshortcuts="Meta+Enter Control+Enter"
        onClick={onCreate}
      >
        {pending && <Spinner />}
        {pending ? 'Creating…' : createLabel(count)}
        {!pending && (
          <span aria-hidden className="ml-1 text-xs font-normal opacity-60">
            ⌘↵
          </span>
        )}
      </Button>
    </div>
  )
}

/** What the API refused, in its words, and the way out. */
function Refusal({ error, mask, onStopped }: { error: unknown; mask: boolean; onStopped: () => void }) {
  const code = error instanceof ApiError ? error.code : undefined
  const message = errorMessage(error)
  const running = /at once|running/i.test(message)
  return (
    <div role="alert" className="grid gap-2 rounded-lg bg-destructive-soft/60 px-3 py-2.5">
      <p className="font-medium text-destructive-text">The machine was not created</p>
      <p className="text-pretty text-muted-foreground">{message}</p>
      <div className="flex flex-wrap gap-2 pt-1">
        {mask ? (
          <Button variant="outline" size="sm" onClick={() => void switchMask('off')}>
            Show names
          </Button>
        ) : code === 'quota_exceeded' && running ? (
          <>
            <Button variant="outline" size="sm" asChild>
              <Link to="/machines" search={{ state: 'running' }}>
                Pause a running machine
              </Link>
            </Button>
            <Button variant="outline" size="sm" onClick={onStopped}>
              Create it stopped
            </Button>
          </>
        ) : code === 'quota_exceeded' || code === 'credit_exhausted' || code === 'template_not_allowed' || code === 'spend_limit_reached' ? (
          <>
            <Button variant="outline" size="sm" asChild>
              <Link to="/billing">Change plan</Link>
            </Button>
            {code === 'quota_exceeded' && (
              <Button variant="outline" size="sm" asChild>
                <Link to="/machines" search={{ state: 'stopped' }}>
                  Delete a stopped machine
                </Link>
              </Button>
            )}
          </>
        ) : code === 'no_capacity' ? (
          <Hint>No room for this size now. Try again in a minute, or choose another size.</Hint>
        ) : null}
      </div>
    </div>
  )
}
// The steps of a create, from the operation's phase.
const STEPS = [
  ['accepted', 'Requested'],
  ['scheduling', 'Finding a host'],
  ['booting', 'Booting'],
  ['waiting_ready', 'Starting services'],
  ['ready', 'Ready'],
] as const

function stepOf(op: Schemas['Operation'] | undefined): number {
  if (!op) return 0
  if (op.state === 'succeeded') return STEPS.length
  if (op.state === 'queued') return 1
  const i = STEPS.findIndex(([phase]) => phase === op.phase)
  return i > 0 ? i : 1
}

function Progress({
  results,
  diskGiB,
  onAgain,
}: {
  results: Array<CreateResult>
  diskGiB: number | null
  onAgain: () => void
}) {
  const navigate = useNavigate()
  const started = results.filter((r) => r.operation)
  const failed = results.find((r) => r.error)
  const ops = useQueries({
    queries: started.map((r) => operationQuery(r.operation!.id)),
  })
  const single = started.length === 1 && !failed
  const first = ops[0]?.data ?? started[0]?.operation

  // A machine that succeeded: grow its disk as asked, then open it (one create) or list it.
  const grown = useRef(new Set<string>())
  useEffect(() => {
    ops.forEach((q, i) => {
      const op = q.data
      if (op?.state !== 'succeeded' || grown.current.has(op.machineId)) return
      grown.current.add(op.machineId)
      const name = op.machine?.name ?? started[i].name
      const open = () => {
        if (single) void navigate({ to: '/machines/$id', params: { id: op.machineId } })
      }
      if (diskGiB)
        growDisk(op.machineId, diskGiB).then(() => open(), (e: unknown) => {
          toast.error(`Could not grow the disk of ${name}`, {
            description: `${errorMessage(e)} Grow it in the machine's settings.`,
          })
          open()
        })
      else open()
    })
  }, [ops.map((q) => q.data?.state).join()])

  if (single) {
    const op = first
    const at = stepOf(op)
    const failedOp = op?.state === 'failed'
    const name = op?.machine?.name ?? started[0].name
    return (
      <Card title={failedOp ? `${name} was not created` : at >= STEPS.length ? `${name} is ready` : `Creating ${name}`}>
        <ol className="grid gap-3 px-(--pad) py-4" aria-label="Progress">
          {STEPS.map(([key, label], i) => {
            const state: StepState = i < at ? 'done' : i > at ? 'todo' : failedOp ? 'error' : 'now'
            return (
              <li key={key} className="flex items-center gap-3" aria-current={state === 'now' ? 'step' : undefined}>
                {state === 'now' ? <Spinner className="size-5 text-muted-foreground" /> : <StepMark state={state} n={i + 1} />}
                <span className={state === 'todo' ? 'text-muted-foreground' : undefined}>{label}</span>
                {state === 'done' && <span className="sr-only">(done)</span>}
              </li>
            )
          })}
        </ol>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-subtle px-(--pad) py-3">
          {failedOp ? (
            <div role="alert" className="contents">
              <Hint>{op?.error?.message ?? 'It failed without a reason.'}</Hint>
              <Button variant="outline" onClick={onAgain}>
                Try again
              </Button>
            </div>
          ) : (
            <>
              <Hint>It opens when it is ready.</Hint>
              <Button variant="outline" asChild>
                <Link to="/machines/$id" params={{ id: started[0].operation!.machineId }}>
                  Open now
                </Link>
              </Button>
            </>
          )}
        </div>
      </Card>
    )
  }

  return (
    <Card title={`Creating ${counted(started.length, 'machine')}`}>
      <ul className="divide-y divide-line-subtle">
        {started.map((r, i) => {
          const op = ops[i]?.data ?? r.operation
          const at = stepOf(op)
          const label = op?.state === 'failed' ? 'Failed' : at >= STEPS.length ? 'Ready' : STEPS[at][1]
          return (
            <li key={r.operation!.id} className="flex min-h-(--row-h) items-center justify-between gap-3 px-(--pad)">
              <Link
                to="/machines/$id"
                params={{ id: r.operation!.machineId }}
                className="min-w-0 truncate font-medium hover:underline"
              >
                {op?.machine?.name ?? r.name}
              </Link>
              <span className="flex-none text-muted-foreground">{label}</span>
            </li>
          )
        })}
      </ul>
      {failed && (
        <div role="alert" className="border-t border-line-subtle px-(--pad) py-3">
          <Hint>The others were not created: {errorMessage(failed.error)}</Hint>
        </div>
      )}
      <div className="flex flex-wrap justify-end gap-2 border-t border-line-subtle px-(--pad) py-3">
        <Button variant="ghost" onClick={onAgain}>
          Create more
        </Button>
        <Button variant="outline" asChild>
          <Link to="/machines">Go to Machines</Link>
        </Button>
      </div>
    </Card>
  )
}
