import assert from 'node:assert/strict';
import { it } from 'node:test';
import { expandStageToFit } from '../src/core/layout.ts';
import { importMermaidOrBlueprint, serializeToBlueprintMarkdown } from '../src/core/parser.ts';
import { parseBlueprintJson, serializeBlueprintJson } from '../src/exporter/blueprintJson.ts';
import { renderDiagramSvg } from '../src/exporter/diagramSvg.ts';
import { generateStandaloneHtml } from '../src/exporter/standaloneHtml.ts';
import { diagramPictureBounds, zoneWorldBounds } from '../src/studio/viewportFrame.ts';
import { createBlankDocument, createNodeFromStencil } from '../src/templates/presets.ts';

const lane = { id: 'lane', number: '01', title: 'A', subtitle: '', x: 40, width: 320, height: 1728 };

it('preserves independent fixed and auto swimlane heights in both Blueprint formats and exports', () => {
  const doc = createBlankDocument();
  doc.nodes = [createNodeFromStencil('service', 100, 120, 0)];
  doc.zones = [lane, { ...lane, id: 'auto', x: 400, height: undefined }];
  expandStageToFit(doc);
  const json = parseBlueprintJson(serializeBlueprintJson(doc));
  assert.ok(json.ok);
  const md = importMermaidOrBlueprint(serializeToBlueprintMarkdown(doc)).doc;
  for (const restored of [json.doc, md]) {
    assert.deepEqual(restored.zones.map(z => z.height), [1728, undefined]);
    assert.match(renderDiagramSvg(restored), /width="312" height="1728" rx="28"/);
    assert.match(generateStandaloneHtml(restored), /--zh: 1728px/);
  }
});

it('includes the fixed height in selection and picture bounds and grows the stage', () => {
  const doc = createBlankDocument();
  doc.zones = [lane];
  doc.stageHeight = 920;
  expandStageToFit(doc);
  assert.ok(doc.stageHeight >= lane.height);
  assert.equal(zoneWorldBounds(lane, doc.stageHeight, []).height, lane.height);
  assert.equal(diagramPictureBounds(doc, [], 0)?.height, lane.height);
});
