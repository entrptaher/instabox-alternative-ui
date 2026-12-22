import '@fontsource-variable/jetbrains-mono'
import { createFileRoute, useRouteContext } from '@tanstack/react-router'
import { Check } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { CARD, CARD_HEAD, Page, PageHeader, SettingRow, SettingsCard } from '#/components/kit'
import { Sections, sectionOf } from '#/components/sections'
import { Button } from '#/components/ui/button'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import { isArrangement, parseLayouts, storeMany } from '#/lib/layouts'
import { DEFAULT_PREFS, setPrefs, usePrefs } from '#/lib/prefs'
import {
  ANSI,
  SAMPLE_SESSION,
  TERMINAL_FONTS,
  TERMINAL_THEMES,
  THEME_KEYS,
  terminalTheme,
} from '#/lib/terminal-themes'
import { cn } from '#/lib/utils'
import type { KeyboardEvent } from 'react'
import type { Prefs } from '#/lib/prefs'
import type { SampleLine, TerminalTheme } from '#/lib/terminal-themes'

const SECTIONS = [
  { id: 'appearance', label: 'Appearance' },
  { id: 'machines', label: 'Machines' },
  { id: 'terminal', label: 'Terminal' },
  { id: 'desktop', label: 'Desktop' },
  { id: 'reset', label: 'Reset' },
] as const
type SectionId = (typeof SECTIONS)[number]['id']

export const Route = createFileRoute('/_app/preferences')({
  // The first section is the page's own address.
  validateSearch: (search: Record<string, unknown>): { section?: SectionId } => {
    const section = sectionOf(SECTIONS, search.section)
    return section === SECTIONS[0].id ? {} : { section }
  },
  head: () => ({ meta: [{ title: 'Preferences · instabox' }] }),
  component: PreferencesPage,
})

type Terminal = Prefs['terminal']

const change = (patch: Partial<Prefs>) => setPrefs((p) => ({ ...p, ...patch }))
const changeTerminal = (patch: Partial<Terminal>) =>
  setPrefs((p) => ({ ...p, terminal: { ...p.terminal, ...patch } }))

/** What "Reset preferences" keeps: the workspace and the mask are not set on this page. */
const defaultsFor = (p: Prefs): Prefs => ({
  ...DEFAULT_PREFS,
  workspace: p.workspace,
  mask: p.mask,
  maskSeed: p.maskSeed,
})

function PreferencesPage() {
  const prefs = usePrefs()
  const section = sectionOf(SECTIONS, Route.useSearch().section)
  return (
    <Page>
      <PageHeader title="Preferences" />
      <Sections items={SECTIONS} value={section} label="Preferences">
        {section === 'appearance' && <AppearanceCard prefs={prefs} />}
        {section === 'machines' && <MachinesCard prefs={prefs} />}
        {section === 'terminal' && <TerminalCards prefs={prefs} />}
        {section === 'desktop' && <DesktopCard prefs={prefs} />}
        {section === 'reset' && <ResetCard prefs={prefs} />}
      </Sections>
    </Page>
  )
}

function AppearanceCard({ prefs }: { prefs: Prefs }) {
  return (
    <SettingsCard title="Appearance">
      <Choice
        id="pref-theme"
        label="Theme"
        value={prefs.theme}
        options={[
          ['dark', 'Dark'],
          ['light', 'Light'],
          ['system', 'System'],
        ]}
        onChange={(theme) => change({ theme })}
      />
      <Choice
        id="pref-density"
        label="Density"
        value={prefs.density}
        options={[
          ['comfortable', 'Comfortable'],
          ['compact', 'Compact'],
        ]}
        onChange={(density) => change({ density })}
      />
      <Choice
        id="pref-width"
        label="Page width"
        value={prefs.width}
        options={[
          ['fit', 'Centred'],
          ['full', 'Full window'],
        ]}
        onChange={(width) => change({ width })}
      />
      <Choice
        id="pref-sidebar"
        label="Sidebar"
        value={prefs.sidebar}
        options={[
          ['open', 'With words'],
          ['rail', 'Icons only'],
        ]}
        onChange={(sidebar) => change({ sidebar })}
      />
      <Choice
        id="pref-time"
        label="Times"
        value={prefs.time}
        options={[
          ['relative', '9m ago'],
          ['absolute', 'Date and time'],
        ]}
        onChange={(time) => change({ time })}
      />
      <Choice
        id="pref-layout"
        label="Default layout"
        hint="For each page with a Layout menu, until you pick another there."
        value={prefs.layout}
        options={[
          ['bento', 'Bento'],
          ['columns', 'Columns'],
          ['tabbed', 'Tabbed'],
        ]}
        onChange={(layout) => change({ layout })}
      />
    </SettingsCard>
  )
}

