# Re-Imagining Flowcharts in ConduitCraft

**Written:** 2026-12-11 · **Context:** Post-`v4` merge (`main` at `6f9e057`)  
**Related Specs:** [`REDESIGN_PLAN_V4.md`](REDESIGN_PLAN_V4.md) · [`FEATURES_AFTER_V3.md`](FEATURES_AFTER_V3.md) · [`V4_IMPLEMENTATION_TRACKER.md`](V4_IMPLEMENTATION_TRACKER.md)

> **TL;DR:** Your instinct is spot-on. **Flowcharts should hide both the `Traffic` and `Review` tabs.** Instead of forcing logic flows through distributed-systems telemetry and SPOF audits, ConduitCraft can reuse ~70% of its V4 transit-map engine (`MP2`/`MP3`/`MP7` wires, `--k` counter-scaled typography, `elkjs`, `/` Composer, multi-page + child levels) to make flowcharts feel effortless, readable at arm's length, and interactively walkable in **Present** and exported HTML.

---

## 1. Executive Verdict: Should Flowcharts Have `Traffic` and `Review` Tabs?

**Short answer: No.** On a flowchart page or level, **both `Traffic` and `Review` should be hidden by default**, collapsing the top-center lens switcher (`slot-n`) cleanly.

### Why Architecture `Traffic` Breaks on Flowcharts

In `src/studio/trafficBeads.ts`, `src/studio/chaos.ts`, `src/studio/queueBacklog.ts`, and `src/studio/runBar.ts`, the **Traffic** lens models distributed infrastructure behavior:

- **Infra mechanics have no meaning in logic steps:** Concepts like *replicas*, *standby fallback (`fallbackId`)*, *cache 80% hit rate*, *rate limiter `4/5`*, *queue backlog blocks*, and *"Fail a component"* make sense for Redis and Kafka, not for `"Manager approves?"`, `"Validate form"`, or `"Send receipt"`.
- **Ambient multi-wire beads misrepresent branching:** In Traffic, packets can travel concurrently across downstream paths. In a flowchart, execution at a **Decision** takes **one** mutually exclusive branch (`Yes` *or* `No`), not both simultaneously. Showing beads pulsing down both `Yes` and `No` wires at the same time communicates the exact opposite of conditional logic.

### Why Architecture `Review` Breaks on Flowcharts

In `src/core/insights.ts`, `INSIGHT_RULES` defines 16 architecture rules. When applied to a flowchart, **14 of the 16 rules** either never apply or emit **active false positives**:

| Rule category (`src/core/insights.ts`) | Behaviour on a valid flowchart |
|---|---|
| `spof` (Single point of failure) | **False positive:** Flags almost every sequential step between Start and End as a "Single point of failure" because there are no standby replicas. |
| `cycle` (Synchronous cycle) | **False positive:** Warns on retry, polling, or `while` loops (e.g., `Payment failed? → Retry < 3? → Charge card`), which are intentional in flowcharts. |
| `dangling-store`, `queue-no-consumer`, `queue-no-dlq`, `sync-into-queue`, `balancer-single-target`, `cache-no-backing`, `limiter-fail-open`, `scheduler-no-queue`, `external-unprotected`, `latency-budget`, `deprecated-in-path`, `at-risk-fan-in` | **Dead weight:** Infra-specific checks for kinds (`store`, `queue`, `balancer`, `cache`, `limiter`, `scheduler`) that do not exist in a business or algorithm flowchart. |
| `orphan`, `unlabeled-wire` | Only partially relevant—and `unlabeled-wire` should actually target **decision branches**, not every step-to-step arrow. |

Leaving `Review` visible with a red badge (`Review ③`) telling a user that `"Check inventory"` is a single point of failure teaches users to ignore ConduitCraft's checks.

### What Replaces `Traffic` and `Review` ("Earn the Chrome")

Consistent with `FEATURES_AFTER_V3.md` §2 (*"Nothing gets in for free"* / no unneeded controls) and V4's squint test:

