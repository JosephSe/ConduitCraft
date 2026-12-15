# ConduitCraft Reimagined

## A living system notebook: build it, rehearse it, explain it

**Date:** December 12, 2026

**Audited checkout:** `main` at `cae9f6a`; package version `3.1.1`; document schema version `16`.

**Deliverable:** UX findings, product direction, interaction specification, and feature-by-feature implementation handoff.

**Status:** Proposed design. This document does not mean the features below are implemented or validated with users. No application code was changed for this audit.

**Interactive visual companion:** `docs/v5/prototype.html` demonstrates the V5 direction with isolated example data. See `docs/v5/README.md` for launch instructions, working interactions, and prototype limitations. It is not a replacement for the production implementation plan.

> The next ConduitCraft should not feel like a diagram editor with a simulation panel attached. It should feel like a place where a system becomes understandable: draw a possibility, follow a request, challenge an assumption, and leave with an explanation someone else can use.

---

## Contents

1. How to use this specification
2. What was inspected and what the audit found
3. Product thesis and experience principles
4. Information architecture and core journeys
5. Visual language and component rules
6. Workspace layouts and responsive behavior
7. Feature specifications: F01–F18
8. Shared interaction and accessibility contracts
9. State, persistence, schema, and engineering boundaries
10. Implementation sequence and dependencies
11. Verification and release gates
12. Success measures and research plan
13. Deferred ideas and explicit non-goals
14. Decisions, risks, and agent handoff
15. Source register

---

## 1. How to use this specification

### 1.1 Read this as a product plan, not a request for a rewrite

The repository already contains a serious diagramming engine, import/export pipeline, local persistence, accessibility work, and multiple redesign generations. Preserve that investment.

The implementation agent should:

1. Read sections 2–6 before editing a screen.
2. Select the earliest unblocked ticket in section 10.
3. Read its feature specification and the shared contracts in sections 8–9.
4. Verify the named source files against the checkout being worked on. Existing paths are integration points, not permission to replace whole modules.
5. Implement a vertical slice: interaction, state, keyboard behavior, responsive behavior, tests, and export implications together.
6. Record evidence before marking the ticket complete. A screenshot alone does not prove a working feature.

**Do not implement all features at once.** The first release is a better core experience, not the entire long-term vision. Each milestone must be independently useful.

### 1.2 Relationship to previous plans

- `REDESIGN_PLAN_V4.md` supplies valuable map, composer, and presentation ideas. Many are already partly implemented.
- `V4_IMPLEMENTATION_TRACKER.md` is historical evidence, not an authoritative inventory of this checkout. For example, it lists older bundle caps than the current budget script.
- `FLOWCHARTS_REIMAGINED.md` describes work that is already substantially represented in `diagramKind`, flowchart primitives, branch building, checks, subflow links, and presentation walking. Do not rebuild it as a new feature.
- Preserve the documented owner preference for **visible page tabs**. Do not quietly replace them with a breadcrumb-only page switcher.
- Preserve V3-style component silhouettes, status pills, external-system styling, Vellum/Graphite, and the useful V4 wire improvements. The new direction changes hierarchy and workflows more than visual identity.
- Where this proposal changes behavior, such as first-run onboarding or Review layout, the change is explicit. Historical branch/PR instructions are not instructions to create a branch or commit now.
- Leave existing untracked owner material, including `prototypes/`, `.claude/`, and the existing flowchart proposal, untouched.

### 1.3 Status vocabulary

| Label | Meaning |
| --- | --- |
| **Existing** | Supported by inspected source; not a claim that every edge case works. |
| **Observed** | Seen in the local browser inspection described below. |
| **Extend** | Keep the working behavior and improve its UX or coverage. |
| **New** | Requires behavior or data not established by this audit. |
| **Hypothesis** | A design judgment to test, not a finding from user research. |

Feature IDs `F01`–`F18` describe experiences. Ticket IDs `M0.1` onward describe implementation slices. They are deliberately separate.

---

## 2. What was inspected and what the audit found

### 2.1 Evidence and limitations

Inspected:

- `README.md`, `docs/guide.md`, the V4 plan/tracker, and the existing flowchart proposal.
- `index.html`, `src/main.ts`, `src/types.ts`, state/history/storage modules, home/first-run logic, composer, inspector, run bar, failure handling, Review fixes, presentation, snapshots, import routing, share links, and shared style tokens.
- Existing product screenshots and representative unit/browser test files.
- The running **source application**, served locally with Vite, not just an old production bundle.
- Fresh first run at **1440 × 900**; Design, composer, Traffic first-run failure state, Review; a separate normal-workspace session; Graphite; Home at **1280 × 800**; and fresh first run at **390 × 844**.

Browser inspection used headless Chromium and `prefers-reduced-motion: reduce` for deterministic capture. The first capture reported no page-level JavaScript errors. This was a bounded visual/interaction inspection, **not a full regression suite, accessibility certification, animation audit, or participant study**. Normal-motion behavior, other browsers, high zoom, screen readers, and large-diagram performance remain implementation validation work.

Temporary screenshots were used during the audit; they are not committed assets or a required dependency of this document. Reproduce the states using the viewport sizes and the **Load Showcase** command. For a genuinely new visitor, clear site data in a disposable browser context, not the owner's browser.

### 2.2 Preserve these strengths

1. **The product has a real reason to exist.** A connected architecture can be explored and challenged, not just arranged.
2. **Local-first work is valuable.** Browser storage, portable Blueprint files, offline support, and self-contained exports should remain central.
3. **The diagram has character.** Silhouettes, a restrained neutral shell, seven semantic colors, and lively connections already form a recognizable language.
4. **The model is richer than the UI initially suggests.** Pages, nested levels, flowcharts, scenarios, failure handling, provenance, and review rules support a coherent workflow.
5. **Keyboard and nonvisual foundations exist.** Commands, roving focus, a text outline, descriptions, and history grouping are assets to extend.
6. **Presentation and exports already exist.** Improve the story and packaging instead of adding a separate slide product.

### 2.3 Findings, evidence, and design consequences

Priority here is design priority, not a claim of security severity.

| ID | Priority | Finding and evidence | Design consequence |
| --- | --- | --- | --- |
| A01 | P0 | **First run introduces too many concepts at once.** The fresh session shows a 27-component showcase, Traffic, failure markings, overview inspector, map key, onboarding card, and failure summary. With reduced motion, the system begins in a failure state. See `src/studio/firstRun.ts`. | Start with a tiny, explicitly labeled example and one deliberate action. Failure is an invitation, not the first thing that happens to a newcomer. F01. |
| A02 | P0 | **Onboarding competes with the primary controls.** The first-run card occupies the dock region; it remained visible while switching to Design and Review during inspection. At 390 px it covers much of the lower workspace and failure summary. | Use a bounded welcome surface and an anchored, dismissible lesson—not a persistent card floating over active controls. F01/F03/F18. |
| A03 | P0 | **Overview readability still breaks down.** In a 1440 px showcase view with properties open, Fit was around 34%; several names became tiny multi-line fragments. One sampled single-line title had a rendered box height around 12.7 px; that is not a measured font-size compliance result, but it corroborates the visual problem. | Solve available space, label budgeting, and reading zoom together. Do not promise that counter-scaling can make an arbitrary graph readable at Fit. F04. |
| A04 | P1 | **Review splits one task across three locations.** A findings list sits left, a general overview inspector sits right, and the selected finding/actions sit in the bottom dock. Observed in first-run and normal-workspace captures. | One Review desk owns the finding, explanation, affected objects, and proposed action. The map supplies evidence. F13. |
| A05 | P1 | **The composer is not yet the universal surface its wording suggests.** `openComposer(..., _scope)` accepts but does not use a scope. Separate command palette and search behavior remain. | Complete the underlying provider model; do not simply rename the tray. F06. |
| A06 | P1 | **Traffic exposes transport before intent.** The run bar presents a scenario picker, step fraction, speed, loop, and fail control; it does not explain the question being answered. See `src/studio/runBar.ts`. | Lead with “What are we following?” and a readable route; transport becomes supporting UI. F11. |
| A07 | P0 | **Simulation and operational truth need a stronger boundary.** Model fields have different semantics: some affect behavior, some are recorded descriptions. `buildTourSteps` can generate fallback prose about “real-time event telemetry,” which the local model does not establish. | Use “Modeled,” “Authored,” and “Imported” provenance; never imply live monitoring or measured reliability without evidence. F08/F11/F12/F16. |
| A08 | P1 | **Home organizes files more than work.** Recent cards, template categories, and multiple blank/new entry points are useful but do not help distinguish “resume,” “understand an example,” and “start from my source.” Observed at 1280 × 800. | Make continuation first, offer three distinct starting intents, and expose local-storage truth. F02. |
| A09 | P1 | **Selection begins with decoration.** The observed component card opens Look with color, shape, and custom icon prominent. Meaning and behavior are elsewhere. | Put name, purpose, ownership, and kind-relevant behavior ahead of appearance. F08. |
| A10 | P1 | **Mobile is not merely a smaller workspace.** At 390 × 844 the document has no root horizontal overflow, but the graph is cropped, desktop lens controls are absent, and the welcome overlay dominates the available space. | Give narrow screens an explicit task sheet and persistent navigation. Do not equate “no overflow” with usable mobile UX. F18. |
| A11 | P1 | **Several proposed differentiators already exist in part.** Flowchart checking/walking, quick-build chains, chaos hover preview, and snapshots/diff have source modules. | Extend and integrate; avoid duplicate engines or speculative claims that everything is missing. F07/F09/F12/F15. |
| A12 | P0 | **The plans have drifted from the code.** Current schema is 16; current enforced entry caps are 418 × 1024 bytes JS and 138 × 1024 bytes CSS. Tracker figures are older. | Re-baseline before implementation and use executable constraints, not aspirational historical numbers. Section 9. |

### 2.4 The diagnosis

The main issue is **fragmented attention**: creation, explanation, warnings, navigation, and playback compete for the same canvas. Adding more islands would make this worse.

The redesign should answer four questions consistently:

1. **Where am I?** Document → page → nested level.
2. **What am I trying to do?** Design, Traffic, Review, or Present.
3. **What is the next useful action?** One contextual action, not ten equal buttons.
4. **What can I trust?** Saved state, modeled assumptions, source provenance, and reversible changes.

---

## 3. Product thesis and experience principles

### 3.1 Positioning

**ConduitCraft is a living system notebook for people who need to explain how software works and reason about how it fails.**

Suggested product line: **“Make the system make sense.”**

Supporting sentence: **“Draw the architecture, follow a request, rehearse a failure, and share the explanation.”**

The word “notebook” describes continuity of thought, not a new page-editor surface. The canvas remains the main working area. Notes, evidence, scenarios, and stories attach to the same system rather than becoming separate documents to maintain.

### 3.2 Intended users and jobs

These are working audience hypotheses, not personas validated by research.

| User | Job to complete | Success looks like |
| --- | --- | --- |
| Engineer joining a project | Understand a request and its dependencies | Can explain one end-to-end path without asking where to start. |
| Architect or technical lead | Explore a design trade-off | Can compare two alternatives with assumptions visible. |
| Engineer reviewing resilience | Discover model weaknesses | Can trace why a finding exists and evaluate a change safely. |
| Developer documenting a service | Turn source or a sketch into maintainable documentation | Can import, correct, annotate, and export without losing intent. |
| Presenter or reviewer | Communicate to someone who did not draw the diagram | Can open a reader-first artifact that needs no editor training. |
| Process author | Explain branching business behavior | Can build and walk a flowchart without infrastructure-only controls. |

### 3.3 Principles that resolve design disputes

