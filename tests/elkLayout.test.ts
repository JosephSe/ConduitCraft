import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { applyElkPlan, planElkLayout } from '../src/core/elkLayout.ts';
import { parseBlueprintJson } from '../src/exporter/blueprintJson.ts';
import { createBlankDocument, createNodeFromStencil, createWireEdge } from '../src/templates/presets.ts';
import type { DiagramDocument } from '../src/types.ts';

const dir = new URL('../src/examples/', import.meta.url);
const load = (name: string): DiagramDocument => {
  const parsed = parseBlueprintJson(readFileSync(new URL(name, dir), 'utf8'));
  assert.ok(parsed.ok, `${name} parses`);
  return parsed.doc as DiagramDocument;
};
const examples = readdirSync(dir).filter((f) => f.endsWith('.blueprint.json'));

type Node = DiagramDocument['nodes'][number];
const overlap = (a: Node, b: Node) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Lumen Relay with every component inside a swimlane (the lanes are spelt out so the test does not hang on the file). */
function lumenRelayInLanes(): DiagramDocument {
  const doc = load('lumen-relay.blueprint.json');
  const lanes: Record<string, [number, number]> = {
    'zone-intake': [16, 186], 'zone-desk': [206, 918], 'zone-relay': [1128, 968], 'zone-ledger': [2100, 700],
  };
  for (const z of doc.zones) if (lanes[z.id]) [z.x, z.width] = lanes[z.id];
  return doc;
}

async function arrange(doc: DiagramDocument, options?: Parameters<typeof planElkLayout>[1]) {
  const plan = await planElkLayout(doc, options);
  assert.ok(plan);
  const applied = applyElkPlan(doc, plan);
  return { plan, moved: applied.components + applied.zones, applied };
}

