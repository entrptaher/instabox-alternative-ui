// New machine (page type 4, made of tiles): the system in the toolbar; the
// size as cards with their price; the template or snapshot, searchable; the
// name, how many, and the outbound network; the advanced settings; and a
// review that follows every choice, with the price while it runs and a month
// at the chosen auto-pause. After the create the review follows the
// operation's steps, and the new machine opens when it is ready.
import { useQuery, useQueries } from '@tanstack/react-query'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { Check, Minus, Plus, Rocket, X } from 'lucide-react'
import { RadioGroup } from 'radix-ui'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type * as React from 'react'
import { toast } from 'sonner'
import {
  Empty,
  ErrorNote,
  Field,
  Fields,
  FilterInput,
  Hint,
  Kbd,
  Page,
  PageHeader,
  SettingRow,
  SettingRows,
  SkeletonFields,
  SkeletonRows,
  Spinner,
  Time,
  Toolbar,
  ToolbarEnd,
} from '#/components/kit'
import { Tile, Tiles, TilesMenu, useTiles } from '#/components/tiles'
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
import type { System } from '#/lib/systems'
import type { TileSpec } from '#/components/tiles'

interface NewMachineSearch {
  template?: string
  snapshot?: string
  system?: System
}

export const Route = createFileRoute('/_app/machines/new')({
  validateSearch: (search: Record<string, unknown>): NewMachineSearch => ({
    template: typeof search.template === 'string' && search.template ? search.template : undefined,
    snapshot: typeof search.snapshot === 'string' && search.snapshot ? search.snapshot : undefined,
    system: SYSTEMS.includes(search.system as System) ? (search.system as System) : undefined,
  }),
  loader: loadNewMachine,
  head: () => ({ meta: [{ title: 'New machine · instabox' }] }),
  component: NewMachinePage,
})