1. **One canvas, one active question.** The same diagram supports multiple tasks; avoid simultaneous competing side panels.
2. **Progressive power, not hidden power.** Essentials are visible; advanced capabilities are searchable and have discoverable entry points.
3. **Meaning before appearance.** A clear label and useful relationship matter more than a custom icon.
4. **Preview before consequence.** Imports, layout, suggested fixes, and recipes show what will change before committing.
5. **Preserve spatial memory.** Inspecting, searching, and switching lenses must not randomly rearrange or refit the graph.
6. **Every conclusion has evidence.** “Why?” should lead to the source object, rule, assumption, or modeled path.
7. **Undo is a product feature.** One conceptual action equals one history step; inspection is not an edit.
8. **Motion explains, never decorates.** A packet can explain a path; a perpetually bouncing button cannot.
9. **Portable by default.** A reader must not need an account or the author's browser state.
10. **Quiet is premium.** No glow everywhere, fake collaboration cursors, dashboard confetti, or ornamental AI box.

### 3.4 Signature experiences

Spend design effort on five moments:

- **A sentence becomes a system.** A typed chain produces a reversible preview of connected components.
- **A question becomes a view.** “What depends on Payments?” is a deterministic command with a visible scope, not an ungrounded chatbot answer.
- **A failure becomes an explanation.** Cause → affected path → impact → assumptions, with a baseline to compare.
- **A fix becomes a proposal.** Show the exact field change and modeled consequence before applying it.
- **A diagram becomes a story.** A short authored walkthrough replaces “tour every node in storage order.”

These are expressions of one product, not five separate new modes.

---

## 4. Information architecture and core journeys

### 4.1 Product surfaces

```text
Home
  Continue working
  New architecture / New flowchart
  Open or import
  Guided examples
  Recovery and backup

Workspace
  Document identity + save status
  Page tabs + level breadcrumb
  Design | Traffic | Review
  Canvas + optional Navigator
  One contextual sidecar
  One task dock
  Composer
  Present
  Share / Export

Reader
  Diagram overview
  Story / Scenario / Outline
  Explanation and assumptions
  Download / Open editable copy
```

Retain existing lens names and `1`/`2`/`3`/`4` behavior for architecture. A flowchart adapts the visible tasks; it does not inherit nonsensical infrastructure controls. See F09 for exact behavior.

### 4.2 Four journeys to optimize

**First useful diagram**

Home → New architecture → type `client > gateway > orders api > postgres` → inspect preview → Create → rename one component → saved locally → Export.

**Understand an existing system**

Open document → read one-sentence purpose → choose a scenario → step through named stops → inspect a component → peek inside its level → return to the same view.

**Evaluate a failure**

Traffic → choose a scenario → Inspect impact on a component → apply failure to rehearsal → read evidence → reset → optionally save the rehearsal as a named scenario.

**Explain a decision**

Review → inspect finding → preview proposed change → apply or record rationale → compare snapshot → build a short story → export a reader-first artifact.

### 4.3 Where features belong

| User intent | Primary home | Secondary access |
| --- | --- | --- |
| Add a component or small pattern | Design dock / composer | Context menu |
| Find a component or execute a command | Composer | Navigator |
| Change an object | Inspector sidecar | Inline editing |
| Follow a request | Traffic dock and route strip | Scenario list |
| Understand failure impact | Traffic evidence sidecar | Review finding |
| Assess a rule finding | Review desk | Search result |
| Compare alternatives | Snapshot comparison | Document menu |
| Explain to an audience | Present | Share preview |
| Recover/export local work | Home / save-status control | Document menu |

---

## 5. Visual language and component rules

### 5.1 Direction: an editorial technical workbench

Keep the diagram expressive and the tools restrained. The intended feeling is a carefully typeset technical notebook on a drafting desk, not a neon operations dashboard.

**Keep:** softly tinted components, meaningful silhouettes, rounded directional connections, a restrained inverted dock, readable status labels, and the existing three self-hosted font families.

**Change:** oversized shadows, competing floating cards, icon-only discovery paths, repeated overview metadata, and empty margins produced by poor viewport fitting.

**Do not add:** new font downloads, a rainbow shell, unnecessary gradients, a new component library, or a React migration just to restyle the UI.

### 5.2 Tokens

Use existing token names. Values below are the inspected starting palette, not newly verified contrast results.

| Role | Vellum starting value | Graphite starting value | Rule |
| --- | --- | --- | --- |
| Canvas | `--cc-canvas: #ECEFEE` | `#1D1F21` | One quiet field; no grid by default. |
| Surface | `--cc-sheet: #FFFFFF` | `#2A2C2F` | Forms, sidecars, and dialogs are opaque for readability. |
| Primary text | `--cc-ink: #15181C` | `#F2F3F1` | Headlines, names, selected state. |
| Secondary text | `--cc-ink-2: #565C64` | `#B7BBBF` | Supporting explanations, never essential text made faint. |
| Inverted dock | `--cc-dock: #15181C` | `#F2F3F1` | The sole strongly inverted large chrome surface. |
| Semantic colors | Existing blue/emerald/rose/violet/amber/cyan/fuchsia | Existing theme counterparts | Preserve legend meaning; do not equate every red wire with an error. |

Use two semantic layers: **diagram meaning** comes from its legend; **application status** comes from an icon, label, and dedicated status treatment. A rose payment route may be healthy. A blue service may be failed. Color alone must not conflate them.

New spatial tokens, if needed, should be a small shared set:

- Spacing: `4, 8, 12, 16, 24, 32, 48` CSS px.
- Control radii: `8` px; cards: `12` px; large dialogs: `16` px; dock: `24` px.
- One subtle surface shadow and one modal shadow. Avoid stacked halos around every object.
- Shell gutter: `16` px desktop, `12` px tablet, `8` px phone, plus safe-area insets.
- Toolbar control visual size: `36` px desktop, at least `44` px touch hit area; taller primary touch controls may use `48` px.

### 5.3 Typography

| Role | Face | Target |
| --- | --- | --- |
| Product/empty-state heading | Bricolage Grotesque | 28–36 px, compact line height |
| Surface heading | Instrument Sans or existing map heading token | 18–20 px / 24–28 px |
| UI labels and body | Instrument Sans | 14 px / 20 px; 16 px for long mobile form text |
| Supporting metadata | Instrument Sans | 12–13 px / 18 px; not the only place important facts appear |
| Component name at reading zoom | Bricolage Grotesque | 16–18 screen px target |
| Code, IDs, timings, shortcuts | Geist Mono | 12–13 px / 18 px |

Use sentence case. Limit display typography to places that benefit from it. Long prose should not use a compressed display face.

Do not fix small labels by allowing unlimited screen-space text to overlap adjacent nodes. F04 defines a reading strategy with bounded detail.

### 5.4 Component presentation

At normal reading detail a component shows:

1. A recognizable kind silhouette or icon.
2. A strong name, at most two visible lines by default.
3. One optional line of purpose or technology.
4. At most two meaningful badges, with overflow in the inspector.

Status, ownership, runtime behavior, imported facts, and custom annotations must not all become permanent badges. Priority: active rehearsal state → authored lifecycle status → nested-level affordance → other metadata on demand.

Keep external-system and lifecycle marks distinguishable from simulated failure. A selected component retains its semantic color; selection uses a neutral high-contrast ring and handles.

Connections show direction, optional async pattern, and a label on selection/focus, relevant route focus, or sufficient readable space. A large transparent hit target must not visually thicken the connection or prevent neighboring objects from being selected.

### 5.5 Motion specification

| Event | Proposed behavior | Reduced-motion equivalent |
| --- | --- | --- |
| Hover/focus emphasis | 100–120 ms color/opacity change | Immediate |
| Sidecar or composer entrance | 160–180 ms fade and up to 4 px travel | Immediate |
| Explicit camera navigation | 220–280 ms ease-out | Immediate position change |
| Apply previewed layout | 240–300 ms move, only after confirmation | Immediate final layout |
| Traffic playback | Purposeful packet movement while playing | Static selected step and explicit Next/Previous |
| Failure preview | Immediate state mark and cause explanation | Same; no pulse necessary |

No entrance animation on every rerender. No endless animation in Design. Do not flash or shake a failed component. Pause automatic motion when the tab is hidden. Motion accessibility requirements are sourced in section 15, particularly S07 and S08.

---

## 6. Workspace layouts and responsive behavior

### 6.1 Desktop: stable shell, adaptive task content

This is a geometry and hierarchy specification, not markup to copy.

```text
┌ Document / Save ─────────┐   Design  Traffic  Review   ┌ Search  Present  Share ┐
│ Marquee · Saved locally │                            └────────────────────────┘
└─────────────────────────┘
  On-sale / Payments level                                  ┌ Context sidecar ───┐
                                                          │ Meaning, evidence, │
  Optional Navigator                                      │ or selected item   │
  ┌──────────────┐                                        │                    │
  │ Pages        │              SYSTEM CANVAS              │ One task at a time │
  │ Levels       │                                        │                    │
  │ Components   │                                        └────────────────────┘
  └──────────────┘

  Key                 [ task dock / route strip ]                 − 100% + Fit
  [ On-sale ] [ Regions ] [ Refund flow ] [+]          Context: modeled / draft
```

Rules:

- Keep page tabs visible along the bottom; overflow into a labeled page menu with the active page still visible.
- A separate level breadcrumb shows location within the active page. It does not replace page tabs.
- The right sidecar is **one region** whose content changes. Inspector, Traffic evidence, and Review must not each create a new permanent card.
- On wide screens the Navigator and sidecar can coexist only if at least 640 px of useful canvas width remains. Otherwise opening one temporarily collapses the other, remembering its state.
- Reserve actual panel rectangles when fitting. Do not fit the graph underneath an opaque panel and call it visible.
- Avoid automatic refit on every panel toggle. Keep the selected object visible with the smallest necessary pan; Fit remains deliberate.
- The dock never covers page tabs, zoom controls, live warnings, or the active focused object. Supplemental task content expands upward inside a capped region.
- A toast has a reserved slot above the dock, not another arbitrary floating island. Persistent problems belong beside the responsible control.

### 6.2 Proposed responsive tiers

These are new design targets, not descriptions of every existing media query.

| Viewport | Layout |
| --- | --- |
| `>= 1280 px` | Full shell; optional 240 px Navigator and 320–360 px sidecar subject to minimum canvas width. |
| `900–1279 px` | One side panel at a time; dock sheds secondary actions into More; title truncates before controls. |
| `600–899 px` | Compact top bar; one resizable bottom sheet; visible task selector; page tabs remain reachable. |
| `< 600 px` | Reader/task-first mobile shell; one bottom sheet; compact dock with at most four primary actions; details and lists replace impossible miniature forms. |

At short heights, a sheet becomes a full-height dialog. Use dynamic viewport sizing where supported, with a fallback; account for the software keyboard and safe areas. Do not pin the only close button below the fold.

### 6.3 Shell composition by task

| Task | Sidecar | Dock | Canvas |
| --- | --- | --- | --- |
| Design | Selection properties; closed when nothing needs editing | Select, Connect, Add, Arrange; advanced tools in More | Still, editable |
| Traffic | Scenario steps or selected impact evidence | Scenario, Play/Pause, Previous/Next, failure action | Modeled route and state |
| Review | Findings list → finding detail | Previous/Next finding, current status; no duplicated explanation | Evidence targets highlighted |
| Present | Hidden by default | Minimal presentation transport | Story framing; no editing affordances |

Keep expert shortcuts and full tool discovery. Reducing default controls is not removing capabilities.

---

## 7. Feature specifications

Each feature below includes its user benefit, interaction contract, state/error behavior, integration points, and acceptance criteria. Shared requirements in sections 8–9 apply to every feature even when not repeated.

### F01 — A first minute that teaches one thing

**Status:** Replace the first-run composition; reuse examples and playback. **Priority:** P0.

**User outcome:** “I understand why this is different, and I know how to start my own work.”

**Design**

- Fresh visitors see a simple welcome surface: “Make the system make sense.”
- Three primary intents: **Start a diagram**, **Open or paste**, **Explore an example**. Start offers Architecture and Flowchart with one-sentence descriptions.
- The example is a deliberately small client → API → cache → database system, with one alternate route. It is not the all-features showcase.
- Label it **Example — not your document**. The full Marquee showcase stays available from Examples.
- The lesson has three optional steps: **Follow a request**, **Try a failure**, **Make it yours**. Each changes one thing and explains it beside the relevant object.
- Failure begins only after the user chooses it. Reduced-motion users see the same lesson in discrete steps, not an automatically failed system.
- **Use this example** creates a new local document. **Skip** closes the lesson and restores an uncluttered workspace.

