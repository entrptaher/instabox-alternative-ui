<img src="assets/icon.svg" width="64" height="64" alt="">

# instabox-alternative-ui

An alternative dashboard for [instabox](https://instabox.sh). It runs on your computer and forwards every request to the official instabox API, so nothing of the service is reimplemented.

![The Machines page](assets/screenshot-machines.png)

All screenshots show invented data: a demo workspace, made-up machines, costs, terminal output and desktop. They come from a local mock of the API, not from a real account.

## Run it

1. Sign in with the instabox CLI: `instabox login`
2. Install the dependencies: `pnpm install`
3. Start the app: `pnpm dev`
4. Open `http://localhost:3000`

The dashboard uses the sign-in of the instabox CLI. It reads `~/.config/instabox/credentials.json` and never writes it. When the access token is about to expire, the server runs `instabox whoami`, and the CLI renews the token. To use another account, run `instabox login` again; the page continues by itself.

Environment variables, all optional:

| Variable | Meaning |
| - | - |
| `INSTABOX_API_KEY` | An API key (`ibk_...`) to use in place of the CLI sign-in. A key cannot use every route. |
| `INSTABOX_API_URL` | The API to forward to. Default: `https://api.instabox.sh`. |
| `INSTABOX_CLI` | The command of the instabox CLI. Default: `instabox`. |
| `INSTABOX_UI_ALLOWED_HOSTS` | More host names the server answers on, comma separated. Default: `localhost` only. |

## What is in it

Pages for the same kind of job have the same form. Numbers that change are tiles, a task with an order is a list of steps, settings are sections, and a list is one table.

On Machines, a machine's Overview, Files and Logs, Usage and CI you can arrange the tiles. Drag a tile to move it, put it beside another tile, or make it a tab of another card. Fold or hide a tile. The **Layout** menu picks a preset: **Bento** (packed without holes), **Columns** (tiles by topic), **Tabbed** (every tile a tab of one card) or **Zen** (the main tile alone). An arrangement you make by hand is kept as **Custom**. A cookie stores it, so the server renders the page as you left it.

### Machines

One row for each machine: state, problem, system, template, vCPU, memory, disk, cost of the month, last update.

- The **Problem** column shows what the API knows is wrong: an error, out-of-memory kills, a start that is blocked, a planned deletion, auto-pause that is off. The **Problems** tile lists the machines that have one.
- Filter by text or by state (All, Running, Paused, Stopped, Problems). Sort by a column. Group by state, by template or by a label; each group shows its totals.
- **Columns** shows or hides each column.
- Select machines to resume, start, pause, stop or delete them together. A delete asks first.
- The cost tile shows the month's cost by label or by template.

![The Machines page, grouped by the label "app"](assets/screenshot-machines-grouped.png)

### One machine

The machine list stays at the left. The header has Pause or Resume, Stop, Save snapshot, and a "…" menu with Fork and Delete. Under it are five views.

The **Overview** is a set of tiles: Problems, Metrics (CPU, memory, network and disk I/O for the last hour or 24 hours), Details, Activity, Processes, Disk use, Ports, Snapshots.

The **terminal** is a dock at the bottom, at the right or at the left (or "Automatic": at the right when the window is wide enough). Drag its edge to resize it, or maximize it. It has 13 colour themes, two fonts and five sizes.

![A machine: the Overview with the terminal dock](assets/screenshot-machine.png)

- **Desktop** shows the machine's desktop with the official instabox viewer, in a frame, from a short-lived link. It is view-only until you click **Take control**. When the desktop is not installed or not started, the page offers Install or Start.
- **Files** browses the machine's files beside how full its disks are.
- **Logs** shows what happened to the machine beside the end of its console.
- **Settings**: name, labels, auto-pause, max runtime, size, disk, internet access, SSH tokens, connected services, delete.

Files and Logs are never read on a timer.

![A machine: its settings](assets/screenshot-machine-settings.png)

![A machine: the desktop view](assets/screenshot-machine-desktop.png)

### New machine

Four steps in one card: system (Linux, macOS, GPU, Windows) and template or snapshot, size with its price, name, options (auto-pause, max runtime, internet access, labels, secrets). Every step starts with a good value, so you open only what you want to change. The card beside them shows the price while the machine runs and an estimate for a month. After **Create machine** the page shows the progress, and the new machine opens when it is ready.

![New machine](assets/screenshot-new-machine.png)

### The workspace

- **Snapshots**: your snapshots and the templates. Make a machine from either, or delete a snapshot.
- **Ports**: every published port of the workspace, with its machine. Copy, open, unpublish. You publish a port on the machine's page.
- **Usage**: the cost of the month by part (compute, disk, traffic, extra starts), the limits, and the cost of each machine, deleted machines included.
- **CI**: three steps to the first job (connect GitHub, choose a size, run a job). Then, for a time range (1h to 30d, or custom): the pass rate, the typical run and wait, jobs and failures over time, why jobs wait, the job history, the sizes and the GitHub accounts. A job's page shows where its time went.
- **Webhooks**: endpoints with their events. Make, edit or delete one. The signing secret shows once. An endpoint's page lists its deliveries, with the attempts and the payload, and can send one again.
- **Support**: your tickets and their messages. Make a new ticket or close one.
- **API keys**, **Secrets** (an environment variable, or a value added to HTTPS requests to the hosts you name), **Members** with roles and open invitations.
- **Billing**: the month, the plan, the spend cap, the machine starts, credits, the card and the alerts. Actions that charge money open the official billing page or the Stripe portal.
- **Settings**: the workspace name, the invite code, OAuth apps, the apps with access, service identities and exports of `/data`. Deleting the workspace opens the official page.
- **Profile**: your account, the sign-ins and the linked Discord account.
- **Volume** has no route in the public API, so the link opens the official dashboard.

![Snapshots](assets/screenshot-snapshots.png)

![Usage](assets/screenshot-usage.png)

![CI](assets/screenshot-ci.png)

![Billing](assets/screenshot-billing.png)

### Preferences

Theme (dark, light, or the system's), density, page width, sidebar, relative or absolute times, the default layout, how often the machine list is read again, the view a machine opens on, all the terminal settings with a live sample, and whether the desktop opens with control.

![Preferences: the terminal](assets/screenshot-preferences.png)

![The Machines page in the light theme](assets/screenshot-machines-light.png)

### Keyboard

- **Cmd+K** opens the search: every page, every machine with its state, the sections of the settings, the actions and the workspaces. Enter opens; Cmd+Enter opens a machine with its terminal.
- **?** opens the sheet of every shortcut. **/** goes to the filter. **N** makes a machine. **G** then a letter goes to a page.

![The search](assets/screenshot-palette.png)

### Hide names

**Hide names** (the mask at the foot of the sidebar, also in the search) replaces names, IDs and emails with invented ones that look real, so you can share a screenshot. **Other names** picks another set. While names are hidden, the dashboard refuses every change and does not show the desktop.

It does not hide words in terminal text that the app does not know, label keys, well-known secret names such as `GITHUB_TOKEN`, and numbers. Look at a picture before you share it.

## How it works

- `src/server/proxy.server.ts`: `/api/instabox/v1/...` is the instabox API's `/v1/...` with the sign-in attached. The browser never sees the token. The proxy refuses requests from other sites and from other local pages, and only a `localhost` Host. While the server renders a page, the same code runs in the process, with no HTTP request.
- **Hidden names.** With "Hide names" on, every answer passes `src/server/mask.ts` in the proxy. The server turns the IDs of a request back, and it refuses every change.
- **The wake guard.** Some reads run inside the machine (`processes`, `files`): the API first resumes a machine that paused itself. The proxy sends such a read only when the machine runs; for any other state it answers `409` itself.
- **The live stream** (`src/server/live.server.ts`, `src/instabox/live.ts`). No page polls the machine list. Each visible tab holds one event stream (`/api/live/stream`), and the local server is the one reader of the API for all tabs:
  - it follows an operation with the API's long poll (`GET /v1/operations/{id}?wait=25s`), so the end of a pause or a resume shows at once;
  - it reads the machine list every 2.5 s while a machine changes state, else at the pace in Preferences (default 30 s), and at once when a tab becomes visible;
  - it reads nothing while no tab is visible. A hidden tab closes its stream.

  The stream carries only what changed, and feeds the query cache, so the list, the open machine, the sidebar and the search change together. With "Hide names" on, it passes the same mask. It reads only the machine list, machine records and operations: nothing that runs in a machine.
- **The terminal's own connection** (`src/server/ws-bridge.ts`). The bridge owns the connection to the machine, one for each machine and session, and the browser's socket attaches to it. A refresh or a return attaches to the open connection and shows the screen as it was (the bridge keeps it in a headless terminal), with nothing sent to the machine: a new connection would replay the shell's output, and those bytes restart the machine's idle time. When the terminal is not visible for the time in Preferences ("Keep the connection", default 2 min), the bridge closes the connection; the shell on the machine keeps running. At most 4 connections stay open without a viewer, and never more than the API's 8. Every connection has `wake=0`, so it never wakes a paused machine. The bridge runs with `pnpm dev` and `pnpm preview`.
- `src/server/credentials.server.ts`: reads the CLI's sign-in and asks the CLI to renew it.
- `src/instabox/schema.d.ts`: the API's types, generated from its OpenAPI document. Run `pnpm gen:api` to update them.
- `src/components/kit.tsx`: the few parts that every page is made of. `steps.tsx`, `sections.tsx` and `tiles.tsx` beside it: the steps, the sections and the tiles (`src/lib/layouts.ts` keeps their arrangement). `src/styles.css` holds the design tokens. `DESIGN.md` records the design rules; `PRODUCT.md` records the product.

## Scripts

| Command | What it does |
| - | - |
| `pnpm dev` | Starts the app on port 3000. |
| `pnpm build` | Makes a production build. |
| `pnpm preview` | Serves the production build on port 3000. |
| `pnpm typecheck` | Checks the types. |
| `pnpm gen:api` | Generates the API types again. |
