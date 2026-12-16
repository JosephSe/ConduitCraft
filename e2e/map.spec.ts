import { expect, test } from '@playwright/test';
import { captureExports, clearSelection, openExportDialog, runPaletteCommand, setExactCanvasZoom } from './helpers';

/** The text of the nth export download. */
async function exportText(page: import('@playwright/test').Page, count: number): Promise<string> {
  await expect.poll(() => page.evaluate(() => (window as any).__exports.length)).toBeGreaterThanOrEqual(count);
  return page.evaluate(async (n) => {
    const w = window as any;
    const { url } = w.__exports[n - 1];
    return await (w.__blobs.get(url) as Blob).text();
  }, count);
}

/** MP6. At Fit the showcase reads like a map: every title is at least 15 px on screen, and exports carry the title block. */
test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('conduitcraft-home-shown', '1'));
});

test('every component and lane name is legible (at least 15 px on screen)', async ({ page }) => {
  await page.goto('/');
  await runPaletteCommand(page, 'Load Showcase');
  await expect(page.locator('.arch-node').first()).toBeVisible({ timeout: 20_000 });
  await clearSelection(page);
  await expect(page.locator('.inspector')).toBeHidden();
  await runPaletteCommand(page, 'Fit');
  const sizes = await page.evaluate(() => {
    const world = document.getElementById('stage-world') as HTMLElement;
    const zoom = Number(world.style.zoom || 1);
    return [...document.querySelectorAll<HTMLElement>('#stage-world .node-title, #stage-world .zone-title')]
      .filter((el) => el.getClientRects().length > 0 && (el.textContent ?? '').trim() !== '')
      .map((el) => ({ text: el.textContent, px: parseFloat(getComputedStyle(el).fontSize) * zoom }));
  });
  expect(sizes.length).toBeGreaterThan(3);
  for (const t of sizes) expect(t.px, `${t.text} is too small`).toBeGreaterThanOrEqual(14.95);
});

