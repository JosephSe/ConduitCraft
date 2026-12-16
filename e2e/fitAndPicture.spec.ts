import { expect, test, type Page } from '@playwright/test';
import { captureExports, clearSelection, nextExport, openExportDialog, openLumenRelay } from './helpers';

async function open(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await openLumenRelay(page);
  await expect(page.locator('.arch-node').first()).toBeVisible();
}

const stageSize = (page: Page) =>
  page.locator('#stage-world').evaluate((el) => ({
    width: (el as HTMLElement).offsetWidth,
    height: (el as HTMLElement).offsetHeight,
  }));

test('a PNG export is cropped to the diagram, without the empty stage to its right and below', async ({ page }) => {
  await captureExports(page);
  await open(page);
  const stage = await stageSize(page);

  await openExportDialog(page);
  await page.locator('#export-png-scale').selectOption('1');
  await page.locator('#btn-export-png').click();
  await expect.poll(async () => (await nextExport(page)).name, { timeout: 30_000 }).toMatch(/\.png$/);

  const png = await page.evaluate(async () => {
    const w = window as unknown as { __exports: { url: string }[]; __blobs: Map<string, Blob> };
    const { url } = w.__exports[w.__exports.length - 1];
    const view = new DataView(await w.__blobs.get(url)!.arrayBuffer());
    return { width: view.getUint32(16), height: view.getUint32(20) }; // IHDR
  });
  // Lumen Relay ends about 140 px before the stage's right edge and 120 px before its bottom.
  expect(png.width).toBeLessThan(stage.width - 60);
  expect(png.height).toBeLessThan(stage.height - 60);
  expect(png.width).toBeGreaterThan(stage.width * 0.8);
});

test('Fit shows the whole diagram, centred, clear of the bottom toolbar', async ({ page }) => {
  await open(page);
  await page.locator('input[name="workspace-mode"][value="design"]').evaluate((el: HTMLElement) => el.click());
  await clearSelection(page);
  await page.getByRole('button', { name: 'Fit', exact: true }).click();
  await page.waitForTimeout(500);

  const layout = await page.evaluate(() => {
    const view = document.querySelector('#canvas-viewport')!.getBoundingClientRect();
    const dockTop = document.querySelector('#dock')!.getBoundingClientRect().top;
    const items = [...document.querySelectorAll('.arch-node .node-select-hit, .blueprint-spec')].map((el) =>
      el.getBoundingClientRect(),
    );
    return {
      view: { left: view.left, right: view.right, top: view.top },
      dockTop,
      left: Math.min(...items.map((r) => r.left)),
      right: Math.max(...items.map((r) => r.right)),
      top: Math.min(...items.map((r) => r.top)),
      bottom: Math.max(...items.map((r) => r.bottom)),
    };
  });
  // Every component and note is on screen and above the dock.
  expect(layout.left).toBeGreaterThanOrEqual(layout.view.left);
  expect(layout.right).toBeLessThanOrEqual(layout.view.right);
  expect(layout.top).toBeGreaterThanOrEqual(layout.view.top);
  expect(layout.bottom).toBeLessThanOrEqual(layout.dockTop);
  // Centred left to right: framing the padded stage left a wider gap on the right than on the left.
  const gapLeft = layout.left - layout.view.left;
  const gapRight = layout.view.right - layout.right;
  expect(Math.abs(gapLeft - gapRight)).toBeLessThan(40);
});

test('PNG export always renders at 100% view even when the canvas is zoomed out', async ({ page }) => {
  await captureExports(page);
  await open(page);
  await page.locator('input[name="workspace-mode"][value="design"]').evaluate((el: HTMLElement) => el.click());
  await clearSelection(page);

  for (let i = 0; i < 6; i += 1) {
    if ((await page.locator('#stage-world').getAttribute('data-lod')) === 'low') break;
    await page.locator('#btn-zoom-out').click();
  }
  await expect(page.locator('#stage-world')).toHaveAttribute('data-lod', 'low');

  const export1xPngBase64 = async (index: number) => {
    await openExportDialog(page);
    await page.locator('#export-png-scale').selectOption('1');
    await page.locator('#btn-export-png').click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __exports: unknown[] }).__exports.length), { timeout: 30_000 }).toBeGreaterThanOrEqual(index);
    return page.evaluate(async (idx) => {
      const w = window as unknown as { __exports: { url: string }[]; __blobs: Map<string, Blob> };
      const { url } = w.__exports[idx - 1];
      const bytes = new Uint8Array(await w.__blobs.get(url)!.arrayBuffer());
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(bin);
    }, index);
  };

  const zoomedOutPng = await export1xPngBase64(1);
  if (await page.locator('#export-dialog').isVisible()) await page.keyboard.press('Escape');

  await page.locator('#zoom-readout').dblclick();
  await expect(page.locator('#stage-world')).toHaveAttribute('data-lod', 'high');
  const fullZoomPng = await export1xPngBase64(2);

  const cmp = await page.evaluate(
    async ([a, b]) => {
      const decode = async (base64: string) => {
        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
        const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(bitmap, 0, 0);
        return { width: bitmap.width, height: bitmap.height, data: ctx.getImageData(0, 0, bitmap.width, bitmap.height).data };
      };
      const pa = await decode(a);
      const pb = await decode(b);
      let same = 0;
      const total = pa.data.length / 4;
      if (pa.width === pb.width && pa.height === pb.height) {
        for (let i = 0; i < pa.data.length; i += 4) {
          if (
            Math.abs(pa.data[i] - pb.data[i]) <= 6 &&
            Math.abs(pa.data[i + 1] - pb.data[i + 1]) <= 6 &&
            Math.abs(pa.data[i + 2] - pb.data[i + 2]) <= 6
          ) {
            same += 1;
          }
        }
      }
      return { wa: pa.width, ha: pa.height, wb: pb.width, hb: pb.height, ratio: same / total };
    },
    [zoomedOutPng, fullZoomPng],
  );

  expect({ w: cmp.wa, h: cmp.ha }).toEqual({ w: cmp.wb, h: cmp.hb });
  expect(cmp.ratio).toBeGreaterThan(0.98);
});
