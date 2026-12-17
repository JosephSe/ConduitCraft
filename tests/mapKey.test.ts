import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { collectMapKeyRows, selectToneTargets, updateLegendLabel } from '../src/core/mapKey';
import type { DiagramDocument, DiagramEdge, DiagramNode } from '../src/types';

function makeDoc(extra: Partial<Pick<DiagramDocument, 'nodes' | 'edges' | 'legend' | 'direction'>> = {}) {
  return {
    nodes: [],
    edges: [],
    direction: 'LR' as const,
    ...extra,
  };
}

function makeNode(id: string, x: number, y: number, extra: Partial<DiagramNode> = {}): DiagramNode {
  return {
    id,
    title: id,
    kind: 'service',
    x,
    y,
    w: 180,
    h: 100,
    accent: 'blue',
    ...extra,
  };
}

function makeEdge(id: string, from: string, to: string, tone: DiagramEdge['tone'], extra: Partial<DiagramEdge> = {}): DiagramEdge {
  return {
    id,
    from,
    to,
    tone,
    ...extra,
  };
}

describe('collectMapKeyRows (DK4)', () => {
  it('returns an empty list in tone mode when there are no custom legend entries', () => {
    const doc = makeDoc({
      nodes: [makeNode('a', 100, 100), makeNode('b', 300, 100, { accent: 'emerald' })],
      edges: [makeEdge('e1', 'a', 'b', 'blue')],
    });
    assert.deepEqual(collectMapKeyRows(doc, 'tone'), []);
  });

  it('returns only custom-added legends, ordered by layout appearance across nodes and wires', () => {
    const doc = makeDoc({
      direction: 'LR',
      legend: [
        { tone: 'rose', label: 'Errors' },
        { tone: 'amber', label: 'Async' },
        { tone: 'blue', label: 'Request' },
        { tone: 'violet', label: 'External' },
      ],
      nodes: [
        makeNode('late', 500, 100, { accent: 'rose' }),
        makeNode('top-left', 100, 80, { accent: 'blue' }),
        makeNode('bottom-left', 100, 260, { accent: 'amber' }),
        makeNode('mid', 300, 140, { accent: 'emerald' }),
      ],
      edges: [
        makeEdge('e1', 'late', 'mid', 'rose'),
        makeEdge('e2', 'bottom-left', 'mid', 'amber', { sync: 'async' }),
        makeEdge('e3', 'top-left', 'mid', 'blue'),
        makeEdge('e4', 'mid', 'late', 'emerald'),
      ],
    });

    const rows = collectMapKeyRows(doc, 'tone');
    assert.deepEqual(
      rows.map((r) => ({ tone: r.tone, label: r.label, dashed: r.dashed })),
      [
        { tone: 'blue', label: 'Request', dashed: false },
        { tone: 'amber', label: 'Async', dashed: true },
        { tone: 'rose', label: 'Errors', dashed: false },
        { tone: 'violet', label: 'External', dashed: false },
      ],
    );
  });

  it('orders tones top-down when direction is TD', () => {
    const doc = makeDoc({
      direction: 'TD',
      legend: [
        { tone: 'emerald', label: 'Data' },
        { tone: 'violet', label: 'External' },
      ],
      nodes: [
        makeNode('bottom', 50, 400, { accent: 'emerald' }),
        makeNode('top', 500, 40, { accent: 'violet' }),
      ],
      edges: [
        makeEdge('e1', 'bottom', 'top', 'emerald'),
        makeEdge('e2', 'top', 'bottom', 'violet'),
      ],
    });
    const rows = collectMapKeyRows(doc, 'tone');
    assert.deepEqual(rows.map((r) => r.tone), ['violet', 'emerald']);
  });

  it('marks a tone dashed only when wires of that tone exist and are all async', () => {
    const doc = makeDoc({
      legend: [
        { tone: 'amber', label: 'Async' },
        { tone: 'blue', label: 'Request' },
        { tone: 'violet', label: 'Unused' },
      ],
      nodes: [makeNode('a', 10, 10), makeNode('b', 100, 10), makeNode('c', 200, 10)],
      edges: [
        makeEdge('e1', 'a', 'b', 'amber', { sync: 'async' }),
        makeEdge('e2', 'b', 'c', 'amber', { sync: 'async' }),
        makeEdge('e3', 'a', 'b', 'blue', { sync: 'async' }),
        makeEdge('e4', 'b', 'c', 'blue'),
      ],
    });
    const rows = collectMapKeyRows(doc, 'tone');
    assert.equal(rows.find((r) => r.tone === 'amber')?.dashed, true);
    assert.equal(rows.find((r) => r.tone === 'blue')?.dashed, false);
    assert.equal(rows.find((r) => r.tone === 'violet')?.dashed, false);
  });

  it('preserves descriptions on custom legend entries', () => {
    const doc = makeDoc({
      legend: [{ tone: 'blue', label: 'Fan traffic', description: 'Edge requests' }],
      nodes: [makeNode('a', 10, 10), makeNode('b', 200, 10)],
      edges: [makeEdge('e1', 'a', 'b', 'blue')],
    });
    const rows = collectMapKeyRows(doc, 'tone');
    assert.deepEqual(rows, [
      {
        tone: 'blue',
        label: 'Fan traffic',
        description: 'Edge requests',
        dashed: false,
        editable: true,
        filterable: true,
      },
    ]);
  });

  it('returns read-only colour rows under status or tag colourBy modes', () => {
    const doc = makeDoc({
      nodes: [makeNode('a', 10, 10, { status: 'live', tags: ['pii'] })],
    });
    const statusRows = collectMapKeyRows(doc, 'status');
    assert.equal(statusRows.length, 4);
    assert.equal(statusRows.every((r) => !r.editable && !r.filterable && !r.dashed), true);

    const tagRows = collectMapKeyRows(doc, 'tag');
    assert.deepEqual(tagRows.map((r) => r.label), ['pii']);
    assert.equal(tagRows[0].editable, false);
  });
});

