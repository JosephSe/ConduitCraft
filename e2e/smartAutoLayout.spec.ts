import { expect, test, type Page } from '@playwright/test';
import { dropFile, openLumenRelay, runPaletteCommand } from './helpers';

async function positions(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() => {
    const out: Record<string, string> = {};
    for (const el of document.querySelectorAll<HTMLElement>('.arch-node')) {
      out[el.dataset.nodeId ?? ''] = `${el.style.getPropertyValue('--nx')},${el.style.getPropertyValue('--ny')}`;
    }
    return out;
  });
}

async function assertNoNodeOverlaps(page: Page): Promise<void> {
  const boxes = await page.locator('.arch-node').evaluateAll((els) =>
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
}

test('smart auto-layout lazy-loads on first use, preserves zones, supports undo, and is idempotent', { tag: '@quick' }, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');

  const smartRequests: string[] = [];
  page.on('request', (r) => {
    if (/smartArrange/.test(r.url())) smartRequests.push(r.url());
  });

  await openLumenRelay(page);
  await expect(page.locator('.arch-node').first()).toBeVisible();
  expect(smartRequests, 'smartArrange is not loaded until Auto-Layout is run').toHaveLength(0);

  const zoneCount = await page.locator('.zone-banner').count();
  expect(zoneCount).toBeGreaterThan(0);
  const before = await positions(page);

  await runPaletteCommand(page, 'Auto-Layout Architecture');
  await expect(page.locator('.toast-item', { hasText: 'Applied auto-layout' })).toBeVisible();
  expect(smartRequests.length).toBeGreaterThan(0);

  await assertNoNodeOverlaps(page);
  await expect(page.locator('.zone-banner')).toHaveCount(zoneCount);

  // Running a second time recognizes the layout is already settled.
  await runPaletteCommand(page, 'Auto-Layout Architecture');
  await expect(page.locator('.toast-item', { hasText: 'Already arranged this way' })).toBeVisible();

  // One undo step puts every component back.
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => positions(page)).toEqual(before);
});

test('auto-layout preserves frames imported from Mermaid subgraphs and keeps members inside frames', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');

  const mermaid = `flowchart TD
    subgraph API Layer
      Gw[API Gateway] --> Auth{Auth Gate}
    end
    subgraph Data Layer
      DB[(Primary DB)]
      Cache[(Redis Cache)]
    end
    Gw -->|Read| Cache
    Auth -->|Write| DB`;

  await dropFile(page, 'framed.mmd', mermaid);
  await expect(page.locator('.arch-node')).toHaveCount(4);
  await expect(page.locator('.frame-box')).toHaveCount(2);

  const before = await positions(page);

  // Switch to LR via Auto-Layout and verify zero card overlaps and frame enclosure.
  await runPaletteCommand(page, 'Auto-Layout: Left-to-Right (LR)');
  await expect(page.locator('.toast-item', { hasText: 'Applied auto-layout (LR)' })).toBeVisible();
  await assertNoNodeOverlaps(page);
  await expect(page.locator('.frame-box')).toHaveCount(2);

  // Every card center sits inside one of the two frames and no two frames overlap.
  const geometry = await page.evaluate(() => {
    const frames = [...document.querySelectorAll<HTMLElement>('.frame-box')].map((f) => {
      const r = f.getBoundingClientRect();
      return { x: r.x, y: r.y, r: r.right, b: r.bottom };
    });
    const nodes = [...document.querySelectorAll<HTMLElement>('.arch-node')].map((n) => {
      const r = n.getBoundingClientRect();
      return { id: n.dataset.nodeId, cx: (r.left + r.right) / 2, cy: (r.top + r.bottom) / 2 };
    });
    return { frames, nodes };
  });
  expect(geometry.frames).toHaveLength(2);
  const [f0, f1] = geometry.frames;
  const framesOverlap = f0.x < f1.r && f0.r > f1.x && f0.y < f1.b && f0.b > f1.y;
  expect(framesOverlap).toBe(false);
  for (const n of geometry.nodes) {
    const insideAny = geometry.frames.some((f) => n.cx >= f.x && n.cx <= f.r && n.cy >= f.y && n.cy <= f.b);
    expect(insideAny, `node ${n.id} should sit inside its frame`).toBe(true);
  }

  // Undo restores exact prior layout.
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => positions(page)).toEqual(before);
});

test('smart auto-layout and ELK layered layout both refit user-grouped frames', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');

  await runPaletteCommand(page, 'Add Service / API Stencil');
  await runPaletteCommand(page, 'Add Service / API Stencil');
  await expect(page.locator('.arch-node')).toHaveCount(2);

  await page.keyboard.press('ControlOrMeta+a');
  await runPaletteCommand(page, 'Group into Frame');
  await expect(page.locator('.frame-box')).toHaveCount(1);

  const checkFrameEnclosesAll = async () => {
    await expect
      .poll(async () => {
        const geom = await page.evaluate(() => {
          const f = document.querySelector<HTMLElement>('.frame-box')!.getBoundingClientRect();
          const ns = [...document.querySelectorAll<HTMLElement>('.arch-node')].map((el) => el.getBoundingClientRect());
          return {
            frame: { l: f.left, r: f.right, t: f.top, b: f.bottom },
            nodes: ns.map((n) => ({ l: n.left, r: n.right, t: n.top, b: n.bottom })),
          };
        });
        return geom.nodes.every(
          (n) =>
            geom.frame.l <= n.l + 1 &&
            geom.frame.r >= n.r - 1 &&
            geom.frame.t <= n.t + 1 &&
            geom.frame.b >= n.b - 1,
        );
      })
      .toBe(true);
  };

  await runPaletteCommand(page, 'Auto-Layout Architecture');
  await expect(page.locator('.toast-item', { hasText: 'Applied auto-layout' })).toBeVisible();
  await checkFrameEnclosesAll();

  await runPaletteCommand(page, 'Layered (ELK)');
  await expect(page.locator('.toast-item', { hasText: 'in layers' })).toBeVisible();
  await checkFrameEnclosesAll();
});