describe('layered (ELK) layout', () => {
  it('arranges every bundled example with no two components on top of each other', async () => {
    assert.ok(examples.length >= 6);
    for (const name of examples) {
      const doc = load(name);
      await arrange(doc);
      for (let i = 0; i < doc.nodes.length; i++) {
        assert.ok(Number.isFinite(doc.nodes[i].x) && Number.isFinite(doc.nodes[i].y), `${name}: finite position`);
        assert.ok(doc.nodes[i].x >= 0 && doc.nodes[i].y >= 0, `${name}: on the stage`);
        for (let j = i + 1; j < doc.nodes.length; j++) {
          assert.ok(!overlap(doc.nodes[i], doc.nodes[j]), `${name}: ${doc.nodes[i].title} and ${doc.nodes[j].title} overlap`);
        }
      }
    }
  });

  it('flows left to right, so most wires run forward', async () => {
    const doc = load('three-tier-web.blueprint.json');
    await arrange(doc, { direction: 'LR' });
    const at = new Map(doc.nodes.map((n) => [n.id, n]));
    const forward = doc.edges.filter((e) => at.get(e.from)!.x < at.get(e.to)!.x).length;
    assert.ok(forward >= doc.edges.length * 0.7, `${forward} of ${doc.edges.length} wires run forward`);
    assert.equal(doc.direction, 'LR');
  });

  it('flows top to bottom when asked', async () => {
    const doc = load('three-tier-web.blueprint.json');
    await arrange(doc, { direction: 'TD' });
    const at = new Map(doc.nodes.map((n) => [n.id, n]));
    const down = doc.edges.filter((e) => at.get(e.from)!.y < at.get(e.to)!.y).length;
    assert.ok(down >= doc.edges.length * 0.7, `${down} of ${doc.edges.length} wires run down`);
    assert.equal(doc.direction, 'TD');
  });

  it('leaves locked components exactly where they are', async () => {
    const doc = load('three-tier-web.blueprint.json');
    const locked = doc.nodes[1];
    locked.locked = true;
    const before = { x: locked.x, y: locked.y, w: locked.width, h: locked.height };
    await arrange(doc);
    assert.deepEqual({ x: locked.x, y: locked.y, w: locked.width, h: locked.height }, before);
  });

  it('does nothing when every component is locked', async () => {
    const doc = load('three-tier-web.blueprint.json');
    for (const n of doc.nodes) n.locked = true;
    assert.equal(await planElkLayout(doc), null);
  });

  it('accepts wires with fixed ends', async () => {
    const doc = load('three-tier-web.blueprint.json');
    const wire = doc.edges.find((e) => e.from !== e.to)!;
    wire.sourcePort = 'bottom';
    wire.targetPort = 'top';
    const { plan } = await arrange(doc, { direction: 'LR' });
    assert.ok(plan.positions.has(wire.from) && plan.positions.has(wire.to));
  });

  it('keeps zones running left to right', async () => {
    const doc = load('three-tier-web.blueprint.json');
    const zones = [...doc.zones].sort((a, b) => a.x - b.x);
    assert.ok(zones.length >= 2, 'the example has zones');
    const zoneIndex = (n: Node) => zones.findIndex((z) => n.x + n.width / 2 >= z.x && n.x + n.width / 2 < z.x + z.width);
    const before = new Map(doc.nodes.map((n) => [n.id, zoneIndex(n)]));
    await arrange(doc, { direction: 'LR' });
    const ordered = [...doc.nodes].sort((a, b) => before.get(a.id)! - before.get(b.id)!);
    for (let i = 1; i < ordered.length; i++) {
      if (before.get(ordered[i].id)! > before.get(ordered[i - 1].id)!) {
        assert.ok(ordered[i].x >= ordered[i - 1].x, `${ordered[i].title} stays right of ${ordered[i - 1].title}`);
      }
    }
  });

  it('is stable: arranging an arranged diagram changes nothing', async () => {
    const doc = load('cicd-pipeline.blueprint.json');
    await arrange(doc);
    const { moved } = await arrange(doc);
    assert.equal(moved, 0);
  });

  it('keeps every component inside its swimlane, so arranging a zoned diagram twice changes nothing', async () => {
    // This used to drift: the components were laid out from the left edge while the lanes stayed put, so the next
    // run found them in other lanes and moved them again.
    const doc = lumenRelayInLanes();
    const zones = [...doc.zones].sort((a, b) => a.x - b.x);
    const laneOf = (n: Node) => zones.find((z) => n.x + n.width / 2 >= z.x && n.x + n.width / 2 < z.x + z.width)?.id;
    const before = new Map(doc.nodes.map((n) => [n.id, laneOf(n)]));
    assert.ok([...before.values()].every(Boolean), 'every component starts in a lane');

    const { plan, moved } = await arrange(doc, { direction: 'LR' });
    assert.ok(moved > 0);
    assert.ok(plan.zones, 'the plan places the lanes too');
    for (const n of doc.nodes) {
      const lane = doc.zones.find((z) => z.id === before.get(n.id))!;
      assert.ok(n.x >= lane.x && n.x + n.width <= lane.x + lane.width, `${n.title} sits wholly inside ${lane.title}`);
    }
    const ordered = [...doc.zones].sort((a, b) => a.x - b.x);
    for (let i = 1; i < ordered.length; i++) {
      assert.ok(ordered[i].x >= ordered[i - 1].x + ordered[i - 1].width, `${ordered[i].title} does not overlap ${ordered[i - 1].title}`);
    }

    const again = await arrange(doc, { direction: 'LR' });
    assert.equal(again.moved, 0);
  });

  it('leaves a locked swimlane where it is', async () => {
    const doc = lumenRelayInLanes();
    const desk = doc.zones.find((z) => z.id === 'zone-desk')!;
    desk.locked = true;
    await arrange(doc, { direction: 'LR' });
    assert.deepEqual([desk.x, desk.width], [206, 918]);
  });

  it('stacks a top-to-bottom flow inside vertical swimlanes', async () => {
    const doc = createBlankDocument();
    doc.direction = 'TD';
    doc.zones = [
      { id: 'customer', number: '01', title: 'Customer', subtitle: '', x: 40, width: 320 },
      { id: 'billing', number: '02', title: 'Billing', subtitle: '', x: 400, width: 320 },
    ];
    const ask = createNodeFromStencil('service', 80, 80, 0);
    const wait = createNodeFromStencil('service', 80, 280, 1);
    const charge = createNodeFromStencil('service', 440, 80, 2);
    ask.id = 'ask';
    wait.id = 'wait';
    charge.id = 'charge';
    ask.width = wait.width = charge.width = 180;
    ask.height = wait.height = charge.height = 72;
    doc.nodes = [ask, wait, charge];
    doc.edges = [createWireEdge('ask', 'wait'), createWireEdge('ask', 'charge')];

    const laneOf = (n: Node) => doc.zones.find((z) => n.x + n.width / 2 >= z.x && n.x + n.width / 2 < z.x + z.width)?.id;
    const { moved } = await arrange(doc, { direction: 'TD' });
    assert.ok(moved > 0);
    assert.equal(doc.direction, 'TD');
    const at = new Map(doc.nodes.map((n) => [n.id, n]));
    assert.ok(at.get('wait')!.y > at.get('ask')!.y, 'the column stacks downward');
    assert.ok(at.get('charge')!.y > at.get('ask')!.y, 'the next column is also below the start');
    assert.equal(laneOf(at.get('ask')!), 'customer');
    assert.equal(laneOf(at.get('wait')!), 'customer');
    assert.equal(laneOf(at.get('charge')!), 'billing');
    for (const n of doc.nodes) {
      const lane = doc.zones.find((z) => z.id === laneOf(n))!;
      assert.ok(n.x >= lane.x && n.x + n.width <= lane.x + lane.width, `${n.title} sits inside ${lane.title}`);
    }
    assert.ok(doc.zones[1].x >= doc.zones[0].x + doc.zones[0].width);

    const again = await arrange(doc, { direction: 'TD' });
    assert.equal(again.moved, 0);
  });

  it('places a decision and a step side by side in one top-to-bottom column', async () => {
    const doc = createBlankDocument();
    doc.diagramKind = 'flowchart';
    doc.direction = 'TD';
    doc.zones = [
      { id: 'customer', number: '01', title: 'Customer', subtitle: '', x: 40, width: 520 },
      { id: 'billing', number: '02', title: 'Billing', subtitle: '', x: 600, width: 360 },
    ];
    const ask = createNodeFromStencil('flow-step', 80, 80, 0);
    const decide = createNodeFromStencil('flow-decision', 80, 280, 1);
    const step = createNodeFromStencil('flow-step', 320, 280, 2);
    const charge = createNodeFromStencil('flow-step', 640, 80, 3);
    ask.id = 'ask';
    decide.id = 'decide';
    step.id = 'step';
    charge.id = 'charge';
    doc.nodes = [ask, decide, step, charge];
    doc.edges = [createWireEdge('ask', 'decide'), createWireEdge('ask', 'step'), createWireEdge('ask', 'charge')];

    const laneOf = (n: Node) => doc.zones.find((z) => n.x + n.width / 2 >= z.x && n.x + n.width / 2 < z.x + z.width)?.id;
    await arrange(doc, { direction: 'TD' });
    const at = new Map(doc.nodes.map((n) => [n.id, n]));
    const decision = at.get('decide')!;
    const beside = at.get('step')!;
    assert.equal(decision.height, 104);
    assert.equal(beside.height, 72);
    assert.equal(laneOf(decision), 'customer');
    assert.equal(laneOf(beside), 'customer');
    assert.equal(laneOf(at.get('charge')!), 'billing');
    assert.ok(
      decision.y < beside.y + beside.height && beside.y < decision.y + decision.height,
      'the shorter step shares the decision’s row',
    );
    assert.equal(overlap(decision, beside), false);
    for (const n of doc.nodes) {
      const lane = doc.zones.find((z) => z.id === laneOf(n))!;
      assert.ok(n.x >= lane.x && n.x + n.width <= lane.x + lane.width, `${n.id} sits inside ${lane.title}`);
    }

    const again = await arrange(doc, { direction: 'TD' });
    assert.equal(again.moved, 0);
  });
});
