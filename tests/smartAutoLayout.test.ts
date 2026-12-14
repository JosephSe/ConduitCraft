import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { smartAutoLayout } from '../src/core/mermaidLayout.ts';
import { createBlankDocument, createNodeFromStencil } from '../src/templates/presets.ts';
import { createFrame } from '../src/core/frameOps.ts';
import type { DiagramDocument, DiagramEdge, DiagramNode, StreamTone } from '../src/types.ts';

function edge(
  id: string,
  from: string,
  to: string,
  extra: Partial<DiagramEdge> = {},
): DiagramEdge {
  return {
    id,
    from,
    to,
    sourcePort: 'auto',
    targetPort: 'auto',
    tone: 'blue',
    route: 'auto',
    label: '',
    animated: true,
    ...extra,
  };
}

function addNode(
  doc: DiagramDocument,
  id: string,
  kind = 'service',
  x = 0,
  y = 0,
  extra: Partial<DiagramNode> = {},
): DiagramNode {
  const n = createNodeFromStencil(kind, x, y, doc.nodes.length);
  n.id = id;
  n.title = id;
  Object.assign(n, extra);
  doc.nodes.push(n);
  return n;
}

function overlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
  pad = 0,
): boolean {
  return a.x < b.x + b.width + pad && a.x + a.width + pad > b.x && a.y < b.y + b.height + pad && a.y + a.height + pad > b.y;
}

function countPairCrossings(xs: Array<[number, number]>): number {
  let c = 0;
  for (let i = 0; i < xs.length; i++) {
    for (let j = i + 1; j < xs.length; j++) {
      const [u1, v1] = xs[i];
      const [u2, v2] = xs[j];
      if ((u1 < u2 && v1 > v2) || (u1 > u2 && v1 < v2)) c++;
    }
  }
  return c;
}