1. **Collapse the top-center (`N`) lens switcher on flowchart pages:** In normal editing, the top-center island disappears—just the clean canvas, title breadcrumb (`NW`), actions (`NE`), Key (`SW`), Dock (`S`), and Zoom (`SE`).
2. **Fold interactive path traversal into `Present` (`4`) instead of a `Traffic` tab:**
   - Pressing **Present** on a flowchart enters an **Interactive Path Walkthrough** starting at `Start` (or the selected step).
   - When the walkthrough reaches a **Decision** node, the presenter—or a reader viewing an exported standalone HTML file—sees clickable branch pills (`Yes` / `No`, or keyboard `1` / `2`) right on the canvas to choose which branch to trace next. Unchosen branches dim to 13%–35% opacity while the taken path lights up in `--tl`.
   - *(Optional nuance)* If an author explicitly defines multiple named scenarios/paths (e.g., `"Happy Path"` vs. `"Card Declined"`), `Present` lists them—or a minimal 2-pill `Design | Walk` switch can appear **only** when saved paths exist. Zero paths = zero extra tabs.
3. **Replace the permanent `Review` tab with an on-demand `/check` flowchart validator:**
   - Accessible via the `/` Composer (`/check`) or App Menu—no permanent tab or red badge noise.
   - Runs **4 crisp flowchart logic rules** instead of the 16 architecture rules:
     1. **`dead-end`:** A non-terminal node (not an End/Return pill) has 0 outgoing wires.
     2. **`unlabeled-branch`:** A Decision node has 2+ outgoing wires and at least one lacks a condition label (`Yes`, `No`, etc.).
     3. **`single-exit-decision`:** A Decision node asks a question (`?` or `diamond`) but has fewer than 2 outgoing branches.
     4. **`no-exit-loop`:** A cycle has no reachable path out to a Terminal/End node (possible infinite loop).

---

## 2. What ConduitCraft Already Has vs. What Fights Flowcharts Today

ConduitCraft is already ~70% of a best-in-class flowchart tool thanks to V3 and V4's rendering pipeline:

### Ready Out of the Box
- **Shape primitives (`src/types.ts`, `src/ui/cutout.ts`):** All 9 `NodeShape` outlines already exist (`pill`, `rounded`, `diamond`, `trapezoid`, `hexagon`, `circle`, `asymmetric`, `card`, `bucket`).
- **Mermaid `flowchart` import (`src/core/parser.ts`) & First-Run affordance (`index.html`):** Users can already drop `.mmd` files or click **Paste Mermaid** from the first-run screen.
- **V4 Transit-Map Wires (`MP2`, `MP3`, `MP7`):**
  - 3 px `--k` counter-scaled rails with `--cc-canvas` bridge casings (`+5 px`) so crossings never tangle visually.
  - 24 px rounded corners and 14 px parallel port spreading (`src/core/portSpread.ts`) keep multi-branch flows cleanly separated.
  - Wire labels render in `#wire-labels-svg` **above** `#nodes-layer` (`MP7`), which solves one of the classic flowchart bugs—`"Yes"` / `"No"` pills getting clipped by adjacent boxes.
- **Layout, Containers & Surfaces:** `elkjs` layered layout (`src/core/elkLayout.ts`), multi-page files (`DiagramDocument.pages`), nested levels (`node.child`), swimlanes (`zones`), frames, callouts, and the unified `/` Composer (`src/studio/composer.ts`, `src/core/quickBuild.ts`).

### What Fights Flowcharts Today
- **Heavy microservice cards for simple actions:** Standard nodes default to `222 × 152` architecture plates stuffed with `eyebrow` (`"SERVICE"`), `subtitle` (`"Request Processor"`), `footerLeft` (`"REST / gRPC"`), and `chip` (`"API"`). Importing `plain-mermaid-demo.mmd` or pasting a simple onboarding flow turns `"Ask for email"` into an API card and triggers SPOF warnings.
- **Linear-only Composer syntax:** `src/core/quickBuild.ts` supports `a > b ~> c, b > d`, which is great for service chains, but lacks quick syntax for terminals `(Start)`, decisions `In stock?`, and inline branch labels `-Yes->` / `-No->`.
- **LR-only swimlane constraint in ELK:** `src/core/elkLayout.ts` (`line 68`) activates zone partitioning only when `direction === 'LR'`. Flowcharts overwhelmingly use **`TD` (top-to-bottom)** flow across **vertical actor/department swimlanes** (`Customer | Web App | Billing | Support`).

