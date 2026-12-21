---
name: instabox-alternative-ui
description: A local instabox dashboard. context.dev's dark dashboard system on the instabox brand, with data carried by structure.
colors:
  background: "#0c0c0d"
  canvas: "#151517"
  card: "#151517"
  popover: "#1c1c1e"
  accent: "#1c1c1e"
  accent-strong: "#2a2a2d"
  border: "#2a2a2d"
  line-subtle: "#212124"
  line-strong: "#3a3a3e"
  hairline: "#ffffff12"
  input: "#ffffff26"
  foreground: "#f4f4f5"
  muted-foreground: "#b8b8bd"
  subtle-foreground: "#929299"
  primary: "#f4f4f5"
  primary-foreground: "#0c0c0d"
  brand: "#3ecf8e"
  urgent: "#f87171"
  destructive-text: "#f87171"
  destructive-soft: "#2d1b1d"
  destructive-line: "#70343b"
typography:
  headline:
    fontFamily: "Rethink Sans Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 400
    lineHeight: "2rem"
    letterSpacing: "-0.035em"
  title:
    fontFamily: "Rethink Sans Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 400
    lineHeight: "1.5rem"
    letterSpacing: "-0.02em"
  body:
    fontFamily: "Rethink Sans Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: "1.25rem"
  body-strong:
    fontFamily: "Rethink Sans Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 450
    lineHeight: "1.25rem"
  label:
    fontFamily: "Rethink Sans Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 450
    lineHeight: "1rem"
  mono:
    fontFamily: "ui-monospace, SF Mono, Menlo, Consolas, monospace"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: "1.25rem"
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  window: "10px"
  shell: "12px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  2xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.full}"
    padding: "0 16px"
    height: "32px"
  button-outline:
    backgroundColor: "transparent"
    textColor: "{colors.foreground}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.full}"
    padding: "0 16px"
    height: "32px"
  button-outline-hover:
    backgroundColor: "{colors.accent}"
  button-ghost-icon:
    backgroundColor: "transparent"
    textColor: "{colors.muted-foreground}"
    rounded: "{rounded.full}"
    size: "32px"
  button-ghost-icon-hover:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.foreground}"
  button-destructive:
    backgroundColor: "{colors.destructive-soft}"
    textColor: "{colors.destructive-text}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.full}"
    padding: "0 16px"
    height: "32px"
  input:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: "4px 12px"
    height: "32px"
  toggle-on:
    backgroundColor: "{colors.accent-strong}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.full}"
    height: "26px"
  card:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.lg}"
  table-head:
    textColor: "{colors.muted-foreground}"
    typography: "{typography.label}"
    height: "36px"
    padding: "0 12px"
  table-row:
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    height: "40px"
    padding: "0 12px"
  field-row:
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    height: "40px"
    padding: "8px 16px"
  menu:
    backgroundColor: "{colors.popover}"
    rounded: "{rounded.window}"
    padding: "4px"
  menu-item-focus:
    backgroundColor: "{colors.accent-strong}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.md}"
    padding: "6px 8px"
  tooltip:
    backgroundColor: "{colors.popover}"
    textColor: "{colors.foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.window}"
    padding: "4px 8px"
  dialog:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.shell}"
    padding: "24px"
  checkbox-checked:
    backgroundColor: "{colors.brand}"
    textColor: "{colors.background}"
    rounded: "{rounded.sm}"
    size: "16px"
  state-dot-running:
    backgroundColor: "{colors.brand}"
    rounded: "{rounded.full}"
    size: "8px"
  state-dot-paused:
    backgroundColor: "{colors.subtle-foreground}"
    rounded: "{rounded.full}"
    size: "8px"
  state-dot-error:
    backgroundColor: "{colors.urgent}"
    rounded: "{rounded.full}"
    size: "8px"
  nav-item-active:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.foreground}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.md}"
    size: "32px"
---

# Design System: instabox-alternative-ui

## Overview

**Creative North Star: "The Lit Window"**

The dashboard is one rounded window that sits on a near-black frame. The frame holds only the 48px icon rail. All content is in the window, and inside the window the content sits in cards that a hairline ring and a soft shadow separate from the window, not a border. The structure is context.dev's dashboard system. The colour is the instabox brand: black, white, greys and one mint green. There is one theme, dark, because the user reads the dashboard in short looks beside a dark editor.

