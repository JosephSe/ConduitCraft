import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { defaultShapeFor, fitFlowchartNode, setAccent, setKind, setShape, shapeOptionsFor } from '../src/core/appearance.ts';
import { FLOWCHART_SHAPES, FLOWCHART_SHAPE_LABELS, flowchartNodeSize } from '../src/core/diagramKind.ts';
import { NODE_SHAPES, NODE_SHAPE_LABELS } from '../src/core/nodeStyle.ts';
import { createNodeFromStencil } from '../src/templates/presets.ts';

const make = (n: number) => [0, 1, 2].map((i) => createNodeFromStencil('service', 100 + i * 300, 100, n + i));

describe('appearance changes on several components', () => {
  it('recolours all and reports a change only when one happened', () => {
    const nodes = make(0);
    assert.equal(setAccent(nodes, 'rose'), true);
    assert.deepEqual(nodes.map((n) => n.accent), ['rose', 'rose', 'rose']);
    assert.equal(setAccent(nodes, 'rose'), false, 'already that colour');
  });

  it('changes the kind, resizes, and keeps the centre', () => {
    const [a] = make(3);
    const cx = a.x + a.width / 2;
    const cy = a.y + a.height / 2;
    assert.equal(setKind([a], 'store'), true);
    assert.equal(a.kind, 'store');
    assert.ok(Math.abs(a.x + a.width / 2 - cx) <= 1);
    assert.ok(Math.abs(a.y + a.height / 2 - cy) <= 1);
    assert.equal(setKind([a], 'store'), false);
  });

  it('sets a shape, and "card" clears it', () => {
    const nodes = make(6);
    assert.equal(setShape(nodes, 'hexagon'), true);
    assert.ok(nodes.every((n) => n.shape === 'hexagon'));
    assert.equal(setShape(nodes, 'hexagon'), false);
    assert.equal(setShape(nodes, 'card'), true);
    assert.ok(nodes.every((n) => n.shape === undefined));
  });

  it('handles an empty selection', () => {
    assert.equal(setAccent([], 'blue'), false);
  });

  it('offers flowchart primitives on flowchart pages and architecture shapes otherwise', () => {
    assert.equal(defaultShapeFor('flowchart'), 'rounded');
    assert.equal(defaultShapeFor('architecture'), 'card');
    assert.equal(defaultShapeFor(undefined), 'card');

    const flow = shapeOptionsFor('flowchart');
    assert.deepEqual(
      flow,
      FLOWCHART_SHAPES.map((shape) => ({ shape, label: FLOWCHART_SHAPE_LABELS[shape] })),
    );
    assert.deepEqual(
      flow.map((o) => o.label),
      [
        'Start / End',
        'Step',
        'Decision',
        'Input / Output',
        'Connector',
        'Off-page connector',
        'Subflow',
        'Document',
        'Database',
        'Wait / Event',
        'Delay',
        'Manual input',
        'Manual operation',
        'Display / Flag',
      ],
    );
    assert.equal(flow.some((o) => o.shape === 'bucket'), false);

    const arch = NODE_SHAPES.map((shape) => ({ shape, label: NODE_SHAPE_LABELS[shape] }));
    assert.deepEqual(shapeOptionsFor('architecture'), arch);
    assert.deepEqual(shapeOptionsFor(undefined), arch);
  });

  it('uses rounded as the flowchart default when setting shapes', () => {
    const [n] = make(9);
    delete n.shape;
    assert.equal(setShape([n], 'rounded', 'flowchart'), false);
    assert.equal(setShape([n], 'card', 'flowchart'), true);
    assert.equal(n.shape, 'card');
    assert.deepEqual({ width: n.width, height: n.height }, flowchartNodeSize('card'));

    assert.equal(setShape([n], 'diamond', 'flowchart'), true);
    assert.equal(n.shape, 'diamond');
    assert.deepEqual({ width: n.width, height: n.height }, flowchartNodeSize('diamond'));
  });

  it('sizes directly added and converted flowchart connectors identically and re-fits on rename', () => {
    const direct = createNodeFromStencil('flow-connector', 100, 100, 0);
    assert.deepEqual({ width: direct.width, height: direct.height }, { width: 84, height: 84 });

    for (const title of ['FIA', 'Triage', 'CLUE']) {
      const converted = createNodeFromStencil('flow-step', 200, 200, 1);
      converted.title = title;
      assert.equal(setShape([converted], 'circle', 'flowchart'), true);
      assert.deepEqual({ width: converted.width, height: converted.height }, { width: 84, height: 84 });

      direct.title = title;
      fitFlowchartNode(direct);
      assert.deepEqual({ width: direct.width, height: direct.height }, { width: 84, height: 84 });
    }

    const cx = direct.x + direct.width / 2;
    const cy = direct.y + direct.height / 2;
    direct.title = 'Continue to next page';
    assert.equal(fitFlowchartNode(direct), true);
    assert.equal(direct.width, direct.height);
    assert.ok(direct.width > 84);
    assert.ok(Math.abs(direct.x + direct.width / 2 - cx) <= 1);
    assert.ok(Math.abs(direct.y + direct.height / 2 - cy) <= 1);

    direct.title = 'FIA';
    assert.equal(fitFlowchartNode(direct), true);
    assert.deepEqual({ width: direct.width, height: direct.height }, { width: 84, height: 84 });
    assert.ok(Math.abs(direct.x + direct.width / 2 - cx) <= 1);
    assert.ok(Math.abs(direct.y + direct.height / 2 - cy) <= 1);
  });
});