function MachinesCard({ prefs }: { prefs: Prefs }) {
  return (
    <SettingsCard title="Machines">
      <Choice
        id="pref-refresh"
        label="Refresh machines every"
        hint="Off: only when you open a page or act on a machine."
        value={String(prefs.machines.refresh)}
        options={[
          ['5', '5 s'],
          ['15', '15 s'],
          ['30', '30 s'],
          ['60', '1 min'],
          ['0', 'Off'],
        ]}
        onChange={(v) =>
          change({
            machines: {
              ...prefs.machines,
              refresh: Number(v) as Prefs['machines']['refresh'],
            },
          })
        }
      />
      <Choice
        id="pref-open"
        label="Open a machine on"
        value={prefs.machine.open}
        options={[
          ['overview', 'Overview'],
          ['last', 'The last view'],
        ]}
        onChange={(open) => change({ machine: { ...prefs.machine, open } })}
      />
    </SettingsCard>
  )
}

/**
 * The terminal: a live sample over its settings. The sample stays in view
 * while the settings scroll, and shows the theme under the pointer.
 */
function TerminalCards({ prefs }: { prefs: Prefs }) {
  const t = prefs.terminal
  // The theme under the pointer in the list of themes.
  const [preview, setPreview] = useState<string | null>(null)
  const shown = terminalTheme(preview ?? t.theme)
  return (
    <>
      {/* The blink of the sample's cursor; React puts it in the head once. */}
      <style href="terminal-blink" precedence="default">
        {'@keyframes terminal-blink { 50% { opacity: 0 } }'}
      </style>
      {/* Its ground covers what scrolls under it, up to the top of the window. */}
      <div className="sticky top-0 z-10 -mx-1 -mt-4 -mb-3 bg-canvas px-1 pt-4 pb-3 @3xl/page:-mt-8 @3xl/page:pt-8">
        <section aria-label="Sample" className={CARD}>
          <header className={CARD_HEAD}>
            <h2 className="truncate font-medium">Sample</h2>
            <span className="text-muted-foreground">{shown.label}</span>
          </header>
          {/* As in a terminal, the last lines are the ones in view. */}
          <div
            className="flex max-h-[34dvh] flex-col justify-end overflow-hidden"
            style={{ background: shown.theme.background }}
          >
            <Sample
              lines={SAMPLE_SESSION}
              theme={shown.theme}
              terminal={t}
              cursor
              className="flex-none px-(--pad) py-3"
            />
          </div>
        </section>
      </div>
      <SettingsCard title="Theme">
        <ThemeGrid
          value={t.theme}
          terminal={t}
          onPreview={setPreview}
          onChoose={(theme) => changeTerminal({ theme })}
        />
      </SettingsCard>
      <SettingsCard title="Text and cursor">
        <Choice
          id="pref-font"
          label="Font"
          value={t.font}
          options={[
            ['system', TERMINAL_FONTS.system.label],
            ['jetbrains-mono', TERMINAL_FONTS['jetbrains-mono'].label],
          ]}
          onChange={(font) => changeTerminal({ font })}
        />
        <Choice
          id="pref-size"
          label="Size"
          value={String(t.size)}
          options={[12, 13, 14, 15, 16].map((n) => [String(n), String(n)])}
          onChange={(v) => changeTerminal({ size: Number(v) as Terminal['size'] })}
        />
        <Choice
          id="pref-cursor"
          label="Cursor"
          value={t.cursor}
          options={[
            ['block', 'Block'],
            ['bar', 'Bar'],
            ['underline', 'Underline'],
          ]}
          onChange={(cursor) => changeTerminal({ cursor })}
        />
        <Choice
          id="pref-blink"
          label="Cursor blink"
          value={t.blink ? 'on' : 'off'}
          options={[
            ['on', 'Blink'],
            ['off', 'Steady'],
          ]}
          onChange={(v) => changeTerminal({ blink: v === 'on' })}
        />
      </SettingsCard>
      <SettingsCard title="Behavior">
        <Choice
          id="pref-dock"
          label="Position"
          hint="Automatic: at the right in a wide window, else at the bottom."
          value={prefs.dock.side}
          options={[
            ['auto', 'Automatic'],
            ['left', 'Left'],
            ['bottom', 'Bottom'],
            ['right', 'Right'],
          ]}
          onChange={(side) => change({ dock: { ...prefs.dock, side } })}
        />
        <Choice
          id="pref-scrollback"
          label="Scrollback"
          hint="Lines you can scroll back to. More lines use more memory."
          value={String(t.scrollback)}
          options={[
            ['1000', '1,000'],
            ['5000', '5,000'],
            ['20000', '20,000'],
          ]}
          onChange={(v) => changeTerminal({ scrollback: Number(v) as Terminal['scrollback'] })}
        />
        <Choice
          id="pref-connect"
          label="Connect"
          hint="Each new connection counts as activity and restarts the idle time."
          value={t.connect}
          options={[
            ['open', 'When it opens'],
            ['click', 'When I click'],
          ]}
          onChange={(connect) => changeTerminal({ connect })}
        />
        <Choice
          id="pref-keep"
          label="Keep connected"
          hint="How long a hidden terminal stays connected."
          value={String(t.keep)}
          options={[
            ['0', 'Off'],
            ['30', '30 s'],
            ['120', '2 min'],
            ['600', '10 min'],
            ['1800', '30 min'],
          ]}
          onChange={(v) => changeTerminal({ keep: Number(v) as Terminal['keep'] })}
        />
      </SettingsCard>
    </>
  )
}