The density is that of an operator's console. The base text is 13px on a 20px line, a table row is 40px, and a machine is always one line. Data comes through structure: a datum gets a column, a group or a field, never a chip, a caption or a second line. Colour does one job each: green says "running", "link", "focus" or "checked"; red says "error" or "this destroys". All other state is a dot shape, a grey step or a word.

The layout is the product's own. The Machines table has a column for each fact (state, problem, template, vCPU, memory, disk, cost, updated). An open machine is a workspace: the machine list stays at the left, tabs are across the top, and a terminal is docked under the tabs. The user rejected two earlier builds: an expressive one with "too much text and color variation", and one that copied the official dashboard's layout.

**Key Characteristics:**
- Three layers: frame, window, card. Depth comes from a hairline ring and a soft shadow.
- Pills for buttons and segmented controls; 8px wells for fields; 10px menus; 12px window and dialogs.
- Rethink Sans at two weights only, 400 and 450. Titles are light and tightly tracked.
- One brand colour, the instabox green, and red only for failure and destruction.
- One line for each row; numbers right-aligned in tabular figures.
- The words are part of the system: one word for one meaning, sentence case, short formats.

## Colors

A near-monochrome dark palette of cool greys, with one mint green and one soft red.

### Primary
- **instabox Mint** (`brand`): the dot of a running machine, a text link, the focus outline, a checked checkbox, the text caret, and the text selection (at 30% over the surface). The aliases `--ring`, `--select` and `--sidebar-ring` hold the same value; use the brand token for new work.

### Neutral
- **Frame Black** (`background`): the frame behind the window, the rail, and the inside of every field (a field is a darker well in the lighter window). Also the terminal's ground.
- **Window Graphite** (`canvas`, `card`): the app window, every card and every dialog. A card has the same fill as the window; only its ring and shadow separate it.
- **Raised Graphite** (`popover`, `accent`): menus, popovers, tooltips and the command menu; also the hover fill of a row (at 60%), a ghost button and the active nav item.
- **Pressed Graphite** (`accent-strong`): the selected item in a segmented control, the focused item in a menu or select, and the active tab of a pill tab list.
- **Rule Grey** (`border`): the line under a table header, under the workspace header and the tab bar, and between the machine list and the pane.
- **Faint Rule** (`line-subtle`): the line between two table rows and between two field rows.
- **Strong Rule** (`line-strong`): the edge of an unchecked checkbox, the scrollbar thumb, and the terminal's drag edge on hover.
- **Hairline** (`hairline`): the 1px white ring at 7% that is the edge of every card, menu, tooltip and toast.
- **Field Edge** (`input`): the 1px white edge at 15% of a field, an outline pill and a segmented control.
- **Paper White** (`foreground`, `primary`): text, and the fill of the one main-action pill.
- **Muted Grey** (`muted-foreground`): labels, table headers, secondary columns (template, updated), icon buttons at rest.
- **Subtle Grey** (`subtle-foreground`): counts beside a label, placeholders, the "+N" after a problem, the paused dot.

### Tertiary
- **Soft Red** (`urgent`, `destructive-text`): the dot of a machine in the error state, the text of a destructive menu item or outline button, the text of the confirm button in a destructive dialog. `destructive-soft` is that button's fill and `destructive-line` its edge and the edge of an invalid field.

### Named Rules
**The One Green Rule.** Green means running, link, focus or checked. It never decorates, never fills a button, and never marks success in prose.

**The Red Means Loss Rule.** Red appears only for a machine in the error state and for an action that destroys. A problem that is not an error is told by its words and by text weight (foreground for severity 2 and 3, muted for severity 1), not by colour.

**The Grey Steps Rule.** Hierarchy in text uses three greys: foreground, muted, subtle. Do not add a fourth.

## Typography

**Display Font:** none. Titles use the body family at a larger size.
**Body Font:** Rethink Sans Variable (with ui-sans-serif, system-ui, sans-serif)
**Label/Mono Font:** ui-monospace (with SF Mono, Menlo, Consolas, monospace)

**Character:** One humanist grotesque at two weights. The 450 "medium" is only a little heavier than 400, so emphasis is quiet; light, tightly tracked titles give the calm of context.dev's dashboard.

