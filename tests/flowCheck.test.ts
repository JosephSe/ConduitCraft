import assert from 'node:assert/strict';
import fs from 'node:fs';
import { describe, it } from 'node:test';
import { materializeClip } from '../src/core/clipboardPaste.ts';
import { checkFlowchart } from '../src/core/flowCheck.ts';
import { branchChoices, isDecision, walkStartId } from '../src/core/flowWalk.ts';
import { normalizeLinkTarget } from '../src/core/meta.ts';
import { importMermaidOrBlueprint, serializeToBlueprintMarkdown } from '../src/core/parser.ts';
import { parseBlueprintJson, serializeBlueprintJson } from '../src/exporter/blueprintJson.ts';
import { generateStandaloneHtml, generateStandaloneHtmlWithLevels } from '../src/exporter/standaloneHtml.ts';
import { createBlankDocument, createNodeFromStencil, createWireEdge } from '../src/templates/presets.ts';
import type { DiagramDocument, DiagramNode } from '../src/types.ts';

function node(stencil: string, id: string, title: string, index: number): DiagramNode {
  const made = createNodeFromStencil(stencil, 80 + index * 240, 80, index);
  made.id = id;
  made.title = title;
  return made;
}

function flow(
  specs: Array<{ stencil: string; id: string; title: string }>,
  wires: Array<{ id: string; from: string; to: string; label?: string }>,
): DiagramDocument {
  const doc = createBlankDocument();
  doc.diagramKind = 'flowchart';
  doc.nodes = specs.map((spec, index) => node(spec.stencil, spec.id, spec.title, index));
  doc.edges = wires.map((wire) => createWireEdge(wire.from, wire.to, { id: wire.id, label: wire.label ?? '' }));
  return doc;
}

const codes = (doc: DiagramDocument) => checkFlowchart(doc).map((issue) => issue.code);

describe('flowchart logic check', () => {
  it('accepts a path that starts and ends', () => {
    const doc = flow(
      [
        { stencil: 'flow-terminal', id: 'start', title: 'Start' },
        { stencil: 'flow-step', id: 'cart', title: 'Validate cart' },
        { stencil: 'flow-terminal', id: 'done', title: 'Done' },
      ],
      [
        { id: 'e1', from: 'start', to: 'cart' },
        { id: 'e2', from: 'cart', to: 'done' },
      ],
    );
    assert.deepEqual(checkFlowchart(doc), []);
  });

  it('flags a step with nowhere to go, and leaves an end pill alone', () => {
    const doc = flow(
      [
        { stencil: 'flow-step', id: 'cart', title: 'Validate cart' },
        { stencil: 'flow-terminal', id: 'done', title: 'Done' },
        { stencil: 'flow-terminal', id: 'start', title: 'Start' },
      ],
      [],
    );
    const issues = checkFlowchart(doc);
    assert.deepEqual(
      issues.map((issue) => issue.target.id),
      ['cart', 'start'],
    );
    assert.ok(issues.every((issue) => issue.code === 'dead-end' && issue.level === 'warning'));
    assert.match(issues[0].message, /Validate cart/);
  });

  it('flags a decision with one way out, and a blank label when it has two', () => {
    const one = flow(
      [
        { stencil: 'flow-decision', id: 'ask', title: 'Paid?' },
        { stencil: 'flow-terminal', id: 'done', title: 'Done' },
      ],
      [{ id: 'e1', from: 'ask', to: 'done', label: 'Yes' }],
    );
    assert.deepEqual(codes(one), ['single-exit-decision']);

    const two = flow(
      [
        { stencil: 'flow-step', id: 'ask', title: 'Retry < 3?' },
        { stencil: 'flow-terminal', id: 'yes', title: 'Done' },
        { stencil: 'flow-terminal', id: 'no', title: 'Failed' },
      ],
      [
        { id: 'e-yes', from: 'ask', to: 'yes', label: 'Yes' },
        { id: 'e-no', from: 'ask', to: 'no', label: '   ' },
      ],
    );
    const issues = checkFlowchart(two);
    assert.deepEqual(codes(two), ['unlabeled-branch']);
    assert.equal(issues[0].target.type, 'edge');
    assert.equal(issues[0].target.id, 'e-no');
  });

  it('reports both a dead end and a single exit when a decision has no lines out', () => {
    const doc = flow([{ stencil: 'flow-decision', id: 'ask', title: 'Paid?' }], []);
    assert.deepEqual(codes(doc), ['dead-end', 'single-exit-decision']);
  });

  it('flags a loop with no end, and keeps a loop that can still reach one', () => {
    const trapped = flow(
      [
        { stencil: 'flow-step', id: 'a', title: 'Charge' },
        { stencil: 'flow-step', id: 'b', title: 'Retry' },
      ],
      [
        { id: 'ab', from: 'a', to: 'b' },
        { id: 'ba', from: 'b', to: 'a' },
      ],
    );
    const trappedIssues = checkFlowchart(trapped);
    assert.equal(trappedIssues.filter((issue) => issue.code === 'no-exit-loop').length, 1);

    const escaping = flow(
      [
        { stencil: 'flow-step', id: 'a', title: 'Charge' },
        { stencil: 'flow-step', id: 'b', title: 'Retry' },
        { stencil: 'flow-terminal', id: 'end', title: 'Payment failed' },
      ],
      [
        { id: 'ab', from: 'a', to: 'b' },
        { id: 'ba', from: 'b', to: 'a' },
        { id: 'out', from: 'b', to: 'end', label: 'Give up' },
      ],
    );
    assert.equal(checkFlowchart(escaping).some((issue) => issue.code === 'no-exit-loop'), false);
  });

  it('offers /check in the composer only on a flowchart page', () => {
    const src = fs.readFileSync('src/studio/composer.ts', 'utf8');
    assert.match(src, /return openKind\(\) === 'flowchart' && \/\^\\\/check\$\/i\.test\(raw\.trim\(\)\);/);
  });

  it('does not check an architecture page', () => {
    const doc = createBlankDocument();
    doc.nodes = [node('service', 'api', 'API', 0)];
    assert.deepEqual(checkFlowchart(doc), []);
  });
});