**States and safety**

Loading the example cannot replace imported, shared, recovered, or newly edited work. If an async example load finishes after another document opens, discard the stale result. Offline/unavailable example: show a static preview and offer a blank diagram; keep Open working.

**Integration:** `src/core/firstRun.ts`, `src/studio/firstRun.ts`, `src/studio/templatesCatalog.ts`, `src/studio/homeScreen.ts`, first-run markup/styles.

**Acceptance**

- A new visitor can create a blank architecture or flowchart in two deliberate choices from welcome.
- No lesson surface overlaps the dock, page controls, or the focused control at the specified viewport tiers.
- No failure is applied without an explicit lesson action.
- Existing library/recovery/share-link precedence is preserved and tested.
- Dismissal is remembered without preventing access to Learn later.

### F02 — Home as a local workbench, with honest recovery

**Status:** Extend Home and library. **Priority:** P0.

**User outcome:** “I can resume the right work and know where it is saved.”

**Design**

- First section: **Continue working**, featuring the last edited document with title, miniature preview, page count, last edit time, and **Open**.
- Secondary section: searchable recent documents in grid/list views. Do not require thumbnail recognition; titles remain the main identifier.
- A compact creation row offers **New architecture**, **New flowchart**, **Open/import**. Templates appear as **Examples to learn from**, not a second equally prominent creation dashboard.
- Template cards explain their learning value: “See a queue buffer during failure,” rather than just “Event-driven microservices.”
- A persistent plain-language note says **Saved in this browser. Export a backup to keep a separate copy.** No cloud icon implying synchronization.
- Saved-state control distinguishes **Saving locally**, **Saved in this browser**, **File has unsaved changes**, and **Not saved — download a copy**.
- Recovery appears above recent work when needed, with timestamps and **Open recovered copy**, **Download**, and **Discard recovery**. Never overwrite the current document merely to inspect recovery.

**States and safety**

Memory-only fallback is visibly different from durable persistence. Quota failures remain visible until resolved; offer a file download even when storage cannot write. Deletion keeps the existing undo affordance; avoid a confirmation for every reversible library action. Never delete an autosave/recovery record before its replacement is confirmed durable.

**Integration:** `src/core/home.ts`, `src/studio/homeScreen.ts`, `library.ts`, `libraryUi.ts`, `storage.ts`, save-status rendering in `state.ts` and disk-state reporting in `pwa.ts`.

**Acceptance**

- Saving status reflects completion/failure of the durable write, not just in-memory mutation.
- Opening another document waits for or explicitly handles a failed pending save.
- Missing thumbnails, denied storage, exhausted quota, and an empty library have useful actions.
- Search is usable by keyboard and empty results keep New/Open visible.
- Pinned/recent preferences, if added, stay local metadata rather than modifying portable diagrams.

### F03 — A predictable shell and contextual sidecar

**Status:** Extend/recompose existing shell. **Priority:** P0.

**User outcome:** “I know what is selected, where I am, and where the next action will appear.”

**Design**

- Establish the regions in section 6 using the existing shell rather than adding a second shell framework.
- Document title opens document details. A nearby menu owns file actions. The save label opens storage/file status, not generic preferences.
- Keep lens navigation stable. The active task changes content inside designated regions, not the positions of all controls.
- One sidecar hosts inspector, route detail, or finding detail. It has a consistent heading, back/close control, and independent scrolling.
- Context state is explicit: **3 components selected**, **Inspecting modeled impact**, **Reviewing finding 2 of 5**.
- An empty selection does not automatically open a large system-overview panel. Document overview is available deliberately from the title or Navigator.
- Escape closes the topmost transient interaction first; closing a sidecar restores focus to the item that opened it.

**States and safety**

Preserve selection across lens changes when the object exists, but stop task-specific playback/preview according to the lens contract. Remember panel preferences per browser; do not write them to the diagram. A modal suspends incompatible shortcuts and canvas gestures.

**Integration:** `index.html`, `src/main.ts`, `src/studio/dom.ts`, `dockFaces.ts`, `panelVisibility.ts`, `inspectorAutoShow.ts`, `viewportFrame.ts`, `state.ts`, studio layout/styles.

**Acceptance**

- No duplicate primary explanation of the same finding appears in both dock and sidecar.
- Fit uses unobscured canvas bounds, including both side panels where permitted.
- Focus survives selection updates and panel rerenders.
- Existing page tabs and shortcut meanings remain available.
- No new fixed-position panel can ship without a collision rule for all other shell regions.

### F04 — A canvas that remains readable as the system grows

**Status:** Extend rendering/viewport behavior. **Priority:** P0.

**User outcome:** “I can see the system's structure without losing the ability to read it.”

**Design**

Separate **Overview** from **Reading zoom**:

- **Overview:** regions, major connections, component silhouettes, and a bounded set of important labels. At extreme zoom-out show group counts and the selected/search-target name, not overlapping microscopic text.
- **Reading zoom:** all visible component names target 16–18 screen px with an understandable amount of context. **Read this area** frames a selection/group at this scale.
- **Detail:** secondary metadata and connection labels appear when space allows.
- Fit fits the graph. It does not promise universal readability. When the graph exceeds a readable density, a quiet affordance offers **Zoom to read** and **Browse outline**.
- Hover/focus can reveal a full label in a stable tooltip; selection can open the inspector. Neither is the only way to learn a name.
- Keep an on-screen legend; collapse it intentionally on narrow screens into a clearly labeled Key control. Highlighting a legend row does not erase readable context.
- Selected object, active route, search result, and active finding have deterministic emphasis priority. Avoid stacking four unrelated glow effects.

**Algorithm contract**

Compute detail from camera scale and available screen space without mutating saved width/height. Use bounded label candidates and collision checks; selected/focused labels win. Pan and zoom update transforms, not the entire document. Grouping/folding is a view transform unless the user explicitly edits a frame or level. Do not infer architectural boundaries just to make a layout prettier.

**Integration:** `src/studio/keyedStage.ts`, `state.ts`, `viewportFrame.ts`, `camera.ts`, `src/core/layout.ts`, `src/styles/studio/stage.css`, `lines.css`, `src/exporter/diagramSvg.ts`.

**Acceptance**

- The canonical small and 27-node showcase fixtures are readable in a deliberate Reading view, without labels overlapping neighboring cards.
- The 100/300-node fixtures have useful overview structure and a full searchable outline; do not claim every title is readable at Fit.
- Selecting an offscreen search result minimally pans/zooms it into the unobscured region and permits return to the previous view.
- No camera operation changes serialized node geometry or undo history.
- Export uses an explicit overview/detail policy, not whichever labels happen to be mounted on screen.

### F05 — Navigator: the document's table of contents

**Status:** Extend the text outline and page/level navigation. **Priority:** P1.

**User outcome:** “I can find my way through a large diagram without interpreting every line.”

**Design**

- One optional Navigator combines page/level structure, frames, components, and outgoing connections.
- Tabs or scopes: **Structure** and **Routes**; a search field filters by name, kind, owner, tag, or ID with explicit result context.
- A result says `Checkout / Payments / Card processor` when names repeat.
- Expand/collapse is distinct from select/open. Arrow keys navigate a true tree; Enter selects and reveals; the level's Open action enters it.
- A collapsed frame shows its object count and issue count where relevant. Do not hide matching results behind an unopened ancestor.
- **Peek inside** opens a read-only miniature/list for a nested level; **Open level** is explicit. Closing the peek returns to the same camera and selection.

**States and safety**

Use fully qualified object references; IDs may not be sufficient across pages/levels. Deleted targets show a missing-reference state rather than selecting an unrelated object with the same name. Navigator remains available when rendering is slow or labels are condensed.

**Integration:** `src/core/outline.ts`, `src/studio/outlinePanel.ts`, `src/studio/outlineTrigger.ts`, `src/studio/levels.ts`, `pageTabs.ts`, `src/core/pages.ts`, `levels.ts`, and new lightweight Navigator UI if required.

**Acceptance**

- Screen-reader and keyboard traversal follows the tree conventions in S06.
- Selecting a wire announces source, target, and label without requiring spatial interpretation.
- Search includes all pages and levels and clearly states its scope.
- Tree expansion never becomes an undoable diagram edit.
- Existing visible page tabs remain; Navigator supplements them.

### F06 — One composer, with explicit intent and safe previews

**Status:** Complete/integrate existing composer, palette, and search. **Priority:** P1.

**User outcome:** “I can find, add, or do something without knowing which dialog owns it.”

**Design**

- One surface with visible scopes: **All**, **Add**, **Find**, **Commands**.
- `/` and `C` open Add in Design; `Cmd/Ctrl+K` opens Commands; `Cmd/Ctrl+F` opens Find. These are familiar intents entering one interface, not interchangeable shortcuts.
- Results are grouped and labeled with their type. A matching existing node appears as **Go to Orders API**; a stencil appears as **Add Service**. Enter must not create an object when the chosen result says Find.
- A deterministic chain such as `client > gateway > orders api > postgres` shows a miniature preview and summary: **4 components, 3 connections. Create**.
- Ambiguous name matches show **Reuse existing** versus **Create new**; no silent merging by display name.
- Add a few explicit question actions: **What depends on [component]?**, **What calls [component]?**, **Show paths from [A] to [B]**. These run graph queries, not natural-language inference.
- Empty state shows three examples relevant to the current diagram kind, not the entire catalog by default.
- Show **Works locally; no AI required** once in composer help, not as repeated visual chrome.

**States and safety**

Keep the input after a validation error. Explain grammar errors at the relevant segment. Preview does not mutate the graph. Async providers receive a query generation token and ignore stale responses. If a lazy chunk fails, preserve the query and offer Retry plus the existing basic menu.

**Integration:** `src/studio/composer.ts`, `palette.ts`, `nodeSearch.ts`, `src/core/quickBuild.ts`, `flowBranch.ts`, `actions.ts`, `keymap.ts`. Providers can be new pure modules; reuse the existing action availability checks.

**Acceptance**

- Scope affects results and behavior; remove the currently ignored-scope behavior.
- Exactly one active command/search surface exists; legacy triggers delegate to it after parity is established.
- Build is a single undo step; cancel leaves bytes unchanged.
- All results are operable with arrows, Enter, Escape, and touch, with correct combobox/listbox behavior.
- No network request is needed to parse chains, search local content, or run question actions.

### F07 — Direct construction, recipes, and gentle arrangement

**Status:** Extend quick-build and direct manipulation. **Priority:** P1.

**User outcome:** “I can build the next part without fighting geometry.”

**Design**

- Selecting a component reveals **Connect** and **Add next**. These remain available by context menu and keyboard, not only hover.
- Starting a connection allows a port drag or a two-click source/target interaction. Escape cancels without residue.
- Dropping a new component near a wire offers a visible **Insert between A and B** preview. Commit only on an unambiguous insertion target; otherwise place normally.
- Initial insert supports ordinary, non-scenario-bound connections. Scenario-bound, failure-sensitive, or ambiguous multi-edge cases explain why automatic insertion is unavailable until a safe remapping flow exists.
- Provide a small set of composer recipes: **API + database**, **Cache before store**, **Queue + worker**, **Load balancer + replicas**, **Retry branch**, **Approval flow**. Filter by diagram kind.
- Recipes disclose every created node/edge and default assumption. They are editable starting points, not claims of production readiness.
- **Arrange** offers Selection, Page, or Unlocked items; preview positions before Apply. **Gentle tidy** adjusts nearby spacing without replacing the entire layout.

**Wire-insertion semantics**

Never invent latency or protocol semantics by blindly copying them to both new wires. The preview explicitly assigns the original label/protocol/latency to the chosen leg and leaves the other unspecified, or asks the user to choose. Preserve the old edge until commit. New edge IDs and any supported references update atomically. Cancel or Undo restores the original exactly.

**Integration:** `src/studio/interactions.ts`, `flowBuild.ts`, `flowLink.ts`, `src/core/quickBuild.ts`, `layout.ts`, `elkLayout.ts`, `src/studio/elkArrange.ts`, history gesture helpers.

