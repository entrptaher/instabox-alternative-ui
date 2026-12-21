// The looks the terminal can take. Two are designed for this brand; the rest
// are published palettes, with their published values. The terminal takes its
// look from `prefs.terminal` and nothing else: a dark terminal stays dark on a
// light page, and the well around it takes the theme's ground.
import type { ITheme } from '@xterm/xterm'
import type { Prefs } from '#/lib/prefs'

export interface TerminalTheme {
  label: string
  /** The ground is dark. */
  dark: boolean
  /** Who published the palette; absent for the two designed here. */
  source?: string
  theme: Required<
    Pick<
      ITheme,
      | 'background'
      | 'foreground'
      | 'cursor'
      | 'cursorAccent'
      | 'selectionBackground'
      | 'black'
      | 'red'
      | 'green'
      | 'yellow'
      | 'blue'
      | 'magenta'
      | 'cyan'
      | 'white'
      | 'brightBlack'
      | 'brightRed'
      | 'brightGreen'
      | 'brightYellow'
      | 'brightBlue'
      | 'brightMagenta'
      | 'brightCyan'
      | 'brightWhite'
    >
  >
}

/** The 16 ANSI colours in their order (SGR 30-37, then 90-97). */
export const ANSI = [
  'black',
  'red',
  'green',
  'yellow',
  'blue',
  'magenta',
  'cyan',
  'white',
  'brightBlack',
  'brightRed',
  'brightGreen',
  'brightYellow',
  'brightBlue',
  'brightMagenta',
  'brightCyan',
  'brightWhite',
] as const

export type AnsiColor = (typeof ANSI)[number]

// The 16 colours in the order of `ANSI`, with the ground, the text, the
// cursor and the selection.
function palette(
  ground: string,
  text: string,
  cursor: string,
  selection: string,
  colors: readonly [
    string, string, string, string, string, string, string, string,
    string, string, string, string, string, string, string, string,
  ],
): TerminalTheme['theme'] {
  const [
    black, red, green, yellow, blue, magenta, cyan, white,
    brightBlack, brightRed, brightGreen, brightYellow,
    brightBlue, brightMagenta, brightCyan, brightWhite,
  ] = colors
  return {
    background: ground,
    foreground: text,
    cursor,
    cursorAccent: ground,
    selectionBackground: selection,
    black, red, green, yellow, blue, magenta, cyan, white,
    brightBlack, brightRed, brightGreen, brightYellow,
    brightBlue, brightMagenta, brightCyan, brightWhite,
  }
}

export const DEFAULT_TERMINAL_THEME = 'instabox'

