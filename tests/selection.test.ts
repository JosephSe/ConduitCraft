import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  excludeAllEdgesInSelection,
  getActiveEdgeIdsInSelection,
  includeAllEdgesInSelection,
  isEdgeActiveInSelection,
  marqueeHitsInDoc,
  normalizeSelection,
  resolveSelectionUpdate,
  selectionFromMarquee,
  selectionKey,
  selectionOfStage,
  toggleEdgeInSelection,
  toggleFrameInSelection,
  toggleNodeInSelection,
  toggleNotesInSelection,
  toggleZoneInSelection,
} from '../src/studio/selection.ts';
import type { DiagramDocument, DiagramEdge, DiagramFrame, DiagramNode, DiagramNotesCard, DiagramZone, SelectionTarget } from '../src/types.ts';

const SAMPLE_EDGES: readonly DiagramEdge[] = [
  {
    id: 'e1',
    from: 'a',
    to: 'b',
    sourcePort: 'right',
    targetPort: 'left',
    tone: 'blue',
    route: 'auto',
    label: 'Request',
    animated: true,
  },
  {
    id: 'e2',
    from: 'b',
    to: 'c',
    sourcePort: 'right',
    targetPort: 'left',
    tone: 'emerald',
    route: 'auto',
    label: 'Payload',
    animated: false,
  },
  {
    id: 'e3',
    from: 'x',
    to: 'y',
    sourcePort: 'right',
    targetPort: 'left',
    tone: 'amber',
    route: 'auto',
    label: 'Other',
    animated: false,
  },
];

