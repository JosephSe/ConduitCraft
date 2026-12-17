import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  importMermaidOrBlueprint,
  serializeToBlueprintMarkdown,
  serializeMermaidBlock,
} from '../src/core/parser.ts';
import { parseBlueprintJson, serializeBlueprintJson } from '../src/exporter/blueprintJson.ts';
import {
  autoLayoutDocument,
  relatedNodeIds,
  routeDiagramEdges,
} from '../src/core/layout.ts';
import {
  createBlankDocument,
  createNodeFromStencil,
} from '../src/templates/presets.ts';
import { renderDiagramSvg } from '../src/exporter/diagramSvg.ts';
import type { EdgeRouteMode } from '../src/types.ts';

describe('ConduitCraft Core Engine — Parser, Routing & Round-Trip Tests', () => {
  it('starts from a 100% blank, domain-agnostic document', () => {
    const doc = createBlankDocument();
    assert.equal(doc.nodes.length, 0);
    assert.equal(doc.edges.length, 0);
    assert.equal(doc.zones.length, 0);
    assert.equal(doc.notesCards.length, 0);
  });

  it('parses standard Mermaid flowcharts and infers component kinds and tones', () => {
    const mmd = `flowchart LR
  user(["Platform User<br/>Initiator"]) -->|Submit Order| api[["Order Core<br/>Primary API"]]
  api ==>|Approved| db[("Order Store<br/>Ledger")]
  api -.->|Rejected| user`;

    const { doc, issues } = importMermaidOrBlueprint(mmd);
    assert.equal(issues.length, 0);
    assert.equal(doc.nodes.length, 3);
    assert.equal(doc.edges.length, 3);

    const userNode = doc.nodes.find((n) => n.id === 'user');
    const apiNode = doc.nodes.find((n) => n.id === 'api');
    const dbNode = doc.nodes.find((n) => n.id === 'db');
    assert.equal(userNode?.kind, 'actor');
    assert.equal(apiNode?.kind, 'core');
    assert.equal(dbNode?.kind, 'store');

    const rejectEdge = doc.edges.find((e) => e.label === 'Rejected');
    assert.equal(rejectEdge?.tone, 'rose');
    assert.equal(rejectEdge?.route, 'auto');
    const routedEdges = routeDiagramEdges(doc);
    const routedReject = routedEdges.find((e) => e.label === 'Rejected');
    assert.equal(routedReject?.isLoop, true);
  });

  it('produces distinct SVG geometry across all 8 explicit routing modes even for horizontally aligned nodes with pinned ports', () => {
    const doc = createBlankDocument();
    const n1 = createNodeFromStencil('actor', 160, 300, 0);
    const n2 = createNodeFromStencil('core', 520, 300, 1);
    doc.nodes.push(n1, n2);

    const modes: EdgeRouteMode[] = [
      'straight',
      'bezier',
      'arc',
      'orthogonal',
      'step',
      'under',
      'over',
      'fanout',
    ];

    const paths = new Map<EdgeRouteMode, string>();
    for (const route of modes) {
      doc.edges = [
        {
          id: 'e1',
          from: n1.id,
          to: n2.id,
          sourcePort: 'right',
          targetPort: 'left',
          tone: 'blue',
          route,
          label: 'Stream',
          animated: true,
        },
      ];
      const [routed] = routeDiagramEdges(doc);
      assert.ok(routed?.pathD, `Missing pathD for mode ${route}`);
      paths.set(route, routed.pathD);
    }

    const uniquePaths = new Set(paths.values());
    assert.equal(
      uniquePaths.size,
      modes.length,
      `Expected ${modes.length} distinct SVG paths, got ${uniquePaths.size}`,
    );
  });

  it('separates parallel wires between the same pair of nodes with lane offsets and de-overlaps badges', () => {
    const doc = createBlankDocument();
    const n1 = createNodeFromStencil('service', 160, 280, 0);
    const n2 = createNodeFromStencil('service', 520, 280, 1);
    doc.nodes.push(n1, n2);
    doc.edges.push(
      {
        id: 'e1',
        from: n1.id,
        to: n2.id,
        sourcePort: 'right',
        targetPort: 'left',
        tone: 'blue',
        route: 'straight',
        label: 'Primary Channel',
        animated: true,
      },
      {
        id: 'e2',
        from: n1.id,
        to: n2.id,
        sourcePort: 'right',
        targetPort: 'left',
        tone: 'emerald',
        route: 'straight',
        label: 'Secondary Channel',
        animated: true,
      },
    );

    const routed = routeDiagramEdges(doc);
    assert.equal(routed.length, 2);
    assert.ok(routed[0].laneOffset, 'Expected laneOffset on first parallel wire');
    assert.ok(routed[1].laneOffset, 'Expected laneOffset on second parallel wire');
    assert.notDeepEqual(routed[0].laneOffset, routed[1].laneOffset);
    assert.notDeepEqual(routed[0].badgePos, routed[1].badgePos);
  });

  it('round-trips Blueprint Markdown (.md) including coordinates, routing modes, waypoints, zones, and notes', () => {
    const doc = createBlankDocument();
    doc.title = 'Telemetry Mesh';
    const n1 = createNodeFromStencil('actor', 192, 320, 0);
    const n2 = createNodeFromStencil('core', 544, 304, 1);
    doc.nodes.push(n1, n2);
    doc.edges.push({
      id: 'wire_1',
      from: n1.id,
      to: n2.id,
      sourcePort: 'right',
      targetPort: 'left',
      tone: 'violet',
      route: 'arc',
      label: 'Control Bus',
      animated: true,
      waypoint: [368, 220],
    });

    const md = serializeToBlueprintMarkdown(doc);
    const { doc: restored, issues } = importMermaidOrBlueprint(md);
    assert.equal(issues.length, 0);
    assert.equal(restored.title, 'Telemetry Mesh');
    assert.equal(restored.nodes.length, 2);
    assert.equal(restored.nodes[0].x, 192);
    assert.equal(restored.edges[0].route, 'arc');
    assert.deepEqual(restored.edges[0].waypoint, [368, 220]);

    const mmd = serializeMermaidBlock(restored);
    assert.match(mmd, /flowchart LR/);
  });

  it('reports line-numbered validation issues for malformed Mermaid or unknown references', () => {
    const badInput = `flowchart LR
  a[Alpha] --> a
  THIS IS NOT VALID MERMAID SYNTAX`;

    const { issues } = importMermaidOrBlueprint(badInput);
    assert.ok(issues.length >= 2, 'Expected validation issues for self-loop and invalid syntax');
    assert.ok(issues.some((i) => i.code === 'self-loop' && i.line === 2));
    assert.ok(issues.some((i) => i.code === 'unrecognized-line' && i.line === 3));
  });

  it('auto-layouts a multi-tier graph cleanly', () => {
    const { doc } = importMermaidOrBlueprint(`flowchart LR
      a([Actor]) --> b[[Core]]
      b --> c[(Store)]`);
    autoLayoutDocument(doc);
    const [na, nb, nc] = doc.nodes;
    assert.ok(na.x < nb.x && nb.x < nc.x, 'Expected left-to-right monotonic X coordinates');
  });

  it('supports bidirectional connectors with two-way flow and no end arrowheads', () => {
    const mmd = `flowchart LR
      n1([Client]) ---|Sync Bus| n2[[Server]]
      n2 <-->|Peer Link| n3[[Replica]]
      n3 ===|Solid Bus| n4[(Store)]
      n4 <==>|Thick Peer| n5[(Archive)]
      n1 -.-|Dotted Bus| n5
      n2 <-.->|Dotted Peer| n4
      n1 -->|One-way Request| n4`;

    const { doc, issues } = importMermaidOrBlueprint(mmd);
    assert.equal(issues.length, 0);
    assert.equal(doc.edges.length, 7);

    const syncEdge = doc.edges.find((e) => e.label === 'Sync Bus');
    const peerEdge = doc.edges.find((e) => e.label === 'Peer Link');
    const solidEdge = doc.edges.find((e) => e.label === 'Solid Bus');
    const thickPeerEdge = doc.edges.find((e) => e.label === 'Thick Peer');
    const dottedEdge = doc.edges.find((e) => e.label === 'Dotted Bus');
    const dottedPeerEdge = doc.edges.find((e) => e.label === 'Dotted Peer');
    const oneWayEdge = doc.edges.find((e) => e.label === 'One-way Request');

    assert.equal(syncEdge?.flow, 'both');
    assert.equal(syncEdge?.tone, 'blue');
    assert.equal(peerEdge?.flow, 'both');
    assert.equal(peerEdge?.tone, 'blue');
    assert.equal(solidEdge?.flow, 'both');
    assert.equal(solidEdge?.tone, 'emerald');
    assert.equal(thickPeerEdge?.flow, 'both');
    assert.equal(thickPeerEdge?.tone, 'emerald');
    assert.equal(dottedEdge?.flow, 'both');
    assert.equal(dottedEdge?.tone, 'rose');
    assert.equal(dottedPeerEdge?.flow, 'both');
    assert.equal(dottedPeerEdge?.tone, 'rose');
    assert.equal(oneWayEdge?.flow, 'forward');

    // Mermaid serialization: flow: 'both' produces connector without end arrowhead
    const outMmd = serializeMermaidBlock(doc);
    assert.match(outMmd, /n1 ---\|Sync Bus\| n2/);
    assert.match(outMmd, /n3 ===\|Solid Bus\| n4/);
    assert.match(outMmd, /n1 -\.-\|Dotted Bus\| n5/);
    assert.match(outMmd, /n1 -->\|One-way Request\| n4/);

    // Markdown round-trip preserves flow: 'both'
    const md = serializeToBlueprintMarkdown(doc);
    assert.match(md, /flow: both/);
    const { doc: restoredMd } = importMermaidOrBlueprint(md);
    const restoredSync = restoredMd.edges.find((e) => e.label === 'Sync Bus');
    const restoredOneWay = restoredMd.edges.find((e) => e.label === 'One-way Request');
    assert.equal(restoredSync?.flow, 'both');
    assert.equal(restoredOneWay?.flow, 'forward');

    // JSON round-trip preserves flow: 'both'
    const jsonStr = serializeBlueprintJson(doc);
    assert.match(jsonStr, /"flow": "both"/);
    const parsedJson = parseBlueprintJson(jsonStr);
    assert.equal(parsedJson.ok, true);
    if (parsedJson.ok) {
      const jsonSync = parsedJson.doc.edges.find((e) => e.label === 'Sync Bus');
      const jsonOneWay = parsedJson.doc.edges.find((e) => e.label === 'One-way Request');
      assert.equal(jsonSync?.flow, 'both');
      assert.equal(jsonOneWay?.flow, 'forward');
    }
  });
});

