---
name: instabox-alternative-ui
description: A local instabox dashboard. context.dev's dashboard system on the instabox brand, dark and light, with data carried by structure.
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
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: "1.375rem"
  body-strong:
    fontFamily: "Rethink Sans Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 450
    lineHeight: "1.375rem"
  label:
    fontFamily: "Rethink Sans Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 450
    lineHeight: "1rem"
  mono:
    fontFamily: "ui-monospace, SF Mono, Menlo, Consolas, monospace"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: "1.375rem"
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  menu: "10px"
  shell: "12px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  pad: "20px"
  xl: "24px"
  2xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.full}"
    padding: "0 16px"
    height: "36px"
  button-outline:
    backgroundColor: "transparent"
    textColor: "{colors.foreground}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.full}"
    padding: "0 16px"
    height: "36px"
  button-outline-hover:
    backgroundColor: "{colors.accent}"
  button-danger:
    backgroundColor: "transparent"
    textColor: "{colors.destructive-text}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.full}"
    padding: "0 16px"
    height: "36px"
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
    height: "36px"
  input:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: "4px 12px"
    height: "36px"
  toggle-on:
    backgroundColor: "{colors.accent-strong}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.full}"
    height: "30px"
  card:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.lg}"
  card-head:
    textColor: "{colors.foreground}"
    typography: "{typography.body-strong}"
    height: "44px"
    padding: "0 20px"
  table-head:
    textColor: "{colors.muted-foreground}"
    typography: "{typography.label}"
    height: "36px"
    padding: "0 12px"
  table-row:
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    height: "44px"
    padding: "0 12px"
  field-row:
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    height: "44px"
    padding: "8px 20px"
  setting-row:
    textColor: "{colors.foreground}"
    typography: "{typography.body-strong}"
    height: "44px"
    padding: "10px 20px"
  section-item-open:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: "0 12px"
    height: "36px"
  step-mark-now:
    backgroundColor: "{colors.foreground}"
    textColor: "{colors.background}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    size: "20px"
  step-mark-done:
    backgroundColor: "{colors.accent-strong}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.full}"
    size: "20px"
  choice:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.lg}"
    padding: "10px 12px"
  choice-chosen:
    backgroundColor: "{colors.accent}"
  menu:
    backgroundColor: "{colors.popover}"
    rounded: "{rounded.menu}"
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
    rounded: "{rounded.menu}"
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
    height: "32px"
---

# Design System: instabox-alternative-ui

## Overview

**Creative North Star: "The Lit Window"**

The dashboard is one rounded window that sits on a frame. The frame holds only the sidebar. All content is in the window, and inside the window the content sits in cards that a hairline ring and a soft shadow separate from the window, not a border. The structure is context.dev's dashboard system. The colour is the instabox brand: black, white, greys and one green. There are two themes from one structure: dark is the default, light has the same tokens with other values, and "system" follows the computer.

The density is that of an operator's console, in two steps. Comfortable is the default: 14px text on a 22px line and 44px rows. Compact is 13px on 20px and 36px rows. Data comes through structure: a datum gets a column, a group or a field, never a chip or a caption. Colour does few jobs: green says "running", "link" or "chosen"; red says "failure", "at a limit" or "this destroys". All other state is a dot shape, a grey step or a word.

What the user does on a page decides its form: tiles to watch, steps for an order, sections for settings, one table for a list. An open machine is a workspace: the machine list stays at the left, five views are across the top, and a terminal is docked beside or under them. The user rejected an expressive build with "too much text and color variation", and a build that copied the official dashboard's layout.

**Key Characteristics:**
- Three layers: frame, window, card. Depth comes from a hairline ring and a soft shadow.
- Four page forms, one for each kind of job, from the same few parts.
- Pills for buttons and segmented controls; 8px for cards and fields; 10px menus; 12px window and dialogs.
- Rethink Sans at two weights only, 400 and 450. Titles are light and tightly tracked.
- One brand colour, the instabox green, and red only for failure, a limit and destruction.
- A part asks its container for room, never the window.
- The words are part of the system: one word for one meaning, sentence case, short formats.

## Colors

A near-monochrome palette of cool greys, with one green and one red. The values in the frontmatter are the dark theme, the default. The light theme has the same names; `src/styles.css` holds both.

### Primary
- **instabox Mint** (`brand`; light: `#0f7044`): the dot of a running machine, a text link, the mark of a checked or chosen control, the text caret and the text selection (at 35%). While a tile moves or a column changes its width, also the line that shows where it lands. On white it takes a darker step, so that it reads as text.

