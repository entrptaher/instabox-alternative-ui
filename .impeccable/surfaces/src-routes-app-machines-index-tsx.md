---
version: 1
slug: "src-routes-app-machines-index-tsx"
primary_target: "src/routes/_app/machines.index.tsx"
related_targets: ["src/routes/_app/machines.$id.tsx","src/routes/_app.tsx","src/components/kit.tsx","src/components/app-sidebar.tsx","src/routes/_app/snapshots.tsx","src/routes/_app/usage.tsx","src/routes/_app/keys.tsx","src/routes/_app/secrets.tsx","src/routes/_app/members.tsx"]
---

# The dashboard: shell, Machines, the machine workspace, and the account pages

Scope: the app shell, `/machines`, `/machines/$id` with its tabs and docked terminal, `/snapshots`, `/usage`, `/keys`, `/secrets`, `/members`. Visitor mode: Operate.

## Audience and task

One developer, alone, on their own computer, between coding tasks, beside a dark editor. They open the dashboard to find a machine, see what is wrong with it, act on it or get into it, and to read what the workspace costs. They also share screenshots of it as their own dashboard.

Content: only what the instabox API returns. Nothing is invented.

Constraints: TanStack Start, Tailwind and shadcn/ui. Actions change real machines, some shared. A delete asks first. The sign-in is the instabox CLI's.

## The user's verdicts (2026-12-21); they bind every change

- Build 1 (expressive): "Too much text and color variation. TOO much TEXT EVERYWHERE." "the roundness of the items, btns, placement etc seems weird."
- Build 2 (the official layout, cleaned): "did you just copy the existing design? Like how does that even help me?"
- "Don't add random things, don't simply too much and don't just copy original dashboard."
- "I like how context.dev is designed, their color structure, format, border, background and all between. We can easily take that and convert it to how instabox is branded."

## Direction contract

THESIS: Data through structure, in a layout of its own. A machine's problem, size and cost each have a column; an open machine is a workspace with the list beside it and the terminal docked under its tabs. It refuses two things: the official dashboard's sparse table with a machine that opens over the list, and information added as chips, captions and extra lines.

OWN-WORLD: context.dev's dashboard system on the instabox brand. Three layers: a near-black frame (`#0c0c0d`), one rounded app window on it (`#151517`, 12px corners), and cards in the window with a 1px hairline ring and a soft shadow in place of a border. Pill buttons, a white pill for the one main action, 8px fields that are darker wells, 8px cards, 10px menus. Rethink Sans at 400 and 450, 13px data, light 24px titles with tight tracking. One colour: the instabox green (`#3ecf8e`) for a running machine, links, focus and a checked control; red only for an error and a destructive action.

STORY: The user reads the table and sees at once what runs, what has a problem and what costs money; opens a machine and has its problems, its details and its terminal together; moves to the next machine with one key.

FIRST VIEWPORT: A 48px rail of icons on the frame. The app window fills the rest. In it: the title "Machines" at the left and the cost of the month at the right, in the same light type; one toolbar (filter, the state and Problems filter, the Group select, "New machine"); then the table, one line for each machine: name, state, problem, template, vCPU, memory, disk, cost, updated.

SIGNATURE INTERACTION: The workspace. Opening a machine keeps the list at the left in the same view as the table (the same filter, order and groups); the arrow keys change the machine; the terminal stays docked under the tabs and its edge can be dragged. Motion: none for show; a pulsing dot while a machine changes.

FORM: Pinned by the user: context.dev's design system converted to the instabox brand, on a structure that came from four impeccable reviews (critique, audit, distill with clarify, layout with typeset). The roll's standing exit, seed key 70a67868 (`.impeccable/decision/roll.json`).

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Unresolved

- The product's name.
- The desktop (VNC) view of a machine, webhooks, CI jobs, billing and workspace settings are not built. The rail links to the official dashboard.
- Actions that change data follow the API's types but were not run against the real account.