describe('flowchart walk', () => {
  it('starts at the selected step, otherwise at Start', () => {
    const doc = flow(
      [
        { stencil: 'flow-terminal', id: 'start', title: 'Begin' },
        { stencil: 'flow-step', id: 'cart', title: 'Validate cart' },
      ],
      [{ id: 'e1', from: 'start', to: 'cart' }],
    );
    assert.equal(walkStartId(doc, 'cart'), 'cart');
    assert.equal(walkStartId(doc, 'missing'), 'start');
    assert.equal(walkStartId(doc), 'start');
  });

  it('asks at a decision, and at a step only when two lines leave it', () => {
    const doc = flow(
      [
        { stencil: 'flow-decision', id: 'ask', title: 'Paid?' },
        { stencil: 'flow-step', id: 'one', title: 'Charge' },
        { stencil: 'flow-step', id: 'two', title: 'Notify' },
        { stencil: 'flow-terminal', id: 'yes', title: 'Done' },
        { stencil: 'flow-terminal', id: 'no', title: 'Failed' },
      ],
      [
        { id: 'e-yes', from: 'ask', to: 'yes', label: 'Yes' },
        { id: 'e-no', from: 'ask', to: 'no' },
        { id: 'e-one', from: 'one', to: 'yes' },
        { id: 'e-a', from: 'two', to: 'yes', label: '' },
        { id: 'e-b', from: 'two', to: 'no', label: 'Later' },
      ],
    );
    assert.equal(isDecision(doc.nodes[0]), true);
    assert.deepEqual(
      branchChoices(doc, 'ask').map((choice) => choice.label),
      ['Yes', 'Branch 2'],
    );
    assert.deepEqual(branchChoices(doc, 'one'), []);
    assert.deepEqual(
      branchChoices(doc, 'two').map((choice) => [choice.edgeId, choice.label]),
      [
        ['e-a', 'Branch 1'],
        ['e-b', 'Later'],
      ],
    );
  });
});