### Hierarchy
- **Headline** (400, 24px on 32px, -0.035em): the page title ("Machines", "Usage") and the page's one key figure beside it ("$96.39 this month"). One for each page.
- **Title** (400, 18px on 24px, -0.02em): the machine name in the workspace header, every dialog and sheet title.
- **Body** (400, 13px on 20px): all UI text and data. Field inputs go to 16px below 768px so that a phone does not zoom.
- **Body Strong** (450, 13px): buttons, a machine name in a table, the current item in a list, the active nav item, an Empty title.
- **Label** (450 or 400, 12px on 16px): table headers, section titles, group rows, tooltips, the terminal bar, counts.
- **Mono** (400, 13px): IDs, template references, SSH commands, file and log content, the terminal.

### Named Rules
**The Two Weights Rule.** Use 400 and 450 only. There is no semibold, no bold and no uppercase label anywhere in the build.

**The Tabular Figures Rule.** Every number that can stand above another number (cost, size, vCPU, count) uses tabular figures and, in a table or a numeric field, aligns right.

## Layout

**Shell.** From 768px up, the frame holds a rail at the left (48px: 8px padding and a 32px icon column; 240px when widened, remembered in local storage, toggled with ⌘B). The window fills the rest with an 8px inset at the top, right and bottom, and it scrolls inside itself. Below 768px the window becomes the page, a 56px top bar holds the menu button and the wordmark, and the rail opens as a 288px sheet.

