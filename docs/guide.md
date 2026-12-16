# ConduitCraft guide

This page is the guide and schema reference for ConduitCraft. The [README](../README.md) covers install and the product overview, and the [showcase walkthrough](showcase.md) shows every feature in one example. To have an AI chat convert an image or another tool's diagram into a Blueprint file, give it the [LLM rules](llm-rules.md).

## The canvas

Design mode is the drafting surface. The stencil palette sits on the left, the canvas in the middle, and the property inspector on the right. Data View hides the palette, filters wires by tone, and opens lineage, the live trace, and the scenario editor.

The tools (Select, Wire, Hand, Text and Frame) are at the top of the left panel whether the component list is open or folded. The menu button at the right of the top bar holds file, view and settings actions such as Save, Export, Auto-Layout and Preferences. `Cmd/Ctrl+K` searches every action.

![The Design lens fitted to the Marquee showcase: lenses on top, the dock at the bottom, zoom at the bottom right](images/design-canvas.png)

![A component selected at 100%, with its properties open on the right](images/design-selected.png)

## Lenses

A lens changes what the canvas emphasises, not what you can do. Press `1` to `4` to switch, or use the lens buttons in the top bar.

| Key | Lens | What it is for |
| --- | --- | --- |
| `1` | Design | Build the diagram. Components, wires and swimlanes edit freely. |
| `2` | Traffic | Run scenarios and watch packets travel. You can also fail components here. |
| `3` | Review | See the insights the rules found, as badges on the canvas and a list beside it. |
| `4` | Present | A clean view for showing the diagram to others. |

## Shortcuts

Undo and redo are ignored while an input, textarea, or select is focused. Copy, paste, duplicate, select-all, delete, and Escape apply in Design mode.

| Action | Shortcut |
| --- | --- |
| Undo | Cmd/Ctrl+Z |
| Redo | Cmd/Ctrl+Shift+Z, or Cmd/Ctrl+Y |
| Duplicate | Cmd/Ctrl+D |
| Copy | Cmd/Ctrl+C |
| Paste | Cmd/Ctrl+V |
| Select every node | Cmd/Ctrl+A |
| Delete the selection | Delete or Backspace |
| Clear Connect mode and the selection | Escape |
| Add or remove a node from the selection | Shift+click |
| Box-select | Shift+drag |
| Nudge the focused node | Arrow keys on its drag handle |
| Fine nudge | Shift+arrow (4px; a plain arrow moves 16px) |
| Drop a focused stencil | Enter or Space, at the center of the view |
| Activate a focused wire | Enter or Space |

A focused wire in Design mode selects that wire. The same keys in Data View select the wire’s target node. Delete or Backspace on a focused wire removes it in Design mode.

One undo step covers a whole drag, a text-edit gesture, or a burst of arrow nudges about 600ms apart. Adding, deleting, duplicating, pasting, and changing kind, icon, tone, route, or shape are each their own step.

The wheel zooms toward the pointer. The HUD also zooms, fits the diagram, and fits the selection. On a touch screen or with a pen, two fingers pan, and spreading them zooms. A click on the minimap recenters the view and leaves the zoom alone.

## Auto-layout

The command palette has several ways to tidy a diagram. **Auto-Layout Architecture** (and its Left-to-Right, Top-to-Bottom, Compact and Spacious variants) is the built-in arranger and stays the default.

**Auto-Layout: Layered (ELK)** uses the ELK library for fewer crossings on busy diagrams. It loads the first time you use it (about 440 kB over the wire, and nothing at all if you never do). It arranges the whole diagram in layers and animates the move over 320 ms (not at all if your system asks for reduced motion). It is one undo step.

- A wire end fixed to a side (not "Auto") stays on that side.
- In a left-to-right diagram, zones run as layers in order: a component stays in the zone it is in.
- Locked components stay exactly where they are and are left out of the arranging; the rest are laid out starting where they began.

## Wire routing

