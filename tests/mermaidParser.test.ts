import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { importMermaidOrBlueprint } from '../src/core/parser.ts';

const problemsOf = (issues: readonly { level: string }[]) => issues.filter((i) => i.level !== 'info');

describe('Mermaid parser fixes', () => {
  it('handles semicolons, multi-statement lines, and unquoted multi-word subgraphs', () => {
    const src = `flowchart TD
      subgraph User Auth Flow
        A[Start];
        B[Login Page];
        C{Valid Credentials?};
      end
      subgraph Backend Services
        D[(User DB)]
        E[Token Service]
      end
      A --> B;
      B --> C;
      C -->|Yes| E;
      C -->|No| B;
      E --> D;`;

    const { doc, issues } = importMermaidOrBlueprint(src);
    assert.deepEqual(problemsOf(issues), []);
    assert.equal(doc.nodes.length, 5);
    assert.equal(doc.edges.length, 5);
    assert.equal(doc.nodes.find((n) => n.id === 'A')?.title, 'Start');
    assert.equal(doc.nodes.find((n) => n.id === 'B')?.title, 'Login Page');
    assert.equal(doc.nodes.find((n) => n.id === 'D')?.kind, 'store');
    assert.deepEqual(
      (doc.frames ?? []).map((f) => f.title).sort(),
      ['Backend Services', 'User Auth Flow'],
    );
  });

  it('splits multi-statement lines without dropping edges or nodes', () => {
    const { doc, issues } = importMermaidOrBlueprint('flowchart LR\n  E[Five]; F[Six]; E --> F');
    assert.deepEqual(problemsOf(issues), []);
    assert.deepEqual(doc.nodes.map((n) => [n.id, n.title]), [
      ['E', 'Five'],
      ['F', 'Six'],
    ]);
    assert.deepEqual(doc.edges.map((e) => `${e.from}->${e.to}`), ['E->F']);
  });

  it('preserves &, -->, brackets, and pipes inside quoted/bracketed labels', () => {
    const src = `flowchart LR
      A["API Gateway (REST & gRPC)"] --> B["Auth [OAuth2 / JWT]"]
      B -->|Checks & Validates| C{"Valid (200 OK)?"}
      C -- "Yes -> Allow" --> D["Service A & B"]
      C -- "No -> 401" --> E["Error (401/403)"]
      D -->|"Yes | Maybe"| F["a --> b"]`;

    const { doc, issues } = importMermaidOrBlueprint(src);
    assert.deepEqual(problemsOf(issues), []);
    assert.equal(doc.nodes.length, 6);
    assert.equal(doc.edges.length, 5);
    assert.equal(doc.nodes.find((n) => n.id === 'A')?.title, 'API Gateway (REST & gRPC)');
    assert.equal(doc.nodes.find((n) => n.id === 'B')?.title, 'Auth [OAuth2 / JWT]');
    assert.equal(doc.nodes.find((n) => n.id === 'D')?.title, 'Service A & B');
    assert.equal(doc.nodes.find((n) => n.id === 'F')?.title, 'a --> b');
    assert.equal(doc.edges[2].label, 'Yes -> Allow');
    assert.equal(doc.edges[4].label, 'Yes | Maybe');
  });

  it('does not swallow nodes named End or end as subgraph terminators', () => {
    const src = `flowchart TD
      Start([Start]) --> Process[Do Work]
      Process --> End([End])
      End --> Cleanup[Cleanup]
      end_step[End Step] --> ok[OK]`;

    const { doc, issues } = importMermaidOrBlueprint(src);
    assert.deepEqual(problemsOf(issues), []);
    assert.equal(doc.nodes.find((n) => n.id === 'End')?.title, 'End');
    assert.equal(doc.nodes.find((n) => n.id === 'End')?.shape, 'pill');
    assert.ok(doc.edges.some((e) => e.from === 'Process' && e.to === 'End'));
    assert.ok(doc.edges.some((e) => e.from === 'End' && e.to === 'Cleanup'));
  });

  it('supports variable-length, circle/cross, bidirectional, inline-hyphenated, and invisible arrows', () => {
    const src = `flowchart LR
      A ----> B
      B ---x C
      C ---o D
      D ~~~ E
      E -..-> F
      F ===> G
      G -- read-only --> H
      H -. v1.2 .-> I
      I o--o J
      J x--x K`;

    const { doc, issues } = importMermaidOrBlueprint(src);
    assert.deepEqual(problemsOf(issues), []);
    assert.equal(doc.nodes.length, 11);
    // ~~~ is layout-only (invisible), leaving 9 visible wires
    assert.equal(doc.edges.length, 9);
    assert.equal(doc.edges.find((e) => e.from === 'G' && e.to === 'H')?.label, 'read-only');
    assert.equal(doc.edges.find((e) => e.from === 'H' && e.to === 'I')?.label, 'v1.2');
    assert.equal(doc.edges.find((e) => e.from === 'I' && e.to === 'J')?.flow, 'both');
    assert.equal(doc.edges.find((e) => e.from === 'J' && e.to === 'K')?.flow, 'both');
    // D and E should still be ordered left-to-right by the invisible link
    const d = doc.nodes.find((n) => n.id === 'D')!;
    const eNode = doc.nodes.find((n) => n.id === 'E')!;
    assert.ok(d.x < eNode.x);
  });

  it('strips trailing %% comments, multi-line %%{init}%% blocks, and joins multi-line quoted labels', () => {
    const src = `%%{
  init: {
    "theme": "dark",
    "flowchart": { "curve": "basis" }
  }
}%%
flowchart TD
  A["Line 1
Line 2"] --> B[Next] %% trailing comment
  B[Next] --> C["Has | pipe"]`;

    const { doc, issues } = importMermaidOrBlueprint(src);
    assert.deepEqual(problemsOf(issues), []);
    assert.equal(doc.nodes.length, 3);
    const nodeA = doc.nodes.find((n) => n.id === 'A')!;
    assert.equal(nodeA.title, 'Line 1');
    assert.equal(nodeA.subtitle, 'Line 2');
    assert.equal(doc.nodes.find((n) => n.id === 'B')?.title, 'Next');
    assert.equal(doc.nodes.find((n) => n.id === 'C')?.title, 'Has | pipe');
  });

  it('resolves classDef declared at bottom, multi-index linkStyle, and subgraph styles without phantom nodes', () => {
    const src = `flowchart LR
      subgraph sg1 [Auth]
        A[Service A]:::highlight --> B[Service B]
      end
      B --> C[Service C]
      C --> D[Service D]
      classDef highlight fill:#f43f5e,stroke:#333
      classDef sgTone fill:#10b981
      linkStyle 0,1 stroke:#10b981,stroke-width:2px
      style sg1 fill:#8b5cf6`;

    const { doc, issues } = importMermaidOrBlueprint(src);
    assert.deepEqual(problemsOf(issues), []);
    assert.equal(doc.nodes.some((n) => n.id === 'sg1'), false, 'style sg1 must not create a phantom node');
    assert.equal(doc.nodes.find((n) => n.id === 'A')?.accent, 'rose');
    assert.equal(doc.edges[0].tone, 'emerald');
    assert.equal(doc.edges[1].tone, 'emerald');
  });

  it('does not misparse [(First) and (Second)] as a cylinder or ((One) or (Two)) as a circle', () => {
    const src = `flowchart LR
      A[(First) and (Second)] --> B((One) or (Two))`;

    const { doc, issues } = importMermaidOrBlueprint(src);
    assert.deepEqual(problemsOf(issues), []);
    const a = doc.nodes.find((n) => n.id === 'A')!;
    const b = doc.nodes.find((n) => n.id === 'B')!;
    assert.equal(a.kind, 'service');
    assert.equal(a.title, '(First) and (Second)');
    assert.equal(b.kind, 'bus');
    assert.equal(b.shape, 'rounded');
    assert.equal(b.title, '(One) or (Two)');
  });

  it('parses Mermaid v11 @{ shape, label }, markdown strings, HTML entities, accTitle/accDescr, and bare flowchart', () => {
    const src = `flowchart
      accTitle: Order Processing Flow
      accDescr {
        Multi-line accessibility description
      }
      A@{ shape: cyl, label: "Orders DB" } --> B["\`**Bold** &amp; Ready\`"]
      B --> C["#quot;Quoted#quot;"]`;

    const { doc, issues } = importMermaidOrBlueprint(src);
    assert.deepEqual(problemsOf(issues), []);
    assert.equal(doc.title, 'Order Processing Flow');
    assert.equal(doc.direction, 'TD');
    assert.equal(doc.nodes.some((n) => n.id === 'flowchart'), false);
    assert.equal(doc.nodes.find((n) => n.id === 'A')?.kind, 'store');
    assert.equal(doc.nodes.find((n) => n.id === 'A')?.title, 'Orders DB');
    assert.equal(doc.nodes.find((n) => n.id === 'B')?.title, 'Bold & Ready');
    assert.equal(doc.nodes.find((n) => n.id === 'C')?.title, '"Quoted"');
  });

  it('keeps subgraph-local direction isolated from the document direction', () => {
    const src = `flowchart TD
      subgraph sg1 [Frontend]
        direction LR
        A[Web] --> B[Mobile]
      end
      subgraph sg2 [Backend]
        C[API] --> D[Worker]
      end
      A --> C`;

    const { doc, issues } = importMermaidOrBlueprint(src);
    assert.deepEqual(problemsOf(issues), []);
    assert.equal(doc.direction, 'TD');
    const a = doc.nodes.find((n) => n.id === 'A')!;
    const b = doc.nodes.find((n) => n.id === 'B')!;
    assert.ok(a.x < b.x, 'inner subgraph direction LR places Web left of Mobile');
    const sg1 = doc.frames!.find((f) => f.title === 'Frontend')!;
    const sg2 = doc.frames!.find((f) => f.title === 'Backend')!;
    assert.ok(sg1.y + sg1.height <= sg2.y, 'TD document stacks Frontend above Backend');
  });

  it('rejects non-flowchart Mermaid diagrams cleanly with an error instead of garbage nodes', () => {
    for (const sample of [
      'sequenceDiagram\n  Alice->>Bob: Hello\n  Bob-->>Alice: Hi',
      'classDiagram\n  Animal <|-- Duck',
      'stateDiagram-v2\n  [*] --> Active',
      'erDiagram\n  CUSTOMER ||--o{ ORDER : places',
      'gantt\n  title Plan\n  section A\n  Task :a1, 2024-01-01, 3d',
    ]) {
      const { doc, issues } = importMermaidOrBlueprint(sample);
      assert.equal(doc.nodes.length, 0);
      assert.ok(issues.some((i) => i.level === 'error' && i.code === 'unsupported-mermaid-type'));
    }
  });

  it('reports isMermaidOnly accurately for Mermaid vs Blueprint YAML inputs', () => {
    const plain = importMermaidOrBlueprint('flowchart LR\n  A[Start] --> B[End]');
    assert.equal(plain.isMermaidOnly, true);

    const titled = importMermaidOrBlueprint('---\ntitle: Checkout\n---\nflowchart TD\n  A[Start] --> B[End]');
    assert.equal(titled.isMermaidOnly, true);

    const blueprint = importMermaidOrBlueprint('---\ntitle: Blueprint\nnodes:\n  a:\n    title: Service A\n---\nflowchart LR\n  a --> b');
    assert.equal(blueprint.isMermaidOnly, false);

    const multipage = importMermaidOrBlueprint('---\ntitle: Multi\npages:\n  - title: Page 2\n    nodes: []\n---\nflowchart LR\n  a --> b');
    assert.equal(multipage.isMermaidOnly, false);
  });

  it('honors defaultDiagramKind: flowchart without overriding explicit architecture YAML', () => {
    const linear = importMermaidOrBlueprint('flowchart LR\n  A[Redis Cache] --> B[Step Two]', { defaultDiagramKind: 'flowchart' });
    assert.equal(linear.doc.diagramKind, 'flowchart');
    assert.equal(linear.openedAsFlowchart, false);
    assert.equal(linear.doc.nodes[0].shape, 'rounded');

    const explicitArch = importMermaidOrBlueprint('---\ndiagramKind: architecture\n---\nflowchart LR\n  A --> B', {
      defaultDiagramKind: 'flowchart',
    });
    assert.equal(explicitArch.doc.diagramKind, undefined);
  });
});
