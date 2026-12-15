import { expect, test, type Page } from '@playwright/test';
import { openLumenRelay } from './helpers';

async function open(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await openLumenRelay(page);
  await expect(page.locator('.arch-node').first()).toBeVisible();
  await page.locator('#canvas-viewport').click({ position: { x: 4, y: 4 } });
}

interface BoxRect {
  id: string;
  x: number;
  y: number;
  right: number;
  bottom: number;
}

async function visibleNodes(page: Page): Promise<BoxRect[]> {
  return page.evaluate(() => {
    const vp = document.getElementById('canvas-viewport')!.getBoundingClientRect();
    const out: BoxRect[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('.arch-node')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.right < vp.left + 12 || r.left > vp.right - 12 || r.bottom < vp.top + 12 || r.top > vp.bottom - 12) continue;
      out.push({ id: el.dataset.node!, x: r.x, y: r.y, right: r.right, bottom: r.bottom });
    }
    return out;
  });
}

async function emptyPointNear(page: Page, targetX: number, targetY: number): Promise<{ x: number; y: number }> {
  return page.evaluate(
    ({ tx, ty }) => {
      const vp = document.getElementById('canvas-viewport')!.getBoundingClientRect();
      const blocked = '.arch-node, .zone-banner, .blueprint-spec, .conduit-hit, .conduit-badge-hit, .frame-title-bar, [data-island], button';
      for (let rad = 0; rad <= 120; rad += 12) {
        for (const [dx, dy] of [
          [-rad, -rad],
          [rad, -rad],
          [-rad, rad],
          [rad, rad],
          [0, -rad],
          [-rad, 0],
        ]) {
          const x = Math.max(vp.left + 8, Math.min(vp.right - 8, tx + dx));
          const y = Math.max(vp.top + 8, Math.min(vp.bottom - 8, ty + dy));
          const el = document.elementFromPoint(x, y);
          if (el && document.getElementById('canvas-viewport')!.contains(el) && !el.closest(blocked)) {
            return { x, y };
          }
        }
      }
      return { x: vp.left + 6, y: vp.top + 6 };
    },
    { tx: targetX, ty: targetY },
  );
}

const selectedNodeIds = (page: Page) =>
  page.locator('.arch-node .node-select-hit[aria-pressed="true"]').evaluateAll((els) =>
    els.map((e) => e.closest<HTMLElement>('.arch-node')!.dataset.node!),
  );

test('plain drag on the canvas shows a marquee box and selects items underneath, including reverse drags', { tag: '@quick' }, async ({ page }) => {
  await open(page);
  const nodes = await visibleNodes(page);
  expect(nodes.length).toBeGreaterThanOrEqual(2);
  nodes.sort((a, b) => a.x - b.x || a.y - b.y);
  const a = nodes[0];
  const b = nodes[1];

  const start = await emptyPointNear(page, Math.min(a.x, b.x) - 12, Math.min(a.y, b.y) - 12);
  const end = await emptyPointNear(page, Math.max(a.right, b.right) + 12, Math.max(a.bottom, b.bottom) + 12);

  // Forward drag without Shift
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 10 });
  await expect(page.locator('#marquee-box')).toBeVisible();
  await page.mouse.up();
  await expect(page.locator('#marquee-box')).toBeHidden();

  const forwardSelected = await selectedNodeIds(page);
  expect(forwardSelected).toEqual(expect.arrayContaining([a.id, b.id]));

  // Clear selection with a plain click on bare canvas (marquee box stays hidden)
  await page.locator('#canvas-viewport').click({ position: { x: 4, y: 4 } });
  await expect(page.locator('#marquee-box')).toBeHidden();
  expect(await selectedNodeIds(page)).toEqual([]);

  // Reverse drag (bottom-right to top-left)
  await page.mouse.move(end.x, end.y);
  await page.mouse.down();
  await page.mouse.move(start.x, start.y, { steps: 10 });
  await expect(page.locator('#marquee-box')).toBeVisible();
  await page.mouse.up();
  expect(await selectedNodeIds(page)).toEqual(expect.arrayContaining([a.id, b.id]));
});

