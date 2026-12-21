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

Every page is made of tiles. Drag a tile to move it, put it beside another tile, or make it a tab of another card. Fold or hide a tile. The **Layout** menu of each page picks a preset: **Bento** (packed without holes), **Columns** (tiles by topic), **Tabbed** (every tile a tab of one card) or **Zen** (the main tile alone). An arrangement you make by hand is kept as **Custom**. The arrangement is stored in a cookie, so the server renders the page as you left it.

### Machines

One row for each machine: state, problem, system, template, vCPU, memory, disk, cost of the month, last update.

- The **Problem** column shows what the API knows is wrong: out-of-memory kills, an error, a start lock, a planned deletion, auto-pause that is off. The **Problems** tile lists the machines that have one.
- Filter by text or by state (All, Running, Paused, Stopped, Problems). Sort by a column. Group by state, by template or by a label; each group shows its totals.
- **Columns** shows or hides each column.
- Select machines to resume, start, pause, stop or delete them together. A delete asks first.
- **Cost by group** shows where the month's cost goes.

![The Machines page, grouped by the label "app"](assets/screenshot-machines-grouped.png)

### One machine

The machine list stays at the left. The header has Pause or Resume, Stop, Save snapshot, and a **More** menu with Fork and Delete. A machine has four views: **Overview**, **Desktop**, **Files** and **Logs**.

The **Overview** is a set of tiles: Problems, Metrics (CPU, memory, network and disk I/O for the last hour or 24 hours), Details, Labels, Activity, Processes, Disk, Ports, Snapshots, Integrations, Auto-pause and max runtime, Outbound network, Size and disk, Delete.

The **terminal** is a dock at the bottom, at the right or at the left (or "Automatic": at the right when the window is wide enough). Drag its edge to resize it, or maximize it. It has 13 colour themes, two fonts, five sizes, three cursors and a scrollback setting.

![A machine: the Overview in the Bento preset, with the terminal dock](assets/screenshot-machine.png)

![A machine: the Overview in the Columns preset, with the terminal dock closed](assets/screenshot-machine-columns.png)

- **Desktop** shows the machine's desktop with the official instabox viewer, in a frame, from a short-lived desktop link. There is no VNC code of our own. The view is view-only until you click **Take control**. When the desktop is not installed or not started, the page says so and offers Install or Start.
- **Files** browses the machine's files beside how full its disks are.
- **Logs** shows the machine's operations beside the end of its console.

Files and Logs are read when you open the view or press Refresh, never on a timer.

![A machine: the desktop view](assets/screenshot-machine-desktop.png)

### New machine

Pick the system (Linux, macOS, GPU, Windows), a size with its price, and a template or a snapshot. Set the name, how many, the outbound network, labels, secrets, auto-pause, max runtime and disk. The **Review** tile follows every choice: the price while it runs and an estimate for a month. After **Create machine**, the review follows the operation, and the new machine opens when it is ready.

![New machine](assets/screenshot-new-machine.png)

### The workspace

- **Snapshots**: your snapshots and the templates. Make a machine from either, or delete a snapshot.
- **Ports**: every published port of the workspace, with its machine. Copy, open, unpublish. You publish a port on the machine's page.
- **Usage**: the cost of the month by part (compute, storage, egress, extra starts), the limits, and the cost of each machine, deleted machines included.
- **CI**: jobs for a time range (1h, 6h, 24h, 7d, 30d or a custom range), the pass rate, the median run and wait, jobs and failures over time, where the wait goes, the job history, the sizes and the GitHub installs. A job's page shows where its time went.
- **Webhooks**: endpoints with their events. Make, edit or delete one. The signing secret shows once. An endpoint's page lists its deliveries, with the attempts and the payload.
- **Support**: your tickets and their messages. File a new ticket (the same report as `instabox feedback`) or close one.
- **API keys**, **Secrets** (an environment variable, or a value added to HTTPS requests to the hosts you name), **Members** with roles and open invitations.
- **Billing**: the plan, credits and the card, the month against what the plan includes, the starts, the spend cap and the alerts. Actions that charge money (change the plan, buy credits, invoices, the card) open the official billing page or the Stripe portal.
- **Settings**: the workspace name, the invite code, OAuth apps, the apps with access, machine identities and exports of `/data`. Deleting the workspace opens the official page.
- **Profile**: your account, the linked Discord account and the sign-in sessions.
- **Volume** has no route in the public API, so the link opens the official dashboard.