describe('selectToneTargets (DK4)', () => {
  it('selects matching nodes, wires, and anchored callouts and excludes non-matching touching wires', () => {
    const doc = {
      ...makeDoc({
        nodes: [
          makeNode('n1', 0, 0, { accent: 'blue' }),
          makeNode('n2', 200, 0, { accent: 'blue' }),
          makeNode('n3', 400, 0, { accent: 'emerald' }),
        ],
        edges: [
          makeEdge('e-match', 'n1', 'n2', 'blue'),
          makeEdge('e-cross', 'n2', 'n3', 'emerald'),
          makeEdge('e-blue-wire-only', 'n3', 'n1', 'blue'),
        ],
      }),
      notesCards: [
        { id: 'c1', title: 'Match callout', variant: 'callout' as const, anchorId: 'n1', x: 0, y: 0, code: '', items: [] },
        { id: 'c2', title: 'Other callout', variant: 'callout' as const, anchorId: 'n3', x: 400, y: 0, code: '', items: [] },
        { id: 'note1', title: 'Plain note', x: 100, y: 100, code: '', items: [] },
      ],
    };

    assert.deepEqual(selectToneTargets(doc, 'blue', 'tone'), {
      nodeIds: ['n1', 'n2'],
      edgeIds: ['e-match', 'e-blue-wire-only'],
      excludedEdgeIds: ['e-cross'],
      notesIds: ['c1'],
    });
  });
});

describe('updateLegendLabel (DK4)', () => {
  it('adds, updates, preserves description, sorts canonically, and clears entries', () => {
    const added = updateLegendLabel(undefined, 'amber', '  Async events  ');
    assert.deepEqual(added, [{ tone: 'amber', label: 'Async events' }]);

    const withDesc = [{ tone: 'amber' as const, label: 'Old', description: 'Queue events' }];
    const updated = updateLegendLabel(withDesc, 'blue', 'Requests');
    assert.deepEqual(updated, [
      { tone: 'blue', label: 'Requests' },
      { tone: 'amber', label: 'Old', description: 'Queue events' },
    ]);

    const renamedAmber = updateLegendLabel(updated, 'amber', 'Live stream');
    assert.deepEqual(renamedAmber, [
      { tone: 'blue', label: 'Requests' },
      { tone: 'amber', label: 'Live stream', description: 'Queue events' },
    ]);

    const clearedAmber = updateLegendLabel(renamedAmber, 'amber', '   ');
    assert.deepEqual(clearedAmber, [{ tone: 'blue', label: 'Requests' }]);

    const empty = updateLegendLabel(clearedAmber, 'blue', '');
    assert.equal(empty, undefined);
  });
});