test('marquee drag selects both components and text/note cards under the drag area', async ({ page }) => {
  await open(page);
  // Add a text label near the first visible node
  const first = (await visibleNodes(page))[0];
  const labelSpot = await emptyPointNear(page, first.right + 40, first.y + 10);
  await page.locator('[data-rail-tool="text"]').click();
  await page.mouse.click(labelSpot.x, labelSpot.y);
  await page.keyboard.type('Marquee Label');
  await page.keyboard.press('Enter');
  await page.locator('#canvas-viewport').click({ position: { x: 4, y: 4 } });

  const labelBox = (await page.locator('.blueprint-spec.is-text').first().boundingBox())!;
  const start = await emptyPointNear(page, Math.min(first.x, labelBox.x) - 10, Math.min(first.y, labelBox.y) - 10);
  const end = await emptyPointNear(
    page,
    Math.max(first.right, labelBox.x + labelBox.width) + 10,
    Math.max(first.bottom, labelBox.y + labelBox.height) + 10,
  );

  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 10 });
  await page.mouse.up();

  expect(await selectedNodeIds(page)).toContain(first.id);
  await expect(page.locator('.blueprint-spec.is-text').first()).toHaveClass(/is-selected/);
});

test('Shift+drag adds items to the existing selection and Escape cancels an active marquee drag', async ({ page }) => {
  await open(page);
  const nodes = await visibleNodes(page);
  expect(nodes.length).toBeGreaterThanOrEqual(3);
  const [first, second, third] = nodes;

  // Select first node
  await page.locator(`.arch-node[data-node="${first.id}"] .node-select-hit`).click();
  expect(await selectedNodeIds(page)).toEqual([first.id]);

  // Shift+drag around second node adds it without dropping first
  const start2 = await emptyPointNear(page, second.x - 10, second.y - 10);
  const end2 = await emptyPointNear(page, second.right + 10, second.bottom + 10);
  await page.keyboard.down('Shift');
  await page.mouse.move(start2.x, start2.y);
  await page.mouse.down();
  await page.mouse.move(end2.x, end2.y, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.up('Shift');

  expect(await selectedNodeIds(page)).toEqual(expect.arrayContaining([first.id, second.id]));

  // Start a plain marquee over third node, press Escape mid-drag -> selection remains [first, second]
  const start3 = await emptyPointNear(page, third.x - 10, third.y - 10);
  const end3 = await emptyPointNear(page, third.right + 10, third.bottom + 10);
  await page.mouse.move(start3.x, start3.y);
  await page.mouse.down();
  await page.mouse.move(end3.x, end3.y, { steps: 8 });
  await expect(page.locator('#marquee-box')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#marquee-box')).toBeHidden();
  await page.mouse.up();

  const afterEscape = await selectedNodeIds(page);
  expect(afterEscape).toEqual(expect.arrayContaining([first.id, second.id]));
  expect(afterEscape).not.toContain(third.id);
});

test('middle-mouse drag pans the canvas without starting a marquee', async ({ page }) => {
  await open(page);
  const before = await page.locator('#stage-world').evaluate((el) => (el as HTMLElement).style.transform);
  const vp = (await page.locator('#canvas-viewport').boundingBox())!;
  const cx = vp.x + vp.width / 2;
  const cy = vp.y + vp.height / 2;

  await page.mouse.move(cx, cy);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(cx + 100, cy + 50, { steps: 8 });
  await expect(page.locator('#marquee-box')).toBeHidden();
  await page.mouse.up({ button: 'middle' });

  const after = await page.locator('#stage-world').evaluate((el) => (el as HTMLElement).style.transform);
  expect(after).not.toBe(before);
});

test('marquee drag and Shift+click include frames alongside components, and dragging/deleting handles both', async ({ page }) => {
  await open(page);
  const nodes = await visibleNodes(page);
  const target = nodes.sort((a, b) => a.x - b.x || a.y - b.y)[1] ?? nodes[0];

  // Draw a frame with generous margin around the target node
  const fx1 = target.x - 40;
  const fy1 = target.y - 60;
  const fx2 = target.right + 40;
  const fy2 = target.bottom + 40;
  await page.locator('[data-rail-tool="frame"]').click();
  await page.mouse.move(fx1, fy1);
  await page.mouse.down();
  await page.mouse.move(fx2, fy2, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator('.frame-box')).toHaveCount(1);

  // Clear selection
  await page.locator('#canvas-viewport').click({ position: { x: 4, y: 4 } });
  await expect(page.locator('.frame-box.is-selected')).toHaveCount(0);

  // Drag-selecting purely inside the frame's interior around the node selects only the node, not the frame
  const inStart = await emptyPointNear(page, target.x - 10, target.y - 10);
  const inEnd = await emptyPointNear(page, target.right + 10, target.bottom + 10);
  await page.mouse.move(inStart.x, inStart.y);
  await page.mouse.down();
  await page.mouse.move(inEnd.x, inEnd.y, { steps: 8 });
  await page.mouse.up();
  expect(await selectedNodeIds(page)).toContain(target.id);
  await expect(page.locator('.frame-box.is-selected')).toHaveCount(0);

  // Drag-selecting around the outside of the frame selects BOTH the frame and the inner node
  await page.locator('#canvas-viewport').click({ position: { x: 4, y: 4 } });
  const outStart = await emptyPointNear(page, fx1 - 18, fy1 - 22);
  const outEnd = await emptyPointNear(page, fx2 + 18, fy2 + 18);
  await page.mouse.move(outStart.x, outStart.y);
  await page.mouse.down();
  await page.mouse.move(outEnd.x, outEnd.y, { steps: 8 });
  await page.mouse.up();
  expect(await selectedNodeIds(page)).toContain(target.id);
  await expect(page.locator('.frame-box.is-selected')).toHaveCount(1);

  // Dragging the selected component moves both the frame and component once (no double-move)
  const beforeFrame = (await page.locator('.frame-box').first().boundingBox())!;
  const beforeNode = (await page.locator(`.arch-node[data-node="${target.id}"]`).boundingBox())!;
  await page.mouse.move(target.x + 20, target.y + 20);
  await page.mouse.down();
  await page.mouse.move(target.x + 20 + 64, target.y + 20 + 48, { steps: 8 });
  await page.mouse.up();
  const afterFrame = (await page.locator('.frame-box').first().boundingBox())!;
  const afterNode = (await page.locator(`.arch-node[data-node="${target.id}"]`).boundingBox())!;
  const dfx = afterFrame.x - beforeFrame.x;
  const dnx = afterNode.x - beforeNode.x;
  expect(dfx).toBeGreaterThan(30);
  expect(Math.abs(dfx - dnx)).toBeLessThanOrEqual(4);

  // Shift+click toggles the frame out and back in, showing its frame chip in the inspector
  await page.keyboard.down('Shift');
  await page.locator('.frame-title-bar').first().click();
  await page.keyboard.up('Shift');
  await expect(page.locator('.frame-box.is-selected')).toHaveCount(0);
  expect(await selectedNodeIds(page)).toContain(target.id);

  await page.keyboard.down('Shift');
  await page.locator('.frame-title-bar').first().click();
  await page.keyboard.up('Shift');
  await expect(page.locator('.frame-box.is-selected')).toHaveCount(1);
  await expect(page.locator('.selection-member-chip.frame-chip')).toHaveCount(1);

  // Delete removes both frame and selected nodes in one undo step; Undo restores both
  const selectedBeforeDelete = await selectedNodeIds(page);
  const nodeCountBefore = await page.locator('.arch-node').count();
  await page.keyboard.press('Delete');
  await expect(page.locator('.frame-box')).toHaveCount(0);
  await expect(page.locator('.arch-node')).toHaveCount(nodeCountBefore - selectedBeforeDelete.length);

  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.frame-box')).toHaveCount(1);
  await expect(page.locator('.arch-node')).toHaveCount(nodeCountBefore);
});
