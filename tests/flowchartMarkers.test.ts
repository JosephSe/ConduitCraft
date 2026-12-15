import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FLOWCHART_MARKERS, toggleFlowchartMarker } from '../src/core/diagramKind.ts';
import { normalizeFlowchartMarkers } from '../src/core/meta.ts';
import { importMermaidOrBlueprint, serializeToBlueprintMarkdown } from '../src/core/parser.ts';
import { parseBlueprintJson, serializeBlueprintJson } from '../src/exporter/blueprintJson.ts';
import { renderDiagramSvg } from '../src/exporter/diagramSvg.ts';
import { generateStandaloneHtml } from '../src/exporter/standaloneHtml.ts';
import { createShareUrl, decodeSharedDiagramFromHash } from '../src/studio/shareLink.ts';
import { createBlankDocument, createNodeFromStencil } from '../src/templates/presets.ts';

describe('flowchart step markers', () => {
  it('normalizes valid markers canonically, deduplicates, and drops invalid values', () => {
    assert.equal(normalizeFlowchartMarkers(undefined), undefined);
    assert.equal(normalizeFlowchartMarkers([]), undefined);
    assert.equal(normalizeFlowchartMarkers(['bogus', 123, '']), undefined);
    assert.deepEqual(normalizeFlowchartMarkers([' slow ', 'HUMAN', 'slow', 'notify', 'unknown']), [
      'human',
      'slow',
      'notify',
    ]);
  });

  it('toggles markers on and off in canonical order', () => {
    let markers = toggleFlowchartMarker(undefined, 'slow');
    assert.deepEqual(markers, ['slow']);
    markers = toggleFlowchartMarker(markers, 'human');
    assert.deepEqual(markers, ['human', 'slow']);
    markers = toggleFlowchartMarker(markers, 'slow');
    assert.deepEqual(markers, ['human']);
    markers = toggleFlowchartMarker(markers, 'human');
    assert.equal(markers, undefined);
    assert.equal(FLOWCHART_MARKERS[0]?.id, 'human');
    assert.equal(FLOWCHART_MARKERS[1]?.id, 'slow');
  });

  it('round-trips markers through Blueprint JSON, Markdown, and share links, omitting when unset', async () => {
    const doc = createBlankDocument();
    doc.diagramKind = 'flowchart';
    const review = createNodeFromStencil('flow-step', 100, 100, 0, true);
    review.title = 'Manual review';
    review.markers = ['human', 'slow'];
    const plain = createNodeFromStencil('flow-step', 400, 100, 1, true);
    plain.title = 'Auto check';
    doc.nodes = [review, plain];

    const jsonText = serializeBlueprintJson(doc);
    const parsedJson = parseBlueprintJson(jsonText);
    assert.ok(parsedJson.ok);
    assert.deepEqual(parsedJson.doc.nodes[0]?.markers, ['human', 'slow']);
    assert.equal(parsedJson.doc.nodes[1]?.markers, undefined);
    assert.equal('markers' in JSON.parse(jsonText).document.nodes[1], false);

    const mdText = serializeToBlueprintMarkdown(doc);
    const parsedMd = importMermaidOrBlueprint(mdText);
    assert.equal(parsedMd.issues.filter((i) => i.level === 'error').length, 0);
    assert.deepEqual(parsedMd.doc?.nodes[0]?.markers, ['human', 'slow']);
    assert.equal(parsedMd.doc?.nodes[1]?.markers, undefined);

    const share = await createShareUrl(doc);
    const decoded = await decodeSharedDiagramFromHash(share.hash);
    assert.ok(decoded);
    assert.deepEqual(decoded.nodes[0]?.markers, ['human', 'slow']);
    assert.equal(decoded.nodes[1]?.markers, undefined);
  });

  it('renders marker badges in SVG and standalone HTML exports only for flowchart pages with markers', () => {
    const doc = createBlankDocument();
    doc.diagramKind = 'flowchart';
    const step = createNodeFromStencil('flow-step', 120, 120, 0, true);
    step.title = 'Approve invoice';
    step.markers = ['human', 'slow'];
    const clean = createNodeFromStencil('flow-step', 380, 120, 1, true);
    clean.title = 'Done';
    doc.nodes = [step, clean];

    const svg = renderDiagramSvg(doc);
    assert.equal((svg.match(/<circle cx="\d+" cy="\d+" r="11"/g) ?? []).length, 2);
    assert.match(svg, /scale\(0\.5\)/);

    const html = generateStandaloneHtml(doc);
    assert.match(html, /class="node-flow-markers"/);
    assert.match(html, /data-marker="human"/);
    assert.match(html, /data-marker="slow"/);

    // Architecture pages do not render flowchart markers even if present on a node.
    doc.diagramKind = 'architecture';
    const archHtml = generateStandaloneHtml(doc);
    assert.doesNotMatch(archHtml, /class="node-flow-markers"/);
  });
});