Each wire has one routing mode. A Blueprint file accepts the aliases below. Blueprint JSON accepts only the canonical name. An unknown value in a Blueprint file becomes `auto`.

| Canonical | In the inspector | Also accepted in a Blueprint file |
| --- | --- | --- |
| `auto` | Smart Auto (Context-Aware) | |
| `straight` | Direct Line | `direct`, `line` |
| `bezier` | Smooth S-Curve | `curve`, `scurve`, `s-curve` |
| `arc` | Curved Arc | `bow` |
| `fanout` | Vertical Fan-out | `fan-out`, `tree` |
| `orthogonal` | Rounded Elbow | `elbow`, `manhattan`, `rounded` |
| `step` | Sharp Step | `sharp`, `polyline`, `mitre` |
| `under` | Under U-Loop | `under-loop` |
| `over` | Over U-Loop | `over-loop` |

Ports are `auto`, `top`, `right`, `bottom`, or `left`. A waypoint is an optional `[x, y]` bend in canvas coordinates. Drag the handle on a wire to set it.

Tones are shared by nodes, wires, and simulation steps:

| Value | Label |
| --- | --- |
| `blue` | Primary |
| `emerald` | Success |
| `rose` | Exception |
| `violet` | Control |
| `amber` | Async |
| `cyan` | Data |
| `fuchsia` | Security |

In the Blueprint file's Mermaid block, a Primary wire is `-->`, a Success wire is `==>`, and an Exception wire is `-.->`.

## Component fields

Select a component to edit it in the inspector. **Basics** holds the title, kind, subtitle and the text on the card. **Appearance** holds the icon, colour and shape. **Review & Status** holds status, tags, links, owner and how the component copes with failing. **More details** and **Metrics & Contract** hold the remaining text fields, the metrics and the payload.

Only the title is needed. The label above the title, the badge, the footer and the interface line add text to the card, so leave them empty when they say nothing useful.

## Traffic and scenarios

A scenario is an ordered list of steps. Each step sends a packet along one wire. Open the Traffic lens, pick a scenario in the run bar and press Play. The scrubber moves through the steps, the speed button changes the pace, and Loop repeats the run.

Give a scenario a **latency budget** in milliseconds. Each wire has a typical latency, and the Review lens flags a scenario whose path adds up to more than its budget.

**Colour components by** in the run bar paints components by tone, status or tag. **Show only components with tag** hides everything else.

## Failing components

In the Traffic or Review lens, select a component and press `X` (or choose **Fail this component**) to see what stops working. Everything that can no longer be reached from an entry point fades out, and a failure summary counts what was lost. Press `X` again, or **Restore all**, to bring things back.

How a component copes is set under **Review & Status**:

- **Replicas.** More than one running copy means a failure degrades the component instead of taking it down.
- **Fallback.** Another component takes over the incoming traffic while this one is down.
- **Circuit breaker.** Recorded for the reader. It does not change what is reachable.

### Queues

A Message Queue is drawn as a pipe. When every component that reads from a queue is down, the queue is **buffering**: it holds the work, and the components that write to it carry on. Anything behind the failed reader is **delayed**, not unreachable, because its work waits and resumes when the reader is restored. In the Traffic lens, play a looping scenario and messages pile up inside the pipe; press `X` on the reader again and the queue drains. Set **Max depth** under **Review & Status** to cap the backlog: past the cap, messages go to the **Dead-letter queue** if you set one, and are dropped if you did not.

### Load balancers

A Load Balancer is drawn as a trapezoid, with the wide side towards the components it spreads traffic over. Fail one of those targets and the others take the load: they show as **rerouted**, and the balancer is not **at risk** while at least one target is up. If every target is down, the balancer is at risk. What sits behind the failed target alone is still unreachable, because a balancer cannot save work only one instance served. In the Traffic lens, a scenario that names a failed target is sent to a live one instead, and the packet shows `→` and the target's name. With nothing failed, the scenario's own steps decide the path.