**Acceptance**

- Every drag-based creation/arrangement action has a non-drag pointer alternative, as required by S02.
- Locked items do not move; selection-only arrangement does not silently arrange other pages.
- Recipe and arrangement each undo in one step and do not create duplicate IDs.
- Overlapping wires require explicit target selection, not nearest-edge guessing.
- The initial insertion implementation refuses unsupported reference cases instead of corrupting scenarios.

### F08 — An inspector that explains meaning first

**Status:** Recompose existing inspector. **Priority:** P1.

**User outcome:** “I can understand and edit the selected thing without navigating a settings maze.”

**Design**

- Header: kind icon, editable name, kind selector, Close. Keep the existing distinctive cut-out artwork small.
- Default **Details** surface: purpose, kind-specific essentials, owner, lifecycle, and useful links. **Appearance** is secondary. Notes/callouts stay one click away.
- For an API: name, purpose, owner, connected interfaces. For a queue: delivery, limit, consumer relationships, overflow destination. For a flowchart step: action, note, shape/subflow target.
- Each nonobvious behavior field includes an **Affects the model** or **Documentation only** explanation. Example: the current load-balancer strategy is recorded, not simulated as a real scheduling algorithm.
- Wire selection starts with a sentence: **Orders API → Orders database**, followed by label, call style, protocol, and optional modeled latency.
- Bulk edit shows mixed values honestly and lists the count/scope. Do not replace mixed values with an arbitrary first object's value.
- Hidden advanced settings retain their values when kind or diagram view changes.

**States and safety**

Validate on blur/commit without erasing the user's text. Merge a continuous edit gesture into one undo step. Do not reset caret position on unrelated canvas updates. Distinguish missing, inferred, and explicitly authored values. Dangerous deletion belongs in a contextual action, not next to a routine field.

**Integration:** `src/studio/inspector.ts`, `inspectorAutoShow.ts`, `historyGesture.ts`, `src/core/components.ts`, `queues.ts`, `balancers.ts`, inspector styles.

**Acceptance**

- The first screen of a selected object answers “What is this?” before offering custom-icon upload.
- Existing fields remain reachable, documented, and round-trip unchanged.
- Queue/cache/limiter/balancer fields accurately describe current engine behavior.
- Multi-selection edits target only compatible fields and preview the affected count.
- Keyboard focus/caret survives model updates; invalid input has a connected inline error.

### F09 — Flowcharts as a first-class document kind

**Status:** Integrate and polish existing flowchart work. **Priority:** P1.

**User outcome:** “I can explain a branching process without pretending every box is a server.”

**Design**

- Reuse existing `diagramKind`, shapes, branch grammar, subflow links, checks, and path walking.
- Visible tasks on a flowchart page: **Design**, **Check logic**, and **Walk through**. Architecture Traffic controls stay hidden; Present/`4` invokes the existing path-walk intent.
- Keep `1` for Design. Do not reassign `2` to a new meaning; on flowcharts the unavailable Traffic command explains that it is for architecture pages. `3` can open flowchart checks through the same Review intent, with kind-aware labeling and tests.
- Six discoverable primitives: Start/End, Step, Decision, Input/Output, Wait/Event, Subflow. Avoid adding infrastructure kinds just to obtain a shape.
- Branch labels are editable near the connection with Yes/No suggestions, never enforced binary semantics. Support three or more outcomes.
- Walkthrough pauses at a decision and presents named choices in the sheet; Back retraces the actual chosen path.
- A loop shows visit count and offers Exit walkthrough; no silent infinite auto-play.
- Kind conversion is explicit, explains what the view changes, preserves hidden model data, and is undoable. Import detection offers a reversible suggestion, not an irreversible rewrite.

**States and safety**

Missing subflow target: **This linked step was removed** with Relink/Remove link. A child level's kind does not implicitly inherit the parent's kind. Existing inference based on English terminal names must not be marketed as language-independent validation; a later explicit-role field requires its own schema decision.

**Integration:** `src/core/diagramKind.ts`, `flowchartDetect.ts`, `flowBranch.ts`, `flowCheck.ts`, `flowWalk.ts`, `src/studio/flowBuild.ts`, `flowCheckUi.ts`, `presentation.ts`, `src/templates/presets.ts`.

**Acceptance**

- Architecture page → child flowchart → back preserves both contexts and camera positions.
- Logic checks have object-level explanations, not only a count.
- Missing targets, unlabelled branches, disconnected steps, and loops are navigable and testable.
- A reader can complete a branch walkthrough with keyboard alone and in standalone HTML.
- Existing flowchart files round-trip without being converted into a new incompatible model.

### F10 — Import with a receipt, and code without fear

**Status:** Extend import, code pane, and drift workflows. **Priority:** P1.

**User outcome:** “I know what was understood, what was omitted, and whether my source still matches.”

**Design**

- Open/import accepts supported files or pasted text through one entry surface. Detect format, but let the user correct an ambiguous detection.
- Before replacing work, show a preview with counts, selected destination, and a **Conversion report**: imported, inferred, unsupported, and omitted content.
- Default **Open as a new document**. **Replace current document** is secondary and requires a successful save/recovery opportunity. Existing multi-page imports preserve page structure.
- A small provenance summary accompanies imported objects: source kind, source name/key, and which values are inferred. Do not invent source-line precision when an importer cannot provide it.
- **Check for drift** becomes a source comparison: added/changed/removed, source-owned fields, and protected user-authored fields. Accept selected changes only after preview.
- Code pane has a clear state: **In sync**, **Editing**, or **Errors — canvas shows last valid version**. Diagnostics link to the relevant text location.
- Code/canvas selection synchronization is page/level aware. If a mapping is unavailable, say so rather than highlighting unrelated lines.

**States and safety**

Invalid source never replaces the current graph. Unsaved invalid code remains a draft; canvas edits must not silently overwrite it. Offer **Keep editing code**, **Download draft**, or **Discard draft and use canvas** before a conflicting replacement. Canceling import leaves the document, undo history, and file handle unchanged. Handle huge files with explicit limits and cancellation rather than locking the UI.

**Integration:** `src/studio/importRouter.ts`, `fileImports.ts`, `src/importers/*`, `src/core/parser.ts`, `src/studio/codePane.ts`, `src/core/codeLines.ts`, `src/core/drift.ts`, and `src/studio/driftDialog.ts`.

**Acceptance**

- Every importer produces an honest conversion report, even if its first version only reports unsupported constructs at file level.
- Import and accepted drift changes have clearly defined undo boundaries.
- Existing manual position, title, and annotation protection is retained.
- Invalid text survives failed parsing and ordinary panel close/reopen; storage failure offers download rather than pretending the draft is safe.
- Untrusted markup, labels, links, SVG, and XML stay subject to the existing sanitization boundaries.

### F11 — Traffic as a route you can understand

**Status:** Extend run bar and scenario editor. **Priority:** P1.

**User outcome:** “I can follow a request and tell what each step means.”

**Design**

- Opening Traffic asks **Which request do you want to follow?** Show named authored scenarios first, generated suggestions separately.
- The dock expands into a readable strip of stops: `Browser → Gateway → Orders → Database`. Long routes scroll inside the strip without pushing page or zoom controls offscreen.
- Each stop has a label, current-state mark, and direct step selection. The sidecar explains the active step in a sentence and shows its authored trace text.
- Transport: Play/Pause, Previous, Next, speed, and Loop. Start paused for a newly opened document; play only after intent is clear.
- **Create scenario from path** lets the user choose a start and destination, inspect candidate paths, and save a named sequence. No automatic claim that a shortest graph path is the real production path.
- Mark generated routes **Suggested path — not yet saved**. Keep them distinct from authored scenarios because `getEffectiveSimulations` already synthesizes defaults.
- Timing is labeled **Modeled latency**. If any relevant latency is unspecified, show a partial/unknown total rather than a plausible-looking exact number.

**Algorithm and state contract**

Cap candidate path enumeration, initially at 20 simple paths with an explicit “More paths may exist” notice. Users can manually compose routes with repeats; the path finder need not enumerate infinite cycles. Preserve user-authored step order. Multiple edges between the same pair require an explicit choice; add qualified edge references only through the schema slice in section 9.

Scope playback to one page/level in the first iteration. Do not invent cross-page traffic semantics. Changing page/level or leaving Traffic stops playback and clears ephemeral run highlights. Saved scenario failure settings stay authored data and are reapplied only when that scenario is chosen.

**Integration:** `src/studio/runBar.ts`, `simulationPlayback.ts`, `inspector.ts` scenario editor, `src/core/layout.ts` effective simulations, `src/types.ts`, packet/queue modules.

**Acceptance**

- The active route is understandable without watching animation.
- Scrub, Next, Back, and replay reproduce deterministic model states or explicitly reset state before recomputation.
- Deleted or ambiguous referenced objects yield **Scenario needs repair**, not silently skipped steps.
- A paused route remains paused after inspector edits; playback timers are canceled on exit.
- Empty scenarios offer Create from path and Edit steps, not only disabled controls.

### F12 — Failure rehearsal with an evidence receipt

**Status:** Extend existing chaos preview/reachability. **Priority:** P1.

**User outcome:** “I can see why something breaks, compare it to normal, and avoid mistaking a model for a guarantee.”

**Design**

- Use the label **Rehearse a failure** for entry; retain the existing expert failure shortcut.
- Focus/select a component → **Preview impact**. The preview does not commit a failure or change the saved diagram.
- The evidence sidecar presents four blocks:
  1. **Cause:** “Ticket database is unavailable in this rehearsal.”
  2. **Impact:** counts and named affected objects, categorized as unreachable, rerouted, delayed, slowed, or at risk according to the model.
  3. **Why:** a supported dependency chain or buffering/fallback explanation.
  4. **Assumptions:** entry points, replicas/fallbacks, authored timings, and behavior the engine does not simulate.
- **Apply to rehearsal** makes the temporary failure persistent within this run. **Restore component** and **Restore all** remain obvious.
- **Compare with normal** toggles baseline and current failure set without changing geometry. Label both states clearly.
- **Save rehearsal** creates or updates a named scenario only after explicit confirmation of its failure set.
- **Copy explanation** produces concise Markdown with the model assumptions and document context, not an unsupported reliability score.

**States and safety**

Preview is canceled on Escape, page/level change, target removal, or task exit. Hover must not repeatedly start expensive work; reuse/cancel computations keyed by graph revision and failure set. Avoid live-region announcements on every hovered node. A touch/keyboard Preview button is equivalent to pointer preview.

Do not equate a configured replica count with real independent redundancy. Do not label modeled counts as lost production requests, observed availability, real capacity, or measured recovery time.

**Integration:** `src/studio/chaos.ts` including existing `setPreview`, `chaosPanel.ts`, `queueBacklog.ts`, `src/core/reachability.ts`, `failures.ts`, `queues.ts`, `balancers.ts`, `components.ts`.

**Acceptance**

- Every impact category in the UI maps to an actual engine result; unknown remains unknown.
- Preview/cancel leaves serialized content and document undo history unchanged.
- Queue buffering, stream lag, cache bypass, limiter behavior, fallback, and nested failures have fixtures.
- Baseline and rehearsal are computed from the same diagram revision; edits invalidate stale receipts.
- An evidence receipt states its scope and does not imply a comprehensive resilience assessment.

### F13 — Review as a decision desk, not an alarm dashboard

**Status:** Recompose existing Review. **Priority:** P1.

**User outcome:** “I can judge a finding, inspect the evidence, and make a deliberate change.”

**Design**

- One sidecar starts with a concise findings list, grouped by severity and page. Selecting an item opens its detail in the same region with Back to findings.
- Finding anatomy: title → plain-language consequence → named targets → rule/assumptions → recommended next action.
- The canvas highlights the target and the relevant dependency path. It does not need to grey out every other label until the system becomes unreadable.
- Suggested fixes open a before/after preview. **Apply** is separate from **Preview**.
- Replace misleading wording such as **Add a standby** when the actual mutation only changes `resilience.replicas`. Use **Set modeled replicas to 2**, showing `1 → 2` and a reminder that the diagram does not provision infrastructure.
- **Mute this rule for this document** must state its scope. The existing `insights.muted` model is rule-level, not a per-finding dismissal system.
- **Record decision** attaches rationale without pretending the rule has been resolved. Per-instance suppression is deferred unless its semantics and storage are explicitly added.
- Empty state: **No findings from the enabled checks** with enabled/muted rule counts. Never **Your architecture is safe**.

