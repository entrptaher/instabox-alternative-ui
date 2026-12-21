import '@fontsource-variable/jetbrains-mono'
import { createFileRoute, useRouteContext } from '@tanstack/react-router'
import { Check } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import {
  Page,
  PageHeader,
  SettingRow,
  SettingRows,
  Toolbar,
  ToolbarEnd,
} from '#/components/kit'
import { Tile, Tiles, TilesMenu, useTiles } from '#/components/tiles'
import { Button } from '#/components/ui/button'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import { isArrangement, parseLayouts, storeMany } from '#/lib/layouts'
import { DEFAULT_PREFS, setPrefs, usePrefs } from '#/lib/prefs'
import {
  ANSI,
  SAMPLE_SESSION,
  SAMPLE_SHORT,
  TERMINAL_FONTS,
  TERMINAL_THEMES,
  THEME_KEYS,
  terminalTheme,
} from '#/lib/terminal-themes'
import { cn } from '#/lib/utils'
import type { KeyboardEvent } from 'react'
import type { TileSpec } from '#/components/tiles'
import type { Prefs } from '#/lib/prefs'
import type { SampleLine, TerminalTheme } from '#/lib/terminal-themes'

export const Route = createFileRoute('/_app/preferences')({
  head: () => ({ meta: [{ title: 'Preferences · instabox' }] }),
  component: PreferencesPage,
})

// Type 4. The dashboard at the left; the terminal and the desktop at the
// right; the themes of the terminal over the whole width under them.
const TILES = [
  { id: 'appearance', title: 'Appearance', size: 'fit', span: 6 },
  { id: 'machines', title: 'Machines', size: 'fit', span: 6 },
  { id: 'reset', title: 'Reset', size: 'fit', span: 6 },
  { id: 'terminal', title: 'Terminal', size: 'fit', column: 1, span: 6 },
  { id: 'desktop', title: 'Desktop', size: 'fit', column: 1, span: 6 },
  { id: 'themes', title: 'Terminal themes', size: 'fit', band: 1 },
] as const satisfies ReadonlyArray<TileSpec>

type Terminal = Prefs['terminal']

const change = (patch: Partial<Prefs>) => setPrefs((p) => ({ ...p, ...patch }))
const changeTerminal = (patch: Partial<Terminal>) =>
  setPrefs((p) => ({ ...p, terminal: { ...p.terminal, ...patch } }))

/** What "Reset to the defaults" keeps: the workspace and the mask are not set on this page. */
const defaultsFor = (p: Prefs): Prefs => ({
  ...DEFAULT_PREFS,
  workspace: p.workspace,
  mask: p.mask,
  maskSeed: p.maskSeed,
})