describe('selection controller', () => {
  it('keeps the current selection when the key does not change', () => {
    const current: SelectionTarget = { type: 'node', id: 'core' };
    const update = resolveSelectionUpdate(current, { type: 'node', id: 'core' });
    assert.equal(update.changed, false);
    assert.equal(update.selection, current);
  });

  it('copies multi-select ids and treats order as part of the key', () => {
    const ids = ['b', 'a'];
    const next = normalizeSelection({ type: 'multi', ids });
    ids.push('c');
    assert.deepEqual(next.ids, ['b', 'a']);
    assert.notEqual(selectionKey({ type: 'multi', ids: ['b', 'a'] }), selectionKey({ type: 'multi', ids: ['a', 'b'] }));
    const update = resolveSelectionUpdate({ type: 'node', id: 'a' }, { type: 'multi', ids: ['a', 'b'] });
    assert.equal(update.changed, true);
    assert.equal(selectionKey(update.selection), 'multi:a\u0000b');
  });

  it('selects swimlanes and notes together with components', () => {
    assert.deepEqual(selectionOfStage({ nodes: [], zones: ['lane'], notes: [] }), { type: 'zone', id: 'lane' });
    assert.deepEqual(selectionOfStage({ nodes: [], zones: [], notes: ['card'] }), { type: 'notes', id: 'card' });
    const mixed = selectionOfStage({ nodes: ['core'], zones: ['lane'], notes: ['card'] });
    assert.equal(mixed.type, 'multi');
    if (mixed.type !== 'multi') return;
    assert.deepEqual(mixed.ids, ['core']);
    assert.deepEqual(mixed.zoneIds, ['lane']);
    assert.deepEqual(mixed.notesIds, ['card']);
    const copied = normalizeSelection(mixed);
    mixed.zoneIds?.push('other');
    assert.deepEqual(copied.type === 'multi' ? copied.zoneIds : [], ['lane']);
    assert.equal(selectionKey(mixed), 'multi:core|lane\u0000other|card');
    assert.equal(selectionKey({ type: 'multi', ids: ['core'] }), 'multi:core');
  });

  it('collapses identical single targets and distinguishes kinds', () => {
    assert.equal(selectionKey({ type: 'edge', id: 'e1' }), 'edge:e1');
    assert.notEqual(selectionKey({ type: 'edge', id: 'e1' }), selectionKey({ type: 'node', id: 'e1' }));
    assert.equal(selectionKey({ type: 'none' }), 'none');
    const cleared = resolveSelectionUpdate({ type: 'zone', id: 'z' }, { type: 'none' });
    assert.equal(cleared.changed, true);
    assert.deepEqual(cleared.selection, { type: 'none' });
  });

  it('toggles components individually in multi-select', () => {
    // 1. None to single
    let sel: SelectionTarget = toggleNodeInSelection({ type: 'none' }, 'a');
    assert.deepEqual(sel, { type: 'node', id: 'a' });

    // 2. Add second node -> multi
    sel = toggleNodeInSelection(sel, 'b');
    assert.deepEqual(sel, { type: 'multi', ids: ['a', 'b'] });

    // 3. Add third node
    sel = toggleNodeInSelection(sel, 'c');
    assert.deepEqual(sel, { type: 'multi', ids: ['a', 'b', 'c'] });

    // 4. Click to unselect 'b' individually
    sel = toggleNodeInSelection(sel, 'b');
    assert.deepEqual(sel, { type: 'multi', ids: ['a', 'c'] });

    // 5. Click to unselect 'a' individually -> collapses to single node 'c'
    sel = toggleNodeInSelection(sel, 'a');
    assert.deepEqual(sel, { type: 'node', id: 'c' });

    // 6. Click to unselect last node 'c' -> none
    sel = toggleNodeInSelection(sel, 'c');
    assert.deepEqual(sel, { type: 'none' });
  });

  it('toggles and unselects connectors individually during multi-select', () => {
    // Start with multi-select of nodes a, b, c
    let sel: SelectionTarget = { type: 'multi', ids: ['a', 'b', 'c'] };

    // Initially, e1 (a->b) and e2 (b->c) are active
    assert.equal(isEdgeActiveInSelection(sel, 'e1', SAMPLE_EDGES), true);
    assert.equal(isEdgeActiveInSelection(sel, 'e2', SAMPLE_EDGES), true);
    assert.equal(isEdgeActiveInSelection(sel, 'e3', SAMPLE_EDGES), false);
    assert.deepEqual(getActiveEdgeIdsInSelection(sel, SAMPLE_EDGES), ['e1', 'e2']);

    // Unselect connector e1 individually
    sel = toggleEdgeInSelection(sel, 'e1', SAMPLE_EDGES);
    assert.equal(sel.type, 'multi');
    if (sel.type === 'multi') {
      assert.deepEqual(sel.excludedEdgeIds, ['e1']);
    }
    // Now e1 is unselected (inactive) while e2 remains active
    assert.equal(isEdgeActiveInSelection(sel, 'e1', SAMPLE_EDGES), false);
    assert.equal(isEdgeActiveInSelection(sel, 'e2', SAMPLE_EDGES), true);
    assert.deepEqual(getActiveEdgeIdsInSelection(sel, SAMPLE_EDGES), ['e2']);

    // Re-select connector e1
    sel = toggleEdgeInSelection(sel, 'e1', SAMPLE_EDGES);
    assert.equal(isEdgeActiveInSelection(sel, 'e1', SAMPLE_EDGES), true);
    assert.deepEqual(getActiveEdgeIdsInSelection(sel, SAMPLE_EDGES), ['e1', 'e2']);

    // Add independent connector e3
    sel = toggleEdgeInSelection(sel, 'e3', SAMPLE_EDGES);
    assert.equal(isEdgeActiveInSelection(sel, 'e3', SAMPLE_EDGES), true);
    assert.deepEqual(getActiveEdgeIdsInSelection(sel, SAMPLE_EDGES), ['e1', 'e2', 'e3']);

    // Remove independent connector e3
    sel = toggleEdgeInSelection(sel, 'e3', SAMPLE_EDGES);
    assert.equal(isEdgeActiveInSelection(sel, 'e3', SAMPLE_EDGES), false);
  });

  it('bulk excludes and restores all connectors in selection', () => {
    const sel: SelectionTarget = { type: 'multi', ids: ['a', 'b'] };
    assert.deepEqual(getActiveEdgeIdsInSelection(sel, SAMPLE_EDGES), ['e1', 'e2']);

    const allExcluded = excludeAllEdgesInSelection(sel, SAMPLE_EDGES);
    assert.equal(allExcluded.type, 'multi');
    if (allExcluded.type === 'multi') {
      assert.ok(allExcluded.excludedEdgeIds?.includes('e1'));
      assert.ok(allExcluded.excludedEdgeIds?.includes('e2'));
    }
    assert.deepEqual(getActiveEdgeIdsInSelection(allExcluded, SAMPLE_EDGES), []);

    const restored = includeAllEdgesInSelection(allExcluded);
    assert.deepEqual(getActiveEdgeIdsInSelection(restored, SAMPLE_EDGES), ['e1', 'e2']);
  });

  it('keeps multi-select target when single node has excluded edge', () => {
    // 1 node with an excluded edge does not collapse to pure node target
    const sel = toggleNodeInSelection({ type: 'multi', ids: ['a', 'b'], excludedEdgeIds: ['e1'] }, 'b');
    assert.equal(sel.type, 'multi');
    if (sel.type === 'multi') {
      assert.deepEqual(sel.ids, ['a']);
      assert.deepEqual(sel.excludedEdgeIds, ['e1']);
    }
  });

  it('selects and unselects swimlane stages and notes cards as part of multi-select', () => {
    // Start with a node selected
    let sel: SelectionTarget = { type: 'node', id: 'a' };

    // Toggle swimlane into selection
    sel = toggleZoneInSelection(sel, 'zone-1');
    assert.deepEqual(sel, { type: 'multi', ids: ['a'], zoneIds: ['zone-1'] });

    // Toggle notes card into selection
    sel = toggleNotesInSelection(sel, 'notes-1');
    assert.deepEqual(sel, { type: 'multi', ids: ['a'], zoneIds: ['zone-1'], notesIds: ['notes-1'] });

    // Add another swimlane
    sel = toggleZoneInSelection(sel, 'zone-2');
    assert.deepEqual(sel, { type: 'multi', ids: ['a'], zoneIds: ['zone-1', 'zone-2'], notesIds: ['notes-1'] });

    // Unselect zone-1 individually
    sel = toggleZoneInSelection(sel, 'zone-1');
    assert.deepEqual(sel, { type: 'multi', ids: ['a'], zoneIds: ['zone-2'], notesIds: ['notes-1'] });

    // Unselect node 'a' individually -> still multi (zone-2 and notes-1)
    sel = toggleNodeInSelection(sel, 'a');
    assert.deepEqual(sel, { type: 'multi', ids: [], zoneIds: ['zone-2'], notesIds: ['notes-1'] });

    // Unselect notes-1 individually -> collapses to single zone
    sel = toggleNotesInSelection(sel, 'notes-1');
    assert.deepEqual(sel, { type: 'zone', id: 'zone-2' });

    // Toggle notes-1 from single zone -> multi
    sel = toggleNotesInSelection(sel, 'notes-1');
    assert.deepEqual(sel, { type: 'multi', ids: [], zoneIds: ['zone-2'], notesIds: ['notes-1'] });

    // Unselect zone-2 -> collapses to single notes
    sel = toggleZoneInSelection(sel, 'zone-2');
    assert.deepEqual(sel, { type: 'notes', id: 'notes-1' });

    // Unselect notes-1 -> none
    sel = toggleNotesInSelection(sel, 'notes-1');
    assert.deepEqual(sel, { type: 'none' });
  });

  it('selects and unselects frames as part of multi-select', () => {
    let sel: SelectionTarget = { type: 'node', id: 'a' };
    sel = toggleFrameInSelection(sel, 'f1');
    assert.deepEqual(sel, { type: 'multi', ids: ['a'], frameIds: ['f1'] });
    assert.equal(selectionKey(sel), 'multi:a|||f1||');

    sel = toggleFrameInSelection(sel, 'f2');
    assert.deepEqual(sel, { type: 'multi', ids: ['a'], frameIds: ['f1', 'f2'] });

    sel = toggleNodeInSelection(sel, 'a');
    assert.deepEqual(sel, { type: 'multi', ids: [], frameIds: ['f1', 'f2'] });

    sel = toggleFrameInSelection(sel, 'f1');
    assert.deepEqual(sel, { type: 'frame', id: 'f2' });

    sel = toggleFrameInSelection(sel, 'f2');
    assert.deepEqual(sel, { type: 'none' });

    // Toggling a node onto a single selected frame forms a multi-selection containing both
    assert.deepEqual(toggleNodeInSelection({ type: 'frame', id: 'f1' }, 'a'), {
      type: 'multi',
      ids: ['a'],
      frameIds: ['f1'],
    });
  });
});