Pick a **Strategy** under **Review & Status**: round robin, least connections, weighted or hash. It is recorded for the reader and shown on the card; the run does not use it.

### Streams, external components and object storage

A **Stream / Log** is a message queue where every reader gets every message, can read it again, and falls behind on its own. It is drawn as a pipe with thin lanes inside (the **Partitions**, 1 to 12, default 3; they are drawn and never simulated). Pick **Delivery** in the inspector to turn any queue into a stream, or add one from the rail. When a reader is down the stream is **buffering**, and that reader's lag grows while the other readers carry on. The chip shows the largest lag, for example `lag 12`. Compare the three: a **queue** gives each message to one reader; a **stream** gives every reader every message and keeps it so a reader can replay; an **event broker** passes a message on and forgets it.

Tick **Run by someone else** under **Review & Status** on any component to mark it as external: it is drawn with a dashed outline and an `EXTERNAL` label, on every shape and kind. A Review warning flags a synchronous call into an external component on a scenario path when the caller has no circuit breaker and the external component has no fallback. Imports never mark a component external by themselves: a different domain or a third-party image gives too many false alarms. Mermaid output writes `:::external` with a dashed `classDef`, so GitHub draws it dashed too.

**Object Storage** is a data store drawn as a bucket, wider at the top. `minio` and `localstack` images import as object storage, and `kafka`, `redpanda` and `pulsar` images, and an AsyncAPI channel with a `kafka` binding, import as streams (`nats` stays an event broker). A bucket that only a scheduler or an external component writes to is not flagged as a data store nothing reads from, because backups and exports are often write-only.

### Caches, limiters and schedulers

A **Cache** answers a share of reads itself and sends the rest to the data store behind it. Set the **Hit rate** (0 to 100, default 80) in the inspector, and pick the **Backing store**; if you leave it empty, the cache uses its only wire to a store, and the inspector shows that store greyed out. If the cache fails and a store sits behind it, reads go straight to the store: the store shows as **rerouted** and the cache's callers are **slowed**, not at risk. With no store behind it, a failed cache behaves like any failed component. In the Traffic lens, a packet that reaches a cache is a hit or a miss. Hits are spread evenly (80% means 4 in every 5), so a run always looks the same. A hit shows `HIT`, skips the steps up to and including the store's step, and goes back to the caller; a miss shows `MISS` and plays on.

A **Rate Limiter** admits some of every few requests. Set **Admit** and **Per** in the inspector (default 4 of 5). In the Traffic lens, a rejected packet turns red, shows `429` and stops at the limiter; a looping scenario starts again from the first step. The announcement "Rate Limiter rejected a request (429)" is made at most once every five seconds. A limiter that fails closed (the default) cuts off what is behind it when it is down. Tick **Fails open** and, if the limiter has exactly one outgoing wire, traffic passes through it when it is down: the limiter shows as **bypassed** instead of failed.

A **Scheduler** starts work on a timer. Write the timing in **Runs** as free text, for example `5m` or `0 3 * * *` (up to 40 characters); it shows on the card. A scheduler is an entry point, like an actor or a client: failing it cuts off the jobs it starts. A scenario whose first step is a scheduler shows `⏱` and the timing on its packet, and a looping run waits twice as long between loops. Auto layout treats a scheduler as the start of the flow.

Failing a component also fails everything inside its level. Failing a component inside a level leaves the parent alone.

## Review and insights

The Review lens runs a set of rules over every level of the diagram. The list groups issues by rule, and a click selects the component or wire the issue is about. **Mute** hides a rule for this diagram, and the choice is saved with it.