**States and safety**

Apply a fix against the full qualified target, not whatever page happens to be active. Recompute a preview after any document revision. If the target disappears or preconditions change, disable Apply and explain why. No automatic graph changes just because a recommendation is displayed.

**Integration:** `src/core/insights.ts`, `src/studio/insights.ts`, `dockFaces.ts` existing `fixesFor`, `redline.ts`, history/state operations; new pure proposal representation if needed.

**Acceptance**

- Selecting a finding reveals evidence and actions in one place.
- Every offered fix describes its actual mutation and has an undo test.
- Cross-page/level targets are resolved deterministically and returned to correctly after undo.
- Muting changes only the declared rule scope and can be reversed from Review settings.
- Review still works if no automatic fix is safe; explanation is itself useful.

### F14 — Decisions attached to the system

**Status:** New structured decision records; reuse notes/callouts for lightweight annotation. **Priority:** P2.

**User outcome:** “The diagram explains why we chose this, not just what exists.”

**Design**

- Keep current notes, text, and callouts. Do not force every sticky note into a formal record.
- **Record decision** creates a compact entry: title, status, context, choice, alternatives, consequences, related objects, optional owner/date.
- Statuses: **Proposed**, **Accepted**, **Superseded**. These are authored labels, not an approval workflow or identity verification.
- The sidecar's Decisions list shows entries relevant to the selection, with an All document filter.
- A small decision marker can appear on a selected component; avoid permanent badges on every card.
- Link a decision to a Review finding or comparison when applicable. Its prose remains available even if the target later disappears.
- Export can include selected decisions in a narrative handoff; authors choose what is shared.

**States and safety**

Deleted references appear as **Removed object** with the last known label; never delete the decision automatically. A superseded decision links to its replacement, but cannot form a self-reference cycle. This is local authorship, not multi-user comments or approvals.

**Integration:** new pure decision helpers and lazy sidecar module; `src/types.ts`, `src/core/schema.ts`, parser/serializers, descriptions, snapshots/diff, and existing notes/callouts.

**Acceptance**

- All decision fields round-trip through Blueprint JSON/Markdown, snapshots, share payloads when included, and supported exports.
- Deleting a linked object preserves authored rationale and exposes broken references.
- Authoring/editing a decision is undoable; filtering decisions is not.
- No decision is silently uploaded or included in a public artifact without the selected share scope.
- Existing note/callout behavior is not regressed or migrated unnecessarily.

### F15 — Compare alternatives without losing the original

**Status:** Extend snapshots and structural diff. **Priority:** P2.

**User outcome:** “I can evaluate a change and recover if it was the wrong direction.”

**Design**

- **Save checkpoint** asks for an optional meaningful name; keep the existing snapshot storage.
- Compare opens a change list and a baseline/current selector. Default to one canvas with explicit state; side-by-side is available when space allows.
- Categorize **Structure**, **Behavior**, **Documentation**, and **Layout** changes. Moving a node must not look like adding a service.
- Selecting a change shows before/after values and focuses the correct object. Removed objects remain visible in the baseline view.
- Synchronized camera is optional in side-by-side mode. A wipe slider is polish after the accessible list works, not the primary comparison mechanism.
- **Restore checkpoint** previews what will be replaced and preserves the current state as a recovery checkpoint when possible.
- **Open as a copy** is a first-class alternative to destructive restore.

**States and safety**

The current `computeDocumentDiff` starts from node/edge arrays. Do not claim whole-document comparison until pages, levels, frames, notes, scenarios, decisions, and relevant metadata are covered. Compare by qualified IDs, not names; matching unrelated imported documents by name requires a separate reviewed mapping.

Snapshot restoration must not proceed as “safely backed up” if the safety checkpoint failed to persist. Offer Download current, Retry, or Cancel. Local snapshots are not Git branches and do not synchronize across devices.

**Integration:** `src/core/diff.ts`, `src/studio/snapshots.ts`, `snapshotsDialog.ts`, snapshot persistence, `src/core/pages.ts`, `levels.ts`, `state.ts` full-document reconstruction.

**Acceptance**

- Comparison states its exact scope and counts all supported changes without conflating layout with semantics.
- Restore/copy includes nested pages/levels and new portable metadata.
- Canceling comparison does not dirty the document or alter history.
- Keyboard users can inspect every change without a slider.
- Deleted snapshots and unavailable baselines have an explanatory empty state.

### F16 — Present a story, not an inventory

**Status:** Extend existing presentation and flowchart walk. **Priority:** P2.

**User outcome:** “I can explain the system in three minutes without making a separate slide deck.”

**Design**

- Architecture presentation offers **Quick overview** and **Create a story**. Keep flowchart's branch walk as its own appropriate presentation behavior.
- A story is a short ordered sequence of scenes: **Context**, **Request path**, **Failure**, **Decision**, **Summary**. These are suggestions, not required slide types.
- Scene content: title, short caption, optional object/route focus, optional named scenario/failure view, and optional presenter-only notes.
- **Add current view to story** captures references and intent, not a screenshot of transient DOM.
- Default story generation proposes an overview and selected scenario. Do not automatically create 27 scenes just because the document has 27 nodes.
- Presentation chrome shows Next, Back, scene count, and Exit. Optional autoplay is explicit and easily paused.
- Rehearsal scenes carry a visible **Modeled example** label. Missing facts remain blank; remove invented “real-time telemetry” fallback prose.

**States and safety**

Missing scene references show a warning and allow editing/skipping; never crash or zoom to `(0, 0)` silently. Exiting restores previous page/level, camera, selection, lens, and panel state; it does not restart a previously paused run without intent. Presenter notes are excluded from shared artifacts by default and must be absent from the serialized payload, not merely hidden by CSS.

**Integration:** `src/studio/presentation.ts`, `presentationTrigger.ts`, `src/core/flowWalk.ts`, viewport helpers, new story model/helpers, standalone exporter/viewer.

**Acceptance**

- Authors can create/reorder/delete scenes with non-drag controls.
- A three-scene story works offline, by keyboard, and with reduced motion.
- Exit restores authoring context reliably, including a nested flowchart.
- Shared story and studio story render equivalent content at the same scope.
- Generated captions make no unsupported operational claims.

### F17 — Share the right artifact, with the right expectations

**Status:** Extend share/export and standalone reader. **Priority:** P1 for clarity/privacy; P2 for narrative packaging.

**User outcome:** “I can give someone exactly what they need, without accidentally sharing more.”

**Design**

- Start with intent: **Let someone explore**, **Put a picture in a document**, **Send an editable file**, **Send an explanation**.
- Map intents to existing formats: interactive HTML or share link; SVG/PNG; Blueprint; Markdown handoff. GIF remains an advanced illustrative export, with motion preview.
- Before format details, choose scope: **Current page**, **Whole document**, **Selected story** where supported. Unsupported combinations are disabled with an explanation, not silently widened.
- Show an artifact preview with title, page, legend, optional caption, and scope summary.
- A **What's included** checklist covers hidden pages/levels, notes/decisions, owner/links, imported trace content, embedded images, and presenter notes. Default presenter notes off; other omissions are explicit choices, not hidden transformations.
- Link copy explains: **Anyone with this link can open the included diagram. This is a snapshot, not a live shared document. It cannot be recalled after someone copies it.**
- Long URL or image-heavy artifact: recommend the file; retain the existing size calculation and image options.
- Reader opens with a purpose statement, diagram, story/scenario choices, and an outline. **Open editable copy** is secondary, not a fake “Request access” button.

**Privacy and truth**

Compression is not encryption. A link containing a document is not permission-controlled merely because there is no backend. Do not advertise passwords, expiration, revocation, collaboration, or private cloud links without implementing those services. Excluding content must remove it from payloads, descriptions, scripts, hidden DOM, and metadata—not just the visible preview.

**States and safety**

Build a sanitized export clone; never redact the author's live document. Validate references after scoping: include required targets only with disclosure, or render a clear unavailable-link state. Never silently include a hidden page to resolve a link. Blob/download/clipboard failure offers a manual save/copy fallback and preserves all work.

**Integration:** `src/studio/shareLink.ts`, export dialogs, `src/exporter/blueprintJson.ts`, `diagramSvg.ts`, `standaloneHtml.ts`, `gif.ts`, `titleBlock.ts`, `src/core/describe.ts`, `src/styles/viewer.css`.

**Acceptance**

- The preview and generated artifact use the same scope/redaction function.
- Tests inspect actual serialized output for omitted confidential text, including nested levels and presenter notes.
- Portable files preserve editable data; scoped reader artifacts disclose any deliberately omitted editing information.
- SVG/PNG/HTML/GIF carry the supported legend, font, title, and diagram-style behavior consistently.
- A recipient can understand the chosen story without knowing editor shortcuts or possessing an account.

### F18 — A mobile experience designed around tasks

**Status:** Extend responsive behavior, not a second app. **Priority:** P0 foundation; P1 complete editing parity.

**User outcome:** “I can open, understand, and make a small correction on a phone.”

**Design**

- Default narrow shared-document experience is reader-first: **Overview**, **Steps**, **Outline**. Opening one's own editable document retains access to editing.
- The persistent mobile task control exposes **Design**, **Traffic**, and **Review** where valid; these must not simply vanish at a breakpoint.
- One bottom sheet hosts details, search, findings, or steps. It supports collapsed, half, and full height with explicit Expand/Collapse controls; dragging the sheet is optional.
- Compact bottom actions: **Add**, **Connect**, **Find**, **More** in Design. Route transport replaces these in Traffic.
- Page switcher keeps the active page and a labeled all-pages action; level navigation is separate and reachable.
- Component selection opens summary first; **Edit** opens a form. Adding/connecting supports taps; precise port dragging is not required.
- Pinch/drag gestures affect the canvas only, not text inputs or ordinary page/sheet scrolling. Provide zoom and pan alternatives.
- Do not auto-fit a large graph into unreadable postage-stamp form when the keyboard opens.

**States and safety**

Opening a second sheet replaces the first with a back path; never stack two half-screen sheets. The focused field stays above the software keyboard. Closing a sheet returns focus to a visible control. Touch long-press is supplementary, never the only context-menu access.

**Integration:** shell/layout styles, `panelVisibility.ts`, `inspectorAutoShow.ts`, pointer/pinch handling, sheet/dialog primitives, page tabs, composer.

**Acceptance**

- At 390 × 844 and 320 CSS px effective width, all non-canvas controls remain usable without horizontal page scrolling; the canvas may pan in two dimensions. See S09.
- Welcome, save errors, transport, and keyboard focus are never obscured by the sheet or safe-area inset.
- A user can select a component, rename it, connect two existing components, switch page, inspect a finding, and export without precision dragging.
- Browser zoom and system text enlargement do not destroy the task navigation.
- Desktop capabilities remain discoverable even when advanced tasks are less convenient on a phone.

---

## 8. Shared interaction and accessibility contracts

### 8.1 Input ownership and keyboard behavior

- Use existing action IDs and availability logic as the single command authority. Buttons, menus, composer results, and shortcuts invoke the same actions.
- Preserve `Cmd/Ctrl+Z`, redo variants, copy/paste, `Cmd/Ctrl+K`, `Cmd/Ctrl+F`, `Cmd/Ctrl+/`, and existing page/level shortcuts.
- Never consume typing shortcuts while an input, textarea, select, editable region, or IME composition owns the event.
- Scope Space carefully: on a focused button it activates the button; on canvas it follows the existing pan/play contract; in text it types a space.
- Tab navigates focus. Do not convert Tab into “create the next node.”
- Escape order: cancel active drag/wire/preview → close top popup/dialog → exit presentation or task-specific transient state → clear selection. Process only one layer per press.
- Menu and dialog close returns focus to the opener; if it was removed, choose its nearest stable parent control.
- A screen reader must be able to operate the outline and forms without exploring hundreds of meaningless SVG path nodes.