describe('connected component highlight', () => {
  it('keeps the highlight to one hop around every selected component', () => {
    const doc = createBlankDocument();
    const a = createNodeFromStencil('core', 40, 40, 0);
    const b = createNodeFromStencil('service', 280, 40, 1);
    const c = createNodeFromStencil('store', 520, 40, 2);
    const lone = createNodeFromStencil('client', 40, 280, 3);
    a.id = 'a';
    b.id = 'b';
    c.id = 'c';
    lone.id = 'lone';
    doc.nodes.push(a, b, c, lone);
    doc.edges.push(
      {
        id: 'ab',
        from: 'a',
        to: 'b',
        sourcePort: 'right',
        targetPort: 'left',
        tone: 'blue',
        route: 'auto',
        label: '',
        animated: false,
      },
      {
        id: 'bc',
        from: 'b',
        to: 'c',
        sourcePort: 'right',
        targetPort: 'left',
        tone: 'blue',
        route: 'auto',
        label: '',
        animated: false,
      },
      {
        id: 'missing',
        from: 'a',
        to: 'ghost',
        sourcePort: 'right',
        targetPort: 'left',
        tone: 'blue',
        route: 'auto',
        label: '',
        animated: false,
      },
    );

    assert.deepEqual([...relatedNodeIds(doc, ['b'])].sort(), ['a', 'b', 'c']);
    assert.deepEqual([...relatedNodeIds(doc, ['a'])].sort(), ['a', 'b']);
    assert.deepEqual([...relatedNodeIds(doc, ['a', 'c'])].sort(), ['a', 'b', 'c']);
    assert.deepEqual([...relatedNodeIds(doc, ['lone', 'ghost'])].sort(), ['lone']);
    assert.equal(relatedNodeIds(doc, ['ghost']).size, 0);
  });
});

