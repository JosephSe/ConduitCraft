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

  it('pulls late-joining feeders close to their target rank instead of piling at rank 0', () => {
    const { doc } = importMermaidOrBlueprint(`flowchart LR
      A[A] --> B[B] --> C[C] --> D[D] --> E[E]
      Vault[(Vault)] --> D
      Seed[Seed] --> Config[Config] --> E`);

    assertNoNodeOverlaps(doc, 'late-feeders');
    const byId = new Map(doc.nodes.map((n) => [n.id, n]));
    const a = byId.get('A')!;
    const b = byId.get('B')!;
    const c = byId.get('C')!;
    const d = byId.get('D')!;
    const vault = byId.get('Vault')!;
    const seed = byId.get('Seed')!;
    const config = byId.get('Config')!;

    assert.ok(vault.x > b.x, `Vault (${vault.x}) should sit past B (${b.x})`);
    assert.ok(
      Math.abs(vault.x - c.x) < Math.abs(vault.x - a.x),
      `Vault (${vault.x}) should be closer to C (${c.x}) than A (${a.x})`,
    );
    assert.ok(seed.x >= b.x, `Seed (${seed.x}) should be pulled past A to >= B (${b.x})`);
    assert.ok(Math.abs(config.x - d.x) <= 32, `Config (${config.x}) should align with D's rank (${d.x})`);
  });

  it('minimizes edge crossings across multi-layer tangles and cross-subgraph frames', () => {
    const { doc } = importMermaidOrBlueprint(`flowchart LR
      A1[A1] --> B2[B2]
      A2[A2] --> B1[B1]
      B1 --> C2[C2]
      B2 --> C1[C1]`);

    assertNoNodeOverlaps(doc, 'tangle');
    const byId = new Map(doc.nodes.map((n) => [n.id, n]));
    const noCross = (u1: string, v1: string, u2: string, v2: string) =>
      (byId.get(u1)!.y - byId.get(u2)!.y) * (byId.get(v1)!.y - byId.get(v2)!.y) >= 0;
    assert.ok(noCross('A1', 'B2', 'A2', 'B1'), 'layer 0->1 has zero crossings');
    assert.ok(noCross('B1', 'C2', 'B2', 'C1'), 'layer 1->2 has zero crossings');

    const crossFrames = importMermaidOrBlueprint(
      `flowchart TD
        subgraph Services
          Auth[Auth Service]
          Billing[Billing Service]
        end
        subgraph Data
          BillingDB[(Billing DB)]
          AuthDB[(Auth DB)]
        end
        Auth --> AuthDB
        Billing --> BillingDB`,
    ).doc;

    assertNoNodeOverlaps(crossFrames, 'cross-subgraph-frames');
    assertFramesClean(crossFrames, 'cross-subgraph-frames');
    const fMap = new Map(crossFrames.nodes.map((n) => [n.id, n]));
    assert.equal(
      fMap.get('Auth')!.x < fMap.get('Billing')!.x,
      fMap.get('AuthDB')!.x < fMap.get('BillingDB')!.x,
      'AuthDB and BillingDB reorder inside Data frame to match Auth and Billing and eliminate crossings',
    );
  });

  it('orders Yes/No branches semantically and keeps the happy-path spine straight', () => {
    const { doc } = importMermaidOrBlueprint(`flowchart TD
      Start([Start]) --> Check{Valid?}
      Check -->|No| Err[Log Error]
      Check -->|Yes| Step1[Step 1] --> Step2[Step 2] --> Step3[Step 3] --> Done([Done])`);

    assertNoNodeOverlaps(doc, 'yes-no-spine');
    const byId = new Map(doc.nodes.map((n) => [n.id, n]));
    const cx = (id: string) => byId.get(id)!.x + byId.get(id)!.width / 2;

    assert.ok(byId.get('Step1')!.x < byId.get('Err')!.x, 'Yes branch sits on primary/left side before No branch');
    assert.ok(Math.abs(cx('Step1') - cx('Step2')) <= 16, `Step1..Step2 spine aligned (${cx('Step1')} vs ${cx('Step2')})`);
    assert.ok(Math.abs(cx('Step2') - cx('Step3')) <= 16, `Step2..Step3 spine aligned (${cx('Step2')} vs ${cx('Step3')})`);
    assert.ok(Math.abs(cx('Step3') - cx('Done')) <= 16, `Step3..Done spine aligned (${cx('Step3')} vs ${cx('Done')})`);
  });

  it('separates disconnected workflows and isolated nodes cleanly into disjoint bands', () => {
    const { doc } = importMermaidOrBlueprint(`flowchart LR
      U([User]) --> API[API Gateway] --> DB[(Primary DB)]
      Cron[Nightly Cron] --> Worker[Batch Worker]
      NoteA[Audit Note]
      NoteB[Runbook]`);

    assertNoNodeOverlaps(doc, 'disconnected-workflows');
    const byId = new Map(doc.nodes.map((n) => [n.id, n]));
    const bandOf = (ids: string[]) => ({
      top: Math.min(...ids.map((id) => byId.get(id)!.y)),
      bottom: Math.max(...ids.map((id) => byId.get(id)!.y + byId.get(id)!.height)),
    });
    const mainBand = bandOf(['U', 'API', 'DB']);
    const secBand = bandOf(['Cron', 'Worker']);
    const isoBand = bandOf(['NoteA', 'NoteB']);

    assert.ok(
      mainBand.bottom < secBand.top || secBand.bottom < mainBand.top,
      'primary and secondary workflows occupy disjoint vertical bands',
    );
    assert.ok(
      mainBand.bottom < isoBand.top || isoBand.bottom < mainBand.top,
      'isolated nodes do not sit inside the primary workflow band',
    );
  });

  it('orders topological swimlanes with ungrouped entry on the left and ungrouped exit on the right', () => {
    const { doc } = importMermaidOrBlueprint(
      `flowchart LR
        User([User]) --> Auth
        subgraph Core
          Auth[Auth Service]
          Billing[Billing Service]
        end
        subgraph Storage
          OrdersDB[(Orders DB)]
          LedgerDB[(Ledger DB)]
        end
        Auth --> LedgerDB
        Billing --> OrdersDB
        OrdersDB --> Audit[Audit Log]`,
      { subgraphs: 'swimlanes' },
    );

    assertNoNodeOverlaps(doc, 'topo-swimlanes');
    assertZonesDisjoint(doc, 'topo-swimlanes');
    const byId = new Map(doc.nodes.map((n) => [n.id, n]));
    const coreZone = doc.zones.find((z) => z.id === 'Core')!;
    const storageZone = doc.zones.find((z) => z.id === 'Storage')!;
    const user = byId.get('User')!;
    const audit = byId.get('Audit')!;

    assert.ok(user.x + user.width < coreZone.x, `User (${user.x + user.width}) precedes Core (${coreZone.x})`);
    assert.ok(
      coreZone.x + coreZone.width < storageZone.x,
      `Core (${coreZone.x + coreZone.width}) precedes Storage (${storageZone.x})`,
    );
    assert.ok(audit.x > storageZone.x + storageZone.width, `Audit (${audit.x}) follows Storage (${storageZone.x + storageZone.width})`);
  });

  it('mirrors BT and RL subgraphs rendered as frames without frame overlap', () => {
    const bt = importMermaidOrBlueprint(`flowchart BT
      subgraph BottomGroup
        A[Bottom Node]
      end
      subgraph TopGroup
        B[Top Node]
      end
      A --> B`).doc;

    assertNoNodeOverlaps(bt, 'bt-frames');
    assertFramesClean(bt, 'bt-frames');
    assert.ok(bt.nodes.find((n) => n.id === 'A')!.y > bt.nodes.find((n) => n.id === 'B')!.y, 'A sits below B in BT');

    const rl = importMermaidOrBlueprint(
      `flowchart RL
        subgraph RightGroup
          A[Right Node]
        end
        subgraph LeftGroup
          B[Left Node]
        end
        A --> B`,
      { subgraphs: 'frames' },
    ).doc;

    assertNoNodeOverlaps(rl, 'rl-frames');
    assertFramesClean(rl, 'rl-frames');
    assert.ok(rl.nodes.find((n) => n.id === 'A')!.x > rl.nodes.find((n) => n.id === 'B')!.x, 'A sits right of B in RL');
  });

  it('expands LR horizontal layer gaps dynamically for long wire labels', () => {
    const { doc } = importMermaidOrBlueprint(`flowchart LR
      A[Gateway] -->|Validate JWT token & check scopes| B[Authorizer]`);

    assertNoNodeOverlaps(doc, 'long-label-gap');
    const a = doc.nodes.find((n) => n.id === 'A')!;
    const b = doc.nodes.find((n) => n.id === 'B')!;
    assert.ok(b.x - (a.x + a.width) >= 160, `gap (${b.x - (a.x + a.width)}) expanded for long wire label`);
  });

  it('places primary start node alone at rank 0 clear of passive data-store feeders in flat LR and TD flows', () => {
    const lr = importMermaidOrBlueprint(`flowchart LR
      HELIOS[(Helios)] --> Check[Run Check]
      PDS[(PDS)] --> Check
      Start([Application Received]) --> Check --> Done([Done])`).doc;
    assertNoNodeOverlaps(lr, 'start-clear-lr');
    const lrById = new Map(lr.nodes.map((n) => [n.id, n]));
    assert.ok(lrById.get('Start')!.x + lrById.get('Start')!.width < lrById.get('HELIOS')!.x, 'Start stands clear left of HELIOS');
    assert.ok(lrById.get('Start')!.x + lrById.get('Start')!.width < lrById.get('PDS')!.x, 'Start stands clear left of PDS');

    const td = importMermaidOrBlueprint(`flowchart TD
      HELIOS[(Helios)] --> Check[Run Check]
      PDS[(PDS)] --> Check
      Start([Application Received]) --> Check --> Done([Done])`).doc;
    assertNoNodeOverlaps(td, 'start-clear-td');
    const tdById = new Map(td.nodes.map((n) => [n.id, n]));
    assert.ok(tdById.get('Start')!.y + tdById.get('Start')!.height < tdById.get('HELIOS')!.y, 'Start stands clear above HELIOS');
    assert.ok(tdById.get('Start')!.y + tdById.get('Start')!.height < tdById.get('PDS')!.y, 'Start stands clear above PDS');
  });

  it('places the frame holding the starting point first in LR and TD despite external store feeders and return loops', () => {
    const mmd = (dir: 'LR' | 'TD') => `flowchart ${dir}
      subgraph FrameEE["Evidence & Enquiry"]
        EE1[Review Case] --> EE2[Communicate]
        EE2 --> PAR1
      end
      subgraph FrameDAP["DAP - Application Processing"]
        A([Application Received]) --> PAR1[+] --> C1[Helios checks] --> ENDPRINT([Passport Printed])
      end
      HELIOS[(Helios)] --> C1
      PDS[(PDS)] --> C1
      DAPDB[(DAP)] --> C1
      C1 --> EE1`;

    const lr = importMermaidOrBlueprint(mmd('LR'), { subgraphs: 'frames' }).doc;
    assertNoNodeOverlaps(lr, 'dap-lr');
    assertFramesClean(lr, 'dap-lr');
    const lrDap = lr.frames!.find((f) => f.title === 'DAP - Application Processing')!;
    const lrEe = lr.frames!.find((f) => f.title === 'Evidence & Enquiry')!;
    const lrHelios = lr.nodes.find((n) => n.id === 'HELIOS')!;
    const lrStart = lr.nodes.find((n) => n.id === 'A')!;
    const lrPar = lr.nodes.find((n) => n.id === 'PAR1')!;
    assert.ok(lrDap.x + lrDap.width <= lrEe.x, `LR: DAP frame (${lrDap.x + lrDap.width}) sits left of EE (${lrEe.x})`);
    assert.ok(lrDap.x + lrDap.width <= lrHelios.x, `LR: DAP frame stands clear left of HELIOS (${lrHelios.x})`);
    assert.ok(lrStart.x + lrStart.width <= lrPar.x, 'LR: Application Received sits first inside DAP');

    const td = importMermaidOrBlueprint(mmd('TD'), { subgraphs: 'frames' }).doc;
    assertNoNodeOverlaps(td, 'dap-td');
    assertFramesClean(td, 'dap-td');
    const tdDap = td.frames!.find((f) => f.title === 'DAP - Application Processing')!;
    const tdEe = td.frames!.find((f) => f.title === 'Evidence & Enquiry')!;
    const tdHelios = td.nodes.find((n) => n.id === 'HELIOS')!;
    const tdStart = td.nodes.find((n) => n.id === 'A')!;
    const tdPar = td.nodes.find((n) => n.id === 'PAR1')!;
    assert.ok(tdDap.y + tdDap.height <= tdEe.y, `TD: DAP frame (${tdDap.y + tdDap.height}) sits above EE (${tdEe.y})`);
    assert.ok(tdDap.y + tdDap.height <= tdHelios.y, `TD: DAP frame stands clear above HELIOS (${tdHelios.y})`);
    assert.ok(tdStart.y + tdStart.height <= tdPar.y, 'TD: Application Received sits first inside DAP');
  });
});
