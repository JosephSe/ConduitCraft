import { expect, test } from '@playwright/test';
import { openLumenRelay } from './helpers';

test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });

test('a swimlane can be sized, dragged, undone and returned to auto height', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('conduitcraft-home-shown', '1'));
  await page.goto('/');
  await openLumenRelay(page);
  const lane = page.locator('#stage-world .zone-banner').nth(1);
  await lane.locator('.zone-title').click();
  const height = page.locator('#prop-zone-height');
  const band = () => lane.evaluate(el => parseFloat(getComputedStyle(el, '::before').height));
  await expect(height).toHaveAttribute('placeholder', 'Auto');
  const auto = await band();
  await height.fill('480');
  await height.blur();
  await expect.poll(band).toBeCloseTo(480, 0);
  const grip = lane.locator('.zone-height-handle');
  await grip.hover();
  const box = (await grip.boundingBox())!;
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 48, { steps: 5 });
  await page.mouse.up();
  await expect.poll(band).toBeGreaterThan(480);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(band).toBeCloseTo(480, 0);
  await lane.locator('.zone-title').click();
  await height.fill('');
  await height.blur();
  await expect.poll(band).toBeCloseTo(auto, 0);
});

test('a nearby swimlane bottom takes priority over the grid and shows a temporary guide', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('conduitcraft-home-shown', '1'));
  await page.goto('/');
  await openLumenRelay(page);
  const lanes = page.locator('#stage-world .zone-banner');
  const height = page.locator('#prop-zone-height');
  await lanes.first().locator('.zone-title').click();
  await height.fill('553');
  await height.blur();
  const lane = lanes.nth(1);
  await lane.locator('.zone-title').click();
  await height.fill('480');
  await height.blur();
  const grip = lane.locator('.zone-height-handle');
  await grip.hover();
  const box = (await grip.boundingBox())!;
  const scale = await lane.evaluate(el => el.getBoundingClientRect().width / parseFloat(getComputedStyle(el).width));
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 73 * scale + 2, { steps: 5 });
  const guide = page.locator('#guides-g .guide-line');
  await expect(guide).toHaveAttribute('y1', '553');
  await page.mouse.up();
  await expect(guide).toHaveCount(0);
  await expect(height).toHaveValue('553');
});