export const TERMINAL_THEMES: Record<string, TerminalTheme> = {
  // The app's frame black as the ground. The six hues share one lightness
  // and chroma (OKLCH 0.76 / 0.13); green is the brand green itself. Every
  // colour, black included, is at least 4.5:1 on the ground. The cursor is
  // the brand green; the selection is the green at 30%, as in the app.
  instabox: {
    label: 'instabox',
    dark: true,
    theme: palette('#0c0c0d', '#e6e6e9', '#3ecf8e', '#3ecf8e4d', [
      '#7c7c83', '#fa8f8c', '#3ecf8e', '#d8ab45', '#78b4fa', '#d697e4', '#2ec8d6', '#c4c4ca',
      '#9a9aa1', '#ffb3af', '#8fe3b6', '#efca7d', '#a1d2ff', '#eeb9f9', '#7fe1ec', '#f4f4f5',
    ]),
  },
  // The light page's canvas as the ground; the same hues at OKLCH 0.50 / 0.13,
  // the brights darker still (on a light ground, more weight is darker). The
  // green is the app's own green for light (#0f7044).
  'instabox-light': {
    label: 'instabox light',
    dark: false,
    theme: palette('#fafafa', '#1c1c1f', '#0f7044', '#0f704433', [
      '#2b2b30', '#a03f40', '#0f7044', '#855b00', '#2863ab', '#834791', '#007686', '#5c5c63',
      '#6b6b72', '#89292e', '#006435', '#704700', '#0f4f95', '#6e337b', '#006171', '#45454b',
    ]),
  },
  'tokyo-night': {
    label: 'Tokyo Night',
    dark: true,
    source: 'folke/tokyonight.nvim (night)',
    theme: palette('#1a1b26', '#c0caf5', '#c0caf5', '#283457', [
      '#15161e', '#f7768e', '#9ece6a', '#e0af68', '#7aa2f7', '#bb9af7', '#7dcfff', '#a9b1d6',
      '#414868', '#f7768e', '#9ece6a', '#e0af68', '#7aa2f7', '#bb9af7', '#7dcfff', '#c0caf5',
    ]),
  },
  'catppuccin-mocha': {
    label: 'Catppuccin Mocha',
    dark: true,
    source: 'catppuccin',
    theme: palette('#1e1e2e', '#cdd6f4', '#f5e0dc', '#585b70', [
      '#45475a', '#f38ba8', '#a6e3a1', '#f9e2af', '#89b4fa', '#f5c2e7', '#94e2d5', '#bac2de',
      '#585b70', '#f38ba8', '#a6e3a1', '#f9e2af', '#89b4fa', '#f5c2e7', '#94e2d5', '#a6adc8',
    ]),
  },
  'catppuccin-latte': {
    label: 'Catppuccin Latte',
    dark: false,
    source: 'catppuccin',
    theme: palette('#eff1f5', '#4c4f69', '#dc8a78', '#acb0be', [
      '#5c5f77', '#d20f39', '#40a02b', '#df8e1d', '#1e66f5', '#ea76cb', '#179299', '#acb0be',
      '#6c6f85', '#d20f39', '#40a02b', '#df8e1d', '#1e66f5', '#ea76cb', '#179299', '#bcc0cc',
    ]),
  },
  dracula: {
    label: 'Dracula',
    dark: true,
    source: 'draculatheme.com',
    theme: palette('#282a36', '#f8f8f2', '#f8f8f2', '#44475a', [
      '#21222c', '#ff5555', '#50fa7b', '#f1fa8c', '#bd93f9', '#ff79c6', '#8be9fd', '#f8f8f2',
      '#6272a4', '#ff6e6e', '#69ff94', '#ffffa5', '#d6acff', '#ff92df', '#a4ffff', '#ffffff',
    ]),
  },
  'gruvbox-dark': {
    label: 'Gruvbox Dark',
    dark: true,
    source: 'morhetz/gruvbox',
    theme: palette('#282828', '#ebdbb2', '#ebdbb2', '#504945', [
      '#282828', '#cc241d', '#98971a', '#d79921', '#458588', '#b16286', '#689d6a', '#a89984',
      '#928374', '#fb4934', '#b8bb26', '#fabd2f', '#83a598', '#d3869b', '#8ec07c', '#ebdbb2',
    ]),
  },
  nord: {
    label: 'Nord',
    dark: true,
    source: 'nordtheme.com',
    theme: palette('#2e3440', '#d8dee9', '#d8dee9', '#434c5e', [
      '#3b4252', '#bf616a', '#a3be8c', '#ebcb8b', '#81a1c1', '#b48ead', '#88c0d0', '#e5e9f0',
      '#4c566a', '#bf616a', '#a3be8c', '#ebcb8b', '#81a1c1', '#b48ead', '#8fbcbb', '#eceff4',
    ]),
  },
  'one-dark': {
    label: 'One Dark',
    dark: true,
    source: 'joshdick/onedark.vim',
    theme: palette('#282c34', '#abb2bf', '#528bff', '#3e4451', [
      '#282c34', '#e06c75', '#98c379', '#e5c07b', '#61afef', '#c678dd', '#56b6c2', '#abb2bf',
      '#5c6370', '#be5046', '#98c379', '#d19a66', '#61afef', '#c678dd', '#56b6c2', '#ffffff',
    ]),
  },
  'solarized-dark': {
    label: 'Solarized Dark',
    dark: true,
    source: 'ethanschoonover.com/solarized',
    theme: palette('#002b36', '#839496', '#93a1a1', '#073642', [
      '#073642', '#dc322f', '#859900', '#b58900', '#268bd2', '#d33682', '#2aa198', '#eee8d5',
      '#002b36', '#cb4b16', '#586e75', '#657b83', '#839496', '#6c71c4', '#93a1a1', '#fdf6e3',
    ]),
  },
  'solarized-light': {
    label: 'Solarized Light',
    dark: false,
    source: 'ethanschoonover.com/solarized',
    theme: palette('#fdf6e3', '#657b83', '#586e75', '#eee8d5', [
      '#073642', '#dc322f', '#859900', '#b58900', '#268bd2', '#d33682', '#2aa198', '#eee8d5',
      '#002b36', '#cb4b16', '#586e75', '#657b83', '#839496', '#6c71c4', '#93a1a1', '#fdf6e3',
    ]),
  },
  'github-dark': {
    label: 'GitHub Dark',
    dark: true,
    source: 'primer/github-vscode-theme (dark default)',
    theme: palette('#0d1117', '#e6edf3', '#2f81f7', '#264f78', [
      '#484f58', '#ff7b72', '#3fb950', '#d29922', '#58a6ff', '#bc8cff', '#39c5cf', '#b1bac4',
      '#6e7681', '#ffa198', '#56d364', '#e3b341', '#79c0ff', '#d2a8ff', '#56d4dd', '#ffffff',
    ]),
  },
  'github-light': {
    label: 'GitHub Light',
    dark: false,
    source: 'primer/github-vscode-theme (light default)',
    theme: palette('#ffffff', '#1f2328', '#0969da', '#add6ff', [
      '#24292f', '#cf222e', '#116329', '#4d2d00', '#0969da', '#8250df', '#1b7c83', '#6e7781',
      '#57606a', '#a40e26', '#1a7f37', '#633c01', '#218bff', '#a475f9', '#3192aa', '#8c959f',
    ]),
  },
}

