# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

One person: a developer who owns an instabox account with a personal org and a shared paid workspace. The workspace holds about 25 sandboxes, most of them made by automation (app preview harnesses, forks, CI), not by hand. The user runs this dashboard on their own computer and opens it between coding tasks to check on machines, enter one, or clean up.

Confirmed on 2026-12-21: the only user is the owner, locally. No team use and no hosting are planned.

## Product Purpose

A local, alternative dashboard for instabox (cloud Linux sandboxes for coding agents). It replaces dashboard.instabox.sh for daily use and does not reimplement the service: every request is forwarded to the official instabox API.

The four jobs, all confirmed as frequent:

1. Control a fleet: find machines among dozens, then start, pause, stop or delete them.
2. Get into a machine: SSH, a terminal, the desktop or a published port.
3. Watch cost and usage: which machines and workspaces use the most compute, disk and money.
4. Investigate problems: errors, OOM kills, logs and metrics of a machine.

Success: each job takes fewer steps and less hunting than in the official dashboard.

## Positioning

The official dashboard shows one sparse row per machine, opens a machine over the list, and keeps problems and cost on other pages. This dashboard has its own layout and shows more through structure:

- The Machines table has a column for a machine's problem, three number columns for vCPU, memory and disk, the cost of the month, groups by label with the cost of each group, and a filter for machines with a problem.
- An open machine is a workspace: the list stays at the left in the same view as the table, the terminal is docked under the tabs, and the machine's problems and cost come first.

## Operating Context

- Runs at `http://localhost:3000`, for one user, on the user's computer.
- The sign-in is the instabox CLI's (`instabox login`). The server reads it from `~/.config/instabox` and never signs in itself.
- The CLI, coding agents and automation drive the same account, so machines appear, change state and disappear without the user acting.
- The data is the instabox REST API. Its OpenAPI document generates the typed client (`pnpm gen:api`).

## Capabilities and Constraints

- Built: Machines (filter, state and problem filters, sort, groups by label, selection with actions on many machines, create, delete). A workspace for each machine with the machine list beside it, a docked terminal, problems, details with cost, metrics, published ports, a file browser, logs and settings. Snapshots and templates. Usage and cost by machine. API keys. Secrets. Members. A command menu.
- Offered by the API and not built yet: the desktop (VNC) view of a machine, webhooks, CI jobs, billing and workspace settings. The rail links to the official dashboard for these.
- Terms: the API says `machine` and `sandbox` for the same thing; this product says "machine". The API state `suspended` is "paused". An `org` is a "workspace".
- Stack, set by the user: TanStack Start, Tailwind and shadcn/ui.
- Actions change real machines, some in a shared workspace. A delete needs a confirmation.
- Undecided: the product's name. The working name is `instabox-alternative-ui`.

## Brand Commitments

- The product is an instabox dashboard. It keeps the name "instabox" and the instabox brand: black, white, greys and one mint green (`#3ecf8e`, measured on instabox.sh). It does not copy the InstaBox striped cube logo.
- The design system is context.dev's, converted to the instabox brand. The user said on 2026-12-21: "I like how context.dev is designed, their color structure, format, border, background and all between. We can easily take that and convert it to how instabox is branded." So the structure (three background layers, hairline rings and soft shadows in place of borders, the line and text scales, the corner scale with pill buttons, the focus outline, Rethink Sans at weights 400 and 450) comes from context.dev's dashboard system, and its blue becomes the instabox green. context.dev's own marks (the dot patterns, the pixel font) are not taken.
- The user's verdicts, which bind later work:
  - On a first, expressive build: "Too much text and color variation. TOO much TEXT EVERYWHERE." "the roundness of the items, btns, placement etc seems weird."
  - On a second build that followed the official layout: "Wait did you just copy the existing design? Like how does that even help me?"
  - Then: "Just because I said simplify, you would copy original design which lacks a ton of things? Just because I said to add more things, you would add very random words everywhere? ... Don't add random things, don't simply too much and don't just copy original dashboard."
- The position that follows: more data comes from structure (a column, a group, a field in the machine pane), never from chips, captions or extra lines; the layout is its own (the machine list stays beside the open machine, the terminal is docked under the tabs); each element does one job for one of the four jobs; one system for corners, sizes, colour and position.
- The user gave the direction choice to Claude and does not want to decide design rounds.
- No final product name is set. The working name is `instabox-alternative-ui`.

## Evidence on Hand

- Real account data through the local proxy: 2 workspaces and 26 machines at the time of writing.
- A screenshot of the official Machines page, given by the user as the thing to beat.
- No testimonials, benchmarks or other claims exist. Future work must not invent any.

## Product Principles

1. Data through structure. A datum gets a column, a group or a field. It never gets a chip, a caption or a second line.
2. Its own layout. The list beside the machine, the docked terminal, problems and cost in view.
3. Each element does one job for one of the four jobs. An element with no job goes.
4. One system for corners, sizes, colour, words and position on every page.
5. The API is the truth. Nothing about the service is reimplemented or faked.
