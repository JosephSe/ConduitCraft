import { expect, test } from '@playwright/test';
import { dropFile, openLumenRelay, runPaletteCommand } from './helpers';

test('imports complex Mermaid via Code Dialog with zero false warnings and no overlapping nodes', async ({ page }) => {
  await page.goto('/');
  await runPaletteCommand(page, 'paste mermaid');
  await expect(page.locator('#code-dialog')).toBeVisible();

  const mermaid = `flowchart LR
    subgraph Auth Layer
      Start([Start]):::entry --> Gateway["API Gateway (REST & gRPC)"];
      Gateway -->|Checks & Validates| Auth{Auth OK?};
    end
    Auth -- "Yes -> Allow" --> Worker[Async Worker];
    Worker -.-> DB[(Orders DB)];
    Auth -->|No| End([End]):::danger;
    classDef entry fill:#10b981;
    classDef danger fill:#f43f5e;
    style Auth fill:#8b5cf6;`;

  await page.locator('#code-sync-textarea').fill(mermaid);
  await page.locator('#btn-apply-code').click();
  await expect(page.locator('#code-dialog')).toBeHidden();

  const nodes = page.locator('.arch-node');
  await expect(nodes).toHaveCount(6);
  await expect(page.locator('.conduit-group')).toHaveCount(5);

  const toastText = await page.locator('#toast-container').textContent();
  expect(toastText).not.toContain('with warnings');

  // Verify no two rendered node boxes overlap in screen coordinates
  const boxes = await nodes.evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { id: el.getAttribute('data-node-id'), x: r.x, y: r.y, w: r.width, h: r.height };
    }),
  );
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const overlap = a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
      expect(overlap, `nodes ${a.id} and ${b.id} must not overlap`).toBe(false);
    }
  }
});

test('keeps existing pages intact when importing Mermaid while on a second page', async ({ page }) => {
  await page.goto('/');
  await page.locator('#page-add').click();
  await page.getByRole('menuitem', { name: 'New architecture page' }).click();
  const tabs = page.locator('#page-tabs [role="tab"]');
  await expect(tabs).toHaveCount(2);
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');

  await runPaletteCommand(page, 'paste mermaid');
  await page.locator('#code-sync-textarea').fill('flowchart LR\n  Web[Web] --> API[API]\n  API --> DB[(DB)]');
  await page.locator('#btn-apply-code').click();
  await expect(page.locator('#code-dialog')).toBeHidden();

  await expect(page.locator('.arch-node')).toHaveCount(3);
  await expect(page.locator('.conduit-group')).toHaveCount(2);
  await expect(tabs).toHaveCount(2);
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
  await tabs.nth(0).click();
  await expect(page.locator('.arch-node')).toHaveCount(0);
});

test('drops a TD .mmd file with subgraphs as non-overlapping frames', async ({ page }) => {
  await page.goto('/');
  const mmd = `flowchart TD
    subgraph Frontend
      Web[Web App] --> BFF[Edge BFF]
    end
    subgraph Backend
      API[Core API] --> DB[(Primary DB)]
    end
    BFF --> API`;

  await dropFile(page, 'service-flow.mmd', mmd);
  await expect(page.locator('.arch-node')).toHaveCount(4);
  await expect(page.locator('.frame-box')).toHaveCount(2);
  await expect(page.locator('.zone-banner')).toHaveCount(0);

  const frames = await page.locator('.frame-box').evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    }),
  );
  expect(frames).toHaveLength(2);
  const overlap =
    frames[0].x < frames[1].x + frames[1].w &&
    frames[0].x + frames[0].w > frames[1].x &&
    frames[0].y < frames[1].y + frames[1].h &&
    frames[0].y + frames[0].h > frames[1].y;
  expect(overlap).toBe(false);
});

test('rejects unsupported Mermaid diagram types without corrupting the canvas', async ({ page }) => {
  await page.goto('/');
  await runPaletteCommand(page, 'Add Service / API Stencil');
  await expect(page.locator('.arch-node')).toHaveCount(1);

  await runPaletteCommand(page, 'paste mermaid');
  await page.locator('#code-sync-textarea').fill('sequenceDiagram\n  Alice->>Bob: Hi\n  Bob-->>Alice: Hello');
  await page.locator('#btn-apply-code').click();

  await expect(page.locator('#code-dialog')).toBeVisible();
  await expect(page.locator('#code-sync-diagnostics')).toContainText('not supported');
  await page.keyboard.press('Escape');
  await expect(page.locator('.arch-node')).toHaveCount(1);
});

test('live code pane converts pasted Mermaid cleanly', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('ControlOrMeta+/');
  const area = page.locator('#code-area');
  await expect(area).toBeVisible();

  await area.fill('flowchart LR\n  A[Ingress];\n  B[Worker];\n  A -->|Dispatch| B;');
  await expect(page.locator('.arch-node')).toHaveCount(2, { timeout: 5000 });
  await expect(page.locator('.conduit-group')).toHaveCount(1);
  await expect(page.locator('#code-status')).toHaveText('In step with the canvas.');
});