### 8.2 Accessibility targets

Aim for WCAG 2.2 AA for the application UI, plus selected stronger product requirements. Do not claim conformance until a complete audit covers all applicable criteria.

| Area | Contract | Source |
| --- | --- | --- |
| Text contrast | At least 4.5:1 for ordinary text and 3:1 for qualifying large text; test actual composited surfaces. | S03 |
| UI/graphical contrast | Meaningful controls, state marks, and essential diagram boundaries meet applicable non-text contrast requirements; do not count decorative hairlines as the only boundary. | S04 |
| Pointer targets | Product default: 44 × 44 CSS px on touch; compact controls must satisfy the WCAG 2.2 24 × 24 minimum or a documented applicable exception. These are not the same threshold. | S01 |
| Dragging | Provide click/tap alternatives to drag-dependent actions, as well as keyboard support. Keyboard alone is not the full dragging criterion. | S02 |
| Focus visibility | Strong visible focus, never wholly hidden behind sticky/floating content; product goal is fully visible focus, stronger than the minimum criterion. | S05 |
| Dialogs | Labeled modal, appropriate initial focus, contained Tab sequence, Escape, and restored focus; background inert while modal. | S10 |
| Trees | Roving focus, arrow-key expand/collapse, Home/End, distinguish focus from selection. | S06 |
| Motion | Obey reduced-motion preferences; explicit pause/stop controls for applicable ongoing motion. Our reduced-motion policy also adopts the interaction-animation guidance, which is AAA rather than AA. | S07/S08 |
| Reflow | Surrounding UI reflows to 320 CSS px; the spatial diagram may use the two-dimensional-content exception, not its surrounding forms and menus. | S09 |

Also test forced colors/high contrast, color-independent statuses, meaningful accessible names that include visible labels, error association, non-color selection indicators, and screen-reader announcements that do not become noise.

### 8.3 Shared state vocabulary and copy

| State | Preferred copy | Avoid |
| --- | --- | --- |
| Durable local save | Saved in this browser | Synced, if no sync exists |
| Unsaved disk file | Browser copy saved · File has changes | Saved, with no distinction |
| Storage failure | Not saved. Download a copy to keep your work. | Something went wrong |
| Model output | 7 components unreachable in this model | 7 services are down |
| Rule result | No findings from enabled checks | Architecture verified |
| Generated route | Suggested path — not saved | Production request path |
| Missing target | This linked component was removed | Empty panel |
| Unsupported import | 3 constructs could not be converted. View details. | Import successful, hiding omissions |
| Read-only external viewer | Open editable copy | Request access, without a permission system |

Buttons name their consequence: **Apply layout**, **Create 4 components**, **Download Blueprint**, **Set modeled replicas to 2**. Avoid vague **Continue** when an action materially changes the document.

### 8.4 Error, empty, loading, and success states

Every feature implements:

1. **Empty:** explains what belongs here and offers the smallest useful next action.
2. **Loading:** reserves layout and names the work; delayed spinner for very short operations, skeleton only if useful.
3. **Error:** preserves inputs, explains scope, offers Retry/Cancel/Download as appropriate.
4. **Success:** confirms the actual outcome, with Undo if reversible.
5. **Unavailable:** explains why an action is unavailable and what would make it available.

No toast is the only representation of data-loss risk. No forever spinner after a chunk load, import, or export failure. Avoid stealing focus for routine success announcements.

### 8.5 Undo boundaries

One undo step for: chain/recipe creation; approved wire insertion; one drag; one continuous text-edit gesture; a bulk edit; accepted import/drift batch; applied fix; applied layout; decision edit; story scene reorder.

No document undo step for: pan/zoom; hover/focus; search; outline expansion; comparison inspection; failure preview; changing a local panel preference.

Temporary rehearsal failure changes need their own clear Reset/Restore controls. Persisting a rehearsal into scenario data is a document edit and is undoable. Do not mix transient playback ticks with authoring history.

---

## 9. State, persistence, schema, and engineering boundaries

### 9.1 Keep the architecture that works

- Remain vanilla TypeScript/Vite with keyed DOM components and SVG wires.
- Keep graph/routing/review/serialization logic pure in `src/core` and format-specific exporters/importers in their existing directories.
- Lazy-load new substantial feature surfaces, especially decision/story/compare UI. Do not move all of them into `src/main.ts`.
- Reuse `mutateWithHistory` and current gesture grouping rather than scattered direct mutation followed by ad hoc history pushes.
- Use `fullDocument()` when an operation concerns the whole document. `app.doc` can be the active page/level view; treating it as the entire file risks losing nested content.
- Share command definitions, accessible labels, status vocabulary, and export projection rules. Do not create separate implementations for buttons and keyboard.
- Prefer incremental extraction of an existing large module while implementing a feature; no speculative framework rewrite.

### 9.2 Four state classes

| State class | Examples | Storage/undo policy |
| --- | --- | --- |
| Portable authored document | Nodes, edges, pages, levels, scenarios, notes; later decisions/stories | Serialized and undoable |
| Local workspace preference | Panel width, last task, recent files, tree expansion, preferred view | Browser metadata; not portable content; not document undo |
| Ephemeral interaction | Selection, hover, search query, uncommitted preview, playback position | Session-only unless deliberately restoring a local session |
| Derived evidence | Layout preview, search index, impact receipt, findings, diff | Recomputed/cacheable by revision; not treated as authored truth |

An invalid code draft is a special local draft: persist separately where possible, identify its document/revision, and offer download on failure. It must not replace the valid portable document until parsed and committed.

### 9.3 Qualified references

New features that cross pages or levels must use a common reference contract. Proposed shape:

```ts
interface ObjectRef {
  pageId: string;
  levelPath: string[];
  objectType: 'node' | 'edge' | 'frame' | 'note';
  objectId: string;
}

interface DecisionRecord {
  id: string;
  title: string;
  status: 'proposed' | 'accepted' | 'superseded';
  context: string;
  choice: string;
  alternatives: string;
  consequences: string;
  targets: ObjectRef[];
  owner?: string;
  authoredAt?: string;
  supersededBy?: string;
}

interface StoryScene {
  id: string;
  title: string;
  caption: string;
  pageId: string;
  levelPath: string[];
  targets: ObjectRef[];
  scenarioId?: string;
  presenterNotes?: string;
}
```

These are **proposed interfaces**, not current exports. Keep scene camera intent derived from targets initially; add authored framing only if required by prototype testing. Do not save transient DOM geometry as the story model.

Resolve references centrally. Define behavior for page/level duplication, object deletion, page reordering, copy/paste across documents, import ID remapping, and scoped export. Duplicating a page remaps its internal references while preserving explicitly external references; missing targets become visible unresolved references.

### 9.4 Schema staging

**No schema change required:** shell, first run, Home composition, accessibility improvements, inspector hierarchy, reading zoom, composer provider integration, evidence display, and most responsive work.

**Schema changes likely required, but only when their tickets start:**

- Explicit page/level scope and unambiguous edge references for newly authored scenarios.
- Document-level `decisions` collection.
- Document-level story/scenes collection.

Do not pre-add all fields “for later.” The implementation agent must allocate the next schema version against the then-current checkout, add a migration, and extend coercion, parser/serializer, diff, duplicate/copy, snapshots, share, descriptions, CLI, and standalone-reader tests together.

Compatibility contract:

1. Old files load without inventing decisions or stories.
2. Existing scenario behavior is preserved on migration; unresolved legacy scope is flagged for repair rather than guessed from the active page.
3. New files declare their actual format version. The current loader rejects future versions; do not promise older apps can open new metadata.
4. Export to an older format, if later offered, lists omitted features before proceeding.
5. New optional fields omit empty defaults where consistent with the existing serializer; round-trip tests define the canonical representation.

### 9.5 Preview transaction contract

All substantial previews should share an equivalent lifecycle, even if not the same UI class:

```text
idle → preparing → ready → applying → committed
                   ↓          ↓
                canceled    failed
```

- Capture document revision and qualified scope on preparation.
- Compute against an immutable snapshot/clone.
- Render a preview without touching authored state.
- On Apply, recheck revision and preconditions. Recompute or ask the user to refresh if stale.
- Commit once through history; validate references before persistence.
- Cancel removes visual overlays and leaves serialized content unchanged.
- Exceptions restore a coherent UI and retain user input. No partial graph edits.

### 9.6 Current enforceable bundle constraints

Read `tools/checkBundleSize.mjs` again before implementation. At audit time it enforces these raw-byte limits; expressed below in KiB because the script multiplies by 1024 even though its output labels them “kB.”

| Asset | Limit |
| --- | ---: |
| Entry JS | 418 KiB |
| Entry CSS | 138 KiB |
| Standalone HTML lazy chunk | 109 KiB |
| Inspector lazy chunk | 72 KiB |
| Composer lazy chunk | 36 KiB |
| Self-hosted fonts combined | 150 KiB |
| Otherwise-unmatched lazy chunk | 60 KiB |

Other named chunk limits also apply, including the existing ELK exception. This document records **caps, not measured current bundle sizes**. Do not raise caps merely to make a redesign pass. First remove obsolete surfaces/styles and lazy-load suitable features. A justified budget change requires an explicit decision with measured impact.

### 9.7 Performance targets to verify

These are proposed targets, not audit measurements:

- Ordinary selection/typing/control feedback: aim for under 100 ms at the 95th percentile in the agreed test environment.
- Search/graph queries on a 300-node fixture: aim for useful results within 150 ms after the input debounce; do not block typing.
- Pan/zoom: aim for frame work within a 16.7 ms frame budget on the agreed desktop device; measure rendering separately from graph analysis.
- No dependency scan or full rerender on every pointer move. Cache by document revision and scoped failure/query inputs.
- Large imports and layouts provide progress/cancel or move expensive work off the interaction path.
- Stress-test 1,000 nodes to establish a documented limit/degraded behavior; do not promise 60 fps at all sizes without measurements.

Use real device/browser/fixture metadata in performance reports. Existing showcase screenshots are not performance evidence.

---

## 10. Implementation sequence and dependencies

### 10.1 Delivery strategy

Ship in useful layers:

1. **M0 — Establish truth:** baseline, fixtures, and a low-fidelity experience prototype.
2. **M1 — Make the core calm and trustworthy:** shell, welcome, Home/save truth, readable navigation, basic mobile behavior.
3. **M2 — Make construction fluent:** composer, inspector, direct editing, import, and flowchart integration.
4. **M3 — Make reasoning explainable:** route playback, failure evidence, safe Review, and share clarity.
5. **M4 — Make knowledge portable:** decisions, comparison, authored stories, and reader artifacts.
6. **M5 — Validate and retire superseded UI:** cross-feature hardening and release readiness.

**First-release cut:** M0 + M1, with the existing feature set still accessible. Do not hold basic usability fixes hostage to decisions/stories. **Differentiated workflow release:** through M3. **Full living-notebook release:** through M5.

The tables are an ordered backlog. A ticket may start only after its listed prerequisites and its milestone's entry gate are satisfied. Same-milestone independent work may be scheduled separately, but do not overlap broad shell/state files without coordination. No calendar estimate is asserted before baseline work.

### 10.2 M0 — Establish truth

| Ticket | Work | Needs | Completion evidence |
| --- | --- | --- | --- |
| [ ] M0.1 | Re-baseline current build, tests, browser states, schema, and enforced budgets | None | Record checkout, commands, pass/fail counts, bundle sizes, screenshots, and pre-existing failures. |
| [ ] M0.2 | Create canonical small/medium/large and edge-case UX fixtures | M0.1 | Fixtures are deterministic, cover section 11.1, and contain no private owner data. |
| [ ] M0.3 | Prototype welcome, unified sidecar, Traffic evidence, and mobile sheet | M0.2 | Clickable or minimally interactive prototype exercises all four core journeys; owner reviews changes to navigation. |

Prototype in a **new, clearly named location**, not by overwriting the owner's existing `prototypes/` material. Production implementation must not copy toy state/routing from the prototype.