describe('smartAutoLayout engine', () => {
  it('supports LR vs TD direction and compact < comfortable < spacious progression', () => {
    const makeDoc = (): DiagramDocument => {
      const d = createBlankDocument();
      addNode(d, 'a', 'client');
      addNode(d, 'b', 'service');
      addNode(d, 'c', 'store');
      d.edges.push(edge('e1', 'a', 'b'), edge('e2', 'b', 'c'));
      return d;
    };

    const lr = makeDoc();
    smartAutoLayout(lr, { direction: 'LR' });
    assert.equal(lr.direction, 'LR');
    assert.ok(lr.nodes[0].x < lr.nodes[1].x && lr.nodes[1].x < lr.nodes[2].x);

    const td = makeDoc();
    smartAutoLayout(td, { direction: 'TD' });
    assert.equal(td.direction, 'TD');
    assert.ok(td.nodes[0].y < td.nodes[1].y && td.nodes[1].y < td.nodes[2].y);

    const compact = makeDoc();
    smartAutoLayout(compact, { direction: 'LR', spacing: 'compact' });
    const comfortable = makeDoc();
    smartAutoLayout(comfortable, { direction: 'LR', spacing: 'comfortable' });
    const spacious = makeDoc();
    smartAutoLayout(spacious, { direction: 'LR', spacing: 'spacious' });

    const span = (d: DiagramDocument) => d.nodes[2].x - d.nodes[0].x;
    assert.ok(span(compact) < span(comfortable), `${span(compact)} < ${span(comfortable)}`);
    assert.ok(span(comfortable) < span(spacious), `${span(comfortable)} < ${span(spacious)}`);
  });

  it('minimizes crossings, aligns straight spine, pulls late feeders, and orders Yes before No', () => {
    const doc = createBlankDocument();
    // Twisted 2x2 tangle with late feeder -> target, plus Yes/No branches from gate
    addNode(doc, 'u1', 'client');
    addNode(doc, 'u2', 'client');
    addNode(doc, 'v1', 'service');
    addNode(doc, 'v2', 'service');
    addNode(doc, 'gate', 'gate');
    addNode(doc, 'noNode', 'service');
    addNode(doc, 'yesNode', 'service');
    addNode(doc, 'done', 'store');
    addNode(doc, 'feeder', 'store'); // Pure feeder of `done` declared out of rank

    doc.edges.push(
      edge('e1', 'u1', 'v2'),
      edge('e2', 'u2', 'v1'),
      edge('e3', 'v2', 'gate'),
      edge('e4', 'v1', 'gate'),
      edge('e5', 'gate', 'noNode', { label: 'No', tone: 'rose' }),
      edge('e6', 'gate', 'yesNode', { label: 'Yes', tone: 'emerald' }),
      edge('e7', 'yesNode', 'done'),
      edge('e8', 'feeder', 'done'),
    );

    smartAutoLayout(doc, { direction: 'LR' });

    const byId = new Map(doc.nodes.map((n) => [n.id, n]));
    const cy = (id: string) => {
      const n = byId.get(id)!;
      return n.y + n.height / 2;
    };

    // Zero crossings between layer (u1, u2) and layer (v2, v1)
    assert.equal(
      countPairCrossings([
        [cy('u1'), cy('v2')],
        [cy('u2'), cy('v1')],
      ]),
      0,
    );

    // Yes branch above No branch
    assert.ok(cy('yesNode') < cy('noNode'), `Yes (${cy('yesNode')}) should sit above No (${cy('noNode')})`);

    // Late feeder pulled adjacent to `done` rather than left at u1/u2 rank 0
    assert.ok(byId.get('feeder')!.x > byId.get('gate')!.x, 'Late feeder should sit after gate, right before done');
    assert.ok(byId.get('feeder')!.x < byId.get('done')!.x, 'Late feeder must sit before done');
  });

  it('preserves nested frames, aligns cross-frame wires, refits bounds, preserves empty & locked frames', () => {
    const doc = createBlankDocument();
    const outer = createFrame('f-outer', { x: 20, y: 20, width: 300, height: 200 }, 'blue', 'Outer');
    const inner = createFrame('f-inner', { x: 40, y: 60, width: 200, height: 120 }, 'cyan', 'Inner');
    inner.parentId = outer.id;
    const dataFrame = createFrame('f-data', { x: 500, y: 20, width: 220, height: 220 }, 'amber', 'Data');
    const emptyFrame = createFrame('f-empty', { x: 10, y: 600, width: 240, height: 140 }, 'violet', 'Empty');
    const lockedFrame = createFrame('f-locked', { x: 800, y: 40, width: 240, height: 180 }, 'emerald', 'Locked');
    lockedFrame.locked = true;
    doc.frames = [outer, inner, dataFrame, emptyFrame, lockedFrame];

    const api = addNode(doc, 'api', 'service', 0, 0, { frameId: inner.id });
    const worker = addNode(doc, 'worker', 'worker', 0, 0, { frameId: outer.id });
    // Declared in crossed order inside dataFrame: dbWorker first, dbApi second
    const dbWorker = addNode(doc, 'dbWorker', 'store', 0, 0, { frameId: dataFrame.id });
    const dbApi = addNode(doc, 'dbApi', 'store', 0, 0, { frameId: dataFrame.id });
    const lockedMember = addNode(doc, 'lockedMember', 'service', 832, 96, { frameId: lockedFrame.id });

    doc.edges.push(
      edge('e-a', api.id, dbApi.id),
      edge('e-w', worker.id, dbWorker.id),
      edge('e-i', api.id, worker.id),
    );

    const res = smartAutoLayout(doc, { direction: 'LR' });
    assert.ok(res.components > 0 && res.frames > 0);

    // Locked frame and its member never move
    assert.deepEqual({ x: lockedFrame.x, y: lockedFrame.y, w: lockedFrame.width, h: lockedFrame.height }, { x: 800, y: 40, w: 240, h: 180 });
    assert.equal(lockedMember.x, 832);
    assert.equal(lockedMember.y, 96);

    // Empty frame stays untouched
    assert.deepEqual({ x: emptyFrame.x, y: emptyFrame.y, w: emptyFrame.width, h: emptyFrame.height }, { x: 10, y: 600, w: 240, h: 140 });

    // Refitted frames enclose their members strictly
    assert.ok(inner.x <= api.x && inner.x + inner.width >= api.x + api.width);
    assert.ok(outer.x <= inner.x && outer.x + outer.width >= inner.x + inner.width);
    assert.ok(outer.x <= worker.x && outer.x + outer.width >= worker.x + worker.width);

    // Unlocked frames do not overlap lockedFrame
    assert.equal(overlap(outer, lockedFrame, 8), false, 'outer frame should not overlap locked frame');
    assert.equal(overlap(dataFrame, lockedFrame, 8), false, 'dataFrame should not overlap locked frame');

    // Cross-frame wires (api -> dbApi, worker -> dbWorker) do not cross in Y
    assert.equal(
      countPairCrossings([
        [api.y + api.height / 2, dbApi.y + dbApi.height / 2],
        [worker.y + worker.height / 2, dbWorker.y + dbWorker.height / 2],
      ]),
      0,
    );

    // Idempotent on second call
    const res2 = smartAutoLayout(doc, { direction: 'LR' });
    assert.deepEqual(res2, { components: 0, frames: 0, zones: 0 });
  });

  it('preserves user swimlanes in LR and TD, handles ungrouped entry/exit nodes and locked zones', () => {
    const doc = createBlankDocument();
    doc.zones = [
      { id: 'z1', number: '01', title: 'EDGE', subtitle: '2', x: 80, width: 220 },
      { id: 'z2', number: '02', title: 'CORE', subtitle: '2', x: 380, width: 220 },
      { id: 'z3', number: '03', title: 'LOCKED', subtitle: '1', x: 1800, width: 260, locked: true },
    ];
    const client = addNode(doc, 'client', 'actor', 0, 300); // ungrouped entry (left of z1)
    const gw = addNode(doc, 'gw', 'gate', 110, 200);
    const auth = addNode(doc, 'auth', 'service', 110, 420);
    const api = addNode(doc, 'api', 'service', 410, 250);
    const worker = addNode(doc, 'worker', 'worker', 410, 450);
    const audit = addNode(doc, 'audit', 'store', 1840, 300); // inside locked z3
    const webhook = addNode(doc, 'webhook', 'external', 2200, 300); // ungrouped exit (right of z3)

    doc.edges.push(
      edge('e0', client.id, gw.id),
      edge('e1', gw.id, auth.id),
      edge('e2', auth.id, api.id),
      edge('e3', api.id, worker.id),
      edge('e4', worker.id, audit.id),
      edge('e5', audit.id, webhook.id),
    );

    smartAutoLayout(doc, { direction: 'LR' });

    const [z1, z2, z3] = doc.zones;
    // Zone order preserved and non-overlapping
    assert.ok(z1.x + z1.width < z2.x && z2.x + z2.width < z3.x);
    assert.equal(z3.x, 1800);
    assert.equal(z3.width, 260);
    // Ungrouped entry sits left of z1, ungrouped exit sits right of z3
    assert.ok(client.x + client.width < z1.x, `client should be left of z1: ${client.x + client.width} < ${z1.x}`);
    assert.ok(webhook.x > z3.x + z3.width, `webhook should be right of z3: ${webhook.x} > ${z3.x + z3.width}`);
    // Zoned members sit strictly inside their zones
    for (const [n, z] of [[gw, z1], [auth, z1], [api, z2], [worker, z2], [audit, z3]] as const) {
      const cx = n.x + n.width / 2;
      assert.ok(cx >= z.x && cx < z.x + z.width, `${n.id} (${cx}) inside ${z.id} [${z.x}, ${z.x + z.width})`);
    }
    // Idempotent in LR
    assert.deepEqual(smartAutoLayout(doc, { direction: 'LR' }), { components: 0, frames: 0, zones: 0 });

    // TD swimlanes keep vertical columns without overlapping
    smartAutoLayout(doc, { direction: 'TD' });
    assert.ok(gw.y < auth.y, 'TD stacks zone members top-to-bottom');
    assert.ok(api.y < worker.y, 'TD stacks core zone members top-to-bottom');
    assert.deepEqual(smartAutoLayout(doc, { direction: 'TD' }), { components: 0, frames: 0, zones: 0 });
  });

  it('keeps locked nodes pinned without overlaps and returns 0 when all nodes locked', () => {
    const doc = createBlankDocument();
    const locked = addNode(doc, 'locked', 'service', 96, 320, { locked: true });
    const a = addNode(doc, 'a', 'client', 0, 0);
    const b = addNode(doc, 'b', 'store', 0, 0);
    doc.edges.push(edge('e1', a.id, b.id), edge('e2', b.id, locked.id));

    smartAutoLayout(doc, { direction: 'LR' });
    assert.equal(locked.x, 96);
    assert.equal(locked.y, 320);
    assert.equal(overlap(a, locked, 8), false, 'a must not overlap locked node');
    assert.equal(overlap(b, locked, 8), false, 'b must not overlap locked node');

    const lockedOnly = createBlankDocument();
    addNode(lockedOnly, 'x', 'service', 100, 100, { locked: true });
    addNode(lockedOnly, 'y', 'service', 400, 100, { locked: true });
    assert.deepEqual(smartAutoLayout(lockedOnly), { components: 0, frames: 0, zones: 0 });
  });

  it('arranges selection only, preserves selection center, and leaves unselected nodes untouched', () => {
    const doc = createBlankDocument();
    const untouched1 = addNode(doc, 'u1', 'client', 48, 48);
    const s1 = addNode(doc, 's1', 'service', 700, 620);
    const s2 = addNode(doc, 's2', 'store', 380, 320);
    const untouched2 = addNode(doc, 'u2', 'store', 1104, 704);
    doc.edges.push(edge('e1', s1.id, s2.id));

    const prevCenterX = (Math.min(s1.x, s2.x) + Math.max(s1.x + s1.width, s2.x + s2.width)) / 2;
    const prevCenterY = (Math.min(s1.y, s2.y) + Math.max(s1.y + s1.height, s2.y + s2.height)) / 2;

    const res = smartAutoLayout(doc, {
      direction: 'LR',
      selectionOnly: true,
      selectedNodeIds: [s1.id, s2.id],
    });
    assert.equal(res.components, 2);
    assert.equal(untouched1.x, 48);
    assert.equal(untouched1.y, 48);
    assert.equal(untouched2.x, 1104);
    assert.equal(untouched2.y, 704);
    assert.ok(s1.x < s2.x, 'source s1 sits left of target s2');

    const newCenterX = (Math.min(s1.x, s2.x) + Math.max(s1.x + s1.width, s2.x + s2.width)) / 2;
    const newCenterY = (Math.min(s1.y, s2.y) + Math.max(s1.y + s1.height, s2.y + s2.height)) / 2;
    assert.ok(Math.abs(newCenterX - prevCenterX) <= 32);
    assert.ok(Math.abs(newCenterY - prevCenterY) <= 32);
  });

  it('is idempotent on flat graphs with isolated nodes and cycles', () => {
    const doc = createBlankDocument();
    addNode(doc, 'c1', 'client');
    addNode(doc, 's1', 'service');
    addNode(doc, 'd1', 'store');
    addNode(doc, 'iso1', 'worker');
    doc.edges.push(
      edge('e1', 'c1', 's1'),
      edge('e2', 's1', 'd1'),
      edge('e3', 'd1', 's1', { tone: 'rose' as StreamTone }),
    );
    const first = smartAutoLayout(doc, { direction: 'LR' });
    assert.ok(first.components > 0);
    const second = smartAutoLayout(doc, { direction: 'LR' });
    assert.deepEqual(second, { components: 0, frames: 0, zones: 0 });
  });

  it('adopts visually enclosed nodes without frameId, avoids empty frames, and anchors locked-node frames', () => {
    const doc = createBlankDocument();
    // Nodes physically sit inside f1, but frameId was not set yet (as happens before frameStage runs).
    // Place fEmpty near default layout origin (72, 196) so f1 must avoid it.
    const f1 = createFrame('f1', { x: 400, y: 120, width: 600, height: 320 }, 'blue', 'Group');
    const fEmpty = createFrame('fEmpty', { x: 48, y: 160, width: 220, height: 140 }, 'amber', 'Empty');
    const fHold = createFrame('fHold', { x: 1180, y: 120, width: 520, height: 260 }, 'emerald', 'Anchored');
    doc.frames = [f1, fEmpty, fHold];

    const a = addNode(doc, 'a', 'client', 432, 192);
    const b = addNode(doc, 'b', 'service', 720, 192);
    const c = addNode(doc, 'c', 'service', 1200, 192, { locked: true, frameId: fHold.id });
    const d = addNode(doc, 'd', 'store', 1456, 192, { frameId: fHold.id });
    doc.edges.push(edge('e1', a.id, b.id), edge('e2', b.id, c.id), edge('e3', c.id, d.id));

    smartAutoLayout(doc, { direction: 'LR' });

    assert.equal(a.frameId, f1.id);
    assert.equal(b.frameId, f1.id);
    assert.ok(f1.x <= a.x && f1.x + f1.width >= a.x + a.width);
    assert.ok(f1.x <= b.x && f1.x + f1.width >= b.x + b.width);
    // Empty frame does not collide with laid-out frame f1
    assert.equal(overlap(f1, fEmpty, 4), false, 'f1 must not overlap empty frame');
    // Frame containing locked node stays anchored without stretching
    assert.equal(c.x, 1200);
    assert.equal(d.x, 1456);
    assert.deepEqual({ x: fHold.x, y: fHold.y, w: fHold.width, h: fHold.height }, { x: 1180, y: 120, w: 520, h: 260 });
  });

  it('selectionOnly honors frames when arranging inside a frame or across multiple frames', () => {
    const doc = createBlankDocument();
    const f1 = createFrame('f1', { x: 40, y: 40, width: 420, height: 280 }, 'blue', 'F1');
    const f2 = createFrame('f2', { x: 520, y: 40, width: 420, height: 280 }, 'cyan', 'F2');
    const fLocked = createFrame('fLocked', { x: 1000, y: 40, width: 320, height: 240 }, 'rose', 'Locked');
    fLocked.locked = true;
    doc.frames = [f1, f2, fLocked];

    const a = addNode(doc, 'a', 'client', 240, 128, { frameId: f1.id });
    const b = addNode(doc, 'b', 'service', 80, 128, { frameId: f1.id });
    const c = addNode(doc, 'c', 'store', 600, 128, { frameId: f2.id });
    const l = addNode(doc, 'l', 'service', 1056, 112, { frameId: fLocked.id });
    doc.edges.push(edge('e1', a.id, b.id), edge('e2', b.id, c.id));

    smartAutoLayout(doc, { direction: 'LR', selectionOnly: true, selectedNodeIds: [a.id, b.id, c.id, l.id] });

    // Locked frame member must not move
    assert.equal(l.x, 1056);
    assert.equal(l.y, 112);
    // Frames enclose their arranged members and do not overlap
    assert.ok(f1.x <= a.x && f1.x + f1.width >= a.x + a.width && f1.x <= b.x && f1.x + f1.width >= b.x + b.width);
    assert.ok(f2.x <= c.x && f2.x + f2.width >= c.x + c.width);
    assert.equal(overlap(f1, f2), false, 'f1 and f2 should not overlap after multi-frame selection arrange');
  });
});