function PreferencesPage() {
  const prefs = usePrefs()
  const tiles = useTiles('preferences', TILES)
  // The theme under the pointer in the list of themes, shown in the sample.
  const [preview, setPreview] = useState<string | null>(null)
  const t = prefs.terminal

  return (
    <Page>
      {/* The blink of the sample's cursor; React puts it in the head once. */}
      <style href="terminal-blink" precedence="default">
        {'@keyframes terminal-blink { 50% { opacity: 0 } }'}
      </style>
      <PageHeader title="Preferences" />
      <Toolbar>
        <ToolbarEnd>
          <TilesMenu tiles={tiles} />
        </ToolbarEnd>
      </Toolbar>
      <Tiles tiles={tiles}>
        <Tile id="appearance">
          <SettingRows>
            <Choice
              id="pref-theme"
              label="Theme"
              hint="System follows the light or dark setting of your computer."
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
              hint="Full uses the whole window for tables and tiles."
              value={prefs.width}
              options={[
                ['fit', 'Centred'],
                ['full', 'Full'],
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
              label="Tile layout"
              hint="For every page without a layout of its own. A page's Layout menu picks another for that page, and Zen."
              value={prefs.layout}
              options={[
                ['bento', 'Bento'],
                ['columns', 'Columns'],
                ['tabbed', 'Tabbed'],
              ]}
              onChange={(layout) => change({ layout })}
            />
          </SettingRows>
        </Tile>
        <Tile id="machines">
          <SettingRows>
            <Choice
              id="pref-refresh"
              label="Read the list again"
              hint="Off: the list changes only when you open a page or act on a machine."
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
              label="A machine opens on"
              value={prefs.machine.open}
              options={[
                ['overview', 'Overview'],
                ['last', 'The last view'],
              ]}
              onChange={(open) => change({ machine: { ...prefs.machine, open } })}
            />
            <Choice
              id="pref-dock"
              label="Terminal dock"
              hint="Automatic: at the right when the pane is wide enough, else at the bottom."
              value={prefs.dock.side}
              options={[
                ['auto', 'Automatic'],
                ['left', 'Left'],
                ['bottom', 'Bottom'],
                ['right', 'Right'],
              ]}
              onChange={(side) => change({ dock: { ...prefs.dock, side } })}
            />
          </SettingRows>
        </Tile>
        <Tile id="desktop">
          <SettingRows>
            <Choice
              id="pref-control"
              label="The desktop opens"
              hint="In control: your keys and pointer reach the desktop at once, and the agent waits until you hand it back."
              value={prefs.desktop.control ? 'control' : 'view'}
              options={[
                ['view', 'View only'],
                ['control', 'In control'],
              ]}
              onChange={(v) => change({ desktop: { control: v === 'control' } })}
            />
          </SettingRows>
        </Tile>
        <Tile id="reset">
          <ResetRows prefs={prefs} />
        </Tile>
        <Tile id="terminal" action={terminalTheme(preview ?? t.theme).label}>
          <div id="terminal" className="scroll-mt-6 border-b border-border">
            <Sample
              lines={SAMPLE_SESSION}
              theme={terminalTheme(preview ?? t.theme).theme}
              terminal={t}
              cursor
              className="px-(--pad) py-3"
            />
          </div>
          <SettingRows>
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
            <Choice
              id="pref-scrollback"
              label="Scrollback"
              hint="The lines you can scroll back to. More lines take more memory in this tab."
              value={String(t.scrollback)}
              options={[
                ['1000', '1,000'],
                ['5000', '5,000'],
                ['20000', '20,000'],
              ]}
              onChange={(v) =>
                changeTerminal({ scrollback: Number(v) as Terminal['scrollback'] })
              }
            />
            <Choice
              id="pref-connect"
              label="Connect"
              hint="Each new connection counts as activity on the machine and restarts its idle time; an open terminal that is silent does not."
              value={t.connect}
              options={[
                ['open', 'When it opens'],
                ['click', 'When I click'],
              ]}
              onChange={(connect) => changeTerminal({ connect })}
            />
            <Choice
              id="pref-keep"
              label="Keep open"
              hint="How long a hidden terminal stays connected, so that a refresh shows the same screen."
              value={String(t.keep)}
              options={[
                ['0', 'At once'],
                ['30', '30 s'],
                ['120', '2 min'],
                ['600', '10 min'],
                ['1800', '30 min'],
              ]}
              onChange={(v) => changeTerminal({ keep: Number(v) as Terminal['keep'] })}
            />
          </SettingRows>
        </Tile>
        <Tile id="themes" action={`${THEME_KEYS.length} themes`}>
          <ThemeGrid
            value={t.theme}
            terminal={t}
            onPreview={setPreview}
            onChoose={(theme) => changeTerminal({ theme })}
          />
        </Tile>
      </Tiles>
    </Page>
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
        className="max-sm:w-full max-sm:[&>*]:flex-auto"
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
  return pages.size
}

/** "Reset the layout of every page" and "Reset to the defaults", each off when there is nothing to reset. */
function ResetRows({ prefs }: { prefs: Prefs }) {
  // The arrangements the server rendered with; the browser's own after the first render.
  const rendered = useRouteContext({ from: '__root__' }).layouts
  const [changed, setChanged] = useState(() => ownLayouts(rendered ?? {}))
  useEffect(() => setChanged(ownLayouts(parseLayouts(document.cookie))), [])
  const defaults = defaultsFor(prefs)
  const atDefaults = JSON.stringify(defaults) === JSON.stringify(prefs)
  return (
    <SettingRows>
      <SettingRow
        label="Tile layouts"
        hint={
          changed
            ? `${changed} ${changed === 1 ? 'page has' : 'pages have'} a layout of your own.`
            : 'Every page has its designed layout.'
        }
      >
        <Button
          variant="outline"
          disabled={!changed}
          onClick={() => {
            const stored = parseLayouts(document.cookie)
            storeMany(Object.fromEntries(Object.keys(stored).map((key) => [key, null])))
            setChanged(0)
          }}
        >
          Reset the layout of every page
        </Button>
      </SettingRow>
      <SettingRow
        label="Preferences"
        hint="Every setting on this page goes back to its default. The workspace and masked names stay."
      >
        <Button
          variant="outline"
          disabled={atDefaults}
          onClick={() => setPrefs(defaultsFor)}
        >
          Reset to the defaults
        </Button>
      </SettingRow>
    </SettingRows>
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

/**
 * Every theme as a card with a short session in it and its 16 colours. A
 * radio group: the arrows move through it and choose; the theme under the
 * pointer or the focus shows in the large sample.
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
      className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-4 p-(--pad)"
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
                lines={SAMPLE_SHORT}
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
