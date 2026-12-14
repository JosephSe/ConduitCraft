import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { importMermaidOrBlueprint, serializeToBlueprintMarkdown } from '../src/core/parser.ts';
import { routeDiagramEdges } from '../src/core/layout.ts';
import type { DiagramDocument } from '../src/types.ts';

function assertNoNodeOverlaps(doc: DiagramDocument, label: string): void {
  for (let i = 0; i < doc.nodes.length; i++) {
    const a = doc.nodes[i];
    assert.ok(Number.isFinite(a.x) && Number.isFinite(a.y), `${label}: finite coords on ${a.id}`);
    assert.ok(a.x >= 0 && a.y >= 0, `${label}: non-negative coords on ${a.id}`);
    assert.ok(a.x + a.width <= doc.stageWidth, `${label}: ${a.id} within stageWidth`);
    assert.ok(a.y + a.height <= doc.stageHeight, `${label}: ${a.id} within stageHeight`);
    for (let j = i + 1; j < doc.nodes.length; j++) {
      const b = doc.nodes[j];
      const overlapX = a.x < b.x + b.width + 8 && a.x + a.width + 8 > b.x;
      const overlapY = a.y < b.y + b.height + 8 && a.y + a.height + 8 > b.y;
      assert.ok(!(overlapX && overlapY), `${label}: nodes ${a.id} and ${b.id} overlap`);
    }
  }
}

function assertZonesDisjoint(doc: DiagramDocument, label: string): void {
  const sorted = [...doc.zones].sort((a, b) => a.x - b.x);
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    assert.ok(
      prev.x + prev.width <= curr.x,
      `${label}: zone "${prev.title}" (${prev.x}..${prev.x + prev.width}) overlaps "${curr.title}" (${curr.x})`,
    );
  }
}

function assertFramesClean(doc: DiagramDocument, label: string): void {
  const frames = doc.frames ?? [];
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    if (f.parentId) {
      const parent = frames.find((p) => p.id === f.parentId)!;
      assert.ok(parent, `${label}: parent frame ${f.parentId} exists`);
      assert.ok(
        f.x >= parent.x && f.y >= parent.y && f.x + f.width <= parent.x + parent.width && f.y + f.height <= parent.y + parent.height,
        `${label}: child frame ${f.title} sits inside ${parent.title}`,
      );
    }
    for (let j = i + 1; j < frames.length; j++) {
      const g = frames[j];
      if ((f.parentId ?? null) !== (g.parentId ?? null)) continue;
      const ox = f.x < g.x + g.width && f.x + f.width > g.x;
      const oy = f.y < g.y + g.height && f.y + f.height > g.y;
      assert.ok(!(ox && oy), `${label}: sibling frames "${f.title}" and "${g.title}" overlap`);
    }
  }
}

describe('Mermaid layout and spatial invariants', () => {
  it('lays out forward dotted (-.->) chains monotonically instead of piling them at rank 0', () => {
    const { doc } = importMermaidOrBlueprint(`flowchart LR
      A[Client] -.-> B[API]
      B -.-> C[Worker]
      C -.-> D[DB]`);

    assertNoNodeOverlaps(doc, 'forward-dotted');
    const xs = ['A', 'B', 'C', 'D'].map((id) => doc.nodes.find((n) => n.id === id)!.x);
    assert.ok(xs[0] < xs[1] && xs[1] < xs[2] && xs[2] < xs[3], `expected monotonic X: ${xs.join(', ')}`);
  });

  it('keeps backward rejection dotted edges from inflating ranks while respecting forward flow', () => {
    const { doc } = importMermaidOrBlueprint(`flowchart TD
      A([Start]) --> B{Check?}
      B -.->|Retry| A
      B -->|OK| C([End])`);

    assertNoNodeOverlaps(doc, 'retry-flowchart');
    const a = doc.nodes.find((n) => n.id === 'A')!;
    const b = doc.nodes.find((n) => n.id === 'B')!;
    const c = doc.nodes.find((n) => n.id === 'C')!;
    assert.ok(a.y < b.y && b.y < c.y, 'Start -> Check -> End flows top to bottom');
  });

  it('prevents overlapping swimlane zones in parallel and interleaved LR subgraphs', () => {
    const { doc } = importMermaidOrBlueprint(
      `flowchart LR
        subgraph Auth Layer
          A[Login]
        end
        subgraph db_layer [Database Layer]
          B[(DB)]
        end
        subgraph "Cache Layer"
          C[Redis]
        end
        A --> B
        A --> C`,
      { subgraphs: 'swimlanes' },
    );

    assertNoNodeOverlaps(doc, 'parallel-swimlanes');
    assertZonesDisjoint(doc, 'parallel-swimlanes');
  });

  it('packs TD subgraphs cleanly into non-overlapping frames by default and non-overlapping swimlanes when requested', () => {
    const src = `flowchart TD
      subgraph Cloud [AWS Cloud]
        subgraph VPC [Production VPC]
          A[ALB] --> B[ECS]
          B --> C[(RDS)]
        end
        D[S3]
      end
      E[Client] --> A
      B --> D`;

    const asFrames = importMermaidOrBlueprint(src).doc;
    assert.equal(asFrames.zones.length, 0);
    assert.ok((asFrames.frames?.length ?? 0) === 2);
    assertNoNodeOverlaps(asFrames, 'td-nested-frames');
    assertFramesClean(asFrames, 'td-nested-frames');

    const asSwimlanes = importMermaidOrBlueprint(src, { subgraphs: 'swimlanes' }).doc;
    assertNoNodeOverlaps(asSwimlanes, 'td-swimlanes');
  });

  it('respects RL and BT flow directions', () => {
    const rl = importMermaidOrBlueprint('flowchart RL\n  A[Source] --> B[Target]').doc;
    assert.ok(rl.nodes.find((n) => n.id === 'A')!.x > rl.nodes.find((n) => n.id === 'B')!.x);

    const bt = importMermaidOrBlueprint('flowchart BT\n  A[Bottom] --> B[Top]').doc;
    assert.ok(bt.nodes.find((n) => n.id === 'A')!.y > bt.nodes.find((n) => n.id === 'B')!.y);
  });

  it('routes all wires cleanly and round-trips through Blueprint Markdown without new warnings', () => {
    const { doc } = importMermaidOrBlueprint(`flowchart TD
      Start([Start]) --> Auth["API & Auth"]
      Auth --> Check{Valid?}
      Check -->|Yes| Save[(DB)]
      Check -->|No| End([End])`);

    const routed = routeDiagramEdges(doc);
    assert.equal(routed.length, doc.edges.length);
    for (const r of routed) {
      assert.ok(r.pathD.startsWith('M '), 'valid SVG path');
      assert.ok(Number.isFinite(r.startPoint[0]) && Number.isFinite(r.endPoint[0]));
    }

    const md = serializeToBlueprintMarkdown(doc);
    const again = importMermaidOrBlueprint(md);
    assert.equal(again.issues.filter((i) => i.level !== 'info').length, 0);
    assert.equal(again.doc.nodes.length, doc.nodes.length);
    assert.equal(again.doc.edges.length, doc.edges.length);
  });
});