---

## 3. Re-Imagining Flowcharts in ConduitCraft: 6 Core Ideas

### Idea 1: One `.blueprint` File, Mixed Pages & Child Levels (`diagramKind`)

Instead of a separate app mode or file extension, add **`diagramKind?: 'architecture' | 'flowchart'`** per page and per child level (defaulting to `'architecture'` for full backward compatibility).

This unlocks a workflow almost no other tool handles cleanly:
- **Page 1 (`architecture`):** *Checkout System Architecture* — shows `Design · Traffic · Review`, services, caches, Kafka streams, and failure blast radius.
- **Page 2 (`flowchart`):** *3DS Verification & Refund Flow* — clean flowchart canvas without `Traffic`/`Review`.
- **Inside a Component (`node.child`):** Double-clicking `Billing Service` on Page 1 can drill down into its internal **flowchart level**—architecture on the outside, control flow on the inside, one `.blueprint` file in git.

### Idea 2: Transit-Grade Flowchart Typography & 6 Clean Primitives

Rather than shrinking text into cramped boxes, keep V4's **17 px Bricolage Grotesque (`--cc-font-map`)** with `--k` counter-scaling so every step passes the **1.5 m arm's-length test (`>= 15 screen px` at Fit)**, and strip away `eyebrow` / `chip` / `footerLeft` / `interfaceLabel` chrome.

Consolidate the 12 architecture stencils into **6 focused flowchart primitives** (reusing existing `NodeShape` outlines):

| Primitive | Shape (`NodeShape`) | Recommended Default Size | Visual & Semantic Role |
|---|---|---|---|
| **Start / End** | `pill` | `156 × 52 px` | Stadium capsule. Auto-tones `emerald` for Start/Done/Success, `rose` for Error/Abort/Cancel, `blue` otherwise. |
| **Step** | `rounded` | `196 × 72 px` | Verb-first action plate (`"Charge card"`), optional 1-line subtitle/owner note, no `API`/protocol chrome. |
| **Decision** | `diamond` *(wide rhombus)* | `196 × 104 px` | Solves the classic 45° diamond clipping bug by using a wider 1.9:1 rhombus/pointed profile with a subtle `?` mark so 2-line questions stay readable. |
| **Input / Output** | `trapezoid` | `196 × 72 px` | User input, webhook payload, generated PDF/report, or external signal. |
| **Wait / Event** | `hexagon` | `188 × 72 px` | Timer delay, human approval wait, webhook callback, or manual gate. |
| **Subflow** | `card` *(double rule)* | `204 × 76 px` | References another Page or Architecture Component in the same file; clicking its badge jumps straight there. |

### Idea 3: Conversational Flowchart Grammar in the `/` Composer

Extend `src/core/quickBuild.ts` (`planBuild` / `applyBuild`) deterministically and offline with 4 lightweight syntax tokens—zero AI/network required:

```text
(Start) > Validate cart > In stock? -Yes-> Charge card > (Order confirmed)
In stock? -No-> Join waitlist ~> (Backordered)
Charge card > Authorized? -No-> Retry < 3? -Yes-> Charge card
Retry < 3? -No-> (Payment failed)
```

How the parser interprets it cleanly:
1. **`(Text)` → Terminal (`pill`):** Automatically styled as Start/End; keywords like `error`, `fail`, `abort`, `reject` tint `rose`; `start`, `begin`, `done`, `success`, `confirmed` tint `emerald`.
2. **`Text?` → Decision (`diamond`):** Any segment ending with `?` creates a Decision node automatically.
3. **`-Label->` and `~Label~>` → Labeled Branches:** Creates sync (`-Label->`) or async dashed (`~Label~>`) wires with `label: "Label"`.
   - **Smart branch routing & tone defaults:** Affirmative labels (`Yes`, `True`, `Ok`, `Valid`, `Approved`, `Pass`) default to `emerald` and prefer the primary forward port (`bottom` in `TD`, `right` in `LR`). Negative/fallback labels (`No`, `False`, `Invalid`, `Error`, `Fail`, `Timeout`) default to `rose` and prefer the perpendicular side port (`right` in `TD`, `bottom` in `LR`).
