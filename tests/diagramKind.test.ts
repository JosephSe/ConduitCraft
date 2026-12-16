import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MIGRATIONS } from '../src/core/schema.ts';
import { flowchartNodeSize } from '../src/core/diagramKind.ts';
import { detectedFlowchartPlate, mermaidLooksLikeFlowchart } from '../src/core/flowchartDetect.ts';
import { placedNodeSize, restoreArchitecturePlates } from '../src/core/layout.ts';
import { viewOfLevel, writeLevelBack } from '../src/core/levels.ts';
import { addPage, movePage } from '../src/core/pageOps.ts';
import { viewOfPage, writePageBack } from '../src/core/pages.ts';
import { runInsights, runInsightsAllLevels } from '../src/core/insights.ts';
import { importMermaidOrBlueprint, serializeMermaidBlock, serializeToBlueprintMarkdown } from '../src/core/parser.ts';
import { parseBlueprintJson, serializeBlueprintJson } from '../src/exporter/blueprintJson.ts';
import { createBlankDocument, createNodeFromStencil } from '../src/templates/presets.ts';
import type { DiagramNode } from '../src/types.ts';

const node = (id: string, shape?: DiagramNode['shape']): DiagramNode => ({
  ...createNodeFromStencil('service', 0, 0, 0),
  id,
  title: id,
  ...(shape ? { shape } : {}),
});

