// Fails when the initial bundle grows past its budget. Run after `pnpm build`.
import fs from 'node:fs';
import path from 'node:path';

const dist = path.resolve('dist/assets');
// Budgets are raw bytes. Entry: JS ~385 kB, CSS ~102 kB, with headroom. Lazy chunks get their own limits so a
// feature moved out of the entry cannot quietly grow without bound.
const budgets = [
  // Raised from 480 kB for the new component kinds; the queue (K1) added about 18 kB raw, 6 kB gzip.
  // Raised from 560 kB for panel hiding (about 1.5 kB: panelVisibility, palette commands).
  // Raised from 563 kB for resizable notes, the scenario GIF crop and the right-panel fix (about 4.8 kB).
  // Raised from 570 kB for the shared front-to-back order and text label width, size and colour (about 2.3 kB).
  // Raised from 575 kB for callouts on components (the owner's choice over lazy loading).
  // Raised from 580 kB for the callout tail lining up with its component (owner's choice).
  // Raised from 581 kB for wire labels kept on their wires and dragged anywhere (about 2.4 kB).
  // Lowered from 584 kB: the Markdown and Mermaid parser and js-yaml now load on demand (about 79 kB less).
  // Lowered from 510 kB: the properties panel loads as boot paints, not before it (about 64 kB less).
  // Lowered from 446 kB: stagePicture, diagramSvg, describe, and template SVG previews now load on demand (about 37 kB less).
  // Raised from 410 kB for flowchart pages: the kind on the shell, dock favourites, and compact plate sizing (about 4.3 kB).
  // Raised from 416 kB for the flowchart check command and the subflow badge (about 1.1 kB).
  // Raised from 418 kB for canvas marquee selection, live hit preview, and multi-item hit testing (about 2.5 kB).
  // Raised from 422 kB for flowchart typography/shape-safe fitting and multi-line wire label capsule sizing/wrapping (about 4.9 kB).
  // Raised from 429 kB for flowchart step markers (schema v17) and camera Safari pinch / wheel pan support (about 1.2 kB on top of PR #202).
  // Raised from 432 kB for missing ISO 5807 flowchart shapes (Connector, Off-page, Parallelogram, Document, Database, Delay, Manual input) and stencils (~3.9 kB).
  // Raised from 438 kB for adjustable wire bend handles on orthogonal/step/U-loop routes (~3.7 kB).
  { pattern: /^index-.*\.js$/, maxBytes: 443 * 1024, label: 'entry JS' },
  // Raised from 130 kB for the floating properties card (inspector card, Steps 1–3), after reclaiming 0.9 kB of dead CSS (D3).
  // Raised from 133 kB for panel hiding and the canvas edge (about 1 kB).
  // Raised from 135 kB to 138 kB for REDESIGN_PLAN_V4.md (GR1 checkpoint during MP; returns to 133 kB at RL1).
  { pattern: /^index-.*\.css$/, maxBytes: 138 * 1024, label: 'entry CSS' },
];

// Lazy chunks: every one is checked (not just the first match). Patterns are tried in order; a chunk that matches
// none falls under the default limit, so a new lazy chunk is covered without editing this file.
const lazyBudgets = [
  // Raised from 100 kB for callouts in the standalone HTML, with their tail lined up (owner's choice).
  // Raised from 101 kB for flowchart plates in the exported HTML (compact CSS and the diamond mark, about 1.2 kB).
  // Raised from 103 kB for the flowchart walk in the exported page (about 5.5 kB).
  // Raised from 109 kB for multi-line wire label capsules and flowchart typography parity in standalone HTML (about 0.9 kB).
  // Raised from 112 kB for unified component shadow tokens and data-shadows="off" export support (~0.8 kB).
  // Raised from 114 kB for human/manual dotted wire rail styling in viewer.css and effectiveWireSync parity (~0.2 kB).
  { pattern: /^standaloneHtml-.*\.js$/, maxBytes: 115 * 1024, label: 'HTML export chunk' },
  // The properties panel: every form for every kind of selection. Fetched as boot paints the canvas.
  // Raised from 72 kB for the wire inspector Bend position slider (~0.4 kB).
  { pattern: /^inspector-.*\.js$/, maxBytes: 73 * 1024, label: 'properties panel chunk' },
  { pattern: /^composer-.*\.js$/, maxBytes: 36 * 1024, label: 'composer chunk' },
  { pattern: /^gifWorker-.*\.js$/, maxBytes: 12 * 1024, label: 'GIF worker' },
  { pattern: /^gif-.*\.js$/, maxBytes: 12 * 1024, label: 'GIF exporter chunk' },
  // The showcase uses every feature (levels, pages, code samples), so it is several templates' worth of JSON.
  { pattern: /^flash-sale-ticketing\.blueprint-.*\.js$/, maxBytes: 110 * 1024, label: 'showcase template chunk' },
  { pattern: /\.blueprint-.*\.js$/, maxBytes: 30 * 1024, label: 'template chunk' },
  { pattern: /^drawio-.*\.js$/, maxBytes: 24 * 1024, label: 'draw.io importer chunk' },
  // The layered layout carries all of ELK (about 1.44 MiB minified, 440 kB gzipped). It loads only when asked for.
  { pattern: /^elkArrange-.*\.js$/, maxBytes: 1600 * 1024, label: 'ELK layout chunk' },
];
const DEFAULT_LAZY_MAX_BYTES = 60 * 1024;

if (!fs.existsSync(dist)) {
  console.error('dist/assets not found. Run `pnpm build` first.');
  process.exit(2);
}
const files = fs.readdirSync(dist);
let failed = false;
for (const { pattern, maxBytes, label } of budgets) {
  const match = files.find((f) => pattern.test(f));
  if (!match) {
    console.error(`No ${label} file found matching ${pattern}`);
    failed = true;
    continue;
  }
  const size = fs.statSync(path.join(dist, match)).size;
  const ok = size <= maxBytes;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}: ${(size / 1024).toFixed(1)} kB / ${(maxBytes / 1024).toFixed(0)} kB (${match})`);
  if (!ok) failed = true;
}

// Self-hosted fonts (Z4). Their own line, separate from the entry CSS budget.
const FONT_MAX_BYTES = 150 * 1024;
const fontFiles = files.filter((f) => f.endsWith('.woff2'));
const fontBytes = fontFiles.reduce((sum, file) => sum + fs.statSync(path.join(dist, file)).size, 0);
if (fontFiles.length === 0) {
  console.error('FAIL fonts: no woff2 files in dist/assets');
  failed = true;
} else {
  const ok = fontBytes <= FONT_MAX_BYTES;
  console.log(`${ok ? 'ok  ' : 'FAIL'} fonts: ${(fontBytes / 1024).toFixed(1)} kB / ${(FONT_MAX_BYTES / 1024).toFixed(0)} kB (${fontFiles.length} files)`);
  if (!ok) failed = true;
}

const entryJs = files.find((f) => /^index-.*\.js$/.test(f));
for (const file of files.filter((f) => f.endsWith('.js') && f !== entryJs)) {
  const budget = lazyBudgets.find((b) => b.pattern.test(file));
  const maxBytes = budget?.maxBytes ?? DEFAULT_LAZY_MAX_BYTES;
  const label = budget?.label ?? 'lazy chunk';
  const size = fs.statSync(path.join(dist, file)).size;
  const ok = size <= maxBytes;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}: ${(size / 1024).toFixed(1)} kB / ${(maxBytes / 1024).toFixed(0)} kB (${file})`);
  if (!ok) failed = true;
}
process.exit(failed ? 1 : 0);
