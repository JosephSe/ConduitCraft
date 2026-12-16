import assert from 'node:assert/strict';
import fs from 'node:fs';
import { describe, it } from 'node:test';
import { getNodeDimensions, tightenLegacyStoreCylinder } from '../src/core/layout.ts';
import { importMermaidOrBlueprint, serializeToBlueprintMarkdown } from '../src/core/parser.ts';
import {
  cylinderPlate,
  flowchartShapePadding,
  nodeShapeContentPadding,
  nodeShapePlate,
  normalizeNodeShape,
  renderNodeShapePlate,
  sanitizeIconImage,
  storeDrawsCylinder,
} from '../src/core/nodeStyle.ts';
import { renderDiagramSvg } from '../src/exporter/diagramSvg.ts';
import { generateStandaloneHtml } from '../src/exporter/standaloneHtml.ts';
import { createBlankDocument, createNodeFromStencil } from '../src/templates/presets.ts';
import { cutoutDrawing } from '../src/ui/cutout.ts';
import { readStudioCss } from './studioCss.ts';

const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('node shapes and custom icons', () => {
  it('accepts known outlines and image data URLs only', () => {
    assert.equal(normalizeNodeShape('Hexagon'), 'hexagon');
    assert.equal(normalizeNodeShape('triangle'), 'card');
    assert.equal(sanitizeIconImage(TINY_PNG), TINY_PNG);
    assert.equal(sanitizeIconImage('data:text/html;base64,PHNjcmlwdD4='), undefined);
    assert.equal(sanitizeIconImage('https://example.com/icon.png'), undefined);
  });

  it('round-trips a node outline and custom icon through Blueprint Markdown and export HTML', () => {
    const doc = createBlankDocument();
    const node = createNodeFromStencil('core', 80, 80, 0);
    node.shape = 'hexagon';
    node.iconImage = TINY_PNG;
    doc.nodes.push(node);

    const md = serializeToBlueprintMarkdown(doc);
    assert.match(md, /shape: hexagon/);
    const { doc: restored, issues } = importMermaidOrBlueprint(md);
    assert.equal(issues.length, 0);
    assert.equal(restored.nodes[0].shape, 'hexagon');
    assert.equal(restored.nodes[0].iconImage, TINY_PNG);

    const html = generateStandaloneHtml(restored);
    assert.match(html, /data-shape="hexagon"/);
    assert.match(html, /class="node-custom-icon"/);
    assert.match(html, /class="node-shape-plate"[\s\S]*class="node-shape-geom"/);
    assert.doesNotMatch(html, /clip-path:\s*polygon/);

    const rejected = importMermaidOrBlueprint(`---
title: Bad
nodes:
  box:
    kind: service
    shape: triangle
    iconImage: data:text/html;base64,PHNjcmlwdD4=
---
flowchart LR
  box[Box]
`);
    assert.equal(rejected.doc.nodes[0].shape, undefined);
    assert.equal(rejected.doc.nodes[0].iconImage, undefined);
    assert.ok(rejected.issues.some((issue) => issue.message.includes('unknown shape')));
    assert.ok(rejected.issues.some((issue) => issue.message.includes('icon image')));
  });

  it('draws a default data store as a cylinder without storing that outline', () => {
    const plate = cylinderPlate(248, 172);
    assert.equal(plate.rx, 122.5);
    assert.equal(plate.ry, 18);
    assert.equal(plate.cy, 19.5);
    assert.equal(
      plate.body,
      'M 1.5,19.5 L 1.5,152.5 A 122.5 18 0 0 0 124,170.5 A 122.5 18 0 0 0 246.5,152.5 L 246.5,19.5 Z',
    );
    assert.equal(nodeShapeContentPadding('store', undefined, 248, 172), '44px 1.15rem 26px');
    assert.deepEqual(getNodeDimensions('store'), { width: 216, height: 150 });

    const legacy = createNodeFromStencil('store', 80, 120, 0);
    legacy.width = 248;
    legacy.height = 172;
    tightenLegacyStoreCylinder(legacy);
    assert.equal(legacy.width, 216);
    assert.equal(legacy.height, 150);
    assert.equal(legacy.x, 96);
    assert.equal(legacy.y, 139);

    const custom = createNodeFromStencil('store', 40, 40, 1);
    custom.width = 300;
    custom.height = 180;
    tightenLegacyStoreCylinder(custom);
    assert.equal(custom.width, 300);
    assert.equal(custom.height, 180);

    const rounded = createNodeFromStencil('store', 80, 120, 2);
    rounded.shape = 'rounded';
    rounded.width = 248;
    rounded.height = 172;
    tightenLegacyStoreCylinder(rounded);
    assert.equal(rounded.width, 248);
    assert.equal(rounded.height, 172);
    const studioSheet = readStudioCss();
    const viewerCssEarly = fs.readFileSync(new URL('../src/styles/viewer.css', import.meta.url), 'utf8');
    for (const css of [studioSheet, viewerCssEarly]) {
      assert.match(css, /\.arch-node\[data-shape="cylinder"\] \.node-eyebrow \{ display: none; \}/);
    }
    assert.match(nodeShapeContentPadding('store', 'diamond', 248, 172), /px /);

    const doc = createBlankDocument();
    const store = createNodeFromStencil('store', 80, 80, 0);
    store.title = 'ES Cache';
    store.subtitle = 'Elastic Search';
    store.eyebrow = 'Data Store';
    store.footerLeft = 'REST';
    store.chip = 'API';
    doc.nodes.push(store);

    const md = serializeToBlueprintMarkdown(doc);
    assert.doesNotMatch(md, /shape:\s*cylinder/);
    assert.doesNotMatch(md, /shape:\s*rounded/);
    const { doc: restored, issues } = importMermaidOrBlueprint(md);
    assert.equal(issues.length, 0);
    assert.equal(restored.nodes[0].kind, 'store');
    assert.equal(restored.nodes[0].shape, undefined);

    const html = generateStandaloneHtml(restored);
    const open = html.match(/<button\b[^>]*data-kind="store"[^>]*>/)?.[0] ?? '';
    assert.match(open, /data-shape="cylinder"/);
    assert.match(html, /class="node-shape-geom cylinder-body"/);
    assert.match(html, /class="node-shape-geom cylinder-lid"/);
    assert.doesNotMatch(open, /shape:\s*cylinder/);

    store.shape = 'diamond';
    const diamondHtml = generateStandaloneHtml(doc);
    const diamondOpen = diamondHtml.match(/<button\b[^>]*data-kind="store"[^>]*>/)?.[0] ?? '';
    assert.match(diamondOpen, /data-shape="diamond"/);
    assert.doesNotMatch(diamondOpen, /data-shape="cylinder"/);
    assert.match(diamondHtml, /<polygon class="node-shape-geom"/);
    assert.doesNotMatch(diamondHtml, /class="node-shape-geom cylinder-body"/);
  });

  it('sizes client nodes to fit multi-line roles and enforces overflow containment', () => {
    const clientDims = getNodeDimensions('client');
    assert.deepEqual(clientDims, { width: 192, height: 112 });

    const doc = createBlankDocument();
    const clientNode = createNodeFromStencil('client', 100, 100, 0);
    clientNode.title = 'DVA-D';
    clientNode.subtitle = 'Data Validation\nApplication: Digital';
    doc.nodes.push(clientNode);

    const html = generateStandaloneHtml(doc);
    assert.match(html, /data-kind="client"/);
    assert.match(html, /class="node-title">DVA-D<\/span>/);
    assert.match(html, /class="node-sub">Data Validation[\s\S]*Application: Digital<\/span>/);

    const studioCss = readStudioCss();
    const viewerCss = fs.readFileSync(new URL('../src/styles/viewer.css', import.meta.url), 'utf8');

    assert.match(studioCss, /\.arch-node\[data-kind="client"\]\s*\.node-sub\s*\{[^}]*-webkit-line-clamp:\s*3/);
    assert.match(studioCss, /\.arch-node\[data-kind="client"\][^{]*\.node-select-hit\s*\{[^}]*overflow:\s*hidden/);

    assert.match(viewerCss, /\.arch-node\[data-kind="client"\]\s*\.node-sub\s*\{[^}]*-webkit-line-clamp:\s*3/);
    assert.match(viewerCss, /\.arch-node\[data-kind="client"\][^{]*\{[^}]*overflow:\s*hidden/);
  });

  it('uses flowchart-specific interior padding without changing architecture padding', () => {
    const pillPad = flowchartShapePadding('pill', 156, 52);
    assert.ok(pillPad.top >= 7 && pillPad.bottom >= 7);
    assert.ok(pillPad.left >= 16 && pillPad.right >= 16);
    assert.equal(nodeShapeContentPadding('service', 'pill', 156, 52, 'flowchart'), `${pillPad.top}px ${pillPad.right}px`);
    assert.equal(nodeShapeContentPadding('service', 'diamond', 196, 104, 'flowchart'), '23px 47px');
    assert.equal(nodeShapeContentPadding('service', 'card', 204, 76, 'flowchart'), '11px 16px');
    assert.equal(nodeShapeContentPadding('service', 'rounded', 196, 72, 'flowchart'), '8px 16px');

    // Architecture padding remains unchanged.
    assert.equal(nodeShapeContentPadding('service', 'card', 222, 142), '');
    assert.equal(nodeShapeContentPadding('service', 'rounded', 222, 142), '');
    assert.equal(nodeShapeContentPadding('service', 'diamond', 222, 142), `${Math.round(142 * 0.26)}px ${Math.round(222 * 0.27)}px`);
  });

  it('builds plates, cutouts, and SVG/HTML exports for all new flowchart shapes', () => {
    assert.equal(nodeShapePlate('parallelogram', 196, 72)?.kind, 'polygon');
    assert.equal(nodeShapePlate('offpage', 84, 68)?.kind, 'polygon');
    assert.equal(nodeShapePlate('manual-input', 196, 72)?.kind, 'polygon');
    const docPlate = nodeShapePlate('document', 196, 76);
    assert.equal(docPlate?.kind, 'path');
    assert.match(renderNodeShapePlate('document', 196, 76), /<path class="node-shape-geom" d="/);
    const delayPlate = nodeShapePlate('delay', 180, 68);
    assert.equal(delayPlate?.kind, 'path');
    assert.match(renderNodeShapePlate('delay', 180, 68), /<path class="node-shape-geom" d="/);
    assert.equal(storeDrawsCylinder('service', 'cylinder'), true);

    assert.equal(cutoutDrawing({ kind: 'service', shape: 'document', width: 196, height: 76 }).kind, 'document');
    assert.equal(cutoutDrawing({ kind: 'service', shape: 'delay', width: 180, height: 68 }).kind, 'delay');
    assert.equal(cutoutDrawing({ kind: 'service', shape: 'cylinder', width: 164, height: 80 }).kind, 'cylinder');

    const doc = createBlankDocument();
    doc.diagramKind = 'flowchart';
    const stencils = [
      'flow-connector',
      'flow-offpage',
      'flow-io',
      'flow-document',
      'flow-database',
      'flow-delay',
      'flow-manual-input',
      'flow-manual-op',
      'flow-display',
    ];
    doc.nodes = stencils.map((id, i) => createNodeFromStencil(id, 80 + i * 220, 100, i, true));
    const html = generateStandaloneHtml(doc);
    assert.match(html, /data-shape="circle"/);
    assert.match(html, /data-shape="offpage"/);
    assert.match(html, /data-shape="parallelogram"/);
    assert.match(html, /data-shape="document"/);
    assert.match(html, /data-shape="cylinder"/);
    assert.match(html, /data-shape="delay"/);
    assert.match(html, /data-shape="manual-input"/);
    assert.match(html, /data-shape="asymmetric"/);

    const svg = renderDiagramSvg(doc);
    assert.match(svg, /<ellipse /);
    assert.match(svg, /<path /);
    assert.match(svg, /<polygon /);
  });

  it('unifies component shadow tokens across box and SVG-plate shapes and disables them under data-shadows="off"', () => {
    const studioCss = readStudioCss();
    const viewerCss = fs.readFileSync(new URL('../src/styles/viewer.css', import.meta.url), 'utf8');

    for (const css of [studioCss, viewerCss]) {
      assert.match(css, /--cc-node-shadow:/);
      assert.match(css, /--cc-node-drop-shadow:/);
      assert.match(css, /\.node-shape-plate\s*\{[^}]*filter:\s*var\(--cc-node-drop-shadow\)/);
      assert.match(css, /\[data-shadows="off"\][^{]*\{[^}]*--cc-node-shadow:\s*none;\s*--cc-node-drop-shadow:\s*none;/);
    }
    assert.match(studioCss, /\.node-select-hit\s*\{[^}]*box-shadow:\s*var\(--cc-node-shadow\)/);
  });

  it('keeps SVG-plate shapes transparent without a rectangular border in blueprint and print styles', () => {
    const studioCss = fs.readFileSync(new URL('../src/styles/studio/diagramStyles.css', import.meta.url), 'utf8');
    assert.match(studioCss, /:is\(\[data-style="blueprint"\],\s*\[data-style="print"\]\)\s*\.stage-world\s*:is\(\.node-shape-geom,\s*\.actor-shape\)\s*\{\s*fill:\s*none;\s*\}/);
    assert.match(studioCss, /\[data-style="blueprint"\]\s*#stage-world\s*\.node-shape-geom\s*\{\s*stroke:\s*var\(--st, var\(--node-accent\)\);/);
    assert.doesNotMatch(studioCss, /\[data-style="blueprint"\]\s*\.stage-world\s*\.arch-node\s*\.node-select-hit\s*\{/);
  });
});