describe('subflow link target', () => {
  it('keeps a page and a step, and drops an empty or broken id', () => {
    assert.deepEqual(normalizeLinkTarget({ pageId: ' page-2 ', nodeId: ' billing ' }), {
      pageId: 'page-2',
      nodeId: 'billing',
    });
    assert.equal(normalizeLinkTarget({ pageId: '', nodeId: '  ' }), undefined);
    assert.equal(normalizeLinkTarget({ pageId: 'page\n2' }), undefined);
    assert.equal(normalizeLinkTarget({ nodeId: 'x'.repeat(121) }), undefined);
    assert.equal(normalizeLinkTarget('billing'), undefined);
  });

  it('round-trips through the Blueprint file and JSON', () => {
    const doc = flow(
      [
        { stencil: 'flow-subflow', id: 'billing', title: 'Bill the card' },
        { stencil: 'flow-step', id: 'refund', title: 'Refund' },
      ],
      [],
    );
    doc.nodes[0].linkTarget = { pageId: 'page-2', nodeId: 'refund' };
    const md = importMermaidOrBlueprint(serializeToBlueprintMarkdown(doc));
    assert.deepEqual(md.doc?.nodes.find((item) => item.id === 'billing')?.linkTarget, {
      pageId: 'page-2',
      nodeId: 'refund',
    });
    const json = parseBlueprintJson(serializeBlueprintJson(doc));
    assert.ok(json.ok);
    assert.deepEqual(json.ok && json.doc.nodes.find((item) => item.id === 'billing')?.linkTarget, {
      pageId: 'page-2',
      nodeId: 'refund',
    });
  });

  it('points a pasted subflow at the pasted step, and keeps a step that was not copied', () => {
    const card = node('flow-subflow', 'billing', 'Bill the card', 0);
    const step = node('flow-step', 'refund', 'Refund', 1);
    card.linkTarget = { pageId: 'page-2', nodeId: 'refund' };
    let n = 0;
    const pasted = materializeClip({ nodes: [card, step], edges: [], droppedImages: false }, [], (prefix) => `${prefix}-${++n}`);
    assert.equal(pasted.nodes[0].linkTarget?.pageId, 'page-2');
    assert.equal(pasted.nodes[0].linkTarget?.nodeId, pasted.nodes[1].id);
    assert.notEqual(pasted.nodes[0].linkTarget?.nodeId, 'refund');

    const alone = materializeClip({ nodes: [card], edges: [], droppedImages: false }, [], (prefix) => `${prefix}-solo`);
    assert.equal(alone.nodes[0].linkTarget?.nodeId, 'refund');
  });

  it('exports a jump badge and a walk that starts on a flowchart page', () => {
    const doc = flow(
      [
        { stencil: 'flow-terminal', id: 'start', title: 'Start' },
        { stencil: 'flow-subflow', id: 'billing', title: 'Bill the card' },
        { stencil: 'flow-step', id: 'refund', title: 'Refund' },
      ],
      [{ id: 'e1', from: 'start', to: 'billing' }],
    );
    doc.nodes[1].linkTarget = { nodeId: 'refund' };
    const html = generateStandaloneHtml(doc);
    assert.match(html, /data-diagram-kind="flowchart"/);
    assert.match(html, /function enterWalk\(\)/);
    assert.match(html, /if \(isFlowPage\(\)\) \{ enterWalk\(\); return; \}/);
    assert.match(html, /open\.length > 0 && \(isAsk\(cur\) \|\| open\.length > 1\)/);
    assert.match(html, /e\.preventDefault\(\);\s*e\.stopPropagation\(\);/);
    assert.match(html, /data-ccnode="refund"/);
    assert.match(html, /Open the subflow linked from Bill the card/);
    assert.doesNotMatch(html, /data-ccgo="[^"]*" data-ccnode="refund"/);

    const second = createBlankDocument();
    second.diagramKind = 'flowchart';
    second.nodes = [node('flow-step', 'pay', 'Take payment', 0)];
    doc.pages = [{ id: 'page-2', title: 'Payment', nodes: second.nodes, edges: [], zones: [], notesCards: [], diagramKind: 'flowchart' }];
    doc.nodes[1].linkTarget = { pageId: 'page-2', nodeId: 'pay' };
    const levels = generateStandaloneHtmlWithLevels(doc);
    assert.match(levels, /data-ccgo="1" data-ccnode="pay"/);
    assert.match(levels, /window\.__ccFocus/);
  });
});