/** The theme of a key; the default for a key that no longer exists. */
export const terminalTheme = (key: string): TerminalTheme =>
  TERMINAL_THEMES[key] ?? TERMINAL_THEMES[DEFAULT_TERMINAL_THEME]

/** The keys, the dark themes first, each group in the order above. */
export const THEME_KEYS = [
  ...Object.keys(TERMINAL_THEMES).filter((k) => TERMINAL_THEMES[k].dark),
  ...Object.keys(TERMINAL_THEMES).filter((k) => !TERMINAL_THEMES[k].dark),
]

/** The terminal's fonts. JetBrains Mono is bundled; `system` is the platform's mono. */
export const TERMINAL_FONTS: Record<
  Prefs['terminal']['font'],
  { label: string; family: string }
> = {
  system: {
    label: 'System mono',
    family: 'ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace',
  },
  'jetbrains-mono': {
    label: 'JetBrains Mono',
    family: '"JetBrains Mono Variable", ui-monospace, "SF Mono", Menlo, monospace',
  },
}

// ---------------------------------------------------------------------------
// An invented session that shows every colour: the sample in Preferences,
// in HTML, and the same lines as ANSI text for a terminal.

/** A run of text in one colour; `fg` absent: the theme's text colour. */
export interface SampleRun {
  text: string
  fg?: AnsiColor
  bold?: boolean
  dim?: boolean
}

export type SampleLine = Array<SampleRun>

const r = (text: string, fg?: AnsiColor, more: Partial<SampleRun> = {}): SampleRun => ({
  text,
  fg,
  ...more,
})

function prompt(dir: string, branch?: string): SampleLine {
  return [
    r('dev@storefront', 'green', { bold: true }),
    r(':'),
    r(dir, 'blue', { bold: true }),
    ...(branch ? [r(' (', 'brightBlack'), r(branch, 'magenta'), r(')', 'brightBlack')] : []),
    r('$ '),
  ]
}

