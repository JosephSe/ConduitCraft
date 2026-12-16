import { expect, test } from '@playwright/test';
import { clearSelection, dropFile, setExactCanvasZoom } from './helpers';

const SAMPLE_FLOW = `flowchart TD
  start(["Start"]) --> review["Manual Review"]
  review --> check{"Approved?"}
  check -->|Yes| done(["Done"])`;

test('flowchart step markers toggle in Inspector, render on top-right without colliding with title, and undo cleanly', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.locator('#canvas-viewport')).toBeVisible();
  await dropFile(page, 'markers-flow.mmd', SAMPLE_FLOW);
  await expect(page.locator('html')).toHaveAttribute('data-diagram-kind', 'flowchart');
  await clearSelection(page);

  const reviewNode = page.locator('.arch-node').filter({ hasText: 'Manual Review' });
  await reviewNode.locator('.node-select-hit').click();

  const humanBtn = page.locator('.flow-marker-chip[data-marker="human"]');
  const slowBtn = page.locator('.flow-marker-chip[data-marker="slow"]');
  await expect(humanBtn).toBeVisible();
  await humanBtn.click();
  await slowBtn.click();

  await expect(humanBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(slowBtn).toHaveAttribute('aria-pressed', 'true');

  const markers = reviewNode.locator('.node-flow-marker');
  await expect(markers).toHaveCount(2);
  await expect(reviewNode.locator('.node-flow-marker[data-marker="human"]')).toBeVisible();
  await expect(reviewNode.locator('.node-flow-marker[data-marker="slow"]')).toBeVisible();

  // Verify the marker badges sit clear of the centered node title.
  const boxes = await reviewNode.evaluate((el) => {
    const title = el.querySelector('.node-title')!.getBoundingClientRect();
    const strip = el.querySelector('.node-flow-markers')!.getBoundingClientRect();
    return {
      title: { left: title.left, right: title.right, top: title.top, bottom: title.bottom },
      strip: { left: strip.left, right: strip.right, top: strip.top, bottom: strip.bottom },
    };
  });
  const overlapsHoriz = boxes.strip.left < boxes.title.right && boxes.strip.right > boxes.title.left;
  const overlapsVert = boxes.strip.top < boxes.title.bottom && boxes.strip.bottom > boxes.title.top;
  expect(overlapsHoriz && overlapsVert).toBe(false);

  // Undo removes the last toggled marker ('slow'), leaving 'human'.
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
  await expect(reviewNode.locator('.node-flow-marker')).toHaveCount(1);
  await expect(reviewNode.locator('.node-flow-marker[data-marker="human"]')).toBeVisible();
  await expect(slowBtn).toHaveAttribute('aria-pressed', 'false');

  await setExactCanvasZoom(page, 0.65);
  const title = reviewNode.locator('.node-title');
  const size = await title.evaluate((el) => getComputedStyle(el).fontSize);
  await page.locator('#zoom-readout').click();
  await page.locator('#view-style').selectOption('blueprint');
  await page.keyboard.press('Escape');
  await expect(page.locator('.canvas-shell')).toHaveCSS('background-color', 'rgb(11, 58, 107)');
  await expect(title).toHaveCSS('font-size', size);
  await expect(markers).toBeVisible();
});