### Neutral
- **Frame Black** (`background`; light: `#f2f2f2`): the frame behind the window, the sidebar, and the inside of every field and choice (a well in the window).
- **Window Graphite** (`canvas`, `card`; light: `#fafafa`, `#ffffff`): the app window, every card and every dialog. In the dark theme a card has the same fill as the window; only its ring and shadow separate it. In the light theme a card is white.
- **Raised Graphite** (`popover`, `accent`; light: `#ffffff`, `#f2f2f2`): menus, popovers, tooltips and the search; also the hover fill of a row (at 60%), of a ghost button, and the open section or page in a list.
- **Pressed Graphite** (`accent-strong`; light: `#e6e6e6`): the chosen item in a segmented control, the focused item in a menu, a finished step's mark, and the track of a meter.
- **Rule Grey** (`border`; light: `#e6e6e6`): the line under a card's head, a table's head and a bar, between steps, and between the machine list and the pane.
- **Faint Rule** (`line-subtle`; light: `#f0f0f0`): the line between two rows.
- **Strong Rule** (`line-strong`; light: `#cccccc`): the edge of an unchecked control, the scrollbar thumb, and the second series of a chart.
- **Hairline** (`hairline`; light: `#0000000f`): the 1px ring that is the edge of every card, menu, tooltip and toast.
- **Field Edge** (`input`; light: `#00000024`): the 1px edge of a field, an outline pill and a segmented control.
- **Paper White** (`foreground`, `primary`; light: `#0c0c0d`): text, and the fill of the one main-action pill.
- **Muted Grey** (`muted-foreground`; light: `#4d4d4d`): labels, table heads, secondary columns, hints, icon buttons at rest, and the data in charts and meters.
- **Subtle Grey** (`subtle-foreground`; light: `#67676c`): counts beside a label, placeholders, the "+N" after a problem, the paused dot, and the focus outline (`--ring`).

### Tertiary
- **Soft Red** (`urgent`, `destructive-text`; light: `#dc2626`, `#b91c1c`): the dot of the error state, failed jobs in a chart, a meter near its limit, the title of a card that destroys, and the text of a destructive button or menu item. `destructive-soft` is the fill of the confirm button and `destructive-line` its edge and the edge of an invalid field.

### Named Rules
**The One Green Rule.** Green means running, link or chosen. It never decorates, never fills a button, and never marks success in prose.

**The Red Means Loss Rule.** Red means a failure, a limit that is near, or an action that destroys. A warning that is none of these is told by its words and by text weight (foreground for a concern, muted for something to watch), not by colour.

**The Neutral Focus Rule.** The focus outline is grey, not green, so that green keeps its meanings: 1.5px with a 2px offset. A field shows it as 1px on its own edge.

**The Grey Steps Rule.** Hierarchy in text uses three greys: foreground, muted, subtle. Do not add a fourth.

## Typography

**Display Font:** none. Titles use the body family at a larger size.
**Body Font:** Rethink Sans Variable (with ui-sans-serif, system-ui, sans-serif)
**Label/Mono Font:** ui-monospace (with SF Mono, Menlo, Consolas, monospace)

**Character:** One humanist grotesque at two weights. The 450 "medium" is only a little heavier than 400, so emphasis is quiet; light, tightly tracked titles give the calm of context.dev's dashboard.

### Hierarchy
- **Headline** (400, 24px on 32px, -0.035em): the page title ("Machines", "Usage"), one for each page, and the value of a number tile.
- **Title** (400, 18px on 24px, -0.02em): the machine name in the workspace header and every dialog title.
- **Body** (400, 14px on 22px; compact 13px on 20px): all UI text and data. Fields go to 16px below 768px so that a phone does not zoom.
- **Body Strong** (450, the body size): buttons, a card's title, the label of a setting, the current item in a list, the title of an empty state.
- **Label** (450 or 400, 12px on 16px): table heads, group rows, hints, tooltips, counts, chart axes. It does not change with the density.
- **Mono** (400, the body size): IDs, commands, file and console content. The terminal has a font and a size of its own (Preferences).

### Named Rules
**The Two Weights Rule.** Use 400 and 450 only. There is no semibold, no bold and no uppercase label anywhere in the build.

**The Tabular Figures Rule.** Every number that can stand above another number (cost, size, vCPU, count) uses tabular figures and, in a table or a numeric field, aligns right.

## Layout