describe('marqueeHitsInDoc & selectionFromMarquee', () => {
  const makeNode = (id: string, x: number, y: number, width = 120, height = 80): DiagramNode =>
    ({ id, x, y, width, height }) as DiagramNode;

  const doc: Pick<DiagramDocument, 'nodes' | 'zones' | 'notesCards' | 'frames'> = {
    nodes: [makeNode('n1', 100, 100), makeNode('n2', 300, 100), makeNode('n3', 600, 400)],
    zones: [{ id: 'z1', number: '01', title: 'Edge', subtitle: '', x: 80, width: 380 } as DiagramZone],
    notesCards: [
      { id: 'note1', title: 'Spec', code: '', x: 100, y: 260, items: [{ title: 'A', text: 'B' }] } as DiagramNotesCard,
      { id: 'text1', title: 'Async path', code: '', x: 320, y: 280, items: [], variant: 'text' } as DiagramNotesCard,
      { id: 'call1', title: 'Retry 3x', code: '', x: 500, y: 120, items: [], variant: 'callout', anchorId: 'n2' } as DiagramNotesCard,
    ],
    frames: [
      { id: 'f1', title: 'Outer', x: 60, y: 70, width: 420, height: 260, tone: 'blue' } as DiagramFrame,
      { id: 'f2', title: 'Empty', x: 760, y: 80, width: 180, height: 140, tone: 'emerald' } as DiagramFrame,
    ],
  };

  it('handles forward and reversed marquee rectangles identically', () => {
    const forward = marqueeHitsInDoc(doc, { x1: 90, y1: 90, x2: 350, y2: 190 });
    const reversed = marqueeHitsInDoc(doc, { x1: 350, y1: 190, x2: 90, y2: 90 });
    assert.deepEqual(forward, reversed);
    assert.deepEqual(forward.nodes, ['n1', 'n2']);
    assert.deepEqual(forward.zones, []);
  });

  it('produces none, single node, or multi selection depending on hit count', () => {
    const empty = marqueeHitsInDoc(doc, { x1: 0, y1: 0, x2: 20, y2: 20 });
    assert.deepEqual(selectionFromMarquee(empty, false, { type: 'node', id: 'n1' }), { type: 'none' });

    const single = marqueeHitsInDoc(doc, { x1: 95, y1: 95, x2: 150, y2: 150 });
    assert.deepEqual(selectionFromMarquee(single, false, { type: 'none' }), { type: 'node', id: 'n1' });

    const multi = marqueeHitsInDoc(doc, { x1: 95, y1: 95, x2: 320, y2: 150 });
    assert.deepEqual(selectionFromMarquee(multi, false, { type: 'none' }), { type: 'multi', ids: ['n1', 'n2'] });
  });

  it('includes notes cards, text labels, and callouts when intersected', () => {
    const hits = marqueeHitsInDoc(doc, { x1: 120, y1: 250, x2: 520, y2: 300 });
    assert.deepEqual(hits.notes, ['note1', 'text1']);

    const calloutHits = marqueeHitsInDoc(doc, { x1: 495, y1: 115, x2: 530, y2: 150 });
    assert.deepEqual(calloutHits.notes, ['call1']);
    assert.deepEqual(selectionFromMarquee(calloutHits, false, { type: 'none' }), { type: 'notes', id: 'call1' });
  });

  it('selects a swimlane only when the marquee hits its top banner, not its column body', () => {
    const bodyOnly = marqueeHitsInDoc(doc, { x1: 90, y1: 90, x2: 240, y2: 200 });
    assert.deepEqual(bodyOnly.zones, []);

    const bannerHit = marqueeHitsInDoc(doc, { x1: 90, y1: 10, x2: 200, y2: 40 });
    assert.deepEqual(bannerHit.zones, ['z1']);
    assert.deepEqual(selectionFromMarquee(bannerHit, false, { type: 'none' }), { type: 'zone', id: 'z1' });
  });

  it('includes an enclosed frame or title-bar hit alongside inner items, and skips interior-only drags', () => {
    // Enclosing frame f1 hits both f1 and its inner nodes/notes
    const enclosing = marqueeHitsInDoc(doc, { x1: 50, y1: 60, x2: 500, y2: 350 });
    assert.deepEqual(enclosing.frames, ['f1']);
    assert.deepEqual(selectionFromMarquee(enclosing, false, { type: 'none' }), {
      type: 'multi',
      ids: ['n1', 'n2'],
      notesIds: ['note1', 'text1', 'call1'],
      frameIds: ['f1'],
    });

    // Dragging inside the frame interior around n1 hits only n1, not f1
    const interior = marqueeHitsInDoc(doc, { x1: 95, y1: 95, x2: 230, y2: 190 });
    assert.deepEqual(interior.nodes, ['n1']);
    assert.deepEqual(interior.frames, []);

    // Dragging across the frame title bar hits f1
    const titleHit = marqueeHitsInDoc(doc, { x1: 70, y1: 55, x2: 110, y2: 75 });
    assert.deepEqual(titleHit.frames, ['f1']);

    // Enclosing an empty frame alone collapses to a single frame selection
    const emptyFrame = marqueeHitsInDoc(doc, { x1: 750, y1: 70, x2: 950, y2: 230 });
    assert.deepEqual(emptyFrame.frames, ['f2']);
    assert.deepEqual(selectionFromMarquee(emptyFrame, false, { type: 'none' }), { type: 'frame', id: 'f2' });
  });

  it('merges additive Shift+drag selections without duplicates and preserves prior items on empty drag', () => {
    const initial: SelectionTarget = { type: 'multi', ids: ['n1'], notesIds: ['note1'], edgeIds: ['e1'] };
    const hitN1AndN2 = marqueeHitsInDoc(doc, { x1: 95, y1: 95, x2: 320, y2: 150 });
    assert.deepEqual(selectionFromMarquee(hitN1AndN2, true, initial), {
      type: 'multi',
      ids: ['n1', 'n2'],
      notesIds: ['note1'],
      edgeIds: ['e1'],
    });

    const empty = marqueeHitsInDoc(doc, { x1: 0, y1: 0, x2: 20, y2: 20 });
    assert.deepEqual(selectionFromMarquee(empty, true, initial), initial);

    // Additive selection keeps a selected frame and adds the dragged node
    const hitN3 = marqueeHitsInDoc(doc, { x1: 590, y1: 390, x2: 650, y2: 430 });
    assert.deepEqual(selectionFromMarquee(hitN3, true, { type: 'frame', id: 'f1' }), {
      type: 'multi',
      ids: ['n3'],
      frameIds: ['f1'],
    });
  });
});