describe('automatic wires that meet one side of a component', () => {
  const auto = (id: string, from: string, to: string) =>
    ({ id, from, to, sourcePort: 'auto', targetPort: 'auto', tone: 'blue', route: 'auto', label: '', animated: true }) as const;

  it("land on their own spots on an actor's head instead of meeting at its crown", () => {
    const doc = createBlankDocument();
    const actor = createNodeFromStencil('actor', 500, 450, 0);
    const upLeft = createNodeFromStencil('service', 330, 100, 1);
    const upRight = createNodeFromStencil('service', 700, 100, 2);
    doc.nodes = [actor, upLeft, upRight];
    doc.edges = [auto('fromLeft', upLeft.id, actor.id), auto('fromRight', upRight.id, actor.id)];
    const [left, right] = routeDiagramEdges(doc);
    assert.notDeepEqual(left.endPoint, right.endPoint);
    // Ordered by where each source sits, so the wires do not cross, and both on the head (radius 12).
    const cx = actor.x + actor.width / 2;
    assert.ok(left.endPoint[0] < right.endPoint[0]);
    for (const end of [left.endPoint, right.endPoint]) assert.ok(Math.abs(end[0] - cx) <= 10, `x ${end[0]}`);
  });

  it('spread along the top of a component, and a lone wire keeps its spot', () => {
    const doc = createBlankDocument();
    // Neither source overlaps the target, so both used to curve into the middle of its top.
    const target = createNodeFromStencil('service', 480, 800, 0);
    const a = createNodeFromStencil('service', 280, 100, 1);
    const b = createNodeFromStencil('service', 740, 100, 2);
    doc.nodes = [target, a, b];
    doc.edges = [auto('a', a.id, target.id)];
    const lone = routeDiagramEdges(doc)[0].endPoint;
    doc.edges = [auto('a', a.id, target.id), auto('b', b.id, target.id)];
    const [ea, eb] = routeDiagramEdges(doc).map((e) => e.endPoint);
    assert.ok(eb[0] - ea[0] >= 20, `${ea[0]} vs ${eb[0]}`);
    assert.equal(ea[1], eb[1]);
    // One wire on its own is routed exactly as before.
    doc.edges = [auto('a', a.id, target.id)];
    assert.deepEqual(routeDiagramEdges(doc)[0].endPoint, lone);
  });
});