![Snapshots](assets/screenshot-snapshots.png)

![Usage](assets/screenshot-usage.png)

![CI](assets/screenshot-ci.png)

![Billing](assets/screenshot-billing.png)

### Preferences

Theme (dark, light, or the system's), density (comfortable or compact), page width, a sidebar with words or icons only, relative or absolute times, the default tile layout, how often the machine list is read again, the view a machine opens on, the side of the terminal dock, all the terminal settings, and whether the desktop opens with control.

![Preferences](assets/screenshot-preferences.png)

![The Machines page in the light theme](assets/screenshot-machines-light.png)

### Keyboard

- **Cmd+K** opens the command menu: every page, every machine with its state, the actions and the workspaces. Enter opens; Cmd+Enter opens a machine with its terminal.
- **?** opens the sheet of every shortcut. **N** makes a machine. **G** then a letter goes to a page.

![The command menu](assets/screenshot-palette.png)

### Mask names

**Mask names** in the sidebar replaces every name, ID and email with invented ones that look real, so you can share a screenshot. **Shuffle names** picks another set. While the mask is on, the dashboard refuses every change.

## How it works

- `src/server/proxy.server.ts`: `/api/instabox/v1/...` is the instabox API's `/v1/...` with the sign-in attached. The browser never sees the token. The proxy refuses requests from other sites and from other local pages, and only a `localhost` Host. While the server renders a page, the same code runs in the process, with no HTTP request.
- **The mask.** With "Mask names" on, every answer passes `src/server/mask.ts` in the proxy: names, IDs and emails become invented ones that look real. The server turns the IDs of a request back, and it refuses every change while the mask is on.
- **The wake guard.** Some reads run inside the machine (`processes`, `files`): the API first resumes a machine that paused itself. The proxy sends such a read only when the machine runs; for any other state it answers `409` itself.
- **The live stream** (`src/server/live.server.ts`, `src/instabox/live.ts`). The pages do not poll. Each visible tab holds one event stream (`/api/live/stream`), and the local server is the one reader of the API for all tabs:
  - it follows an operation with the API's long poll (`GET /v1/operations/{id}?wait=25s`), so the end of a pause or a resume shows at once;
  - it reads the machine list every 2.5 s while a machine changes state, else at the pace in Preferences (default 30 s), and at once when a tab becomes visible;
  - it reads nothing while no tab is visible. A hidden tab closes its stream.

  The stream carries only what changed, and feeds the query cache, so the list, the open machine, the sidebar and the command menu change together. A machine's page takes its machine from the same list. With "Mask names" on, the stream passes the same mask. The stream reads only the machine list, machine records and operations: nothing that runs in a machine.
- **The terminal's own connection** (`src/server/ws-bridge.ts`). The bridge owns the connection to the machine, one for each machine and session, and the browser's socket attaches to it. A refresh or a return attaches to the open connection and shows the screen as it was (the bridge keeps it in a headless terminal), with nothing sent to the machine: a new connection would replay the shell's output, and those bytes restart the machine's idle time. A resize goes to the machine only when the visible size changed. When the terminal is not visible for the time in Preferences ("Keep the connection", default 2 min), the bridge closes the connection; the shell on the machine keeps running. At most 4 connections stay open without a viewer, and never more than the API's 8. Every connection has `wake=0`, so it never wakes a paused machine. The bridge runs with `pnpm dev` and `pnpm preview`.
- `src/server/credentials.server.ts`: reads the CLI's sign-in and asks the CLI to renew it.
- `src/instabox/schema.d.ts`: the API's types, generated from its OpenAPI document. Run `pnpm gen:api` to update them.
- `src/components/kit.tsx`: the few parts that every page is made of. `src/components/tiles.tsx` and `src/lib/layouts.ts`: the tiles and their stored arrangement. `src/styles.css` holds the design tokens. `DESIGN.md` records the design rules; `PRODUCT.md` records the product.

## Scripts

| Command | What it does |
| - | - |
| `pnpm dev` | Starts the app on port 3000. |
| `pnpm build` | Makes a production build. |
| `pnpm preview` | Serves the production build on port 3000. |
| `pnpm typecheck` | Checks the types. |
| `pnpm gen:api` | Generates the API types again. |
