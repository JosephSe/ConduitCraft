import { expect, test } from '@playwright/test';
import { clearSelection, openLumenRelay, setExactCanvasZoom } from './helpers';

test('the view popover picks a diagram style; the sheet follows (Y1)', { tag: '@quick' }, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await openLumenRelay(page);
  await setExactCanvasZoom(page, 0.65);
  const title = page.locator('#node-sorter .node-title');
  const original = await title.evaluate((el) => getComputedStyle(el).fontSize);
  await page.locator('#zoom-readout').click();
  const style = page.locator('#view-style');
  await expect(style).toBeVisible();
  await expect(page.locator('#workspace')).not.toHaveAttribute('data-style', /.+/);

  await style.selectOption('blueprint');
  await expect(page.locator('#workspace')).toHaveAttribute('data-style', 'blueprint');
  const sheet = () => page.locator('#stage-world').evaluate((el) => getComputedStyle(el).getPropertyValue('--cc-sheet').trim());
  await expect.poll(sheet).toBe('#0b3a6b');
  await expect(title).not.toHaveCSS('font-size', original);

  await style.selectOption('print');
  await expect(page.locator('#workspace')).toHaveAttribute('data-style', 'print');
  expect(await sheet()).toBe('#fff');
  await expect(title).toHaveCSS('font-size', original);

  await style.selectOption('sketch');
  await expect(page.locator('#workspace')).toHaveAttribute('data-style', 'sketch');
  expect(await sheet()).toBe('#fffdf8');
  await expect(title).toHaveCSS('font-size', original);
  expect(await page.locator('#stage-world .node-select-hit').first().evaluate((el) => getComputedStyle(el).filter)).toContain('cc-rough');

  await style.selectOption('');
  await expect(title).toHaveCSS('font-size', original);
  await expect(page.locator('#workspace')).not.toHaveAttribute('data-style', /.+/);
});

test('Print keeps wire labels on in Review; the other styles hide them (Y1)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await openLumenRelay(page);
  const badge = page.locator('#stage-world .conduit-badge-hit').first();
  await page.locator('#workspace').evaluate((el) => el.setAttribute('data-lens', 'review'));
  await page.locator('#workspace').evaluate((el) => el.setAttribute('data-style', 'print'));
  expect(await badge.evaluate((el) => getComputedStyle(el).display)).not.toBe('none');
  await page.locator('#workspace').evaluate((el) => el.setAttribute('data-style', 'blueprint'));
  expect(await badge.evaluate((el) => getComputedStyle(el).display)).toBe('none');
});

test('Blueprint keeps ink outlines, icons and state cues in both themes', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await openLumenRelay(page);
  await clearSelection(page);
  await page.locator('#zoom-readout').click();
  await page.locator('#view-style').selectOption('blueprint');
  await page.keyboard.press('Escape');
  const ink = 'rgb(244, 248, 255)';
  const clear = 'rgba(0, 0, 0, 0)';
  const sorter = page.locator('#node-sorter .node-select-hit');
  const permit = page.locator('#node-permit .node-shape-geom');
  for (const dark of [false, true]) {
    if (dark) await page.locator('#btn-theme-toggle').click();
    for (const scale of [0.45, 0.55, 0.8, 1]) {
      await setExactCanvasZoom(page, scale);
      for (const id of ['night-desk', 'relay', 'sorter']) {
        const card = page.locator(`#node-${id} .node-select-hit`);
        await expect(card).toHaveCSS('border-top-color', ink);
        await expect(card).toHaveCSS('background-color', clear);
        const width = await card.evaluate((el) => parseFloat(getComputedStyle(el).borderTopWidth));
        expect(width * scale).toBeGreaterThanOrEqual(0.99);
      }
      await expect(page.locator('#node-permit .node-select-hit')).toHaveCSS('border-color', clear);
      await expect(permit).toHaveCSS('fill', 'none');
      await expect(permit).toHaveCSS('stroke', ink);
      const stroke = await permit.evaluate((el) => parseFloat(getComputedStyle(el).strokeWidth));
      expect(stroke * scale).toBeGreaterThanOrEqual(1);
      await expect(page.locator('.cylinder-body').first()).toHaveCSS('stroke', ink);
      await expect(page.locator('.actor-shape').first()).toHaveCSS('stroke', ink);
      await expect(sorter.locator('.node-icon')).toBeVisible({ visible: scale >= 0.8 });
      await expect(sorter.locator('.node-sub')).toBeVisible({ visible: scale >= 0.8 });
      if (scale >= 0.8) await expect(sorter.locator('.node-icon')).toHaveCSS('color', ink);
    }
  }
  await page.keyboard.press('Tab');
  await sorter.focus();
  await expect(sorter).toHaveCSS('outline-color', ink);
  await page.keyboard.press('Enter');
  await expect(sorter).toHaveAttribute('aria-pressed', 'true');
  await expect(sorter).toHaveCSS('outline-color', ink);
  await clearSelection(page);
  await page.keyboard.press('3');
  await expect(page.locator('#node-sorter')).toHaveCSS('opacity', '0.9');
  await expect(page.locator('.conduit-group').first()).toHaveCSS('opacity', '0.62');
  await expect(page.locator('.redline-mark path').first()).toBeVisible();

  await page.keyboard.press('2');
  await page.locator('#btn-zoom-fit').click();
  await page.locator('#node-permit .node-select-hit').click();
  const selectedWidth = await permit.evaluate((el) => parseFloat(getComputedStyle(el).strokeWidth));
  expect(selectedWidth).toBeGreaterThanOrEqual(3);
  await page.keyboard.press('x');
  await expect(page.locator('#node-permit')).toHaveAttribute('data-chaos', 'failed');
  await expect(permit).toHaveCSS('stroke', 'rgb(255, 180, 189)');
  await expect(page.locator('#node-permit .chaos-badge')).toBeVisible();
  await expect(sorter).toHaveCSS('opacity', '1');
});