**Shell.** From 768px up, the frame holds the sidebar at the left: 240px with words, or a 48px rail of icons (⌘B; the choice is stored). The window fills the rest with an 8px inset at the top, right and bottom, and it scrolls inside itself. Below 768px the window becomes the page, a 56px top bar holds the menu button and the wordmark, and the sidebar opens as a 288px sheet.

**Page frame.** A page is centred at a maximum of 84rem (no maximum with the full page width), with 32px padding, or 16px by 24px on a phone. It is always the same stack: the header (the title at the left, the page's one main action at the right), the toolbar 24px under it (the filter first, then the state toggle and the group select; Columns and Layout at the right end), and the content 12px under the toolbar or 24px under the header. The content is a grid of 12 columns with one 24px gap.

**Page forms.** The job decides the form (`src/components/kit.tsx`):

1. **Watch** numbers and things that change: `Tiles` with the Layout menu. Machines, a machine's Overview, Files and Logs, Usage, CI. Only these.
2. **Do** a task with an order: `Steps`. New machine, the first setup of CI.
3. **Change** settings: `Sections` of `SettingsCard`s. Settings, Billing, Profile, Preferences, a machine's Settings.
4. **Read a list:** one table over the full width; its head and foot stay in view and the rows scroll between them. Snapshots, Ports, Secrets, API keys, Webhooks, Members, Support.
5. **Read one thing** (a job, a webhook, a ticket): the thing over 8 columns, `Card`s of facts and actions over 4.

**Workspace.** An open machine fills the window with no page padding. From 1024px up the machine list (288px) is at the left, with the filter, order and groups of the table. The pane has a 56px header (name, state, lifecycle buttons, "…"), a 40px bar with the five views, the view with 16px padding, and the terminal dock. The dock is at the bottom, at the right or at the left. At the bottom it opens at a third of the pane; at a side at 45%, and only in a pane of 1100px or more.

**Container queries.** The parts name their containers: `page`, `block`, `tile`, `rows`, `step`, `bar`, `head`. Blocks and tiles stack in one column where the page is under 48rem. A table drops columns, not lines, by the width of its own tile; what it hides is on the first cell's second line.

**Rhythm.** 4px steps: 8px between controls, 12px cell padding, 20px (compact 16px) at the edges of a card, 24px between blocks. Controls are 36px high (compact 32px) and 40px below 768px.

### Named Rules
**The Page Rule.** Tiles to watch, steps for an order, sections for settings, one table for a list. Do not mix two forms on one page, and do not put the Layout menu on a page that is not form 1.

**The Container Rule.** A card or a table asks its container for room, never the window. The same part then fits in a page, a tile, a step and a dialog.

**The One Row Height Rule.** A table row, a label and value row and a card's head have the same height, so that blocks side by side keep one rhythm.

## Elevation & Depth

Depth is a hybrid of tonal layers and shadow. The three tones (frame, window, raised) carry most of it. A card adds a 1px hairline ring and a soft three-step shadow in place of a border. Anything that floats (menu, popover, tooltip, dialog, toast) uses a raised shadow that is wider. A modal adds a black scrim: 60%, or 30% in the light theme.

### Shadow Vocabulary
- **Card** (`box-shadow: 0 0 0 1px var(--hairline), 0 1px 1px #0000000d, 0 2px 4px #0000000f, 0 4px 14px -4px #0000001a`): every card and tile, and the app window on the frame.
- **Raised** (`box-shadow: 0 0 0 1px var(--hairline), 0 4px 12px -2px #00000066, 0 12px 32px -8px #00000080`): menus, selects, popovers, tooltips, dialogs, the search. The light theme has a softer one.

### Named Rules
**The Ring Not Border Rule.** A container's edge is the hairline ring in its shadow, never a CSS border. Borders are for lines inside a container: under a head, between rows, between the list and the pane.

## Shapes

The corner scale grows with the size of the surface: 4px for a checkbox, a key cap and a link's focus box; 6px for a menu item, a nav item and a list row; 8px for a card, a field, a choice and a section's item; 10px for a menu, popover, tooltip, toast and the search; 12px for the app window and a dialog. Everything you press is a pill: buttons, icon buttons, segmented controls. The state dot is an 8px circle: filled green (running), filled grey (paused), hollow grey ring (stopped), pulsing foreground (an action is under way), filled red (error).

## Components

### Buttons
- **Shape:** a pill, the height of the density (36px or 32px) and 40px below 768px; 16px icons. `sm` is 32px, `xs` 24px.
- **Primary:** the `primary` fill. One for each view at most: "New machine", "New key", the submit of a dialog, Start or Resume in the workspace header when the machine is off.
- **Outline:** a transparent pill with the field edge. Every secondary action: Pause, Stop, Continue, Clear filters, Try again, bulk actions.
- **Danger:** an outline pill with red text that ends in "…". It is the way to a confirmation.
- **Destructive:** the soft red fill with the red edge and red text. Only the confirm button of a dialog.
- **Ghost:** no edge; the raised fill on hover. Icon buttons in rows, Back, copy buttons.
- **Hover / Focus:** colour transitions only. Focus is the neutral outline; inside a box that scrolls it is inset. Disabled is 50% opacity.

### Segmented control
- **Style:** an outlined pill track (the field edge), 2px inner padding; the chosen item has the pressed fill and foreground text. A count may follow an item's label in subtle 12px figures ("Paused 15"); a narrow page hides the counts.
- **Use:** the state filter of a list, the views of Snapshots, and a setting with two to four short values. One item is always chosen.

### Cards / Containers
- **Corner Style:** 8px.
- **Background:** the card colour.
- **Shadow Strategy:** the Card shadow (see Elevation & Depth).
- **Border:** none; the hairline ring is the edge.
- **Head:** one row high, the title at the left, a value or a control at the right, the rule under it.
- **Internal Padding:** none for a table (cells pad themselves); 20px, compact 16px, for all other content.
- **States:** empty, no match, error and loading take the same height (176px) in every card.

### Tiles
A tile is a card that the user can arrange. Its head is the handle; its "…" menu folds or hides it, and moves it where the tiles are one column. Several tiles can be the tabs of one card. The Layout menu has five presets: Bento, Columns, Tabbed, Zen, Custom, then "Tidy up", the hidden tiles and "Reset layout". The keyboard does the same: Space picks a tile up, the arrows move it, Space drops it, Escape cancels. The columns of a row end on one line, so there is no hole.

### Steps
One card with one row for each decision (at least 48px). One step is open; a closed step shows what is chosen at the right, so the closed steps are the summary. The mark is a 20px circle: a ring with a number (to do), filled (now), a check (done), "!" on red (must change). Every step starts with a good value. Continue is an outline pill and Back a ghost; the one primary button is outside the steps, in the price card of New machine.

### Sections
- **List:** the sections at the left over 3 columns, at the height of a control; the open one has the raised fill. In a narrow page the list is one row that scrolls. The address names the section (`?section=limits`), so a link and Back work.
- **Cards:** one to three `SettingsCard`s, one under the other. A card that destroys is the last one, with a red title. A failed payment has a red title too, and comes first.
- **Row:** the label with one short hint at the left, the control (192px) or the value at the right. In a card under 32rem the control goes under the label.

**The One Title Rule.** The list names the open section, so a card with that title does not show it again. A screen reader still gets it.

### Choices
A choice is a card with a round mark in a radio group: a template, a size, how a secret is sent. At rest it is a well with the field edge; the chosen one has the raised fill, a foreground edge and a green mark. The arrow keys move the choice.

### Tables
- **Head:** 36px (compact 32px), 12px muted labels, a rule under it; it stays in view. A sortable head is a button; the active one turns foreground and shows an arrow.
- **Row:** one row high, one line, a faint rule between rows, the raised fill at 60% on hover. A click on the row opens it; a click on a control does only its own job.
- **Group row and foot:** the head height. A group row has a fold button, the name, the count and the sums; the foot has the totals.
- **Row actions:** at the right end, one direct icon action with a tooltip, then "…".

### Fields (label and value)
- **Style:** rows inside a card with the faint rule between them; the label in muted text in a 12rem column; the value beside it, not at the far edge. A short amount in a narrow card is right-aligned.

### Meters and charts
A meter is a 4px bar: muted grey on the pressed fill, red only near a real limit (the spend cap, a disk almost full), never because an included amount is used up. A chart uses muted grey for the data, the strong rule for a second series, and red for failures.

### Inputs / Fields
- **Style:** a well: the frame colour, the field edge, 8px corners, 12px side padding. The filter field has a 16px search icon and is at most 256px wide in a toolbar; its placeholder is "Filter". `/` focuses it.
- **Focus:** the neutral outline on its own edge.
- **Error / Disabled:** an invalid field takes the red line as its edge; disabled is 50% opacity.

### Menus, tooltips and toasts
- **Menu and select:** the raised colour, 10px corners, 4px padding, the Raised shadow. Items take the pressed fill on focus; a destructive item has red text and comes last after a separator.
- **Tooltip:** the raised colour, 10px corners, 12px text. Every icon-only button has one with its action in words; the delay is 200ms.
- **Toast:** bottom right, raised colour, hairline edge. It says what started ("Pausing storefront-pr-482") or what failed ("Could not pause storefront-pr-482"), with the API's message under it in muted text.

### Navigation
- **Sidebar:** on the frame, no edge. The wordmark, the workspace switcher, Search (⌘K), then the pages in three groups: Machines, Snapshots, Ports, Volume; Secrets, API keys, Webhooks, CI; Members, Usage, Billing, Settings, Support. Under them the recent machines and the month's cost with a meter. At the foot: the account menu, Hide names and the width button. Items are 32px; the active one has the raised fill and 450 weight.
- **Tabs:** a line tab list: muted labels, the active label in foreground with a 2px foreground line on the bar's rule. Not green.
- **Search:** ⌘K. Pages, machines with their state, sections of settings, actions and workspaces.

### Words and Formats
The words follow the same one-system rule as the corners. They come from `src/lib/format.ts`, `src/lib/health.ts` and the pages.
- **Nouns:** machine, workspace, template, snapshot, API key, secret, member, service identity. Never "sandbox", "box" or "org".
- **States:** Running, Paused (the API's `suspended`), Stopped, Error; while an operation runs, the API's own word (Starting, Pausing, Resuming, Stopping).
- **Actions:** Start (from Stopped or Error), Resume (from Paused), Pause, Stop.
- **Removal verbs:** Delete (it is gone), Revoke (a key stops working), Unpublish (a port stops being public), Sign out (a session). The confirm button repeats the verb and the object: "Delete machine", "Revoke key".
- **Ellipsis:** an item or button that opens a dialog ends in "…": "Delete…", "Save snapshot…".
- **Times:** "now", "9m ago", "1d ago", "in 2h"; the full form is "Dec 21, 2026, 11:43 AM". Each is the title of the other.
- **Sizes and money:** "16 GB", "4 vCPU · 8 GB · 20 GB", "$12.40", "Free".
- **Problems:** a few words, the worst first, " +N" for the others: "Host out of memory", "Not reachable", "Out of memory 41×, 6h ago", "Deletes in 4h 59m", "Cannot start", "Auto-pause off", "Running 3d".
- **Messages:** sentence case, no full stop on a label: "No machines", "No machine matches", "Clear filters", "Try again".
- **Hints:** one short sentence where the user decides or where a state needs a reason. Never a second text for what a label says.

## Do's and Don'ts

### Do:
- **Do** put every new datum in a column, a group or a field row.
- **Do** choose the page form by the job, and build the page from `kit.tsx`, `tiles.tsx`, `steps.tsx` and `sections.tsx` only.
- **Do** use the filled pill for the one main action of a view and outline pills for the rest.
- **Do** separate a card from the window with the Card shadow (hairline ring plus soft shadow).
- **Do** take sizes from the density variables (`--row-h`, `--head-h`, `--control-h`, `--pad`), and colours from the tokens, so that both themes and both densities work.
- **Do** ask the container for room (`@container`), not the window.
- **Do** right-align numbers in tabular figures.
- **Do** give every icon-only button an `aria-label` and a tooltip with the same words.
- **Do** keep a destructive action behind a confirmation whose red button names the verb and the object.
- **Do** use the words and formats above exactly: Paused, Resume, Delete/Revoke/Unpublish, "1d ago", "After 5 min idle".

### Don't:
- **Don't** add a chip, a badge or a caption to a row or a field to carry data.
- **Don't** use green for anything but running, link and chosen, or red for anything but failure, a near limit and destruction.
- **Don't** repeat a title: not under the list of sections, not in a hint, not in an empty state.
- **Don't** put a key figure in the page header; a number is a tile, a column or a field.
- **Don't** draw a CSS border around a card, a menu or a dialog; the hairline ring is the edge.
- **Don't** use a square or 6px button; buttons are pills.
- **Don't** use semibold, bold or uppercase text.
- **Don't** add motion for show. Menus and dialogs fade and zoom from 95%, a step opens and closes, a changing machine's dot pulses, a spinner turns. Reduced motion stops all but the spinner.
- **Don't** write "sandbox", "org", "suspended" or "yesterday".
- **Don't** take context.dev's own marks (dot patterns, pixel font) or the InstaBox striped cube logo.
