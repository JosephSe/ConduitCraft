# Release notes

## Unreleased

- **MCP server.** `pnpm mcp` serves seven read-only tools to AI assistants over Streamable HTTP (`/mcp`) or stdio (`--stdio`): `get_blueprint_rules`, `validate_blueprint`, `create_share_link`, `render_diagram`, `import_source`, `diff_diagrams` and `check_drift`. They call the same modules as the studio and the command line tool, so a share link from the server opens exactly the diagram it validated. The interactive HTML export is left out: at about a megabyte it is too large to pass through an assistant.
- **Microsoft 365 Copilot agent.** `m365-agent/` is a declarative agent (Agents Toolkit project) that uses the server through a dev tunnel, with no authentication for now. [docs/m365-copilot.md](./docs/m365-copilot.md) covers setup, other MCP clients, troubleshooting and the security trade-offs.
- **Dev dependencies.** `@modelcontextprotocol/sdk` and `zod`, as dev dependencies so the GitHub Action's install stays as small as before.

## 3.1.1

Documentation only; the app is unchanged from 3.1.0.

- **README.** Covers callouts and the 3.0 changes it was missing: note widths, text label size and colour, one front-to-back order, swimlane centre snapping, readable diagrams at Fit, bottom sheets on narrow screens, the 0.25x to 4x latency range, exports that keep the studio's fonts, and a title block the export dialog can turn off. It links to these release notes.
- **Fresh pictures.** The Design, Traffic and Review pictures are re-recorded on the Marquee showcase, with a new callout picture and a failure GIF made by the app's own export. The four Lumen Relay GIFs from before 3.0 are gone.
- **`tools/captureReadmeMedia.mjs` works again.** It loads the showcase, fails Ticket Database (a component with no spare copies), clears the scroll offset a click leaves behind before each picture, and records the callout picture.

## 3.1.0

Callouts: a speech-bubble note attached to one component, for the things a high-level design needs to say about it, such as a maintenance window or an access cut-off.

- **Add one** from a component's right-click menu (Add callout), the command palette, or Add callout in its Notes tab. Type the text, then pick Info (ⓘ), Warning (⚠) or Time (⏱) in the inspector. Double-click to edit the text; Attached to selects the component.
- **It points at its component.** The tail is on the side facing the component and lines up with its middle wherever the bubble is moved. A new callout goes above the component, or below it when there is no room above, and further callouts stack.
- **It goes with its component.** It follows drags, nudges, auto-layout and align. Deleting the component removes its callouts, and undo brings them back. Copying, duplicating or pasting a component, or duplicating its frame, takes its callouts along.
- **Front to back.** Callouts start above the components and follow Bring to Front and Send to Back; sent to back, a callout still sits above the wires.
- **Exports.** PNG, GIF, canvas SVG and standalone HTML show callouts. The plain vector SVG leaves them out.
- **Under the hood.** Entry JS is 580.2 kB (cap raised to 581), entry CSS 134.6 kB (cap 135; callout styles load with the first callout), and the HTML export chunk 100.1 kB (cap raised to 101).

Files from earlier versions open unchanged. Files saved by 3.1 use format version 15 (callouts), which an older app will refuse rather than drop them.

## 3.0.0

ConduitCraft is redrawn. The diagram is the interface; everything else is paper around it.