// Three columns on a wide frame, read from the left to the right as the
// decisions come: the size, the name and network, the labels and secrets;
// the template or snapshot; the review, then how it pauses and its disk.
const TILES = [
  { id: 'size', title: 'Size', size: 'fit', span: 4 },
  { id: 'machine', title: 'Name and network', size: 'fit', span: 4 },
  { id: 'extras', title: 'Labels and secrets', size: 'fit', span: 4 },
  { id: 'source', title: 'Template or snapshot', size: 'fit', column: 1, span: 4, grow: true },
  { id: 'review', title: 'Review', size: 'fit', column: 2, span: 4 },
  { id: 'advanced', title: 'Pause, runtime and disk', size: 'fit', column: 2, span: 4 },
] as const satisfies ReadonlyArray<TileSpec>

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
  const tiles = useTiles('newmachine', TILES)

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
  const size = sizes.find((s) => s.key === chosenSize) ?? sizes[0]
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

  const nameError = name && !NAME.test(name) ? 'Use 1 to 63 lowercase letters, digits or hyphens, starting with a letter or a digit.' : null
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

  const blocked: string | null = mask
    ? 'Nothing can be created while names are masked.'
    : !chosenTemplate && !chosenSnapshot
      ? templates.isPending
        ? 'The templates are loading.'
        : `This workspace has no ${SYSTEM_LABEL[system]} template.`
      : !size
        ? 'This workspace has no size for it.'
        : nameError
          ? 'The name is not valid.'
          : taken
            ? `A machine named ${taken} exists.`
            : badLabel
              ? 'A label key is not valid.'
              : overLimit
                ? `The plan has at most ${limits!.maxMachines} ${limits!.maxMachines === 1 ? 'machine' : 'machines'}; this workspace has ${machineCount}.`
                : system === 'macos' && chosenTemplate?.minimumLease && !lease
                  ? 'Accept the Mac lease first.'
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
    navigate({ to: '/machines/new', search: next === 'linux' ? {} : { system: next }, replace: true })
  }

  const loading = templates.isPending || (detail.isPending && !detail.data)
  const total = size ? price(system, size, gpus, chosenTemplate, rates, free).total : null

  return (
    <Page>
      <PageHeader title="New machine" />
      <Toolbar>
        <ToggleGroup
          type="single"
          variant="outline"
          aria-label="System"
          value={system}
          onValueChange={(v) => v && changeSystem(v as System)}
          className="w-full sm:w-auto [&>*]:flex-auto sm:[&>*]:flex-none"
        >
          {SYSTEMS.map((s) => {
            const Icon = SYSTEM_ICON[s]
            return (
              <ToggleGroupItem key={s} value={s} aria-label={SYSTEM_LABEL[s]}>
                <Icon aria-hidden />
                {SYSTEM_LABEL[s]}
              </ToggleGroupItem>
            )
          })}
        </ToggleGroup>
        <ToolbarEnd>
          <TilesMenu tiles={tiles} />
        </ToolbarEnd>
      </Toolbar>

      <Tiles tiles={tiles}>
        <Tile id="size">
          {loading ? (
            <SkeletonCards />
          ) : templates.isError ? (
            <ErrorNote error={templates.error} onRetry={() => templates.refetch()} />
          ) : (
            <SizeTile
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
            />
          )}
        </Tile>

        <Tile id="machine">
          <MachineTile
            name={name}
            onName={setName}
            nameError={nameError ?? (taken ? `A machine named ${taken} exists in this workspace.` : null)}
            count={count}
            onCount={setCount}
            names={names}
            network={network}
            onNetwork={setNetwork}
            allow={allow}
            onAllow={setAllow}
            networkAllowed={networkAllowed}
            networkReason={
              !me.networkPolicy
                ? 'This instabox server offers no network policies.'
                : `Only a Linux machine takes a network policy; a ${SYSTEM_LABEL[system]} machine connects anywhere.`
            }
            onSubmit={submit}
          />
        </Tile>

        <Tile id="source">
          <SourceTile
            tab={sourceTab}
            onTab={setSourceTab}
            system={system}
            templates={ofSystem}
            templatesState={templates}
            snapshots={snapshotsOfSystem}
            snapshotsState={snapshots}
            machines={machines.data ?? []}
            value={chosenSnapshot ? { kind: 'snapshot', id: chosenSnapshot.id } : chosenTemplate ? { kind: 'template', id: chosenTemplate.id } : null}
            onChange={(s) => {
              setSource(s)
              setChosenSize(null)
            }}
          />
        </Tile>

        <Tile id="review" action={started.length > 0 ? undefined : total !== null ? perHour(total) : undefined}>
          {started.length > 0 ? (
            <Progress
              results={results!}
              diskGiB={diskGiB > baseDisk ? diskGiB : null}
              onAgain={() => {
                setResults(null)
                create.reset()
              }}
            />
          ) : loading ? (
            <SkeletonFields rows={8} />
          ) : (
            <Review
              system={system}
              template={chosenTemplate}
              snapshot={chosenSnapshot}
              size={size}
              gpus={gpus}
              diskGiB={diskGiB}
              names={names}
              count={count}
              network={networkAllowed ? network : 'open'}
              idle={free ? 1800 : idle}
              rates={rates}
              useHours={useHours}
              onUseHours={setUseHours}
              org={org}
              machineCount={machineCount}
              lease={lease}
              onLease={setLease}
              blocked={blocked}
              mask={mask}
              pending={create.isPending}
              refused={refused?.error}
              stopped={stopped}
              onStopped={setStopped}
              onCreate={submit}
            />
          )}
        </Tile>

        <Tile id="advanced">
          <AdvancedTile
            part="lifecycle"
            org={org}
            free={free}
            system={system}
            idle={idle}
            onIdle={setIdle}
            idleChoices={idleChoices}
            maxRun={maxRun}
            onMaxRun={setMaxRun}
            baseDisk={baseDisk}
            disk={diskGiB}
            onDisk={setDisk}
            labels={labels}
            onLabels={setLabels}
            secrets={secrets}
            chosenSecrets={chosenSecrets}
            onSecrets={setChosenSecrets}
          />
        </Tile>
        <Tile id="extras">
          <AdvancedTile
            part="extras"
            org={org}
            free={free}
            system={system}
            idle={idle}
            onIdle={setIdle}
            idleChoices={idleChoices}
            maxRun={maxRun}
            onMaxRun={setMaxRun}
            baseDisk={baseDisk}
            disk={diskGiB}
            onDisk={setDisk}
            labels={labels}
            onLabels={setLabels}
            secrets={secrets}
            chosenSecrets={chosenSecrets}
            onSecrets={setChosenSecrets}
          />
        </Tile>
      </Tiles>

      {/* On a phone the price and the create stay at the foot of the screen. */}
      {started.length === 0 && (
        <div className="sticky bottom-0 z-20 -mx-4 mt-6 flex items-center justify-between gap-3 border-t border-border bg-card px-4 py-3 md:hidden">
          <span className="min-w-0 truncate tabular-nums">
            {total !== null ? `${perHour(total)} while it runs` : 'No price from the API'}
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

/** "$0.034/hr", or "Free" for a machine that is never billed. */
const perHour = (amount: number) => (amount === 0 ? 'Free' : `${hourly(amount)}/hr`)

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
  return plan.map((s, i) =>
    option({ ...s, persistentDiskGiB: snapshot?.defaultSpec?.persistentDiskGiB ?? s.persistentDiskGiB }, i),
  )
}

interface Price {
  parts: Array<{ label: string; amount: number | null }>
  total: number | null
  /** What the price is made of, in one sentence. */
  note: string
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
      note: 'A machine of the free plan is never billed; its running time a month is limited.',
    }
  const n = size.gpu ? gpus : 1
  const vcpus = size.spec.vcpus * n
  const memGiB = (size.spec.memMiB * n) / 1024
  if (system === 'macos' && template?.minimumLease) {
    const lease = template.minimumLease
    return {
      parts: [{ label: 'Mac lease', amount: lease.hourUSD }],
      total: lease.hourUSD,
      note: `The Mac's price per hour is all in: its vCPUs and memory are not billed on top.`,
    }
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
    note: rates
      ? `vCPU and memory at this month's rates: ${hourly(rates.vcpuHour)} a vCPU-hour, ${hourly(rates.memGiBHour)} a GB-hour.`
      : 'The API gives no vCPU or memory price until this workspace has run a machine this month.',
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
// The size tile.

function SizeTile({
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
}) {
  if (!template)
    return (
      <Empty title={`No ${SYSTEM_LABEL[system]} template`}>
        This workspace cannot create a {SYSTEM_LABEL[system]} machine.
      </Empty>
    )
  const chosen = sizes.find((s) => s.key === value)
  const larger = (me.plans ?? []).filter((p) => p.maxVCPUs > (org.limits?.maxVCPUs ?? Infinity))
  return (
    <div className="flex flex-col gap-3 p-(--pad)">
      <RadioGroup.Root
        aria-label="Size"
        value={value}
        onValueChange={onChange}
        onKeyDownCapture={arrowKeys(onChange)}
        className="grid grid-cols-1 gap-2 @xs/tile:grid-cols-2"
      >
        {sizes.map((s) => {
          const p = price(system, s, s.gpu ? gpus : 1, template, rates, org.tier === 'free')
          return (
            <RadioGroup.Item
              key={s.key}
              value={s.key}
              className="group/size flex min-h-24 flex-col gap-1 rounded-lg bg-background px-3 py-2.5 text-left shadow-[inset_0_0_0_1px_var(--color-input)] transition-colors hover:bg-accent/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand data-[state=checked]:bg-accent data-[state=checked]:shadow-[inset_0_0_0_1px_var(--color-foreground)]"
            >
              <span className="flex items-start justify-between gap-2">
                <span className="min-w-0 font-medium">
                  {s.gpu ? s.gpu.model : specLabel(s.spec)}
                </span>
                <span
                  aria-hidden
                  className="mt-0.5 flex size-4 flex-none items-center justify-center rounded-full border border-line-strong group-data-[state=checked]/size:border-brand group-data-[state=checked]/size:bg-brand"
                >
                  <span className="size-1.5 rounded-full bg-background opacity-0 group-data-[state=checked]/size:opacity-100" />
                </span>
              </span>
              <span className="text-xs text-muted-foreground tabular-nums">
                {s.gpu ? (
                  <>
                    <span className="block">{s.gpu.memGiB} GB GPU memory</span>
                    <span className="block">{specLabel(s.spec)} a GPU</span>
                  </>
                ) : (
                  `${s.spec.persistentDiskGiB} GB disk`
                )}
              </span>
              <span className="mt-auto flex items-end justify-between gap-2 pt-1">
                <span className="text-xs text-muted-foreground">
                  {availability(s)}
                </span>
                <span className="text-right tabular-nums">
                  {p.total === 0 ? (
                    'Free'
                  ) : p.total !== null ? (
                    <>
                      {hourly(p.total)}
                      <span className="text-xs text-muted-foreground">/hr</span>
                    </>
                  ) : (
                    <span className="text-xs text-muted-foreground">No price</span>
                  )}
                </span>
              </span>
            </RadioGroup.Item>
          )
        })}
      </RadioGroup.Root>

      {chosen?.gpu && (
        <SettingRows>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-muted-foreground">GPUs</span>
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
          </div>
        </SettingRows>
      )}
      {chosen?.gpu && (chosen.gpu.queued ?? 0) > 0 && (
        <label className="flex items-start gap-2">
          <Checkbox checked={queue} onCheckedChange={(v) => onQueue(v === true)} className="mt-0.5" />
          <span>
            Wait in line for a GPU
            <Hint>
              {chosen.gpu.queued} requests for a {chosen.gpu.model} wait now: without a place in line the
              create is refused.
            </Hint>
          </span>
        </label>
      )}
      <SizeHint system={system} template={template} snapshot={snapshot} org={org} larger={larger} />
    </div>
  )
}

function availability(s: SizeOption) {
  if (s.gpu) {
    const queued = s.gpu.queued ?? 0
    return queued > 0 ? `${queued} in line` : s.gpu.queued === 0 ? 'No line' : ''
  }
  return s.fast ? 'Starts fast' : s.isDefault ? 'Default' : ''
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
  if (system === 'macos' && template.minimumLease)
    return (
      <Hint>
        A macOS machine leases a whole Mac for at least {template.minimumLease.hours} hours:{' '}
        {usd(template.minimumLease.minimumUSD)}, whatever the machine does.
      </Hint>
    )
  if (system === 'gpu' && org.tier === 'free')
    return (
      <Hint>
        GPU machines are for paid plans. <Link to="/billing" className="text-brand hover:underline">Change the plan</Link>
      </Hint>
    )
  if (snapshot?.sizeLocked)
    return <Hint>A machine from this snapshot keeps the size of the machine it was saved from.</Hint>
  if (template.ownSize) return <Hint>This template has its own size.</Hint>
  if (system === 'linux' && larger.length > 0)
    return (
      <Hint>
        Up to {larger[larger.length - 1].maxVCPUs} vCPU with the {capitalize(larger[larger.length - 1].tier)} plan.{' '}
        <Link to="/billing" className="text-brand hover:underline">
          Plans
        </Link>
      </Hint>
    )
  return null
}

function SkeletonCards() {
  return (
    <div aria-hidden className="grid grid-cols-1 gap-2 p-(--pad) @xs/tile:grid-cols-2">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-24 rounded-lg bg-background shadow-[inset_0_0_0_1px_var(--color-input)]" />
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Name, count and the outbound network.

function MachineTile({
  name,
  onName,
  nameError,
  count,
  onCount,
  names,
  network,
  onNetwork,
  allow,
  onAllow,
  networkAllowed,
  networkReason,
  onSubmit,
}: {
  name: string
  onName: (v: string) => void
  nameError: string | null
  count: number
  onCount: (n: number) => void
  names: Array<string>
  network: 'open' | 'restricted'
  onNetwork: (v: 'open' | 'restricted') => void
  allow: string
  onAllow: (v: string) => void
  networkAllowed: boolean
  networkReason: string
  onSubmit: () => void
}) {
  const id = useId()
  return (
    <SettingRows>
      <div className="grid gap-2 px-(--pad) py-3">
        <label htmlFor={`${id}-name`} className="font-medium">
          Name <span className="font-normal text-subtle-foreground">optional</span>
        </label>
        <Input
          id={`${id}-name`}
          value={name}
          onChange={(e) => onName(e.target.value.toLowerCase())}
          onKeyDown={(e) => e.key === 'Enter' && onSubmit()}
          placeholder="The API names it box-…"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={Boolean(nameError)}
          aria-describedby={nameError ? `${id}-name-error` : undefined}
        />
        {nameError && (
          <p id={`${id}-name-error`} className="text-xs text-destructive-text">
            {nameError}
          </p>
        )}
      </div>
      <SettingRow
        label="How many"
        hint={
          count > 1
            ? names.length > 0
              ? `${names[0]} to ${names[names.length - 1]}`
              : 'Each gets a name from the API.'
            : undefined
        }
      >
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="One machine less"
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
            aria-label="One machine more"
            disabled={count >= MAX_COUNT}
            onClick={() => onCount(count + 1)}
          >
            <Plus aria-hidden />
          </Button>
        </div>
      </SettingRow>
      <SettingRow
        label="Outbound network"
        htmlFor={`${id}-net`}
        hint={
          networkAllowed
            ? network === 'open'
              ? 'The machine can connect anywhere. You can limit it later in its settings.'
              : 'The machine connects only to the hosts and address ranges you list, from its first boot.'
            : networkReason
        }
      >
        <Select
          value={networkAllowed ? network : 'open'}
          onValueChange={(v) => onNetwork(v as 'open' | 'restricted')}
          disabled={!networkAllowed}
        >
          <SelectTrigger id={`${id}-net`} className="w-full sm:w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="end">
            <SelectItem value="open">Open</SelectItem>
            <SelectItem value="restricted">Restricted</SelectItem>
          </SelectContent>
        </Select>
      </SettingRow>
      {networkAllowed && network === 'restricted' && (
        <div className="grid gap-2 px-(--pad) py-3">
          <label htmlFor={`${id}-allow`} className="font-medium">
            Allowed hosts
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
          <Hint>One name or address range a line. With none, the machine connects to nothing.</Hint>
        </div>
      )}
    </SettingRows>
  )
}

// ---------------------------------------------------------------------------
// Template or snapshot.

function SourceTile({
  tab,
  onTab,
  system,
  templates,
  templatesState,
  snapshots,
  snapshotsState,
  machines,
  value,
  onChange,
}: {
  tab: 'templates' | 'snapshots'
  onTab: (tab: 'templates' | 'snapshots') => void
  system: System
  templates: Array<Template>
  templatesState: { isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown }
  snapshots: Array<Snapshot>
  snapshotsState: { isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown }
  machines: Array<Machine>
  value: Source | null
  onChange: (s: Source) => void
}) {
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()

  // How many machines each source made, and the newest: what "last used" means here.
  const use = useMemo(() => {
    const map = new Map<string, { count: number; last: string }>()
    for (const m of machines) {
      for (const key of [`t:${m.template.id}`, m.snapshot ? `s:${m.snapshot.id}` : null]) {
        if (!key) continue
        const was = map.get(key)
        map.set(key, {
          count: (was?.count ?? 0) + 1,
          last: !was || m.createdAt > was.last ? m.createdAt : was.last,
        })
      }
    }
    return map
  }, [machines])
  const machineName = useMemo(() => new Map(machines.map((m) => [m.id, m.name])), [machines])

  const shownTemplates = templates.filter(
    (t) => !q || t.id.includes(q) || (t.description ?? '').toLowerCase().includes(q),
  )
  const shownSnapshots = snapshots.filter(
    (s) => !q || s.name.toLowerCase().includes(q) || s.template.id.includes(q),
  )
  const radioValue = value ? `${value.kind}:${value.id}` : ''

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-col gap-2 border-b border-border px-(--pad) py-2.5 @md/tile:flex-row">
        <ToggleGroup
          type="single"
          variant="outline"
          aria-label="Start from"
          value={tab}
          onValueChange={(v) => v && onTab(v as typeof tab)}
          className="w-full flex-none @md/tile:w-auto [&>*]:flex-auto"
        >
          <ToggleGroupItem value="templates">
            Templates
            <span className="text-xs font-normal text-subtle-foreground tabular-nums">{templates.length}</span>
          </ToggleGroupItem>
          <ToggleGroupItem value="snapshots">
            Snapshots
            <span className="text-xs font-normal text-subtle-foreground tabular-nums">{snapshots.length}</span>
          </ToggleGroupItem>
        </ToggleGroup>
        <FilterInput
          aria-label={tab === 'templates' ? 'Search templates' : 'Search snapshots'}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="min-w-0 sm:w-full @md/tile:flex-1"
        />
      </div>
      <div className="max-h-[36rem] min-h-44 flex-1 overflow-y-auto">
        {tab === 'templates' ? (
          templatesState.isPending ? (
            <SkeletonRows rows={5} />
          ) : templatesState.isError ? (
            <ErrorNote error={templatesState.error} onRetry={() => templatesState.refetch()} />
          ) : shownTemplates.length === 0 ? (
            <Empty title={templates.length ? 'No template matches' : `No ${SYSTEM_LABEL[system]} template`}>
              {templates.length > 0 && (
                <Button variant="outline" className="mt-3" onClick={() => setQuery('')}>
                  Clear the search
                </Button>
              )}
            </Empty>
          ) : (
            <RadioGroup.Root
              aria-label="Template"
              value={radioValue}
              onValueChange={(v) => onChange({ kind: 'template', id: v.slice('template:'.length) })}
              onKeyDownCapture={arrowKeys((v) => onChange({ kind: 'template', id: v.slice('template:'.length) }))}
              className="divide-y divide-line-subtle"
            >
              {shownTemplates.map((t) => {
                const u = use.get(`t:${t.id}`)
                return (
                  <SourceRow
                    key={t.id}
                    value={`template:${t.id}`}
                    title={t.id}
                    detail={t.description}
                    meta={
                      u ? `${u.count} ${u.count === 1 ? 'machine' : 'machines'}` : t.default ? 'Default' : undefined
                    }
                    time={u?.last}
                  />
                )
              })}
            </RadioGroup.Root>
          )
        ) : snapshotsState.isPending ? (
          <SkeletonRows rows={5} />
        ) : snapshotsState.isError ? (
          <ErrorNote error={snapshotsState.error} onRetry={() => snapshotsState.refetch()} />
        ) : shownSnapshots.length === 0 ? (
          <Empty title={snapshots.length ? 'No snapshot matches' : `No ${SYSTEM_LABEL[system]} snapshot`}>
            {snapshots.length > 0 ? (
              <Button variant="outline" className="mt-3" onClick={() => setQuery('')}>
                Clear the search
              </Button>
            ) : (
              'Save one from a machine’s page.'
            )}
          </Empty>
        ) : (
          <RadioGroup.Root
            aria-label="Snapshot"
            value={radioValue}
            onValueChange={(v) => onChange({ kind: 'snapshot', id: v.slice('snapshot:'.length) })}
            onKeyDownCapture={arrowKeys((v) => onChange({ kind: 'snapshot', id: v.slice('snapshot:'.length) }))}
            className="divide-y divide-line-subtle"
          >
            {shownSnapshots.map((s) => {
              const u = use.get(`s:${s.id}`)
              const from = machineName.get(s.sourceMachineId)
              return (
                <SourceRow
                  key={s.id}
                  value={`snapshot:${s.id}`}
                  title={s.name}
                  detail={`${s.template.id}${from ? ` · from ${from}` : ''}`}
                  meta={u ? `${u.count} ${u.count === 1 ? 'machine' : 'machines'}` : undefined}
                  time={u?.last ?? s.createdAt}
                />
              )
            })}
          </RadioGroup.Root>
        )}
      </div>
    </div>
  )
}

function SourceRow({
  value,
  title,
  detail,
  meta,
  time,
}: {
  value: string
  title: string
  detail?: string
  meta?: string
  time?: string
}) {
  return (
    <RadioGroup.Item
      value={value}
      className="group/src flex w-full items-center gap-3 px-(--pad) py-2 text-left transition-colors hover:bg-accent/60 focus-visible:-outline-offset-2 focus-visible:outline-2 focus-visible:outline-brand data-[state=checked]:bg-accent"
    >
      <span
        aria-hidden
        className="flex size-4 flex-none items-center justify-center rounded-full border border-line-strong group-data-[state=checked]/src:border-brand group-data-[state=checked]/src:bg-brand"
      >
        <span className="size-1.5 rounded-full bg-background opacity-0 group-data-[state=checked]/src:opacity-100" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{title}</span>
        {detail && <span className="block truncate text-xs text-muted-foreground">{detail}</span>}
      </span>
      <span className="flex-none text-right text-xs text-muted-foreground tabular-nums">
        {meta && <span className="block">{meta}</span>}
        {time && (
          <span className="block text-subtle-foreground">
            <Time iso={time} />
          </span>
        )}
      </span>
    </RadioGroup.Item>
  )
}

// ---------------------------------------------------------------------------
// Advanced settings.

const MAX_RUN = [
  [-1, 'No limit'],
  [60, '1 hour'],
  [120, '2 hours'],
  [240, '4 hours'],
  [480, '8 hours'],
  [1440, '24 hours'],
] as const

function AdvancedTile({
  part,
  org,
  free,
  system,
  idle,
  onIdle,
  idleChoices,
  maxRun,
  onMaxRun,
  baseDisk,
  disk,
  onDisk,
  labels,
  onLabels,
  secrets,
  chosenSecrets,
  onSecrets,
}: {
  /** `lifecycle`: auto-pause, max runtime, disk. `extras`: labels and secrets. */
  part: 'lifecycle' | 'extras'
  org: Org
  free: boolean
  system: System
  idle: number
  onIdle: (s: number) => void
  idleChoices: Array<number>
  maxRun: number
  onMaxRun: (m: number) => void
  baseDisk: number
  disk: number
  onDisk: (g: number) => void
  labels: Array<[string, string]>
  onLabels: (l: Array<[string, string]>) => void
  secrets: { data?: Array<Schemas['Secret']>; isPending: boolean; isError: boolean; error: unknown }
  chosenSecrets: ReadonlySet<string>
  onSecrets: (s: ReadonlySet<string>) => void
}) {
  const id = useId()
  const maxDisk = org.limits?.maxDiskGiB || 1024
  const disks = [baseDisk, 50, 100, 200, 500, 1024].filter((g, i) => i === 0 || (g > baseDisk && g <= maxDisk))
  const secretsWork = system !== 'windows'
  if (part === 'lifecycle')
    return (
    <SettingRows>
      <SettingRow
        label="Auto-pause"
        htmlFor={`${id}-idle`}
        hint={
          system === 'macos'
            ? 'A macOS machine cannot pause: stop it to end its run.'
            : free
              ? 'A machine of the free plan pauses after 30 min idle.'
              : 'Idle: no agent at work, no terminal or SSH traffic, no CPU load.'
        }
      >
        <Select value={String(free ? 1800 : idle)} onValueChange={(v) => onIdle(Number(v))} disabled={free || system === 'macos'}>
          <SelectTrigger id={`${id}-idle`} className="w-full sm:w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="end">
            {(free ? [1800] : idleChoices).map((s) => (
              <SelectItem key={s} value={String(s)}>
                {autoPauseLabel(s)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </SettingRow>
      <SettingRow
        label="Max runtime"
        htmlFor={`${id}-run`}
        hint={free ? 'The free plan sets it: 2 to 8 hours, growing with use.' : 'The machine pauses after this much running, idle or not.'}
      >
        <Select value={String(maxRun)} onValueChange={(v) => onMaxRun(Number(v))} disabled={free}>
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
      </SettingRow>
      <SettingRow
        label="Disk"
        htmlFor={`${id}-disk`}
        hint={
          disks.length > 1
            ? disk > baseDisk
              ? `It is made at ${baseDisk} GB and grows to ${disk} GB once it runs.`
              : `Up to ${maxDisk} GB on this plan.`
            : free
              ? 'The disk of the free plan does not grow.'
              : undefined
        }
      >
        <Select value={String(disk)} onValueChange={(v) => onDisk(Number(v))} disabled={disks.length < 2}>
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
      </SettingRow>
    </SettingRows>
    )
  return (
    <SettingRows>
      <div className="grid gap-2 px-(--pad) py-3">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium">Labels</span>
          <Button variant="ghost" size="sm" onClick={() => onLabels([...labels, ['', '']])}>
            <Plus aria-hidden />
            Add a label
          </Button>
        </div>
        {labels.length === 0 ? (
          <Hint>Labels group machines in the list and in Usage.</Hint>
        ) : (
          labels.map(([k, v], i) => (
            <div key={i} className="flex items-center gap-2">
              <Input
                aria-label={`Key of label ${i + 1}`}
                placeholder="app"
                value={k}
                aria-invalid={Boolean(k) && !LABEL_KEY.test(k)}
                onChange={(e) => onLabels(labels.map((l, j) => (j === i ? [e.target.value, l[1]] : l)))}
                className="min-w-0 flex-1 font-mono"
              />
              <Input
                aria-label={`Value of label ${i + 1}`}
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
          ))
        )}
      </div>
      <div className="grid gap-2 px-(--pad) py-3">
        <span className="font-medium">Secrets</span>
        {!secretsWork ? (
          <Hint>A Windows machine takes no secrets.</Hint>
        ) : secrets.isPending ? (
          <SkeletonRows rows={2} />
        ) : secrets.isError ? (
          <Hint>{errorMessage(secrets.error)}</Hint>
        ) : !secrets.data?.length ? (
          <Hint>
            This workspace has no secrets. <Link to="/secrets" className="text-brand hover:underline">Add one</Link>
          </Hint>
        ) : (
          <ul className="grid gap-1.5">
            {secrets.data.map((s) => (
              <li key={s.id}>
                <label className="flex items-center gap-2">
                  <Checkbox
                    checked={chosenSecrets.has(s.name)}
                    onCheckedChange={(on) => {
                      const next = new Set(chosenSecrets)
                      if (on === true) next.add(s.name)
                      else next.delete(s.name)
                      onSecrets(next)
                    }}
                  />
                  <span className="min-w-0 flex-1 truncate font-mono">{s.name}</span>
                  <span className="flex-none text-xs text-muted-foreground">
                    {s.delivery === 'env' ? 'Variable' : s.hosts.length ? s.hosts[0] + (s.hosts.length > 1 ? ` +${s.hosts.length - 1}` : '') : 'Proxy'}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </div>
    </SettingRows>
  )
}

// ---------------------------------------------------------------------------
// The review, the create, and what the API answered.

function Review({
  system,
  template,
  snapshot,
  size,
  gpus,
  diskGiB,
  names,
  count,
  network,
  idle,
  rates,
  useHours,
  onUseHours,
  org,
  machineCount,
  lease,
  onLease,
  blocked,
  mask,
  pending,
  refused,
  stopped,
  onStopped,
  onCreate,
}: {
  system: System
  template: Template | undefined
  snapshot: Snapshot | undefined
  size: SizeOption | undefined
  gpus: number
  diskGiB: number
  names: Array<string>
  count: number
  network: 'open' | 'restricted'
  idle: number
  rates: Rates | null
  useHours: string
  onUseHours: (v: string) => void
  org: Org
  machineCount: number
  lease: boolean
  onLease: (v: boolean) => void
  blocked: string | null
  mask: boolean
  pending: boolean
  refused: unknown
  stopped: boolean
  onStopped: (v: boolean) => void
  onCreate: () => void
}) {
  const id = useId()
  const SystemIcon = SYSTEM_ICON[system]
  const p = size ? price(system, size, gpus, template, rates, org.tier === 'free') : null
  const limits = org.limits
  // A month: the hours of use on working days, then the idle time until it pauses; always on without auto-pause.
  const always = idle === 0 || useHours === '24'
  const hours = always ? MONTH_HOURS : DAYS * (Number(useHours) + idle / 3600)
  const lease24 = system === 'macos' && template?.minimumLease
  const monthCompute = p?.total != null ? p.total * hours * count : null
  const monthDisk = rates?.diskGiBHour != null ? diskGiB * rates.diskGiBHour * MONTH_HOURS * count : null
  const [showStopped, setShowStopped] = useState(false)

  return (
    <div className="flex flex-col">
      <Fields className="[--field-label:7rem]">
        <Field label="System">
          <SystemIcon aria-hidden className="size-4 flex-none text-muted-foreground" />
          {SYSTEM_LABEL[system]}
        </Field>
        <Field label={snapshot ? 'Snapshot' : 'Template'}>
          <span className="truncate">{snapshot?.name ?? template?.id ?? '—'}</span>
        </Field>
        <Field label="Size">
          <span className="truncate tabular-nums" title={size ? specLabel(size.spec) : undefined}>
            {size
              ? `${size.gpu ? `${gpus} × ${size.gpu.type.toUpperCase()} · ` : ''}${specLabel({ vcpus: size.spec.vcpus * (size.gpu ? gpus : 1), memMiB: size.spec.memMiB * (size.gpu ? gpus : 1) })} · ${diskGiB} GB`
              : '—'}
          </span>
        </Field>
        <Field label={count > 1 ? 'Names' : 'Name'}>
          <span className="truncate">
            {names.length === 0
              ? count > 1
                ? `${count} names from the API`
                : 'From the API'
              : names.length > 1
                ? `${names[0]} … ${names[names.length - 1]}`
                : names[0]}
          </span>
        </Field>
        <Field label="Network">{network === 'open' ? 'Open' : 'Restricted'}</Field>
        <Field label="Auto-pause">{system === 'macos' ? 'A Mac does not pause' : autoPauseLabel(idle)}</Field>
      </Fields>

      <div className="border-t border-border">
        <Fields>
          {p?.parts.map((part) => (
            <Field key={part.label} label={part.label} numeric>
              {part.amount !== null ? `${hourly(part.amount)}/hr` : <span className="text-muted-foreground">No price</span>}
            </Field>
          ))}
        </Fields>
        <div className="flex items-baseline justify-between gap-4 border-t border-line-subtle px-(--pad) py-3">
          <span className="text-muted-foreground">
            Price while running{count > 1 ? `, ${count} machines` : ''}
          </span>
          <span className="text-2xl/8 font-normal tracking-[-0.035em] tabular-nums">
            {p?.total === 0 ? (
              'Free'
            ) : p?.total != null ? (
              <>
                {hourly(p.total * count)}
                <span className="text-xs text-muted-foreground">/hr</span>
              </>
            ) : (
              <span className="text-base text-muted-foreground">No price</span>
            )}
          </span>
        </div>
      </div>

      <div className="grid gap-3 border-t border-border px-(--pad) py-3">
        {lease24 && (
          <label className="flex items-start gap-2">
            <Checkbox checked={lease} onCheckedChange={(v) => onLease(v === true)} className="mt-0.5" />
            <span>
              Lease a Mac for at least {template!.minimumLease!.hours} hours ({usd(template!.minimumLease!.minimumUSD)})
            </span>
          </label>
        )}
        {(stopped || showStopped) && (
          <label className="flex items-start gap-2">
            <Checkbox checked={stopped} onCheckedChange={(v) => onStopped(v === true)} className="mt-0.5" />
            <span>Create it stopped: start it when you need it</span>
          </label>
        )}
        {refused !== undefined && !pending && (
          <Refusal
            error={refused}
            mask={mask}
            onStopped={() => {
              setShowStopped(true)
              onStopped(true)
            }}
          />
        )}
        {blocked && !(refused !== undefined && !pending) && (
          <div role="status" className="grid gap-2">
            <Hint>{blocked}</Hint>
            {mask && (
              <Button variant="outline" className="justify-self-start" onClick={() => void switchMask('off')}>
                Show real names
              </Button>
            )}
            {!mask && blocked.startsWith('The plan has at most') && (
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" asChild>
                  <Link to="/machines">Delete a machine</Link>
                </Button>
                <Button variant="outline" asChild>
                  <Link to="/billing">Change the plan</Link>
                </Button>
              </div>
            )}
          </div>
        )}
        <div className="flex items-center gap-3 max-md:hidden">
          <Button
            className="flex-1"
            disabled={Boolean(blocked) || pending}
            aria-busy={pending}
            aria-keyshortcuts="Meta+Enter Control+Enter"
            onClick={onCreate}
          >
            {pending ? <Spinner /> : <Rocket aria-hidden />}
            {pending ? 'Creating…' : createLabel(count)}
          </Button>
          <span className="flex flex-none items-center gap-1 text-xs text-subtle-foreground">
            <Kbd>⌘</Kbd>
            <Kbd>↵</Kbd>
          </span>
        </div>
      </div>
      <div className="border-t border-border">
        <div className="grid gap-2 px-(--pad) py-3">
          <div className="flex items-center justify-between gap-4">
            <label htmlFor={`${id}-use`} className="text-muted-foreground">
              A month
            </label>
            <span className="tabular-nums">
              {lease24 ? (
                `${usd(template!.minimumLease!.minimumUSD * count)} at least`
              ) : monthCompute !== null ? (
                `about ${usd(monthCompute + (monthDisk ?? 0))}`
              ) : (
                <span className="text-muted-foreground">No price</span>
              )}
            </span>
          </div>
          {!lease24 && (
            <div className="flex items-center justify-between gap-3">
              <Hint>
                {always
                  ? `Running all month: ${idle === 0 ? 'auto-pause is off' : 'in use all day'}.`
                  : `${useHours} h of use on ${DAYS} working days, then ${autoPauseLabel(idle).toLowerCase().replace('after ', '')} until it pauses.`}
                {monthDisk !== null && ` Disk ${usd(monthDisk)}, billed only past the plan's ${rates?.includedDiskGiB ?? 0} GB for all machines.`}
              </Hint>
              <Select value={useHours} onValueChange={onUseHours}>
                <SelectTrigger id={`${id}-use`} size="sm" aria-label="Hours of use a day" className="flex-none">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent align="end">
                  {['2', '4', '8', '12', '24'].map((h) => (
                    <SelectItem key={h} value={h}>
                      {h === '24' ? 'All day' : `${h} h a day`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {p && <Hint>{p.note}</Hint>}
        </div>
        {limits && (
          <Fields className="border-t border-line-subtle">
            <Field label="Machines" numeric>
              {limits.maxMachines ? `${machineCount} / ${limits.maxMachines}` : machineCount}
            </Field>
            {limits.maxRunning > 0 && (
              <Field label="Running now" numeric>
                {`${org.usage?.running ?? 0} / ${limits.maxRunning}`}
              </Field>
            )}
          </Fields>
        )}
            </div>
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
      <p className="font-medium text-destructive-text">The API refused the create</p>
      <p className="text-pretty text-muted-foreground">{message}</p>
      <div className="flex flex-wrap gap-2 pt-1">
        {mask ? (
          <Button variant="outline" size="sm" onClick={() => void switchMask('off')}>
            Show real names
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
              <Link to="/billing">Change the plan</Link>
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
          <Hint>No host has room now. Try again in a minute, or choose another size.</Hint>
        ) : null}
      </div>
    </div>
  )
}

// The steps of a create, from the operation's phase.
const STEPS = [
  ['accepted', 'Accepted'],
  ['scheduling', 'Placing on a host'],
  ['booting', 'Booting'],
  ['waiting_ready', 'Starting its services'],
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
    const step = stepOf(op)
    const failedOp = op?.state === 'failed'
    const name = op?.machine?.name ?? started[0].name
    return (
      <div className="grid gap-4 p-(--pad)">
        <p className="font-medium">
          {failedOp ? `Could not create ${name}` : step >= STEPS.length ? `${name} is ready` : `Creating ${name}`}
        </p>
        <ol className="grid gap-2" aria-label="Steps">
          {STEPS.map(([key, label], i) => {
            const done = i < step
            const now = i === step && !failedOp
            return (
              <li key={key} className="flex items-center gap-3" aria-current={now ? 'step' : undefined}>
                <span
                  aria-hidden
                  className={cn(
                    'flex size-5 flex-none items-center justify-center rounded-full',
                    done ? 'bg-brand text-background' : 'border border-line-strong',
                  )}
                >
                  {done ? (
                    <Check className="size-3" />
                  ) : now ? (
                    <span className="size-2 animate-pulse rounded-full bg-foreground" />
                  ) : null}
                </span>
                <span className={done || now ? 'text-foreground' : 'text-muted-foreground'}>{label}</span>
                {done && <span className="sr-only">(done)</span>}
              </li>
            )
          })}
        </ol>
        {failedOp ? (
          <div role="alert" className="grid gap-2">
            <Hint>{op?.error?.message ?? 'The operation failed.'}</Hint>
            <Button variant="outline" className="justify-self-start" onClick={onAgain}>
              Try again
            </Button>
          </div>
        ) : (
          <>
            <Hint>The machine opens when it is ready; its terminal connects then.</Hint>
            <Button variant="outline" className="justify-self-start" asChild>
              <Link to="/machines/$id" params={{ id: started[0].operation!.machineId }}>
                Open it now
              </Link>
            </Button>
          </>
        )}
      </div>
    )
  }

  return (
    <div className="grid gap-3 p-(--pad)">
      <p className="font-medium">
        Creating {started.length} {started.length === 1 ? 'machine' : 'machines'}
      </p>
      <ul className="divide-y divide-line-subtle">
        {started.map((r, i) => {
          const op = ops[i]?.data ?? r.operation
          const step = stepOf(op)
          const label = op?.state === 'failed' ? 'Failed' : step >= STEPS.length ? 'Ready' : STEPS[step][1]
          return (
            <li key={r.operation!.id} className="flex items-center justify-between gap-3 py-2">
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
        <div role="alert" className="grid gap-2">
          <Hint>The API refused the rest: {errorMessage(failed.error)}</Hint>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" asChild>
          <Link to="/machines">Go to Machines</Link>
        </Button>
        <Button variant="ghost" onClick={onAgain}>
          Create more
        </Button>
      </div>
    </div>
  )
}