| Rule | Level | What it means |
| --- | --- | --- |
| Latency budget exceeded | Error | A scenario's wires add up to more than its latency budget. Shorten the path or raise the budget. |
| Single point of failure | Warning | If this component fails, at least one end point can no longer be reached. Add replicas or a fallback. |
| Synchronous cycle | Warning | Components call each other synchronously in a loop. Mark one wire async to break it. |
| Queue nothing reads from | Warning | A queue has wires into it and none out of it, so messages pile up forever. |
| Deprecated component in a scenario | Warning | A component with the deprecated status is still on a scenario's path. |
| At-risk component with many dependents | Warning | A component with the at-risk status has three or more components calling it. |
| Component with no wires | Info | Nothing connects to this component. |
| Data store nothing reads from | Info | Every wire into this data store only writes to it. |
| Queue with a limit and no dead-letter queue | Info | A queue has a maximum depth but nowhere to send overflow, so it drops messages when full. |
| Synchronous wire into a queue | Info | A wire into a queue is not marked async. Queues are usually written asynchronously. |
| Load balancer with fewer than two targets | Info | A load balancer points at one component or none, so it does not spread load. One target with more than one replica counts as spread. |
| Unprotected call to an external component | Warning | A synchronous wire into a component marked as run by someone else, on a scenario path, where the caller has no circuit breaker and the external component has no fallback. |
| Cache with no data store behind it | Info | A cache has no store to fall back to, so a failure loses every read. |
| Rate limiter that fails open | Info | A limiter is set to fail open, so traffic reaches its target unchecked when it is down. |
| Scheduler that writes straight to a store | Info | A scheduler's direct target is a data store, with no queue or retry between them. |
| Wire between services without a label | Info | A wire between two services has no label, so a reader cannot tell what it carries. |

## Levels

A component can open into a diagram of its own, called a level. Use the level badge on a component to go in, and the breadcrumb above the canvas, or `Cmd/Ctrl+Up`, to come back out. A level can hold its own swimlanes, components and wires, and can contain further levels.

Insights run on every level. The text outline lists a component's level under it as a row, and Enter on that row opens it.

## Pages

A file can hold several diagrams, called pages, shown as tabs along the bottom of the canvas (as in draw.io). Click a tab to open it, or use `Alt+PageDown` and `Alt+PageUp`. The `+` button adds a blank page. Double-click a tab, or press `F2` on it, to rename it; drag a tab to reorder; right-click it (or `Shift+F10`, or a long press on touch) for Rename, Duplicate, Delete, Move left and Move right. Delete has a 10-second Undo, and the last page cannot be deleted.

Each page has its own components, wires, swimlanes, notes and frames, and a wire never joins components on different pages. The title, colours, legend and scenarios belong to the whole file. One undo history covers every page, and undoing a change made on another page opens that page first. Each page remembers its zoom and position while the app is open. A page can hold components with levels, and those levels belong to that page.

In the Blueprint file, the first page is the file itself and the others are a `pages:` list; `pageTitle:` names the first page. Blueprint JSON carries the same as `pages`, `pageTitle` and `pageId`. A file can hold up to 64 pages.

With several pages, the text outline lists them, Review says how many issues each other page has and jumps to it, and Find and replace can search "All pages". Export: Vector Picture and Image are the open page; "Every page as a picture" saves one SVG per page in a zip; the interactive HTML has every page, with a tab strip. A draw.io file with several pages opens as page tabs.

## Frames

A frame is a titled box that holds the components inside it. Draw one with the Frame tool (the Frame button in the left panel, or `F`), or select components and choose Group into Frame. Drag the title strip to move the frame with everything in it (notes and text labels inside it too); drag the corner to resize; double-click the title to rename. Frames can sit inside other frames. Duplicate (`Cmd/Ctrl+D`) copies a frame with what it holds, and Lock (`Cmd/Ctrl+L`) keeps it from being moved or deleted. A selected frame moves with `Alt+Arrow`. The text outline lists frames, and the description says what each holds. When importing Mermaid, Subgraphs as: Frames turns each subgraph into a frame.

## Legend and tags

The **colour legend** is in the inspector when nothing is selected. Give each wire colour a meaning your team uses, such as "Payments" for Control. The names replace the defaults in the pickers, the filter and the exported page.

**Tags** are free labels on a component or a wire. Filter the canvas by one tag, or colour components by tag, from the run bar.