- **A new look.** Vellum (light) and Graphite (dark): ink chrome, one accent per diagram, sentence-case labels, a type scale, one dialog shell, and each component drawn as its own cut-out. Cyan (Data) and fuchsia (Security) join the wire colours.
- **Seven slots, one dock.** The top bar is three islands (title and menu, the lens switch, search, Share and Run). The bottom edge is pages and legend, the dock, and zoom. The dock changes face with the lens: tools and favourites in Design, run controls in Traffic, issue stepping in Review. A component tray with a demo pane, search and seven small loops replaces the old palette.
- **Create by wiring.** Drag from a port into empty space and a strip of likely kinds appears. The inspector has Look, Behaviour and Notes tabs; selections get an icon toolbar.
- **Three lenses that look different.** Design is still; Traffic dims the sheet, thins the line and runs traffic along each wire; Review greys the sheet and circles each issue with a hand-drawn redline.
- **One card, many shapes.** Every component has a tile, a status light and a kind line. Zoom out and the diagram reads like a transit map: bigger tiles, bigger titles, and the detail drops away.
- **Motion that explains.** Capsules arrive with a spring, failures shake and hatch, recovery runs a ring round the tile, blast radius spreads 40 ms a hop, drops, wires and deletes give feedback, the dock cross-fades and the tray rises. Nothing loops in Design, and reduced motion turns all of it off.
- **Diagram styles.** Studio, Blueprint (navy sheet, outlined nodes, wires told apart by dash), Print (black and white with sub-labels) and Sketch (warm paper, hand-wobbled strokes). The style is saved in the file, in share links, and in SVG, PNG, GIF and standalone HTML exports.
- **Title block.** Every picture export carries a title strip (mark, title, tag, status, page, date), and the standalone HTML shows it in Present. It is on by default and the export dialog can turn it off.
- **Templates and Home.** Template and Home cards are unboxed sheets with a themed thumbnail; hovering a template draws its wires once.
- **Narrow screens.** Below 56 rem the inspector is a bottom sheet, the tray is a sheet without the demo pane, the page strip shows the open page (tap for the next) and the zoom island is one button with Fit in its popover.
- **The properties card.** The inspector is a 304 px card floating over the sheet instead of a docked column, and closed means gone. Lock, Group, Duplicate, Delete and Keep open sit in a More popover. Steppers have minus and plus buttons, and switches and steppers have 44 px touch targets.
- **Hide either panel.** The left or right panel can be hidden in any lens (the zoom island buttons, `{` and `}`, or the palette), and the choice is remembered. Traffic and Review open with nothing selected, and reopen a right panel that Design folded away by itself.
- **Readable at Fit.** Zoomed out, component names are condensed onto up to three lines, frame titles show in full and wire labels appear on hover or selection (Always show wire labels keeps them on).
- **Traffic.** Glowing beads run along each wire, faster or slower with latency (a 0.25x to 4x range). Under a failure a wire carries only what can really get through. Design is still from the first load, and leaving Traffic stops the run and clears its hop label and highlights.
- **Wires find their own way.** An automatic wire that would cross a component tries the other sides and takes the clearest path. Wires meeting one side of a component, an actor or a loop each get their own point, and loops stay just over or under their ends.
- **Notes and text.** Drag a note's right edge (or set Width) to change its width; its height follows the content. Text labels get a width, a font size (8 to 96 px) and a colour.
- **One front-to-back order.** Components, notes and text share one stacking order, so Bring to Front and Send to Back can put a note or text over a component. The order is saved and followed by the SVG and HTML exports.
- **Exports match the canvas.** PNG, GIF and the canvas SVG carry the studio's fonts and title styles instead of falling back to Arial and Courier, and the standalone HTML carries its fonts too. New diagrams no longer carry the placeholder tag ARCHITECTURE STUDIO // V1.0 and status TRAFFIC DIAGRAM, and exports leave them out of older diagrams too.
- **Smaller fixes.** Dragging a component snaps to the centre of its swimlane. Dragging a frame no longer picks up components it passes over. New Diagram replaces the canvas on a fresh visit. The top and left edges of the usable canvas are marked, and exports leave them out.
- **Under the hood.** The old `--wl-` tokens are gone and `toolRail.ts` is folded into the dock. Entry CSS is 134.6 kB (cap 135) and entry JS 574.7 kB (cap 575).

Files from earlier versions open unchanged. Files saved by 3.0 use format version 14 (13 added the diagram style, 14 a note width), which an older app will refuse rather than drop them.

## 2.2.1

- **Paste across tabs now works for swimlanes, frames and notes.** Copying one of these on its own did nothing, so pasting in another tab said the clipboard held no components. Cmd+C now copies whatever is selected.
- **Select All then copy takes everything.** Frames are included, and the components inside them stay in their frames when pasted.
- **Pictures survive a copy.** Component pictures are left out only when a copy passes 2 MB, up from 8 KB, so a pasted diagram keeps its icons.