describe('wires out and back between the same two components, on different sides', () => {
  const wire = (id: string, from: string, to: string, port: 'top' | 'bottom') =>
    ({ id, from, to, sourcePort: port, targetPort: port, tone: 'blue', route: 'auto', label: '', animated: true }) as const;

  it("don't meet at one point on an actor's head", () => {
    // An actor between two components, each joined to it over the top one way and under the bottom the other way.
    const doc = createBlankDocument();
    const left = createNodeFromStencil('gate', 439, 176, 0);
    const actor = createNodeFromStencil('actor', 886, 191, 1);
    const right = createNodeFromStencil('gate', 1231, 176, 2);
    doc.nodes = [left, actor, right];
    doc.edges = [
      wire('in', left.id, actor.id, 'top'),
      wire('out', actor.id, right.id, 'top'),
      wire('back', right.id, actor.id, 'bottom'),
      wire('return', actor.id, left.id, 'bottom'),
    ];
    const routed = new Map(routeDiagramEdges(doc).map((e) => [e.id, e]));
    const inEnd = routed.get('in')!.endPoint;
    const outStart = routed.get('out')!.startPoint;
    // Apart on the head, the wire from the left on the left, and both still on the head (radius 12).
    const cx = actor.x + actor.width / 2;
    assert.ok(outStart[0] - inEnd[0] >= 12, `${inEnd[0]} vs ${outStart[0]}`);
    for (const end of [inEnd, outStart]) assert.ok(Math.abs(end[0] - cx) <= 10, `x ${end[0]}`);
    // The wires under the bottom stay apart too.
    assert.notDeepEqual(routed.get('back')!.endPoint, routed.get('return')!.startPoint);
  });
});

