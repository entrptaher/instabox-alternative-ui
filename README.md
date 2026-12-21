<img src="assets/icon.svg" width="64" height="64" alt="">

# instabox-alternative-ui

An alternative dashboard for [instabox](https://instabox.sh). It runs on your computer and forwards every request to the official instabox API, so nothing of the service is reimplemented.

![The Machines page](assets/screenshot-machines.png)

The screenshots show invented data.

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

### Machines

One line for each machine, with a column for each fact: state, problem, template, vCPU, memory, disk, cost of the month, last update.

- The **Problem** column shows what the API knows is wrong: out-of-memory kills, an error, a start lock, a planned deletion, auto-pause that is off.
- Filter by text, by state, or to the machines that have a problem. Sort by a column. Group by a label; each group shows the sum of its cost.
- Start, resume, pause, stop and delete one machine or the selected machines. A delete asks first.

![The Machines page, grouped by a label](assets/screenshot-machines-grouped.png)

### One machine

A machine opens as a workspace. The machine list stays at the left, with the same filter, order and groups as the table. The terminal stays docked under the tabs; drag its edge to change its height.

| Tab | Content |
| - | - |
| Details | The problems first, then the specification, the cost, the SSH command and the labels. |
| Metrics | CPU, memory, network and disk I/O for the last hour or the last 24 hours. |
| Ports | The published ports, with their URLs and access. Publish and unpublish. |
| Files | A file browser for a running machine. |
| Logs | The operations on the machine and its console. |
| Settings | Name, auto-pause, delete. |

![A machine: the list, its details and the terminal](assets/screenshot-machine.png)

![A machine: metrics](assets/screenshot-machine-metrics.png)

### The account

- **Snapshots** and templates. Create a machine from either.
- **Usage**: the cost of the month by part, the limits, and the cost of each machine, deleted machines included.
- **API keys**, **Secrets**, **Members**.
- A command menu: Cmd+K.

![Usage](assets/screenshot-usage.png)

Not built: the desktop (VNC) view of a machine, webhooks, CI jobs, billing and workspace settings. The sidebar links to the official dashboard for these.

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
- `src/components/kit.tsx`: the few parts that every page is made of. `src/styles.css` holds the design tokens. `DESIGN.md` records the design rules; `PRODUCT.md` records the product.

## Scripts

| Command | What it does |
| - | - |
| `pnpm dev` | Starts the app on port 3000. |
| `pnpm build` | Makes a production build. |
| `pnpm typecheck` | Checks the types. |
| `pnpm gen:api` | Generates the API types again. |
