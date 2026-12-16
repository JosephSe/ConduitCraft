# ConduitCraft V5 interactive prototype

A working visual concept for the **living system notebook** described in `../../UX_REIMAGINED.md`. It is intentionally separate from the production app and the older prototypes.

## Open it

From the repository root:

```sh
pnpm exec vite --host 127.0.0.1 --port 5185 --strictPort
```

Open `http://127.0.0.1:5185/docs/v5/prototype.html`.

No extra dependencies, external font service, account, API key, or backend is needed. Fonts are loaded from the repository. The prototype is a static HTML/CSS/JavaScript page; it can also be served by a static server rooted at the repository. It is not added to the production entry or service-worker cache.

Useful starting states:

```text
/docs/v5/prototype.html
/docs/v5/prototype.html?welcome
/docs/v5/prototype.html?theme=dark
/docs/v5/prototype.html?lens=traffic
/docs/v5/prototype.html?lens=review
/docs/v5/prototype.html?page=refund
```

## A five-minute tour

1. **Explore the workspace.** Select a component, inspect its relationships, edit its name or purpose, and drag it. **Read** zooms to a readable view; **Fit** returns to the overview. Zoom and pan without changing the diagram. Page tabs stay visible.
2. **Create with a sentence.** Press `/` and type `client > gateway > orders API > postgres`. Inspect the preview, then create a new page. Undo returns to the original notebook.
3. **Follow the request.** Choose Traffic, play or step through an order, and switch to the receipt scenario. A readable step list accompanies the map.
4. **Ask what breaks.** Choose Try a failure. Inspect the explanation, cancel the preview, or apply it to the temporary rehearsal. Restore all returns to normal.
5. **Review a proposal.** Choose Review → the database finding → Preview a change. See the exact `1 → 2` replica metadata change before applying it; Undo reverses it.
6. **Explore the other pages.** Regional failover shows a second architecture. Refund flow has an interactive walkthrough with explicit Yes/No choices and a Back action.
7. **Keep the why.** Read the two example decisions. Create a local checkpoint, change something, and restore it. Restore is undoable during the session.
8. **Explain it.** Present opens a three-scene narrative and restores the previous context on exit. Share exports a real SVG, Markdown explanation, or explicitly labeled prototype JSON.
9. **Try another context.** Switch theme, open Home from the brand, or resize to a phone. The mobile context panel becomes a dismissible bottom sheet.

## What is real, and what is illustrative?

**Working interactions:** selection and inspector editing; node dragging and canvas panning; click-to-connect; zoom/Fit; page navigation; scoped command/search/add surface; chain creation; undo; local saves/checkpoints; route playback; reversible rehearsal states; example Review fixes; flowchart branch walking; theme switching; presentation; real file exports.

**Illustrative rather than production behavior:** the scenario routes, failure consequences, Review checks, grid arrangement, and presentation scenes use a small curated dataset. They do **not** invoke or replace ConduitCraft's production simulation, routing, layout, parser, or migration engines. A replica count is metadata, not an operational guarantee. The interface explicitly labels these limitations.

**Not implemented here:** real collaboration, share-link hosting, production-format import/export, all source importers, full source editor, arbitrary story authoring, multi-level navigation, advanced simulation, or a production-grade large-graph renderer. Prototype JSON is **not** a `.blueprint` file. SVG export uses portable system-font fallback rather than embedded font files.

## Data and safety

- Edits and up to ten checkpoints use the separate `conduitcraft-v5-prototype-notebook` browser-storage key; theme uses `conduitcraft-v5-prototype-theme`.
- Production documents, production storage keys, and source files are not changed.
- Undo history and rehearsal state are session-only. Browser saves and checkpoints are not external backups.
- Exports include the example names and notes. Review their contents before sharing.
- The Help control at the bottom of the Navigator contains **Reset this prototype notebook**, with confirmation. Reset does not affect real diagrams.
- No external assets, analytics, model calls, or telemetry endpoints are requested by the prototype. Already loaded interactions continue offline; offline reload is not promised.

## Keyboard

| Action | Shortcut |
| --- | --- |
| Design / Traffic / Review | `1` / `2` / `3` |
| Composer, command scope | `Cmd/Ctrl+K` |
| Composer, find scope | `Cmd/Ctrl+F` |
| Add or build a chain | `/` |
| Undo | `Cmd/Ctrl+Z` |
| Presentation | `4` |
| Playback when the canvas owns focus | `Space` |
| Cancel/close the current interaction | `Escape` |
| Help | `?` |
| Presentation scenes | Left / Right arrows |

Shortcuts do not intercept text inputs or IME composition. Modal dialogs use native focus containment. Tab remains focus navigation. Reduced-motion preference suppresses moving request particles; the explicit step controls remain available.

## Verify

```sh
node --check docs/v5/prototype.js
pnpm exec playwright test --config docs/v5/playwright.config.ts
```

The dedicated test configuration serves the source page instead of changing the production build or the existing E2E project. It reuses the local server on port 5185 when already running. Artifacts go to ignored `test-results/v5-prototype/`.

Tests cover editing and persistence, undo, chain previews, scoped search, route playback, rehearsal purity, Review fixes, flowchart branches, presentation restoration, SVG/JSON exports, click-to-connect, themes, modal focus, desktop/mobile automated accessibility, and operation without external assets. Automated accessibility checks are not a complete accessibility certification.

## Files

- `prototype.html`: accessible shell, icons, and dialogs.
- `prototype.css`: local fonts, visual system, responsive layouts, and themes.
- `prototype.js`: isolated demo data and interactions.
- `prototype.spec.ts`: focused browser tests.
- `playwright.config.ts`: separate prototype test configuration.

This prototype is a design reference, not code to paste wholesale into the production app. Implement the real V5 incrementally using the blueprint's feature and migration boundaries.
