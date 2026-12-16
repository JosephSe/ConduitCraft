# Make Blueprint components easier to read

**Implemented.** Blueprint architecture titles now stay at about 15 screen
pixels from 45% through 100% zoom. At 55%, the Sorter title used to shrink
from 15.2 to 8.25 px. It now stays at 15.2 px. Icons and subtitles return at
80%. Pipes omit the footer so it stays clear of the curved ends.

The editor loads the diagram stylesheet when a style is in use. Picture
exports wait for it. The standalone viewer embeds the same rules, and vector
SVG uses transparent component outlines. The camera limits are unchanged.

## What changes on screen

**Before at 54%** — Night Desk and Sorter have dark edges that blend into
the sheet. Permit has a thin outline.

![Four connected components with large titles and faint outlines at 54%](images/blueprint-current-54.png)

**Before at 55%** — The card edges brighten, but names shrink as icons and
subtitles return.

![The same four components with much smaller titles at 55%](images/blueprint-current-55.png)

**After at 55%** — The production build keeps the names large and centred.
The diamond has a stronger outline and the grid is quieter.

![Production build with clear white outlines and larger titles at 55%](images/blueprint-preview-55.png)

### Baseline at commit `96b597c`

Open Lumen Relay in Design, choose **Diagram style → Blueprint**, clear
selection and use Fit. At 1440 × 900 with reduced motion, Chromium fitted
the diagram to 49%. Once fonts and transitions settle, compare the same
components on either side of each zoom threshold.

| Zoom | Detail | Sorter title on screen | Permit outline on screen |
| --- | --- | ---: | ---: |
| 30% | Low | 10.35 px | 0.38 px |
| 54% | Low | 15.20 px | 0.68 px |
| 55% | Medium | 8.25 px | 0.69 px |
| 65% | Medium | 9.75 px | 0.81 px |
| 80% | High | 12.00 px | 1.00 px |
| 100% | High | 15.00 px | 1.25 px |

Values are computed font size or SVG stroke width multiplied by the stage
zoom, before pixel rounding. The regression tests check component names
on Lumen Relay and Showcase at both zoom thresholds and at Fit in three
viewport sizes.

## Original implementation plan

### 1. Keep names readable through zoom changes

[The camera](../src/studio/state.ts) sets `--cam-scale` and changes
`data-lod` at 55% and 80%. [The map rules](../src/styles/studio/unlayered.css)
compensate for zoom only at low detail on architecture diagrams. At 55%,
Sorter switches back to a 15 px font before the camera scales it down.

- Scope the new title rule to Blueprint architecture diagrams. Start with
  `clamp(15px, 15.2px / var(--cam-scale, 1), 34.5px)` and a 1.1 line height.
  Keep the upper cap so very small overviews remain usable. Leave the camera
  thresholds, component dimensions, ports and flowchart type rules alone.
- At low and medium detail, keep the existing condensed map font, balanced
  wrapping and up to three lines. Centre the name and hide the decorative
  icon row and subtitle. Preserve the actor figure, level and failure cues.
  At high detail restore the normal layout, checking short cards and long
  names before restoring lower-priority text.
- **Pass when** the sampled title stays at least 15 screen px from 45% to
  100%, with no drop over 0.5 px across 54→55% or 79→80%. Below 45%,
  check that names stay within their shapes and remain available on focus
  or selection. Do not enlarge the diagram or change Fit to pass the test.

### 2. Make every component outline easy to follow

[Blueprint styles](../src/styles/studio/diagramStyles.css) specify ink
outlines. At low detail, the more specific `#stage-world` card rule in
`unlayered.css` overrides the transparent background and ink border on
buttons without a direct SVG child. Drawn shapes keep a 1.25 px stroke
while wires already compensate for zoom. The actor and some icons inherit
dark accent colours from [the stage](../src/styles/studio/stage.css).

- Separate low-detail spacing from the generic card tint. Exclude Blueprint
  from the tint and use the same ink for ordinary card borders, SVG outlines,
  actor strokes and built-in glyphs. Preserve custom images and dashed
  external outlines. Keep state-specific rules in control of their own ink.
- Start with a 1.5 px card border and 1.75 px SVG stroke multiplied by the
  existing `--k` factor. Reduce grid alpha from 18% to 9% while keeping the
  24 px pitch. Check against both lane shades and the darker Traffic sheet.
- **Pass when** Night Desk, Relay Bus, Sorter, Permit, Seal Vault and
  Resident are distinguishable at Fit in both app themes. Aim for at least
  1 screen px of outline at 45–100%, 3:1 contrast for meaningful edges
  and glyphs, and 4.5:1 for names against the rendered background. Inspect
  the result at actual size, including diagonal lines and grid crossings.

### 3. Preserve meaning during interaction and export

- Review applies grayscale and 0.62 opacity to components and wires together.
  Check the resulting contrast first. If names or boundaries fall below
  target, dim wires separately and keep component ink brighter. Verify that
  redlines still lead the eye. Check keyboard focus, selection, related
  nodes, tag filtering, active Traffic and failure states. Give selection a
  distinct ring or heavier stroke where white ink alone cannot signal it.
- [Standalone HTML](../src/exporter/standaloneHtml.ts) embeds the diagram
  stylesheet with `data-style` on `html`. Its camera sets `--k` but lacks
  `--cam-scale` and `data-lod`. Supply these for Blueprint and share the
  relevant CSS without relying on the editor's workspace attributes.
- [Stage pictures](../src/studio/stagePicture.ts) reset whole-diagram PNG,
  DOM SVG and GIF to 100% and high detail. Keep that behaviour and test a
  current-view capture separately. [Vector SVG](../src/exporter/diagramSvg.ts)
  draws its own outlines and fills. Check its Blueprint palette and
  transparency separately, preserving the wire patterns and Print behaviour.

## Verification before merging

1. Extend [map tests](../e2e/map.spec.ts) with Blueprint zoom samples on
   Lumen Relay and the larger Showcase. Use the actual stage zoom for
   measurements. Check Fit at 1440 × 900, 1280 × 720 and 1024 × 700.
   Include a long name, an actor, a diamond, a cylinder and a short card.
2. Extend [style tests](../e2e/diagramStyle.spec.ts) to inspect visible
   borders, fills and state changes. Switch back to Default, Print and
   Sketch to catch style leaks. Check Blueprint flowcharts retain their
   existing label sizing and markers.
3. Run the focused suite below. Compare [export snapshots](../e2e/exportVisual.spec.ts)
   and a PNG from both Fit and 100%. Review each changed image before
   accepting new Blueprint baselines. Other styles should be unchanged.

```sh
pnpm exec playwright test --project=chromium e2e/map.spec.ts e2e/diagramStyle.spec.ts e2e/flowchartTypography.spec.ts e2e/flowchartMarkers.spec.ts e2e/exportVisual.spec.ts
pnpm test
pnpm check:size
```