4. **Automatic loop-back & `TD` flow:** `quickBuild.ts` already runs a 3-color DFS to detect back-edges! For flowcharts, back-edges can automatically choose clean return ports (`left` → `left`) so retry loops never collide with forward edges, and lay out top-to-bottom (`TD`) cleanly.

### Idea 4: Canvas-Speed Direct Manipulation (Accessibility-Safe)

Typing a chain gets 80% of a flowchart down in 5 seconds; refining on canvas should be just as fast:

- **Inline `?` Auto-Morph:** Type a label ending in `?` while renaming any Step and press `Enter` → the box smoothly morphs into a Decision diamond and exposes quick `+ Yes` / `+ No` branch spurs.
- **`Alt + Arrow` Keyboard Building:** Matching `FEATURES_AFTER_V3.md` item `3.2-f` (keeping `Tab` strictly reserved for WCAG keyboard focus), pressing `Alt + ↓` / `Alt + →` from a selected node creates and connects the next Step with inline text active. From a **Decision**, the first `Alt + Arrow` pre-fills the wire as `"Yes"` and a perpendicular `Alt + Arrow` pre-fills `"No"`.
- **Directional `+` Hover Spurs & Wire Splice (`UX-1`):** Hovering an unconnected side of a node shows a quiet `+` spur to append the next step in one click; dragging a Decision onto an existing wire `A → B` automatically splices `A → Decision -Yes-> B`.
- **Cross-Functional Vertical Swimlanes (`TD`):** Upgrade `elkLayout.ts` so when `direction === 'TD'` and `zones` exist, zones act as **vertical Actor/Team columns** (`Customer`, `Frontend`, `Billing`, `Ops`) with X-partitioning and top-down Y-layering.

### Idea 5: Adapting V4's 7-Slot Shell for Flowcharts

Keep V4's exact 7-slot geometry (`REDESIGN_PLAN_V4.md` §6.1), changing only the slot contents when the active page/level has `diagramKind === 'flowchart'`:

```text
┌ NW ───────────────────────┐                             ┌ NE ─────────────────┐
│ ▣ Checkout / Refund Flow ⌄│      (N slot collapsed)     │ ⌕  [Present]  ☾ Share│
└───────────────────────────┘                             └─────────────────────┘
                                                          ┌ E ──────────────────┐
                                                          │ Flowchart Props Card│
                                                          │ • Text & Note       │
┌ SW ──────────┐                                          │ • Shape & Tone      │
│ Key          │      one hint line                       │ • Branch label /    │
│ ━ Happy path │      [ / flowchart composer when open ]  │   Subflow target    │
│ ━ No / Retry │   ┌ S ────────────────────────────────┐  └─────────────────────┘
│ ┈ Async wait │   │ ● [Select][Wire][Hand][Text][Frame│  ┌ SE ─────────────────┐
└──────────────┘   │   │ (●) [▭] ◇ ▱ ⬡ ⧉ | + ]         │  │ −   65%   +   Fit   │
                   └───────────────────────────────────┘  └─────────────────────┘
```

- **`NW` (Title & Breadcrumb):** Shows a subtle flowchart icon beside the page name; `Add Page` offers **New Architecture Page** or **New Flowchart Page**.
- **`N` (Lens Switcher):** Hidden (or collapsed entirely) on flowchart pages—no `Traffic` or `Review` clutter.
- **`NE` (Actions):** Search, **Present** (or `4`, launches Interactive Path Walkthrough), Theme, Share.
- **`E` (Properties Card):** Strips away infrastructure controls (*Replicas*, *Circuit Breaker*, *Cache Hit Rate*, *Rate Limiter*, *Queue Max Depth*, *Protocol `gRPC/SQL`*). Shows only what flowchart authors actually edit: **Label**, **Note**, **Primitive/Shape**, **Tone**, **Subflow Link** (for Subflow nodes), and **Branch Condition** (for wires, with 1-click `Yes` / `No` chips).
- **`SW` (Always-on Key):** Automatically reflects branch tones (`Happy path`, `Fallback / No`, `Async / External`) and remains inline-editable.
- **`S` (Inverted Dock):** Swaps the 6 architecture favourite stencils in `src/studio/dock.ts` for the 6 Flowchart primitives + the `/` Composer.