function DesktopCard({ prefs }: { prefs: Prefs }) {
  return (
    <SettingsCard title="Desktop">
      <Choice
        id="pref-control"
        label="Open a desktop"
        hint="In control: your keys and pointer act at once, and the agent waits."
        value={prefs.desktop.control ? 'control' : 'view'}
        options={[
          ['view', 'View only'],
          ['control', 'In control'],
        ]}
        onChange={(v) => change({ desktop: { control: v === 'control' } })}
      />
    </SettingsCard>
  )
}

/** One setting with a few choices: a segmented control at the right of its label. */
function Choice<V extends string>({
  id,
  label,
  hint,
  value,
  options,
  onChange,
}: {
  id: string
  label: string
  hint?: string
  value: V
  options: Array<[V, string]>
  onChange: (value: V) => void
}) {
  return (
    <SettingRow label={label} hint={hint} htmlFor={id}>
      <ToggleGroup
        id={id}
        type="single"
        variant="outline"
        aria-label={label}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="@max-lg/block:w-full @max-lg/block:[&>*]:flex-auto @max-lg/block:[&>*]:px-1"
        value={value}
        // A click on the chosen item would clear it; one stays chosen.
        onValueChange={(v) => v && onChange(v as V)}
      >
        {options.map(([v, text]) => (
          <ToggleGroupItem key={v} value={v}>
            {text}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </SettingRow>
  )
}

// The pages with a Layout menu. The cookie can still hold a layout of a page that no longer has tiles.
const TILE_PAGES = new Set(['machines', 'overview', 'machinefiles', 'machinelogs', 'usage', 'ci'])

/**
 * The pages with a layout of their own: an arrangement, a preset, or folded
 * and hidden tiles. The machine's Overview counts once for its three widths.
 */
function ownLayouts(stored: Readonly<Record<string, string>>) {
  const pages = new Set<string>()
  for (const [key, value] of Object.entries(stored)) {
    if (key.startsWith('preset')) pages.add(key.slice(6))
    else if (key.endsWith('flags')) pages.add(key.slice(0, -5))
    else if (isArrangement(value)) pages.add(key.replace(/^overview\d$/, 'overview'))
  }
  return [...pages].filter((page) => TILE_PAGES.has(page)).length
}

/** "Reset layouts" and "Reset preferences"; where there is nothing to reset, it says so. */
function ResetCard({ prefs }: { prefs: Prefs }) {
  // The arrangements the server rendered with; the browser's own after the first render.
  const rendered = useRouteContext({ from: '__root__' }).layouts
  const [changed, setChanged] = useState(() => ownLayouts(rendered ?? {}))
  useEffect(() => setChanged(ownLayouts(parseLayouts(document.cookie))), [])
  const atDefaults = JSON.stringify(defaultsFor(prefs)) === JSON.stringify(prefs)
  const none = <span className="text-muted-foreground">At the default</span>
  return (
    <SettingsCard title="Reset">
      <SettingRow
        label="Page layouts"
        hint={
          changed > 0 &&
          `${changed} ${changed === 1 ? 'page has' : 'pages have'} a layout of your own.`
        }
      >
        {changed > 0 ? (
          <Button
            variant="outline"
            onClick={() => {
              const stored = parseLayouts(document.cookie)
              storeMany(Object.fromEntries(Object.keys(stored).map((key) => [key, null])))
              setChanged(0)
            }}
          >
            Reset layouts
          </Button>
        ) : (
          none
        )}
      </SettingRow>
      <SettingRow
        label="Preferences"
        hint={!atDefaults && 'Every setting on this page. The workspace and hidden names stay.'}
      >
        {atDefaults ? (
          none
        ) : (
          <Button variant="outline" onClick={() => setPrefs(defaultsFor)}>
            Reset preferences
          </Button>
        )}
      </SettingRow>
    </SettingsCard>
  )
}

/** Lines of the invented session in a theme's colours, in the user's font, size and cursor. */
function Sample({
  lines,
  theme,
  terminal,
  cursor = false,
  fontSize,
  className,
}: {
  lines: Array<SampleLine>
  theme: TerminalTheme['theme']
  terminal: Terminal
  /** Show the cursor after the last line. */
  cursor?: boolean
  /** In px; the user's size when absent. */
  fontSize?: number
  className?: string
}) {
  return (
    <pre
      aria-hidden
      className={cn('overflow-hidden leading-[1.2] break-all whitespace-pre-wrap', className)}
      style={{
        background: theme.background,
        color: theme.foreground,
        fontFamily: TERMINAL_FONTS[terminal.font].family,
        fontSize: fontSize ?? terminal.size,
      }}
    >
      {lines.map((line, i) => (
        <span key={i} className="block min-h-[1.2em]">
          {line.map((run, j) => (
            <span
              key={j}
              style={{
                // Bold text in a normal colour shows in its bright one, as in xterm.
                color: run.fg ? theme[brighter(run.fg, run.bold)] : undefined,
                fontWeight: run.bold ? 700 : undefined,
                opacity: run.dim ? 0.5 : undefined,
              }}
            >
              {run.text}
            </span>
          ))}
          {cursor && i === lines.length - 1 && (
            <SampleCursor theme={theme} terminal={terminal} />
          )}
        </span>
      ))}
    </pre>
  )
}

const brighter = (fg: (typeof ANSI)[number], bold?: boolean) => {
  const i = ANSI.indexOf(fg)
  return bold && i < 8 ? ANSI[i + 8] : fg
}

function SampleCursor({ theme, terminal }: { theme: TerminalTheme['theme']; terminal: Terminal }) {
  const shape =
    terminal.cursor === 'block'
      ? { background: theme.cursor }
      : terminal.cursor === 'bar'
        ? { boxShadow: `inset 2px 0 0 ${theme.cursor}` }
        : { boxShadow: `inset 0 -2px 0 ${theme.cursor}` }
  return (
    <span
      className={cn(
        'inline-block h-[1.2em] w-[0.6em] align-top',
        terminal.blink && 'animate-[terminal-blink_1s_step-end_infinite] motion-reduce:animate-none',
      )}
      style={shape}
    />
  )
}

/** One line in the main colours of a theme, for its card. */
const SAMPLE_LINE: Array<SampleLine> = [
  [
    { text: '~/app', fg: 'blue', bold: true },
    { text: '$ test ' },
    { text: '✓ ', fg: 'green' },
    { text: '✗', fg: 'red' },
  ],
]

/**
 * Every theme as a small card: one line of text and its 16 colours. A radio
 * group: the arrows move through it and choose; the theme under the pointer
 * or the focus shows in the large sample.
 */
function ThemeGrid({
  value,
  terminal,
  onPreview,
  onChoose,
}: {
  value: string
  terminal: Terminal
  onPreview: (key: string | null) => void
  onChoose: (key: string) => void
}) {
  const grid = useRef<HTMLDivElement>(null)
  const chosen = TERMINAL_THEMES[value] ? value : THEME_KEYS[0]
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, key: string) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    const next = THEME_KEYS[(THEME_KEYS.indexOf(key) + step + THEME_KEYS.length) % THEME_KEYS.length]
    onChoose(next)
    grid.current?.querySelector<HTMLButtonElement>(`[data-theme-key="${next}"]`)?.focus()
  }
  return (
    <div
      ref={grid}
      role="radiogroup"
      aria-label="Terminal theme"
      className="grid grid-cols-[repeat(auto-fill,minmax(8.75rem,1fr))] gap-3 p-(--pad)"
      onMouseLeave={() => onPreview(null)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onPreview(null)
      }}
    >
      {THEME_KEYS.map((key) => {
        const t = TERMINAL_THEMES[key]
        const checked = key === chosen
        return (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={checked}
            data-theme-key={key}
            tabIndex={checked ? 0 : -1}
            onClick={() => onChoose(key)}
            onKeyDown={(e) => onKey(e, key)}
            onMouseEnter={() => onPreview(key)}
            onFocus={() => onPreview(key)}
            className={cn(
              'group overflow-hidden rounded-lg text-left shadow-[0_0_0_1px_var(--hairline)] transition-shadow',
              checked
                ? 'shadow-[0_0_0_2px_var(--brand)]'
                : 'hover:shadow-[0_0_0_1px_var(--line-strong)]',
            )}
          >
            <div style={{ background: t.theme.background }}>
              <Sample
                lines={SAMPLE_LINE}
                theme={t.theme}
                terminal={terminal}
                fontSize={12}
                className="px-3 pt-3"
              />
              <div aria-hidden className="grid grid-cols-8 gap-1 px-3 pt-2 pb-3">
                {ANSI.map((c) => (
                  <span
                    key={c}
                    className="h-2 rounded-[2px]"
                    style={{ background: t.theme[c] }}
                  />
                ))}
              </div>
            </div>
            <div className="flex h-9 items-center justify-between gap-2 bg-card px-3">
              <span className={cn('truncate', checked && 'font-medium')}>{t.label}</span>
              {checked && <Check aria-hidden className="size-4 flex-none text-brand" />}
            </div>
          </button>
        )
      })}
    </div>
  )
}