### 10.3 M1 — Calm, readable, trustworthy core

**Entry gate:** M0 complete. No new portable schema fields in this milestone.

| Ticket | Work / feature | Needs | Completion evidence |
| --- | --- | --- | --- |
| [ ] M1.1 | Normalize surface/spacing/typography primitives and focus styling | M0.3 | Light/dark, forced-colors, contrast, and control states demonstrated; obsolete styling removed. |
| [ ] M1.2 | Implement stable shell and one contextual sidecar — F03 | M1.1 | Shell collision tests, focus-return tests, page-tab preservation, unobscured viewport fitting. |
| [ ] M1.3 | Replace first-run composition — F01 | M1.2 | Fresh/shared/recovery/offline/late-load race cases pass; tiny example is opt-in. |
| [ ] M1.4 | Improve Home, save truth, and recovery — F02 | M1.2 | Durable-write failure and memory-only states tested; current work survives document switches. |
| [ ] M1.5 | Add Overview/Reading behavior and label budget — F04 | M1.2 | Small/showcase/large fixtures readable at declared modes; geometry unchanged after viewing. |
| [ ] M1.6 | Add mobile task navigation and single-sheet foundation — F18 | M1.2 | 320/390/768 px screenshots and tap-only core navigation; no lost task controls. |
| [ ] M1.7 | Re-run the complete existing workflow set and cut the core release | M1.3–M1.6 | Import/edit/run/review/export still accessible; no data/schema changes; all new acceptance gates met. |

### 10.4 M2 — Fluent construction

**Entry gate:** M1 complete. Establish common reference/preview helpers before adding new persisted references.

| Ticket | Work / feature | Needs | Completion evidence |
| --- | --- | --- | --- |
| [ ] M2.1 | Add qualified-reference resolution and preview transaction helpers | M1.7 | Unit tests for stale revision, cancellation, missing target, page/level resolution, atomic apply. |
| [ ] M2.2 | Integrate Navigator and all-document search — F05 | M2.1 | Tree keyboard tests, duplicate names across pages, nested navigation, return-to-view behavior. |
| [ ] M2.3 | Complete scoped composer and creation previews — F06 | M2.1, M2.2 | Add/Find/Commands parity, lazy-load failure recovery, no duplicate palettes, single-step undo. |
| [ ] M2.4 | Reorder inspector around meaning and model semantics — F08 | M2.1 | Field coverage matrix, kind-specific forms, mixed values, retained focus, old-file round trips. |
| [ ] M2.5 | Ship safe direct creation, initial recipes, and arrange preview — F07 | M2.3, M2.4 | Drag/tap/keyboard paths, safe insertion restrictions, locked objects, transactional undo. |
| [ ] M2.6 | Add import receipt and protect invalid code drafts — F10 | M2.1, M2.4 | Format fixtures, conversion reports, cancel/replace safety, draft-vs-canvas conflict tests. |
| [ ] M2.7 | Integrate flowchart tasks and repair/navigation states — F09 | M2.2–M2.5 | Mixed architecture/flowchart document, branching/loop walkthrough, missing subflow target. |
| [ ] M2.8 | Add explicit scenario scope/edge references where required — F11 foundation | M2.1, M2.6, M2.7 | Versioned migration and serializer/CLI/export fixtures; legacy scenario behavior preserved or repair explained. |

### 10.5 M3 — Explainable reasoning

**Entry gate:** M2 complete. Model behavior remains authoritative; UI does not invent new simulation physics.

| Ticket | Work / feature | Needs | Completion evidence |
| --- | --- | --- | --- |
| [ ] M3.1 | Build route strip, step explanation, and scenario-from-path — F11 | M2.8 | Authored/generated distinction, path cap, ambiguous edges, deterministic Back/Next, mobile transport. |
| [ ] M3.2 | Add failure evidence and baseline comparison — F12 | M3.1 | Engine-category fixtures, temporary preview purity, stale receipt invalidation, reset/replay. |
| [ ] M3.3 | Consolidate Review and add precise fix previews — F13 | M3.2 | Rule scope wording, actual mutation labels, cross-level targets, atomic undo. |
| [ ] M3.4 | Rework share intent, privacy wording, and scope projection — F17 core | M2.8 | Actual-output redaction tests, URL-size fallback, explicit included scope, no implied cloud features. |
| [ ] M3.5 | Complete tap-only editing/reasoning flows — F18 | M3.1–M3.4 | Mobile task checklist passes including connect, inspect finding, rehearse, export. |
| [ ] M3.6 | Validate build → rehearse → review → share as one workflow | M3.5 | End-to-end regression and a moderated formative test; no modal or state dead ends. |

### 10.6 M4 — Portable knowledge

**Entry gate:** M3 complete. Each new authored metadata type ships with its own compatibility coverage.

| Ticket | Work / feature | Needs | Completion evidence |
| --- | --- | --- | --- |
| [ ] M4.1 | Add decision model, migration, and reference lifecycle — F14 foundation | M3.6 | JSON/Markdown/snapshot/copy/export round trips; missing targets preserved. |
| [ ] M4.2 | Add decision authoring and contextual reading — F14 | M4.1 | Create/edit/supersede, keyboard flow, linked finding, undo, privacy controls. |
| [ ] M4.3 | Extend full-document diff and safe checkpoint restore — F15 | M4.1 | Pages/levels/notes/scenarios/decisions covered; layout changes separate; failed safety-save path. |
| [ ] M4.4 | Add story model, migration, and scene authoring — F16 foundation | M4.2, M4.3 | Stable target references; reorder without drag; selected-scene export scope defined. |
| [ ] M4.5 | Add narrative presentation and viewer scene support — F16 | M4.4 | Offline story, missing target, reduced motion, full context restoration, no invented captions. |
| [ ] M4.6 | Add narrative handoff and reader-first export packaging — F17 complete | M4.5 | Export includes chosen decisions/story, excludes private notes from bytes, maintains font/style parity. |

### 10.7 M5 — Prove and simplify

| Ticket | Work | Needs | Completion evidence |
| --- | --- | --- | --- |
| [ ] M5.1 | Accessibility, responsive, and real-device audit | M4.6 | Keyboard, screen-reader, zoom/reflow, forced colors, reduced motion, touch evidence with issues resolved or scoped. |
| [ ] M5.2 | Performance, offline, and compatibility audit | M5.1 | Measured fixture budgets, existing files/importers/CLI/export checks, service-worker update behavior. |
| [ ] M5.3 | Remove superseded surfaces/styles, update guide and screenshots | M5.2 | No duplicate search/command UI, no dead shortcuts, current docs, release checklist completed. |

### 10.8 Historical-plan reconciliation

| Existing work item | How this plan uses it |
| --- | --- |
| V4 composer completion | F06 finishes it; chain parsing is reused, not rebuilt. |
| V4 live run/strip map | F11 adds route intent, provenance, and repair semantics. |
| V4 on-map Review callout | F13 consolidates explanation in a sidecar; a small target marker can remain, not a second full inspector. |
| V4 poster/share work | F17 adds intent, scope, privacy, and reader behavior. |
| UX-1 splice | F07 includes a constrained safe version before complex reference remapping. |
| UX-2 cone/path finder | F06 question actions and F11 path selection use it without calling a structural path “critical” unless that is justified. |
| UX-3 impact hover | F12 extends existing preview helpers with non-hover access and evidence. |
| UX-4 recipes | F07 limits the initial catalog to useful transparent patterns. |
| UX-5 folding | Only view-level folding if required by F04/F05; not an extra prerequisite for the core release. |
| UX-6 level loupe | F05 Peek inside, integrated with accessible navigation. |
| UX-7 wipe compare | F15 defers the wipe until structural comparison and keyboard access work. |
| UX-8 RFC/presentation | F16/F17 make the story authored, portable, and privacy-aware. |
| UX-9 tidy | F07 previewed Gentle tidy, preserving locked/layout intent. |

---

## 11. Verification and release gates

### 11.1 Canonical fixture set

Keep fixtures small and named for what they prove:

| Fixture | Purpose |
| --- | --- |
| Blank architecture and blank flowchart | Welcome, empty states, first creation. |
| Five-node request path | Onboarding, first scenario, playback explanation. |
| Existing Marquee showcase | Realistic feature density; pages, levels, notes, failures. |
| Queue/worker failure with overflow | Buffering, delayed work, DLQ/dropped distinction. |
| Cache + store; limiter; balancer variants | Model explanations and honest limits. |
| Decision loop with three branches and a subflow | Flowchart walk, Back, missing target, no infinite autoplay. |
| Mixed-kind document with duplicate names/IDs in different scopes where permitted | Qualified references and all-document search. |
| 100- and 300-node diagrams | Reading/overview and interaction performance. |
| 1,000-node stress fixture | Establish degradation/limits, not a marketing promise. |
| Invalid code/import and ambiguous source | Recovery, diagnostics, no partial overwrite. |
| Quota denied/memory-only/failed write | Truthful persistence and emergency download. |
| Document containing sentinel private strings in every supported field | Export redaction, including nested/hidden content. |
| Old schema fixtures and a future-version envelope | Compatibility and clear rejection of unsupported future data. |

### 11.2 Automated test layers

**Pure unit tests**

- Reference resolution/remapping and missing-target handling.
- Composer ranking, query scopes, grammar, ambiguous names, and preview purity.
- Path queries with cycles/multiple edges and bounded enumeration.
- Evidence summaries derived from actual engine results.
- Fix applicability and exact mutations.
- Export scope/redaction, including nested pages/levels.
- Schema migrations, parser coercion, serialized round trips.
- Full-document diff classification and decision/story lifecycles.

**Browser interaction tests**

- Start → create → edit → undo/redo → reload.
- Open/import → invalid draft → recovery → valid apply.
- Select → inspect → change lens → return; focus stays meaningful.
- Route → step → failure preview → apply → restore → leave task.
- Review → preview fix → cancel/apply → undo.
- Page → level → flowchart → Present → exit → exact context restored.
- Export → inspect downloaded bytes → open standalone artifact offline.
- Storage failure during navigation and before restore.

**Visual tests**

- Light and dark; 1440 × 900, 1280 × 800, 1024 × 768, 768 × 1024, 390 × 844, and 320 CSS px effective width.
- Empty, selected, multi-selected, error, open sidecar, open composer, Review, Traffic, and presentation states.
- Normal and reduced motion; take stable snapshots only after finite transitions settle.
- No new label overlap, cut-off actions, obscured focus, or invisible current page/task.

Use semantic locators and stable IDs where appropriate. Do not rely only on CSS-text assertions to prove geometry or accessibility.

### 11.3 Existing verification commands

Use the project's Node/pnpm requirements and approval policy. These are handoff commands, **not commands reported as run for this documentation-only task**:

```sh
pnpm test
pnpm build
pnpm check:size
pnpm test:e2e:quick
pnpm test:e2e
```

Run focused relevant tests while implementing, then broad regression tests at milestone boundaries. Existing useful suites include `tests/storage.test.ts`, `tests/quickBuild.test.ts`, `tests/flowCheck.test.ts`, `tests/reachability.test.ts`, `tests/schema.test.ts`, `tests/snapshotsAndDiff.test.ts`, `tests/shareLink.test.ts`, and browser suites for a11y, touch, composer, flowcharts, camera, fonts, and exports. Confirm exact browser-test filenames before selecting them.

Do not “fix” visual baselines by regenerating all screenshots without inspecting the differences. Record pre-existing unrelated failures rather than silently expanding scope.

### 11.4 Manual checks automation cannot replace

- Can a new person explain a selected route after one minute?
- Can a keyboard-only person complete creation, inspection, rehearsal, and export?
- Does VoiceOver or another available screen reader announce meaningful objects, current step, field errors, and modal changes without flooding speech?
- Does a real phone keep the focused field above the software keyboard?
- Are diagrams understandable in grayscale and forced colors?
- Do users understand the difference between local save, disk save, and sharing?
- Can a recipient tell that failures and timings are modeled rather than live observations?
- Is an exported SVG/PNG still legible in its intended document placement, not just at full-screen size?

### 11.5 Definition of done for every feature