test('arranges complex Mermaid architecture logically with aligned spine and zero overlaps', async ({ page }) => {
  await page.goto('/');
  await runPaletteCommand(page, 'paste mermaid');
  await expect(page.locator('#code-dialog')).toBeVisible();

  const mermaid = `flowchart TD
    Client([Web Client]) --> Gate{Auth Check?}
    Gate -->|No| Reject([HTTP 403])
    Gate -->|Yes| API[Order API]
    API -->|Validate JWT token & check scopes| Ledger[(Ledger DB)]
    subgraph Core Services
      API
      Queue[[Event Bus]]
    end
    API --> Queue
    Vault[(Secret Vault)] --> Ledger
    Queue --> Notify[Notifier]`;

  await page.locator('#code-sync-textarea').fill(mermaid);
  await page.locator('#btn-apply-code').click();
  await expect(page.locator('#code-dialog')).toBeHidden();

  const nodes = page.locator('.arch-node');
  await expect(nodes).toHaveCount(8);
  await expect(page.locator('#toast-container')).not.toContainText('with warnings');

  const boxes = await nodes.evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return {
        id: el.getAttribute('data-node-id') ?? '',
        x: r.x,
        y: r.y,
        w: r.width,
        h: r.height,
        cx: r.x + r.width / 2,
      };
    }),
  );

  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const overlap = a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
      expect(overlap, `nodes ${a.id} and ${b.id} must not overlap`).toBe(false);
    }
  }

  const byId = new Map(boxes.map((b) => [b.id, b]));
  const client = byId.get('Client')!;
  const gate = byId.get('Gate')!;
  const api = byId.get('API')!;
  const reject = byId.get('Reject')!;
  const ledger = byId.get('Ledger')!;
  const vault = byId.get('Vault')!;

  expect(client.y).toBeLessThan(gate.y);
  expect(gate.y).toBeLessThan(api.y);
  expect(api.y).toBeLessThan(ledger.y);
  expect(vault.y).toBeGreaterThan(gate.y);
  expect(api.cx).toBeLessThan(reject.cx);
});

test('dropping a .mmd flowchart onto Page 2 populates Page 2 without removing it or overwriting Page 1', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/');
  await openLumenRelay(page);

  const page1Count = await page.locator('.arch-node').count();
  expect(page1Count).toBeGreaterThan(2);

  await page.locator('#page-add').click();
  await page.getByRole('menuitem', { name: 'New flowchart page' }).click();

  const tabs = page.locator('#page-tabs [role="tab"]');
  await expect(tabs).toHaveCount(2);
  await expect(tabs.nth(1)).toHaveText('Page 2');
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-diagram-kind', 'flowchart');
  await expect(page.locator('.arch-node')).toHaveCount(0);

  const mermaid = `flowchart TD
  Start([Begin]) --> Check{Valid?}
  Check -->|Yes| Process[Handle Order]
  Check -->|No| Fail([Reject])`;
  await dropFile(page, 'checkout.mmd', mermaid);

  await expect(tabs).toHaveCount(2);
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-diagram-kind', 'flowchart');
  await expect(page.locator('.arch-node')).toHaveCount(4);
  await expect(page.locator('.arch-node', { hasText: 'Handle Order' })).toBeVisible();

  // Page 1 remains intact
  await tabs.nth(0).click();
  await expect(tabs.nth(0)).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-diagram-kind', 'architecture');
  await expect(page.locator('.arch-node')).toHaveCount(page1Count);

  // Page 2 keeps its imported flowchart, and Ctrl+Z undoes back to empty Page 2
  await tabs.nth(1).click();
  await expect(page.locator('.arch-node')).toHaveCount(4);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(tabs).toHaveCount(2);
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.arch-node')).toHaveCount(0);
});

test('pasting Mermaid in the Blueprint dialog while on Page 2 replaces only Page 2', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/');
  await openLumenRelay(page);

  const page1Count = await page.locator('.arch-node').count();
  await page.locator('#page-add').click();
  await page.getByRole('menuitem', { name: 'New flowchart page' }).click();

  const tabs = page.locator('#page-tabs [role="tab"]');
  await expect(tabs).toHaveCount(2);
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');

  await runPaletteCommand(page, 'paste mermaid');
  await expect(page.locator('#code-dialog')).toBeVisible();
  await page.locator('#code-sync-textarea').fill('flowchart LR\n  A[Step One] --> B[Step Two] --> C[Done]');
  await page.locator('#btn-apply-code').click();
  await expect(page.locator('#code-dialog')).toBeHidden();

  await expect(tabs).toHaveCount(2);
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-diagram-kind', 'flowchart');
  await expect(page.locator('.arch-node')).toHaveCount(3);

  await tabs.nth(0).click();
  await expect(page.locator('.arch-node')).toHaveCount(page1Count);

  await tabs.nth(1).click();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.arch-node')).toHaveCount(0);
});