describe('diagram kind', () => {
  it('treats a missing kind as an architecture map', () => {
    const doc = createBlankDocument();
    assert.equal(doc.diagramKind, undefined);
    assert.equal(mermaidLooksLikeFlowchart('flowchart LR\n  a([Actor]) --> b[[Core]]'), false);
    assert.equal(mermaidLooksLikeFlowchart('flowchart TD\n  a{Only}'), false);
  });

  it('recognises a flowchart and keeps an architecture map that uses a cylinder', () => {
    const flow = `flowchart TD
      start([Start]) --> ask{Ready?}
      ask -->|Yes| done([Done])
      ask -->|No| stop([Cancel])`;
    assert.equal(mermaidLooksLikeFlowchart(flow), true);
    const arch = `flowchart LR
      user(["User"]) -->|Submit| api[["Core"]]
      api ==>|Approved| db[("Store")]`;
    assert.equal(mermaidLooksLikeFlowchart(arch), false);
    const imported = importMermaidOrBlueprint(arch);
    assert.equal(imported.openedAsFlowchart, false);
    assert.equal(imported.doc.diagramKind, undefined);
    assert.equal(imported.doc.nodes.find((n) => n.id === 'user')?.kind, 'actor');
    assert.equal(imported.doc.nodes.find((n) => n.id === 'db')?.kind, 'store');
  });

  it('opens a detected flowchart as compact service plates and says so', () => {
    const { doc, openedAsFlowchart } = importMermaidOrBlueprint(`flowchart TD
      start([Start]) --> ask{Ready?}
      ask -->|Yes| done([Done])
      ask -->|No| stop([Cancel])`);
    assert.equal(openedAsFlowchart, true);
    assert.equal(doc.diagramKind, 'flowchart');
    const start = doc.nodes.find((n) => n.id === 'start')!;
    const ask = doc.nodes.find((n) => n.id === 'ask')!;
    const stop = doc.nodes.find((n) => n.id === 'stop')!;
    assert.equal(start.kind, 'service');
    assert.equal(start.shape, 'pill');
    assert.equal(start.accent, 'emerald');
    assert.equal(start.subtitle, '');
    assert.equal(ask.subtitle, '');
    assert.deepEqual({ width: start.width, height: start.height }, flowchartNodeSize('pill'));
    assert.equal(ask.shape, 'diamond');
    assert.deepEqual({ width: ask.width, height: ask.height }, { width: 196, height: 104 });
    assert.equal(stop.accent, 'rose');
    assert.equal(doc.direction, 'TD');
  });

  it('keeps declared kinds when the file already says flowchart, and does not announce detection', () => {
    const { doc, openedAsFlowchart } = importMermaidOrBlueprint(`---
diagramKind: flowchart
---
flowchart LR
  a([Actor]) --> b[Step]`);
    assert.equal(openedAsFlowchart, false);
    assert.equal(doc.diagramKind, 'flowchart');
    assert.equal(doc.nodes.find((n) => n.id === 'a')?.kind, 'actor');
    assert.equal(doc.direction, 'LR');
    const veto = importMermaidOrBlueprint(`---
diagramKind: architecture
---
flowchart TD
  start([Start]) -->|Yes| ask{Ready?}`);
    assert.equal(veto.openedAsFlowchart, false);
    assert.equal(veto.doc.diagramKind, undefined);
    assert.equal(veto.doc.nodes.find((n) => n.id === 'start')?.kind, 'actor');
  });

  it('keeps a flowchart page off its neighbours and off a child level', () => {
    const doc = createBlankDocument();
    doc.nodes = [node('web')];
    const added = addPage(doc, 'Flow', 'flowchart')!;
    assert.equal(added.doc.diagramKind, undefined);
    assert.equal(added.doc.pages?.[0].diagramKind, 'flowchart');
    const view = viewOfPage(added.doc, 1);
    assert.equal(view.diagramKind, 'flowchart');
    view.nodes = [node('step', 'rounded')];
    writePageBack(added.doc, 1, view);
    assert.equal(added.doc.diagramKind, undefined);
    assert.equal(added.doc.pages?.[0].diagramKind, 'flowchart');

    const moved = movePage(added.doc, 1, 0)!.doc;
    assert.equal(moved.diagramKind, 'flowchart');
    assert.equal(moved.pages?.[0].diagramKind, undefined);
    assert.equal(viewOfPage(moved, 1).diagramKind, undefined);

    const childDoc = structuredClone(added.doc);
    childDoc.diagramKind = 'flowchart';
    childDoc.nodes[0].child = { nodes: [node('inner')], edges: [], zones: [], notesCards: [] };
    const level = viewOfLevel(childDoc, ['web']);
    assert.equal(level.diagramKind, undefined);
    level.title = 'Inner';
    writeLevelBack(childDoc, ['web'], level);
    assert.equal(childDoc.diagramKind, 'flowchart');
    assert.equal(childDoc.nodes[0].child?.diagramKind, undefined);
  });

  it('round-trips the kind through JSON and Blueprint markdown, and restores architecture sizes', () => {
    const doc = createBlankDocument();
    doc.diagramKind = 'flowchart';
    const step = node('step', 'diamond');
    step.width = 196;
    step.height = 104;
    doc.nodes = [step];
    const json = parseBlueprintJson(serializeBlueprintJson(doc));
    assert.ok(json.ok && json.doc.diagramKind === 'flowchart');
    const md = importMermaidOrBlueprint(serializeToBlueprintMarkdown(doc));
    assert.equal(md.openedAsFlowchart, false);
    assert.equal(md.doc.diagramKind, 'flowchart');
    assert.equal(md.doc.nodes[0].shape, 'diamond');
    restoreArchitecturePlates(md.doc);
    assert.equal(md.doc.diagramKind, undefined);
    assert.ok(md.doc.nodes[0].width > 196);
    assert.equal(typeof MIGRATIONS[15], 'function');
  });

  it('skips architecture review rules on a flowchart page and on a flowchart child', () => {
    const flow = createBlankDocument();
    flow.diagramKind = 'flowchart';
    flow.nodes = [node('alone')];
    assert.deepEqual(runInsights(flow), []);

    const parent = createBlankDocument();
    const host = node('host');
    host.child = { diagramKind: 'flowchart', nodes: [node('inner')], edges: [], zones: [], notesCards: [] };
    parent.nodes = [host];
    assert.deepEqual(runInsightsAllLevels(parent).filter((issue) => issue.path.length > 0), []);
    assert.ok(runInsights(parent).some((issue) => issue.code === 'orphan'));
  });

  it('writes an input/output plate as a Mermaid trapezoid', () => {
    const doc = createBlankDocument();
    const io = node('read', 'trapezoid');
    io.title = 'Read file';
    doc.nodes = [io];
    assert.match(serializeMermaidBlock(doc), /read\[\/"Read file[^\]]*\\\]/);

    const para = node('io', 'parallelogram');
    para.title = 'Input';
    const offpage = node('jump', 'offpage');
    offpage.title = 'Page 2';
    const docNode = node('rep', 'document');
    docNode.title = 'Report';
    const delayNode = node('wait', 'delay');
    delayNode.title = 'Delay';
    const manualNode = node('entry', 'manual-input');
    manualNode.title = 'Entry';
    doc.nodes = [para, offpage, docNode, delayNode, manualNode];
    const mmd = serializeMermaidBlock(doc);
    assert.match(mmd, /io\[\/"Input[^\]]*\/\]/);
    assert.match(mmd, /jump@\{ shape: offpage, label: "Page 2[^"]*" \}/);
    assert.match(mmd, /rep@\{ shape: doc, label: "Report[^"]*" \}/);
    assert.match(mmd, /wait@\{ shape: delay, label: "Delay[^"]*" \}/);
    assert.match(mmd, /entry@\{ shape: sl-rect, label: "Entry[^"]*" \}/);
  });

  it('maps a detected plate without inventing a new kind', () => {
    const plate = detectedFlowchartPlate({ kind: 'core', shape: 'card', title: 'Charge', accent: 'blue' });
    assert.equal(plate.kind, 'service');
    assert.equal(plate.shape, 'card');
    const step = detectedFlowchartPlate({ kind: 'service', shape: 'card', title: 'Write database', accent: 'violet' });
    assert.equal(step.shape, 'rounded');
    assert.equal(step.accent, 'violet');
  });

  it('keeps compact default sizes for short titles and widens long flowchart labels while preserving explicit dimensions', () => {
    assert.deepEqual(flowchartNodeSize('pill', 'Start'), { width: 156, height: 52 });
    assert.deepEqual(flowchartNodeSize('circle', 'A'), { width: 68, height: 68 });
    const bigConnector = flowchartNodeSize('circle', 'Continue to next page');
    assert.equal(bigConnector.width, bigConnector.height);
    assert.ok(bigConnector.width > 68);
    assert.deepEqual(flowchartNodeSize('offpage', 'A'), { width: 84, height: 68 });
    assert.deepEqual(flowchartNodeSize('rounded', 'Passport Printed'), { width: 196, height: 72 });
    assert.deepEqual(flowchartNodeSize('diamond', 'Passport about to be printed?'), { width: 196, height: 104 });
    assert.deepEqual(flowchartNodeSize('diamond', 'All final checks done?'), { width: 196, height: 104 });

    const longPill = flowchartNodeSize('pill', 'Passport Printed, new passport number allocated');
    assert.ok(longPill.width > 156, `expected long pill width > 156, got ${longPill.width}`);
    assert.equal(longPill.height, 52);

    const explicit = node('custom', 'pill');
    explicit.title = 'Passport Printed, new passport number allocated';
    explicit.width = 300;
    explicit.height = 80;
    assert.deepEqual(placedNodeSize(explicit, 'flowchart'), { width: 300, height: 80 });

    const doc = createBlankDocument();
    doc.diagramKind = 'flowchart';
    doc.nodes = [explicit];
    const json = parseBlueprintJson(serializeBlueprintJson(doc));
    assert.ok(json.ok);
    assert.equal(json.ok && json.doc.nodes[0].width, 300);
    assert.equal(json.ok && json.doc.nodes[0].height, 80);

    const withSub = importMermaidOrBlueprint(`flowchart TD
      a([Start]) --> b["Step<br/>Owner: Ops"]
      b --> c{Ready?}`);
    assert.equal(withSub.doc.nodes.find((n) => n.id === 'a')?.subtitle, '');
    assert.equal(withSub.doc.nodes.find((n) => n.id === 'b')?.subtitle, 'Owner: Ops');
    assert.equal(withSub.doc.nodes.find((n) => n.id === 'c')?.subtitle, '');
  });
});