/** The long session: a prompt, a coloured `ls`, `git status`, a test run with a failure. */
export const SAMPLE_SESSION: Array<SampleLine> = [
  [...prompt('~/app', 'main'), r('ls --color')],
  [
    r('node_modules', 'blue', { bold: true }), r('  '),
    r('public', 'blue', { bold: true }), r('  '),
    r('src', 'blue', { bold: true }), r('  '),
    r('deploy.sh', 'green', { bold: true }), r('  '),
    r('backup.tar.gz', 'red', { bold: true }),
  ],
  [
    r('README.md'), r('  '),
    r('current', 'cyan', { bold: true }), r(' -> '), r('releases/42', 'blue', { bold: true }),
  ],
  [...prompt('~/app', 'main'), r('git status -sb')],
  [r('## ', 'green'), r('main', 'green'), r('...', 'brightBlack'), r('origin/main', 'red'), r(' [ahead 2]', 'brightBlack')],
  [r(' M', 'red'), r(' src/routes/cart.tsx')],
  [r('M ', 'green'), r(' src/lib/price.ts')],
  [r('??', 'red'), r(' src/lib/price.test.ts')],
  [...prompt('~/app', 'main'), r('pnpm test')],
  [r(' RUN ', 'black', { bold: true }), r(' v3.2.4 ', 'cyan'), r('/home/dev/app', 'brightBlack')],
  [r(' ✓ ', 'green'), r('src/lib/format.test.ts '), r('(14 tests) ', 'brightBlack'), r('41ms', 'yellow')],
  [r(' ✓ ', 'brightGreen'), r('src/routes/index.test.tsx '), r('(6 tests) ', 'brightBlack'), r('128ms', 'brightYellow')],
  [r(' ✗ ', 'red'), r('src/lib/price.test.ts > ', 'white'), r('rounds to cents', 'brightRed', { bold: true })],
  [r('   AssertionError: ', 'red'), r('expected ', 'white'), r('12.4', 'brightGreen'), r(' to be ', 'white'), r('12.40', 'brightRed')],
  [r('   ❯ ', 'brightBlack'), r('src/lib/price.test.ts:18:22', 'brightCyan')],
  [r(' Tests  ', 'brightBlack'), r('1 failed', 'brightRed', { bold: true }), r(' | ', 'brightBlack'), r('20 passed', 'green', { bold: true }), r(' (21)', 'brightBlack')],
  [r(' warn ', 'yellow'), r('3 deprecated packages; see ', 'white'), r('https://pnpm.io/cli/outdated', 'brightBlue')],
  [r(' info ', 'magenta'), r('build cache ', 'white'), r('hit', 'brightMagenta'), r(' · ', 'brightBlack'), r('done in 2.4s', 'brightWhite', { bold: true })],
  [...prompt('~/app', 'main')],
]

/** Four lines that fit a theme's card in Preferences: a prompt, a pass, a failure, a change. */
export const SAMPLE_SHORT: Array<SampleLine> = [
  [r('dev@app', 'green', { bold: true }), r(':'), r('~/src', 'blue', { bold: true }), r('$ pnpm test')],
  [r(' ✓ ', 'green'), r('format.test '), r('41ms', 'yellow')],
  [r(' ✗ ', 'red'), r('price.test '), r('1 failed', 'brightRed')],
  [r(' M ', 'red'), r('cart.tsx '), r('main', 'magenta'), r(' ↑2', 'cyan')],
]

const SGR: Record<AnsiColor, number> = Object.fromEntries(
  ANSI.map((name, i) => [name, i < 8 ? 30 + i : 90 + i - 8]),
) as Record<AnsiColor, number>

/** Lines of runs as the text a terminal writes, with SGR colours and CRLF. */
export function sampleAnsi(lines: Array<SampleLine>): string {
  return lines
    .map((line) =>
      line
        .map(({ text, fg, bold, dim }) => {
          const codes = [bold && 1, dim && 2, fg && SGR[fg]].filter(Boolean)
          return codes.length ? `\x1b[${codes.join(';')}m${text}\x1b[0m` : text
        })
        .join(''),
    )
    .join('\r\n')
}