describe('Adjustable wire bend position', () => {
  it('moves the vertical segment of orthogonal and step Z-elbows and clamps within port bounds', () => {
    const doc = createBlankDocument();
    const src = createNodeFromStencil('core', 100, 100, 0);
    const dst = createNodeFromStencil('core', 600, 320, 1);
    doc.nodes = [src, dst];
    doc.edges = [
      {
        id: 'w-ortho',
        from: src.id,
        to: dst.id,
        sourcePort: 'right',
        targetPort: 'left',
        tone: 'blue',
        route: 'orthogonal',
        label: 'Flow',
        animated: false,
      },
      {
        id: 'w-step',
        from: src.id,
        to: dst.id,
        sourcePort: 'right',
        targetPort: 'left',
        tone: 'blue',
        route: 'step',
        label: '',
        animated: false,
      },
    ];

    const initial = routeDiagramEdges(doc);
    assert.equal(initial[0].bendHandle?.axis, 'x');
    const defaultX = initial[0].bendHandle!.defaultCoord;
    assert.equal(initial[0].bendHandle!.pos[0], defaultX);

    // Move left, keeping orthogonal geometry (not converted into quadratic curve)
    doc.edges[0].waypoint = [defaultX - 90, 290];
    doc.edges[1].waypoint = [defaultX + 90, 290];
    const moved = routeDiagramEdges(doc);
    assert.equal(moved[0].bendHandle!.pos[0], defaultX - 90);
    assert.ok(moved[0].pathD.includes(`Q ${defaultX - 90} `));
    assert.equal(moved[1].bendHandle!.pos[0], defaultX + 90);
    assert.ok(moved[1].pathD.includes(`L ${defaultX + 90} `));

    // Clamping past left/right port bounds
    doc.edges[0].waypoint = [-999, 290];
    doc.edges[1].waypoint = [9999, 290];
    const clamped = routeDiagramEdges(doc);
    assert.equal(clamped[0].bendHandle!.pos[0], clamped[0].bendHandle!.range[0]);
    assert.equal(clamped[1].bendHandle!.pos[0], clamped[1].bendHandle!.range[1]);

    // SVG export uses the moved bend position
    const svg = renderDiagramSvg(doc);
    assert.ok(svg.includes(`Q ${clamped[0].bendHandle!.range[0]} `));
  });

  it('moves the horizontal segment of vertical orthogonal elbows via waypoint', () => {
    const doc = createBlankDocument();
    const src = createNodeFromStencil('core', 100, 100, 0);
    const dst = createNodeFromStencil('core', 340, 500, 1);
    doc.nodes = [src, dst];
    doc.edges = [
      {
        id: 'w-vert',
        from: src.id,
        to: dst.id,
        sourcePort: 'bottom',
        targetPort: 'top',
        tone: 'blue',
        route: 'orthogonal',
        label: '',
        animated: false,
      },
    ];

    const initial = routeDiagramEdges(doc)[0];
    assert.equal(initial.bendHandle?.axis, 'y');
    const shiftedY = initial.bendHandle!.defaultCoord - 40;
    doc.edges[0].waypoint = [0, shiftedY];
    const moved = routeDiagramEdges(doc)[0];
    assert.equal(moved.bendHandle!.pos[1], shiftedY);
    assert.ok(moved.pathD.includes(`${shiftedY}`));
  });

  it('moves under and over U-loops vertically while clearing ports, and preserves auto curve waypoints', () => {
    const doc = createBlankDocument();
    const src = createNodeFromStencil('core', 100, 220, 0);
    const dst = createNodeFromStencil('core', 500, 220, 1);
    doc.nodes = [src, dst];
    doc.edges = [
      {
        id: 'w-under',
        from: src.id,
        to: dst.id,
        sourcePort: 'bottom',
        targetPort: 'bottom',
        tone: 'blue',
        route: 'under',
        label: '',
        animated: false,
        waypoint: [300, 520],
      },
      {
        id: 'w-over',
        from: src.id,
        to: dst.id,
        sourcePort: 'top',
        targetPort: 'top',
        tone: 'blue',
        route: 'over',
        label: '',
        animated: false,
        waypoint: [300, 80],
      },
      {
        id: 'w-auto',
        from: src.id,
        to: dst.id,
        sourcePort: 'right',
        targetPort: 'left',
        tone: 'blue',
        route: 'auto',
        label: '',
        animated: false,
        waypoint: [420, 160],
      },
    ];

    const [under, over, auto] = routeDiagramEdges(doc);
    assert.equal(under.bendHandle?.axis, 'y');
    assert.equal(under.bendHandle?.pos[1], 520);
    assert.ok(under.pathD.includes('L ') && under.pathD.includes('520'));
    assert.equal(over.bendHandle?.axis, 'y');
    assert.equal(over.bendHandle?.pos[1], 80);
    assert.ok(over.pathD.includes('L ') && over.pathD.includes('80'));

    // Auto curve still emits its quadratic waypoint curve with no bendHandle
    assert.equal(auto.bendHandle, undefined);
    assert.ok(auto.pathD.includes('420 160 Q'));
  });
});