for (const size of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }, { width: 1024, height: 700 }]) {
  test(`at Fit no component name or frame title is cut off at ${size.width} x ${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto('/');
    await runPaletteCommand(page, 'Load Showcase');
    await expect(page.locator('.arch-node').first()).toBeVisible({ timeout: 20_000 });
    await runPaletteCommand(page, 'Fit');
    const cut = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('#stage-world .node-title, #stage-world .frame-title-bar')]
        .filter((el) => el.getClientRects().length > 0)
        .filter((el) => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)
        .map((el) => el.textContent),
    );
    expect(cut).toEqual([]);
  });
}

for (const example of ['Lumen Relay', 'Load Showcase']) {
  test(`Blueprint keeps names legible through both zoom thresholds and Fit in ${example}`, async ({ page }) => {
    await page.goto('/');
    await runPaletteCommand(page, example);
    await expect(page.locator('.arch-node').first()).toBeVisible();
    await clearSelection(page);
    await page.locator('#zoom-readout').click();
    await page.locator('#view-style').selectOption('blueprint');
    await page.keyboard.press('Escape');
    await expect(page.locator('.canvas-shell')).toHaveCSS('background-color', 'rgb(11, 58, 107)');

    const measure = () => page.locator('#stage-world').evaluate(async (world) => {
      await document.fonts.ready;
      const scale = Number(world.style.zoom);
      const titles = [...world.querySelectorAll<HTMLElement>('.arch-node .node-title')];
      const cut = titles.filter((title) => {
        const box = title.closest('.arch-node')!.getBoundingClientRect();
        const r = title.getBoundingClientRect();
        return title.scrollHeight > title.clientHeight + 1 || title.scrollWidth > title.clientWidth + 1 ||
          r.left < box.left - 1 || r.top < box.top - 1 || r.right > box.right + 1 || r.bottom > box.bottom + 1;
      }).map((title) => title.textContent);
      return { scale, cut, sizes: titles.map((title) => parseFloat(getComputedStyle(title).fontSize) * scale) };
    });

    for (const [width, height] of [[1440, 900], [1280, 720], [1024, 700]]) {
      await page.setViewportSize({ width, height });
      await runPaletteCommand(page, 'Fit');
      const { cut, sizes } = await measure();
      expect(sizes.length).toBeGreaterThan(10);
      expect(cut, `Fit at ${width} × ${height}`).toEqual([]);
    }

    let previous: number[] = [];
    for (const zoom of [0.45, 0.54, 0.55, 0.65, 0.79, 0.8, 1]) {
      await setExactCanvasZoom(page, zoom);
      const { scale, cut, sizes } = await measure();
      expect(scale).toBeCloseTo(zoom, 3);
      expect(cut, `at ${zoom}`).toEqual([]);
      expect(Math.min(...sizes), `at ${zoom}`).toBeGreaterThanOrEqual(15);
      if (zoom === 0.55 || zoom === 0.8) {
        expect(sizes.every((size, i) => size >= previous[i] - 0.5)).toBe(true);
      }
      previous = sizes;
    }
  });
}

test('zoomed out, a wire label shows only on the wire you point at, at 10 px or more', async ({ page }) => {
  await page.goto('/');
  await runPaletteCommand(page, 'Load Showcase');
  await expect(page.locator('.arch-node').first()).toBeVisible({ timeout: 20_000 });
  await runPaletteCommand(page, 'Fit');
  await expect(page.locator('#stage-world')).toHaveAttribute('data-lod', 'low');
  await page.locator('#canvas-viewport').click({ position: { x: 4, y: 4 } });
  await expect(page.locator('.conduit-badge-hit:visible')).toHaveCount(0);
  // Click the middle of a labelled wire that nothing covers (the way selectWire does in e2e/interactions.spec.ts).
  const hit = await page.evaluate(() => {
    for (const group of document.querySelectorAll<SVGGElement>('.conduit-group')) {
      const id = group.dataset.edgeId;
      if (!id || !document.querySelector(`#wire-labels-svg .conduit-badge-hit[data-edge-id="${id}"]`)) continue;
      const path = group.querySelector<SVGPathElement>('.conduit-hit');
      const ctm = path?.getScreenCTM();
      if (!path || !ctm) continue;
      const mid = path.getPointAtLength(path.getTotalLength() / 2);
      const pt = new DOMPoint(mid.x, mid.y).matrixTransform(ctm);
      if (document.elementFromPoint(pt.x, pt.y)?.closest('.conduit-group') === group) {
        return { id, x: pt.x, y: pt.y };
      }
    }
    return null;
  });
  expect(hit, 'a labelled wire with a clear midpoint').not.toBeNull();
  await page.mouse.click(hit!.x, hit!.y);
  const label = page.locator(`#wire-labels-svg .conduit-badge-hit[data-edge-id="${hit!.id}"] .route-pill-text`);
  await expect(label).toBeVisible();
  const height = await label.evaluate((el) => el.getBoundingClientRect().height);
  expect(height).toBeGreaterThanOrEqual(10);
});

test('the "Always show wire labels" preference turns every label back on', async ({ page }) => {
  await page.goto('/');
  await runPaletteCommand(page, 'Load Showcase');
  await expect(page.locator('.arch-node').first()).toBeVisible({ timeout: 20_000 });
  await runPaletteCommand(page, 'Fit');
  await expect(page.locator('#stage-world')).toHaveAttribute('data-lod', 'low');
  await runPaletteCommand(page, 'Studio Preferences');
  await page.locator('#chk-always-wire-labels').check();
  await page.keyboard.press('Escape');
  expect(await page.locator('.conduit-badge-hit:visible').count()).toBeGreaterThan(10);
});

test('the SVG export carries the title block, and the dialog can turn it off', async ({ page }) => {
  await captureExports(page);
  await page.goto('/');
  await openExportDialog(page);
  await page.locator('#btn-export-svg').click();
  expect(await exportText(page, 1)).toContain('data-title-block="true"');
  await openExportDialog(page);
  await page.locator('#chk-export-title-block').uncheck();
  await page.locator('#btn-export-svg').click();
  expect(await exportText(page, 2)).not.toContain('data-title-block');
});
