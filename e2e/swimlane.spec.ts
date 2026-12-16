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