### Idea 6: Smart Mermaid Import Detection

When a user drops or pastes Mermaid (`flowchart TD` / `graph LR`), `importMermaidOrBlueprint` (`src/core/parser.ts`) can inspect structural signals:
- Presence of `{...}` decision diamonds, `([...])` stadium Start/End pills, `|Yes|` / `|No|` edge conditions, and absence of infrastructure keywords (`postgres`, `redis`, `kafka`, `alb`, `lambda`, `s3`).
- When flowchart signals dominate, default the imported page to `diagramKind: 'flowchart'` and `direction: 'TD'` (matching the Mermaid header), while showing a non-intrusive toast: *"Opened as a Flowchart — Switch to Architecture Map"* with one-click reversal.

---

## 4. Data Model & Bundle Budget Fit

ConduitCraft V4 tracks strict bundle limits in `tools/checkBundleSize.mjs` (`<= 410 kB` entry JS, `<= 133 kB` entry CSS target) and standing complexity limits in `FEATURES_AFTER_V3.md` (**max 12 `NodeKind`s, 7 colours, 7 slots**).

### Recommended Schema Strategy (Minimal, Additive, 0 New `NodeKind`s)

Do **not** expand the 12-item `NodeKind` union with `decision`, `terminal`, `subflow`, etc. Instead:

1. **Add `diagramKind?: 'architecture' | 'flowchart'` on `DiagramDocument`, `DiagramPage`, and `LevelContent`:**
   - Absent means `'architecture'` (zero migration burden for existing `.blueprint.json` / `.blueprint.md` files).
2. **Reuse existing `NodeShape`s (`pill`, `rounded`, `diamond`, `trapezoid`, `hexagon`, `card`):**
   - When `diagramKind === 'flowchart'`, `getNodeDimensions` returns compact flowchart sizes and `[data-diagram-kind="flowchart"]` CSS rules hide infra card metadata (`eyebrow`, `chip`, `footerLeft`, `interfaceLabel`), centering the 17 px Bricolage title cleanly.
   - CSS cost: **< 3 kB**; preserves 100% parity with SVG export (`src/exporter/diagramSvg.ts`), standalone HTML export (`src/exporter/standaloneHtml.ts`), snapshots, diffing, and share links.
3. **Optional Subflow navigation target on `DiagramNode`:**
   - `linkTarget?: { pageId?: string; nodeId?: string }` allows a Subflow card on a flowchart page to deep-link to another page or component in the same document.

---

## 5. Suggested Phased Implementation Plan

| Phase | Scope | Key Modules Touched |
|---|---|---|
| **Phase 1: Clean Flowchart Canvas & Shell** | • Add `diagramKind?: 'architecture' \| 'flowchart'` to pages & levels<br>• Hide `Traffic` & `Review` tabs on flowchart pages<br>• Compact `[data-diagram-kind="flowchart"]` plates & wide diamond silhouette<br>• Swap Dock favourites & simplify Properties Card<br>• Smart Mermaid flowchart vs. architecture detection | `src/types.ts`, `src/core/parser.ts`, `src/core/layout.ts`, `src/studio/render.ts`, `src/studio/dock.ts`, `src/studio/inspector.ts`, `src/styles/studio/` |
| **Phase 2: High-Speed Creation** | • Extend `quickBuild.ts` with `(Terminal)`, `Decision?`, `-Label->`, and back-edge loop routing<br>• Inline `?` auto-morph & `Alt + Arrow` branching (`3.2-f`)<br>• Smart `Yes` / `No` port & tone defaults<br>• `TD` vertical swimlane columns in `elkLayout.ts` | `src/core/quickBuild.ts`, `src/core/elkLayout.ts`, `src/studio/composer.ts`, `src/studio/inlineRename.ts`, `src/studio/interactions.ts` |
| **Phase 3: Interactive Walk & Logic Check** | • Interactive branch-picking inside `Present` & `standaloneHtml.ts` export<br>• Subflow `linkTarget` cross-page / node navigation<br>• On-demand `/check` 4-rule flowchart sanity validator | `src/studio/presentation.ts`, `src/exporter/standaloneHtml.ts`, `src/core/insights.ts` |