## 2.2.0

- **Copy and paste stage containers.** Cmd+C and Cmd+V now take swimlanes, frames and note cards as well as components. Copying a frame brings the frames inside it, the components it owns and the notes sitting in it, and a pasted frame keeps them together. A pasted swimlane lands beside the original, and a pasted copy starts unlocked. It works across tabs and diagrams.
- **Tools always in reach.** Select, Wire, Hand, Text and Frame stay on show when the component list is open, as a row above it; before, opening the list hid them all. Stage Containers now has Frame and Text. The folded rail scrolls, so Swimlane and Note can be reached on any window height. On a tablet, picking a tool closes the drawer.
- **Top-bar menu.** A new menu button lists the actions that had no button: Home, New Diagram, Templates, Your Diagrams, Save, Open, Import, Export, Find and Replace, Auto-Layout, Text Outline, Code Pane, Specification Matrix, Snapshots, Presentation, Preferences and Keyboard Shortcuts.
- **Rules for AI chats.** [docs/llm-rules.md](docs/llm-rules.md) teaches any language model to turn an image, whiteboard photo, draw.io file, Mermaid, PlantUML or C4 model into a Blueprint file. It covers every component kind, the layout grid, swimlanes, frames, scenarios, and what the model may infer and must never invent. **Copy LLM Rules** in the command palette copies it. A Blueprint file pasted or opened with the chat reply still around it (a ```markdown fence and a sentence before it) now imports as the file inside.
- **New showcase: Marquee flash-sale ticketing.** First run and **Load Showcase** now open a made-up ticketing system selling 60,000 seats to 1.8 million fans. It uses every component kind, outline, icon, wire route and protocol, two levels, three pages, frames, a legend and six scenarios, and keeps three Review warnings on purpose. [docs/showcase.md](docs/showcase.md) walks through it. Lumen Relay stays in the gallery as the smaller classic example.
- **Reference templates rebuilt.** The six starter templates use the newer components (caches, streams, object storage, schedulers, external components), their scenarios follow real wires, and they pass Review with no issues.
- **Load balancer rule.** A load balancer with a single target that runs more than one replica is no longer reported as not spreading load.
- **Stream / Log.** A new stencil on the queue kind: a pipe with thin lanes (Partitions, 1 to 12, drawn only) where every reader gets every message. When a reader is down its lag grows on its own while the other readers carry on, and the chip shows the largest lag (`lag 12`). Pick **Delivery** in the inspector to turn any queue into a stream. `kafka`, `redpanda` and `pulsar` images and AsyncAPI channels with a `kafka` binding import as streams; `nats` stays an event broker. This replaces the old import of Kafka, Redpanda and Pulsar images as event brokers.
- **Run by someone else.** Tick it on any component to draw it dashed with an `EXTERNAL` label, on every kind and shape. A new Review warning flags a synchronous call into an external component on a scenario path when the caller has no circuit breaker and the external component has no fallback. Mermaid output writes `:::external` with a dashed class, so GitHub draws it dashed too. Imports never mark a component external on their own.
- **Object Storage.** A second stencil on the data store kind, drawn as a bucket. `minio` and `localstack` images import as object storage. A bucket that only a scheduler or an external component writes to is no longer flagged as a data store nothing reads from.
- **Bundle budget.** The entry JavaScript budget goes from 520 kB to 540 kB.
- **Cache.** A new component with a hit rate (default 80%) and a store behind it. If the cache fails and a store sits behind it, reads go straight to the store: the store shows as rerouted and the cache's callers are **slowed**, not at risk. In the Traffic lens, a packet is a hit or a miss; hits are spread evenly, so a run always looks the same. A hit reads `HIT`, skips to the caller and does not go to the store; a miss reads `MISS` and plays on. `memcached` and `varnish` images import as caches; `redis` and `valkey` stay stores. A new Review rule flags a cache with no data store behind it.
- **Rate Limiter.** A new component that admits some of every few requests (default 4 of 5). In the Traffic lens a rejected packet turns red, reads `429` and stops at the limiter; a looping run starts again. Tick **Fails open** and a limiter with one outgoing wire is **bypassed** when it fails, so traffic passes through it. A new Review rule notes a limiter that fails open.
- **Scheduler.** A new component that starts work on a timer, with the timing as free text (`5m`, `0 3 * * *`). It is an entry point, like an actor or a client, so failing it cuts off its jobs. A scenario that starts at a scheduler shows `⏱` and the timing, and a looping run waits twice as long before it starts again. Auto layout treats it as the start of the flow. A new Review rule flags a scheduler that writes straight to a data store.
- **Caches, limiters and schedulers in files.** Blueprint files carry `kind: cache`, `limiter` and `scheduler` with `cache:`, `limiter:` and `schedule:` maps, and the new icons `bolt`, `gauge` and `clock`. An older app opens them as a service.
- **Load Balancer.** A new component, drawn as a trapezoid with the wide side towards the components it spreads traffic over. Fail one of those targets and the others take the load: they show as rerouted, and the balancer is not at risk while at least one target is up. If every target is down it is at risk, and what sits behind the failed target alone is still unreachable. In the Traffic lens, a scenario that names a failed target is sent to a live one instead (the packet reads `→` and its name, and the change is announced once per run). Pick a strategy (round robin, least connections, weighted or hash) under **Review & Status**; it shows in the chip. A new Review rule flags a load balancer with fewer than two targets.
- **Trapezoid shape and `haproxy`.** Any component can now use the **Trapezoid** outline. A Mermaid `[/Title\]` imports as a load balancer, and `haproxy` images import as load balancers; `nginx`, `traefik` and `envoy` stay gates. In a hand-written Blueprint file, `balancer`, `lb` and `load-balancer` mean a load balancer. The Three-Tier Web example's load balancer now uses it.
- **Message Queue.** A new component, drawn as a pipe. Fail the components that read from a queue and it **buffers**: the components that write to it carry on, and what sits behind the failed reader is **delayed** instead of unreachable. In the Traffic lens, a looping scenario fills the pipe, a count chip shows how many messages wait (and turns amber and rose near the limit), and restoring the reader drains it. Under **Review & Status**, set ordering, a maximum depth, a **dead-letter queue** and retention; "Add dead-letter queue" in the context menu makes one in a single step. Three new Review rules: a queue nothing reads from, a queue with a limit and no dead-letter queue, and a synchronous wire into a queue. New wires into or out of a queue start out asynchronous and amber.
- **Queues in files and imports.** Blueprint files carry `kind: queue` and a `queue:` map; the file format moves to version 12, and an older app opens a queue as a service. In a hand-written Blueprint file, `queue` now means a queue (it used to mean an event broker, `bus`); `stream`, `broker` and `bus` still mean `bus`, and `sqs`, `fifo`, `mq` and `work-queue` mean a queue. RabbitMQ, ActiveMQ, Artemis, ElasticMQ and Beanstalkd images import as queues, as do AsyncAPI channels with an AMQP queue or SQS binding; Kafka, NATS and Pulsar stay event brokers.
- **Event Broker is now "Pub/sub event bus"** in the palette, so it is not confused with the queue. The Event-Driven Microservices example gains a Fulfilment Queue with a dead-letter queue and a saved "Fulfilment down" scenario.
- Palette entries can now share a kind: stencils have ids (groundwork for the next components).
- **Storage.** The old browser-storage copies that 2.1 left behind are deleted once your work is safe in the database. A browser that never ran 2.1 keeps them untouched, but they are no longer imported.

## 2.1.0

- **Layered layout (ELK).** **Auto-Layout: Layered (ELK)** in the command palette arranges the diagram in layers with fewer crossings, keeps fixed wire ends on their side and zones in order, leaves locked components alone, glides the components into place and is one undo step. The ELK library loads only when you use it; the built-in layout is still the default.
- **Drift check.** **Check for Drift** (command palette) compares a diagram with a newer Docker Compose, Kubernetes, OpenAPI or AsyncAPI file and lists what was added, dropped or changed, with Accept and Ignore for each (one undo step). `pnpm conduitcraft drift` does the same on the command line, and the GitHub Action's new `drift` input fails a job when a source file has moved on.
- **Command line and GitHub Action.** `pnpm conduitcraft render`, `check` and `diff` work on Blueprint files, JSON and Mermaid, with no browser; the Action checks and renders every diagram in a repository and comments on pull requests with what changed.
- **Live code pane.** `Cmd/Ctrl+/` shows the Blueprint file beside the canvas. Type and the canvas follows after a short pause, one undo step per pause; text with problems keeps the last good canvas and marks the lines; selecting on the canvas highlights its lines, and the cursor in a block selects it. Group, container and swimlane shapes in a draw.io file now import as frames.
- **Frames, part 2.** Group into Frame, duplicate and lock a frame, move one with `Alt+Arrow`, notes and text labels move with the frame around them, frames show in the outline, the description and the minimap, and Mermaid subgraphs can import as frames.
- **Pages.** One file can hold several diagrams, shown as tabs along the bottom of the canvas. Add, rename, reorder, duplicate and delete pages from the tab strip, its menu or the command palette; `Alt+PageDown` and `Alt+PageUp` change page. Existing files open as one page. The file format moves to version 11; files saved with pages need this version or later. The outline, Review, Find and replace, the exports and Home all know about pages, and a draw.io file with several pages opens as page tabs ("Pages as levels" is gone).
- **The Classic layout is removed.** `?ui=1` and the "Classic layout" setting are gone, and so is the old header's overflow menu. A saved Classic preference is dropped once, with a notice. Nothing in your diagrams changes.

## 2.0.0

The redesign: a quieter app that shows what happens when something fails.

### Two things to know first

- **Classic layout goes away in the next release.** The `?ui=1` layout and the "Classic layout" setting still work in 2.0.0. The next release removes them. Move to the default layout now; every action in Classic is in the new top bar, the tool rail, the context menu or the command palette (`⌘K`).
- **Mermaid is now import only.** ConduitCraft still reads Mermaid flowcharts (paste, open or drop). It no longer writes them: there is no `.mmd` export and no Mermaid view in the code dialog. The Blueprint file (YAML or JSON) is the one text format ConduitCraft writes.

### New

- **First run.** A new visitor sees a packet travel in about 3 seconds and a failure ripple out within 10, with three actions: pick a template, start blank, paste Mermaid.
- **Lenses.** Design, Traffic and Review (keys `1`, `2`, `3`), each with its own tools.
- **Fail a component.** Press `X` in the Traffic lens (or use the menu). See what is cut off, with resilience settings (replicas, fallback, circuit breaker), a summary panel, a blast-radius preview with `Alt`, and saved scenarios. Failures cross levels in one direction: a failed component fails everything in its child level.
- **Review lens.** Eight architecture rules, canvas badges and an issues panel, with per-rule muting.
- **Levels.** Drill into a component with `⌘↵`, go back with `⌘↑` or `Esc`. One undo stack covers all levels. Mermaid `subgraph` blocks can import as levels.
- **Wire protocol and latency.** Each wire has a protocol and a sync or async call style; latency sets the pace of the packets.
- **Legend, tags, owners and links.**
- **Text outline and diagram description.** A keyboard-friendly outline panel, and a plain-language description of the diagram used as alt text in the PNG dialog, the SVG `<desc>` and the standalone HTML export.
- **Contextual help.** Short popovers and help topics, and a fuller guide.
- **Quieter chrome.** A top bar with at most 8 controls, a tool rail, a contextual toolbar, a run bar, an inspector that appears with a selection, and plain-language wording throughout.

### Changed

- The file schema is version 7. Older files migrate on open.
- Starter templates load on demand, and every lazy chunk has a size budget.
- The README and its pictures show the new layout.