## Links and owner

Under **Review & Status**, **Owner** names the team or person responsible for a component. **Links** point to where to read more: a repository, runbook, dashboard, docs page or on-call rota. Only `http`, `https` and `mailto` links are kept, and they open in a new tab.

## Where a component came from

A component made by an importer (Docker Compose, OpenAPI and the others) remembers where it came from: the kind of file and the name inside it, for example `docker-compose` and `payments-api`. It is saved in the file as `source` and is what a later import matches on. You can ignore it; nothing on the canvas changes.

### Check for drift

A diagram imported from a file goes stale when the file moves on. **Check for Drift** (command palette) takes the newer copy of the Docker Compose, Kubernetes, OpenAPI or AsyncAPI file, reads it in your browser, and lists what differs from the diagram: components the file has and the diagram lacks (green), components the diagram still shows that the file dropped (red), and facts that changed, such as an image, the ports or the number of copies (amber). Changed and removed components are outlined on the canvas while the dialog is open. **Accept** makes one difference true in the diagram, **Ignore** leaves it, and **Accept all** takes the rest; accepting is one undo step. Only what the importer fills in is compared: a title, note, position or colour you changed is never drift, and accepting never moves or renames anything of yours. Wires are compared between components that are in both; a wire counts as "gone from the file" only when an import drew it (a wire you drew yourself is left alone). Components you drew by hand are never touched.

## Wire fields