**Pages.** A page is centred at a maximum of 84rem, with 32px padding from 768px up and 16px/24px below. A page is always the same stack: the header (title at the left, the key figure or actions at the right on the title's baseline), a toolbar 24px under it (filter field, state control, group select; the main action at the right end), then one panel 12px under the toolbar. More sections follow at 24px, each with a 12px section title 8px over its panel.

**Workspace.** An open machine fills the window with no page padding. At 1024px and up the machine list (288px) is at the left, with the same filter, order and groups as the table. The pane has a 56px header (name, state, lifecycle buttons, More), a 40px tab bar (Details, Metrics, Ports, Files, Logs, Settings) with the tab's own controls at its right end, the tab content with 16px padding, and the terminal dock. The dock opens at a third of the pane, keeps at least 160px for itself and for the tabs, and its top edge can be dragged or moved with the arrow keys; it can also fill the pane or close to its 40px bar.

**Responsive columns.** The Machines table drops columns, not lines: template and updated hide below 1280px, problem, vCPU and memory below 1024px, state and disk below 768px (the state dot then moves in front of the name). Breakpoints are Tailwind's: 640, 768, 1024, 1280px.

**Rhythm.** 4px steps: 8px between controls, 12px cell padding (16px at the outer edges), 16px field padding, 24px between sections. Controls are 32px high from 768px up and 40px below.

## Elevation & Depth

Depth is a hybrid of tonal layers and shadow. The three tones (frame, window, raised) carry most of it. A card adds a 1px hairline ring and a soft three-step shadow in place of a border. Anything that floats (menu, popover, tooltip, dialog, toast) uses a raised shadow that is darker and wider. A modal adds a black scrim at 60%.

### Shadow Vocabulary
- **Card** (`box-shadow: 0 0 0 1px var(--hairline), 0 1px 1px #0000000d, 0 2px 4px #0000000f, 0 4px 14px -4px #0000001a`): every panel, and the app window on the frame.
- **Raised** (`box-shadow: 0 0 0 1px var(--hairline), 0 4px 12px -2px #00000066, 0 12px 32px -8px #00000080`): menus, selects, popovers, tooltips, dialogs, the command menu.

### Named Rules
**The Ring Not Border Rule.** A container's edge is the hairline ring in its shadow, never a CSS border. Borders are for lines inside a container: under a header, between rows, between the list and the pane.

## Shapes

The corner scale grows with the size of the surface: 4px for a checkbox, a key cap and a link's focus box; 6px for a menu item, a nav item and a list row; 8px for a card and a field; 10px for a menu, popover, tooltip, toast and the command menu; 12px for the app window and a dialog. Everything you press is a pill: buttons, icon buttons, segmented controls, pill tabs, badges. The state dot is an 8px circle: filled green (running), filled grey (paused), hollow grey ring (stopped), pulsing white (an action is under way), filled red (error).

## Components

### Buttons
- **Shape:** a pill (9999px), 32px high from 768px up and 40px below; 16px icons.
- **Primary:** the white pill (`primary` fill, frame-black text). One for each view at most: "New machine" on Machines, "New key", "New secret", the submit of a dialog, Start or Resume in the workspace header when the machine is off.
- **Outline:** a transparent pill with the 15% white edge. Every secondary action: Pause, Stop, Clear filters, Try again, Publish port, bulk actions.
- **Ghost:** no edge; the raised fill on hover. Icon buttons in rows (the row's first action, More), Clear selection, copy buttons.
- **Destructive:** the soft red fill with the red edge and red text. Only on the confirm button of a destructive dialog. Outside a dialog, an action that destroys is an outline pill or a menu item with red text that ends in "…".
- **Hover / Focus:** colour transitions only. Focus is the one green outline (2px, 2px offset; inset by 2px inside a scroll box). Disabled is 50% opacity.

### Segmented control
- **Style:** an outlined pill track (the field edge), 2px inner padding; items are pills; the chosen item has the pressed fill and foreground text. A count may follow an item's label in subtle 12px figures ("Paused 15"); below 640px the counts hide.
- **Use:** the state filter (All, Running, Paused, Stopped, Problems) and the Snapshots view (Yours, Templates). One item is always chosen.

### Cards / Containers
- **Corner Style:** 8px.
- **Background:** the window colour.
- **Shadow Strategy:** the Card shadow (see Elevation & Depth).
- **Border:** none; the hairline ring is the edge.
- **Internal Padding:** none for a table (cells pad themselves); 16px for a metric card; fields pad 8px by 16px.

### Tables
- **Head:** 36px, 12px muted labels, a rule under it. A sortable head is a button; the active one turns foreground and shows a 14px arrow (before the label in a number column).
- **Row:** 40px, one line, a faint rule between rows, the raised fill at 60% on hover. The first text column takes the spare width and truncates. A click on the row opens the machine; a click on a control does only its own job.
- **Group row:** 36px on the frame colour at 50%, holding a fold button, the group's name and its count; the group's sum sits in the Cost column.
- **Row actions:** at the right end, the machine's first action as a ghost icon with a tooltip, then More. An empty slot keeps More in place.

### Fields (label and value)
- **Style:** a list of rows inside a card, divided by the faint rule; 40px minimum; the label in muted text in a 12rem column; the value beside it, not at the far edge. A numeric value is right-aligned in an 8rem column.

### Inputs / Fields
- **Style:** a darker well: frame-black fill, the 15% white edge, 8px corners, 32px high, 12px side padding. The filter field has a 16px search icon at 12px and is 256px wide from 640px up; its placeholder is "Filter". Escape clears it, then leaves it.
- **Focus:** the green outline.
- **Error / Disabled:** an invalid field takes the red line as its edge; disabled is 50% opacity.

### Menus, tooltips and toasts
- **Menu and select:** the raised colour, 10px corners, 4px padding, the Raised shadow. Items are 6px rows (6px by 8px) that take the pressed fill on focus; a destructive item has red text and comes last after a separator.
- **Tooltip:** the raised colour, 10px corners, 12px text, 4px by 8px. Every icon-only button has one with its action in words; the delay is 200ms.
- **Toast:** bottom right, raised colour, hairline edge, 10px corners. A toast says what started ("Pausing storefront-pr-482") or what failed ("Could not pause storefront-pr-482", with the API's message under it).

### Navigation
- **Rail:** on the frame, no edge. The brand mark, the workspace switcher (initial in a 16px box, name and tier when wide), Search with ⌘K, then Machines, Snapshots, Secrets, API keys, Members, Usage. At the foot: Official dashboard (an outbound link), the width toggle, the account avatar. Items are 32px; the active one has the raised fill and 450 weight; every item has a tooltip on the rail.
- **Tabs:** in the workspace, a line tab list: muted labels, the active label in foreground with a 2px white line that covers the bar's rule. Not green.
- **Command menu:** ⌘K (Ctrl+K except inside the terminal). The raised colour, 10px corners, a 48px search input, machines with their state, then pages.

### Machine workspace (signature)
The list at the left is a stack of 32px rows: state dot, name, cost in subtle figures at the right; the current machine has the raised fill. The arrow keys change the machine. The terminal dock sits under the tabs: a 40px bar on the window colour ("Terminal", the connection state, Maximize, Close) and the terminal on the frame colour in 13px mono, with the green selection. A tall terminal hides the tabs, not the header.

### Words and Formats
The words follow the same one-system rule as the corners. They come from `src/lib/format.ts`, `src/lib/health.ts` and the pages.
- **Nouns:** "machine", never "sandbox" or "box". "workspace", never "org". "Template", "Snapshot", "API key", "Secret", "Member".
- **States:** Running, Paused (the API's `suspended`), Stopped, Error. While an operation runs, the API's own state word shows (Starting, Pausing, Resuming, Stopping, Creating, Deleting) with a pulsing dot.
- **Actions:** Start (from Stopped or Error), Resume (from Paused), Pause, Stop. The progress words are Starting, Resuming, Pausing, Stopping.
- **Removal verbs:** Delete for a machine, a snapshot or a secret (it is gone); Revoke for an API key (it stops working); Unpublish for a port (it stops being public). The confirm button repeats the verb and the object: "Delete machine", "Delete 3 machines", "Revoke key", "Unpublish port". The dialog title asks: "Delete storefront-pr-482?".
- **Ellipsis:** a menu item or button that opens a dialog ends in "…": "Delete…", "Save snapshot…".
- **Times:** relative and narrow: "now", "9m ago", "1d ago" (never "yesterday"), "in 2h"; the full date ("Dec 21, 2026, 11:43 AM") is the title of the time. Durations use two units at most: "45m", "2h 10m", "3d".
- **Sizes:** "16 GB", "0.5 GB" (one decimal at most, none when zero); a spec is "4 vCPU · 8 GB · 20 GB" with middle dots.
- **Money:** US dollars with cents, "$12.40"; a free machine is "Free"; the month's total is "this month".
- **Auto-pause:** "After 5 min idle", "Off", "Default".
- **Problems:** a few words each, the worst first, " +N" for the others: "Error: host_oom", "Host unreachable", "Deletes in 4h 59m", "2 OOM kills, last 4d ago", "Start locked", "Cannot start", "Auto-pause off", "Running 3d".
- **Messages:** sentence case, no full stop on a label. Empty states are short: "No machines", "No machine matches", "No such machine". Copy feedback is "Copied the ID". A retry is "Try again".

## Do's and Don'ts

### Do:
- **Do** put every new datum in a column, a group or a field row.
- **Do** build every page from the kit: Page, PageHeader with at most one Figure, Toolbar with the main action in ToolbarEnd, one Panel, SectionTitle over further panels.
- **Do** use the white pill for the one main action of a view and outline pills for the rest.
- **Do** separate a card from the window with the Card shadow (hairline ring plus soft shadow).
- **Do** keep text at 13px on 20px, labels at 12px, titles at 18px and 24px with negative tracking, and weights at 400 and 450.
- **Do** right-align numbers in tabular figures.
- **Do** give every icon-only button an `aria-label` and a tooltip with the same words.
- **Do** keep a destructive action behind a confirmation whose filled red button names the verb and the object.
- **Do** use the words and formats above exactly: Paused, Resume, Delete/Revoke/Unpublish, "1d ago", "After 5 min idle".

### Don't:
- **Don't** add a chip, a badge, a caption or a second line to a row or a field to carry data.
- **Don't** use green for anything but running, link, focus and checked, or red for anything but error and destruction.
- **Don't** draw a CSS border around a card, a menu or a dialog; the hairline ring is the edge.
- **Don't** use a square or 6px button; buttons are pills.
- **Don't** use semibold, bold or uppercase text.
- **Don't** add a light theme; the build fixes `<html class="dark">`.
- **Don't** add motion for show. Menus and dialogs fade and zoom from 95%; a changing machine's dot pulses; a spinner turns, also under reduced motion. Nothing else moves.
- **Don't** write "sandbox", "org", "suspended", "yesterday" or a long date in a cell.
- **Don't** take context.dev's own marks (dot patterns, pixel font) or the InstaBox striped cube logo.