- [ ] User-visible behavior matches the feature's acceptance criteria.
- [ ] Empty/loading/error/unavailable states are implemented, not deferred silently.
- [ ] Keyboard, touch, reduced-motion, and responsive paths are covered.
- [ ] Focus and selection remain stable across updates.
- [ ] History boundaries and cancellation preserve authored content.
- [ ] Local persistence and schema/export implications are tested.
- [ ] No unsanitized user/source content reaches unsafe HTML/SVG or navigation sinks.
- [ ] New derived output is labeled with its actual basis and limitations.
- [ ] Bundle/performance checks stay within the agreed limits.
- [ ] Screenshots and guide text reflect the shipped behavior.
- [ ] Superseded UI is removed once parity is proven; no two competing canonical surfaces remain.

---

## 12. Success measures and research plan

### 12.1 Proposed outcome targets

These are **test goals, not measured results**. Establish a baseline before judging improvement.

| Task | Initial target | How to measure |
| --- | --- | --- |
| Create a connected four-component architecture | Under 60 seconds after welcome, without facilitator intervention | Moderated timed task with the same fixture and instructions. |
| Find a named object on another page/level | Under 15 seconds | Navigation/search task, including duplicated names. |
| Explain a request route | Correctly identify start, destination, and two intermediate steps | Ask for a verbal explanation, not “does it look clear?” |
| Explain a modeled failure | Identify failed object, one affected dependency, and one assumption | Evidence-comprehension task. |
| Know where work is saved | Correctly distinguish browser storage from a downloaded file | Ask immediately after the first save/export. |
| Export without private notes | Produce intended scope with no sentinel private strings in output | User task plus artifact-byte inspection. |
| Recover from a mistaken change | Undo or restore without losing later unrelated work | Deliberate mistake/recovery scenario. |

### 12.2 Formative research

Recruit an initial **5–8 participants across relevant experience levels**, including keyboard-only and assistive-technology users where possible. This is a practical formative round, not a statistically representative market study.

Test the four journeys in section 4.2 using neutral task instructions. Record:

- Time to first meaningful action.
- Wrong turns and inaccessible/dead-end controls.
- Unexpected data or viewport changes.
- What users believe the model output means.
- Whether they can predict the next action's consequence.
- Whether they can recover without help.

Prioritize observed confusion over preference questions such as “Which theme looks cooler?” Repeat with a second iteration before declaring the new shell successful.

### 12.3 No silent analytics expansion

Do not introduce third-party analytics as a prerequisite for measuring UX. Start with local development instrumentation and consented research sessions. If telemetry is later proposed, define consent, storage, retention, and exclusions first. Never collect diagram contents, source text, imported traces, names, URLs, or share-link payloads by default.

---

## 13. Deferred ideas and explicit non-goals

### 13.1 Do not build in this redesign

- Real-time multiplayer, accounts, permissions, or cloud document storage.
- AI chat/generation as the default creation interface.
- Live observability integrations or claims of production monitoring.
- Physically accurate capacity, reliability, cost, or recovery-time predictions.
- Automatic infrastructure deployment or fixes outside the diagram.
- A plugin marketplace, billing system, team dashboard, or admin console.
- A new graphics engine or framework rewrite for cosmetic reasons.
- A second file format just for flowcharts.
- A Git-like branching interface over local snapshots without real branch semantics.
- A large new marketing website before the first-use product experience is coherent.

### 13.2 Reconsider later, only with evidence

| Idea | Why deferred | Evidence that would justify it |
| --- | --- | --- |
| AI-assisted diagram drafting | Adds trust, privacy, cost, and nondeterminism | Users cannot express useful diagrams with templates/import/chain building; explicit opt-in workflow defined. |
| Shared collaborative review | Requires identity, backend, conflict resolution, permissions | Repeated real team workflows fail with portable artifacts and authored decisions. |
| Large-scale canvas clustering | Can imply boundaries that do not exist | Tested 300/1,000-node use cases remain unusable despite navigation and overview improvements. |
| Comparison wipe animation | Visually appealing but not essential | Structural diff/list and side-by-side are correct and users benefit from faster visual comparison. |
| Sound/haptic impact cues | Can distract and exclude | Optional, tested accessibility benefit; no critical information conveyed only through sound. |
| Custom palettes and elaborate themes | Complicates semantic colors and exports | Clear demand without undermining contrast, color meaning, and portable rendering. |

---

## 14. Decisions, risks, and agent handoff

### 14.1 Default decisions

| Question | Decision for implementation |
| --- | --- |
| Rename the product? | No. Keep ConduitCraft; “living system notebook” is positioning. |
| Replace the canvas engine? | No. Improve the existing model/rendering pipeline. |
| Replace visible page tabs with breadcrumbs? | No. Page tabs stay; level breadcrumbs complement them. |
| Make the app dark-only? | No. Vellum and Graphite are equal first-class themes. |
| Make the composer AI-powered? | No. Deterministic local providers first. |
| Add a new permanent top-level mode for decisions or comparison? | No. Contextual surfaces under existing workflows. |
| Hide advanced functionality to make mobile simpler? | No. Prioritize tasks and move detail into sheets, while preserving access. |
| Treat Review as an architecture certification? | No. Explicit enabled checks and model assumptions. |
| Call link sharing collaboration? | No. A snapshot link remains a snapshot. |
| Complete all old plan items before this begins? | No. Reconcile with current code and use the new dependency sequence; preserve explicit owner constraints. |

### 14.2 Risks and mitigation

| Risk | Mitigation |
| --- | --- |
| Another redesign increases complexity instead of reducing it | Require a deletion/parity plan for each replaced surface; one canonical search and sidecar. |
| Aesthetic changes regress established muscle memory | Preserve shortcuts and page tabs; use a small optional What's changed hint. |
| Large graphs cannot meet universal text-size goals | Distinguish Overview from Reading, offer outline/search, state supported performance limits. |
| Modeled evidence looks more authoritative than it is | Label provenance/assumptions; prohibit invented live metrics and absolute safety claims. |
| New references break under duplication or export | Central qualified-reference resolver/remapper with cross-page/level fixtures. |
| New metadata fails to survive an old export path | Ship each schema addition with the full serialization/CLI/export matrix, not UI first. |
| Browser-local storage is mistaken for a backup | Persistent save truth, recovery workflow, explicit backup export. |
| Scoped sharing leaks hidden content | Sanitize a clone and test real artifact bytes, not only the visible preview. |
| An agent over-implements speculative features | Respect release cuts and prerequisites; P2 narrative work waits until M3 is validated. |

### 14.3 First assignment for the implementation agent

**Start with M0.1.** Do not begin by changing the color palette.

Then prototype and implement **M1.2 + M1.3 as separate reviewable slices** after their prerequisites: stabilize the shell, then replace the first-run composition. This directly addresses the strongest observed problem and creates the structure every later feature needs.

For every completed ticket, append a compact implementation note:

```text
Ticket:
Checkout:
Changed files:
Behavior delivered:
Acceptance criteria verified:
Commands run and results:
Screenshots / manual checks:
Bundle measurements:
Migration / export implications:
Known limitations:
Next unblocked ticket:
```

If a requirement cannot be satisfied safely, record the limitation and stop that slice rather than implementing a convincing-looking placeholder. A disabled feature with an honest explanation is better than a plausible UI that corrupts a document or misstates a result.

---

## 15. Source register

### 15.1 Repository evidence

The following paths are the principal grounding for this proposal. Recheck symbols and behavior against the implementation checkout; line numbers intentionally are not used as durable identifiers in this long-lived specification.

| Area | Sources |
| --- | --- |
| Product capabilities and vocabulary | `README.md`, `docs/guide.md`, `docs/showcase.md` |
| Historical design and owner preferences | `REDESIGN_PLAN_V4.md`, `V4_IMPLEMENTATION_TRACKER.md`, `FLOWCHARTS_REIMAGINED.md` |
| Shell and styling | `index.html`, `src/main.ts`, `src/styles/shared.css`, `src/styles/studio/tokens.css`, `src/styles/studio/layout.css` |
| First run and Home | `src/core/firstRun.ts`, `src/studio/firstRun.ts`, `src/core/home.ts`, `src/studio/homeScreen.ts` |
| Local save and history | `src/studio/state.ts`, `src/studio/storage.ts`, `src/studio/library.ts`, `src/studio/libraryUi.ts` |
| Search/create | `src/studio/composer.ts`, `src/studio/palette.ts`, `src/core/quickBuild.ts`, `src/core/keymap.ts` |
| Diagram geometry | `src/studio/keyedStage.ts`, `src/studio/viewportFrame.ts`, `src/core/layout.ts` |
| Model and versions | `src/types.ts`, `src/core/schema.ts`, `src/exporter/blueprintJson.ts` |
| Inspector and scenarios | `src/studio/inspector.ts`, `src/studio/runBar.ts`, `src/studio/simulationPlayback.ts` |
| Failures and Review | `src/studio/chaos.ts`, `src/core/reachability.ts`, `src/studio/insights.ts`, `src/studio/dockFaces.ts` |
| Flowcharts | `src/core/diagramKind.ts`, `src/core/flowCheck.ts`, `src/core/flowWalk.ts`, `src/studio/flowBuild.ts` |
| Presentation and comparison | `src/studio/presentation.ts`, `src/core/diff.ts`, `src/studio/snapshots.ts`, `src/studio/snapshotsDialog.ts` |
| Import and source editing | `src/studio/importRouter.ts`, `src/studio/codePane.ts`, `src/core/drift.ts`, `src/core/codeLines.ts` |
| Portable artifacts | `src/studio/shareLink.ts`, `src/exporter/diagramSvg.ts`, `src/exporter/standaloneHtml.ts`, `src/core/describe.ts` |
| Executable quality constraints | `package.json`, `tools/checkBundleSize.mjs`, `tests/`, `e2e/`, `playwright.config.ts` |

### 15.2 Accessibility references

Consulted December 12, 2026. W3C Understanding documents explain the criteria; the linked success criteria themselves are normative. ARIA Authoring Practices gives implementation patterns rather than a standalone conformance certificate. References support the specific accessibility requirements, not the speculative product strategy.

URLs are included as plain code for durable lookup from this Markdown file.

- **S01 — WCAG 2.2, 2.5.8 Target Size (Minimum), AA.** Minimum pointer target sizing and exceptions; supports the distinction between the 24 px criterion and this product's 44 px touch design target. `https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html`
- **S02 — WCAG 2.2, 2.5.7 Dragging Movements, AA.** Single-pointer alternatives to drag-dependent operation. `https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html`
- **S03 — WCAG 2.2, 1.4.3 Contrast (Minimum), AA.** Ordinary and large-text contrast thresholds. `https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html`
- **S04 — WCAG 2.2, 1.4.11 Non-text Contrast, AA.** Contrast of meaningful UI and graphical information. `https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html`
- **S05 — WCAG 2.2, 2.4.11 Focus Not Obscured (Minimum), AA.** Focused controls must not be entirely obscured by authored content; full visibility is this proposal's stronger product goal. `https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html`
- **S06 — WAI-ARIA APG, Tree View Pattern.** Hierarchical navigation, keyboard behavior, focus, and selection. `https://www.w3.org/WAI/ARIA/apg/patterns/treeview/`
- **S07 — WCAG 2.2, 2.3.3 Animation from Interactions, AAA.** User control of nonessential interaction-triggered motion; adopted here as an additional product requirement. `https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html`
- **S08 — WCAG 2.2, 2.2.2 Pause, Stop, Hide, A.** Controls for applicable automatically moving/updating content. `https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html`
- **S09 — WCAG 2.2, 1.4.10 Reflow, AA.** Narrow-width reflow and the two-dimensional-content exception relevant to a diagram canvas. `https://www.w3.org/WAI/WCAG22/Understanding/reflow.html`
- **S10 — WAI-ARIA APG, Dialog (Modal) Pattern.** Modal focus containment, initial focus, Escape, and return behavior. `https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/`

---

**The design in one sentence:** keep the expressive diagramming engine, remove competing surfaces, and make every creation, failure, finding, and exported story understandable, reversible, and honest about what the system knows.