Select a wire to edit it. A wire has a **label**, a **protocol**, a **call style** (synchronous or async), a typical **latency** in milliseconds, its **source** and **target** components, the **ports** it leaves and enters by, and its **routing** (see [Wire routing](#wire-routing)). Latency adds up along a scenario for the budget check, and a loop of synchronous wires is reported by Review.

## Text outline

The outline is a list of the diagram that you can read with a screen reader and walk with the keyboard. Open it from the command palette (**Toggle Text Outline**) or the More actions menu.

| Key | Action |
| --- | --- |
| `Up` / `Down` | Move between rows |
| `Home` / `End` | First or last row |
| `Right` | Open the row, or step into it |
| `Left` | Close the row, or step out to its parent |
| `Enter` / `Space` | Select the component or wire and pan to it. On a level row, open that level. On a swimlane, open or close it. |
| `Esc` | Close the outline |

The rows are swimlane, then component, then the component's outgoing wires. A component that opens into a level has one more row, "Opens into N components", which holds the level's own rows.

## Code pane

`Cmd/Ctrl+/` shows the Blueprint file beside the canvas (below it on a narrow screen). Type, and after a short pause the canvas follows; each pause is one undo step. If the text does not read, the canvas keeps the last good version, the bad lines are marked in the gutter and listed under the text (click one to go to it), and nothing you typed is thrown away: Reset puts the canvas version back. Edits on the canvas flow into the text. Selecting something on the canvas highlights its lines, and putting the cursor in a component's, wire's, swimlane's, note's or frame's block selects it. Pasting a Mermaid flowchart converts it once to a Blueprint file. The pane shows the whole file, pages and levels included; highlighting covers the first page.

## Command line and GitHub Action

From a checkout of this repository, `pnpm conduitcraft render diagram.blueprint.md --format svg --out diagram.svg` draws a file (`--format html` or `json`; `--page all` for an SVG per page of a file with pages; `--scheme dark`). `pnpm conduitcraft check diagram.blueprint.md` runs the Review rules on every page and level and exits 1 when one is an error (`--strict` also fails on warnings), so it can gate a pull request. `pnpm conduitcraft diff old.md new.md` prints what changed, for example `2 components added, 1 wire removed`. Files can be a Blueprint file, Blueprint JSON or Mermaid. `pnpm conduitcraft drift diagram.blueprint.json docker-compose.yml` does the drift check (see "Check for drift") against a newer source file, printing each difference and exiting 1 when there are any; name the kind with `--compose`, `--kubernetes`, `--openapi` or `--asyncapi` instead of a second file when the file's own look is not enough.

The GitHub Action does the same for a whole repository: add `uses: JosephSe/ConduitCraft@main` to a workflow with `fetch-depth: 0`, set `files` to the diagrams (default `*.blueprint.md`), and it checks them, renders an SVG per page and an HTML page into `conduitcraft-out` (uploaded as an artifact, or committed to a folder with `commit-to` on a push), and comments on pull requests with what changed. The comment needs `pull-requests: write`. Set `drift` to lines of `diagram=source-file` (for example `shop.blueprint.json=docker-compose.yml`) to fail the job when a source file has moved on since its diagram was imported. This repository's `.github/workflows/diagrams.yml` is an example.

## Share and export

**Share** copies a link that holds the whole diagram, so anyone with it can open your work without an account. A logo or custom icon you embedded is left out of the link to keep it short. A very long link shows a warning first.

**Export** offers a Blueprint file (the full document), an animation (`.gif`), a single-page interactive HTML file, an SVG and a PNG. Each image and page carries a text description of the diagram: the SVG has a title and description, the HTML page has a hidden description, and the PNG dialog has an **Alt text** box with a Copy button. The palette command **Copy as text** copies the same description.

## Blueprint file

A blueprint file is YAML front matter, then one fenced `mermaid` block. The editor writes both. On import, node positions, tones, routes, zones, notes, simulations, and brand come from the YAML. The Mermaid block supplies the graph the YAML does not already describe.

```yaml
---
title: Order Service
systemTag: CHECKOUT // V1
statusLabel: LIVE TELEMETRY
direction: LR
stageWidth: 1680
stageHeight: 920
overviewSummary: Actor calls the core, which writes the store.
brand:
  name: Northwind
  accent: "#0f766e"
nodes:
  actor:
    kind: actor
    accent: blue
    icon: actor
    title: Actor
    subtitle: Human Role
    eyebrow: ACTOR
    footerLeft: Interactive Session
    chip: ROLE
    zoneLabel: ""
    interfaceLabel: Web / SSO Session
    summary: ""
    position: [224, 304]
    metrics:
      - { label: Latency, value: "12 ms" }
    payload: {}
  core:
    kind: core
    accent: blue
    icon: monitor
    shape: rounded
    title: Core System
    subtitle: Primary Application
    eyebrow: PLATFORM
    footerLeft: Core Runtime
    chip: TIER 1
    zoneLabel: ""
    interfaceLabel: HTTPS / Internal RPC
    summary: ""
    position: [496, 288]
    metrics: []
    payload: {}
edges:
  - id: edge-1
    from: actor
    to: core
    sourcePort: right
    targetPort: left
    tone: blue
    route: orthogonal
    label: Place order
    animated: true
---
```

`direction` is `LR` or `TD`. Empty lists are omitted. A default brand (no name, accent, or logo) is omitted.

### Nodes

`nodes` is a map. The key is the id, sanitized to letters, digits, `_`, `.`, and `-`. `position` is `[x, y]`. Width and height come from the kind and are not stored.

| `kind` | Stencil | Mermaid shape the editor writes |
| --- | --- | --- |
| `actor` | Actor | `id(["Title"])` |
| `core` | Core System | `id[["Title"]]` |
| `service` | Service / API | `id["Title"]` |
| `queue` | Message Queue | `id[("Title")]` |
| `balancer` | Load Balancer | `id[/"Title"\]` |
| `queue` (with `delivery: fanout`) | Stream / Log | `id[("Title")]` |
| `store` (with `shape: bucket`) | Object Storage | `id[("Title")]` |
| `cache` | Cache | `id["Title"]` |
| `limiter` | Rate Limiter | `id["Title"]` |
| `scheduler` | Scheduler | `id["Title"]` |
| `bus` | Event Broker | `id("Title")` |
| `gate` | Control Gate | `id{{"Title"}}` |
| `store` | Data Store | `id[("Title")]` |
| `client` | External Client | `id[/"Title"/]` |

`shape` is the on-canvas outline: `card` (the default, omitted), `rounded`, `pill`, `circle`, `diamond`, `hexagon`, `asymmetric`, `trapezoid`, or `bucket` (stores only). A load balancer is drawn as a trapezoid without storing a shape.

`icon` is one of `actor`, `monitor`, `bridge`, `shield`, `code`, `database`, `agency`, `server`, `lock`, `cloud`, `spark`, `cpu`, `globe`, `queue`, `balancer`, `bolt`, `gauge`, `clock`, `stream`, `bucket`. `iconImage`, when present, is an image data URL (`png`, `jpeg`, `gif`, `webp`, or `svg+xml`, base64) and replaces that glyph. The studio rejects an upload larger than 280 KB.

`payload` is the contract. A JSON value is stored as structured YAML; anything that is not JSON stays a string. `metrics` is a list of `{ label, value }`. A map of label to value is also accepted on import.

### Edges, stages, notes, and scenarios

An edge needs `from` and `to` ids that exist in `nodes`. The editor writes `animated` as `true` or `false`. Leaving it out on import keeps the wire animated.

Each swimlane in `zones` has an `id`, `number`, `title`, `subtitle`, `x`, `width`, and optional `height`. Select the heading and drag the bottom grip or enter a **Height** of at least 96 px. The grip snaps to nearby swimlane bottoms and shows a horizontal guide. Hold Cmd or Ctrl to skip lane alignment. Clear **Height** to fill the canvas again. Each lane starts at the top of the canvas. Nodes whose center falls inside that span are grouped under the stage in the Blueprint file's Mermaid block.

A notes card is `id`, `title`, `code`, `position: [x, y]`, and `items` of `{ title, text }`.

`simulations` is the authored scenario list. Each scenario has `id`, `name`, `tone`, and `steps`. A step has `id`, `nodes` (ids, in visit order), `tone`, `label`, and `trace`. When the list is absent, Data View synthesizes a primary flow from the wires, and an exception flow when a rose or under-loop wire exists. The first edit in the Scenarios tab saves that generated list onto the blueprint. Removing every authored scenario brings the generated flows back.

### Brand

`brand` is optional:

| Field | Meaning |
| --- | --- |
| `name` | Header label, at most 80 characters. |
| `accent` | `#rgb` or `#rrggbb`. Three-digit form expands to six. Anything else is dropped. |
| `logo` | Image data URL, same rule as `iconImage`. A remote URL is dropped and reported as `brand-logo`. |

The name, accent, and logo appear on the studio header and on the exported HTML page. Empty fields keep the built-in mark.

## Blueprint JSON

Blueprint JSON is the file that keeps the whole studio document. The export dialog highlights this file. A GIF is a short loop of the moving wires, not a document. The Blueprint file text stays in the code editor.

Export writes one file:

```json
{
  "kind": "conduitcraft.blueprint",
  "version": 1,
  "document": {}
}
```

`document.nodes` is an array. Each node has `id`, `x`, `y`, `width`, and `height` rather than a `position` pair. Edges, zones, notes, simulations, and `brand` use the same field names as the YAML. A file that is only the document object is accepted when it has a `nodes` array. Routing values must be the canonical names from the table above.

## Importing Mermaid

ConduitCraft reads Mermaid but never writes it. Open, drop or paste a `.mmd` flowchart to import it. Saving a diagram opened from a `.mmd` file never changes that file: it opens Save As with a Blueprint file name (`name.md`). The only Mermaid the editor writes is the block inside a Blueprint file, which uses `flowchart LR` or `flowchart TD`.

On import, `RL` is treated as left-to-right and `TB` or `BT` as top-to-bottom. Subgraphs become swimlane stages, or, with **Subgraphs as: Levels** in the Blueprint file dialog, components whose levels hold the subgraph's nodes. Node shape brackets pick the kind, using the same brackets listed in the node table. A subtitle is a second line inside the label, separated by `<br/>`.
