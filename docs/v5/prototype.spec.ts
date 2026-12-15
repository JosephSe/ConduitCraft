import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/docs/v5/prototype.html');
  await expect(page.locator('.node')).toHaveCount(8);
  await page.evaluate(() => document.fonts.ready);
});

test('shows the notebook with local fonts and no page errors', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Checkout, end to end.' })).toBeVisible();
  await expect(page.locator('.wire')).toHaveCount(8);
  await expect(page.locator('#sidecar .panel-title')).toHaveText('Orders API');
  await expect(page.getByRole('tab', { name: 'Checkout system' })).toHaveAttribute('aria-selected', 'true');
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.fonts.check('14px Instrument'))).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('design.png') });
  expect(errors).toEqual([]);
});

test('edits a component without losing the next field, persists and undoes', async ({ page }) => {
  await page.getByRole('button', { name: 'Edit details' }).click();
  await page.getByLabel('Component name').fill('Checkout coordinator');
  await page.getByLabel('Purpose', { exact: true }).click();
  await expect(page.getByLabel('Purpose', { exact: true })).toBeFocused();
  await page.getByLabel('Purpose', { exact: true }).fill('Coordinates the purchase.');
  await page.getByRole('button', { name: 'Done editing' }).click();
  await expect(page.locator('#node-orders')).toContainText('Checkout coordinator');
  await expect(page.locator('#sidecar .panel-description').first()).toHaveText('Coordinates the purchase.');
  await expect(page.locator('#save-status')).toHaveText('Saved in this browser');
  await page.getByRole('button', { name: 'Undo last change' }).click();
  await expect(page.locator('#sidecar .panel-description').first()).toContainText('Turns a cart into an order');
  await page.reload();
  await expect(page.locator('#node-orders')).toContainText('Checkout coordinator');
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['conduitcraft-v5-prototype-notebook']);
});

test('previews a chain without mutations and creates it as one undo step', async ({ page }) => {
  await page.keyboard.press('/');
  await page.getByLabel('Find, create, or do something').fill('client > gateway > orders API > postgres');
  await expect(page.locator('.chain-node')).toHaveCount(4);
  await expect(page.locator('.node')).toHaveCount(8);
  await page.keyboard.press('Escape');
  await expect(page.locator('#composer-dialog')).not.toBeVisible();
  await expect(page.locator('#stage-viewport')).toBeFocused();
  await expect(page.locator('.node')).toHaveCount(8);
  await page.keyboard.press('/');
  await page.getByLabel('Find, create, or do something').fill('client > gateway > orders API > postgres');
  await page.getByRole('button', { name: 'Create on a new example page' }).click();
  await expect(page.locator('.node')).toHaveCount(4);
  await expect(page.locator('.wire')).toHaveCount(3);
  await expect(page.locator('.page-tab')).toHaveCount(4);
  await page.getByRole('button', { name: 'Undo last change' }).click();
  await expect(page.locator('.node')).toHaveCount(8);
  await expect(page.locator('.page-tab')).toHaveCount(3);
});

test('validates chain errors and treats input as text, not markup', async ({ page }) => {
  await page.keyboard.press('/');
  await page.getByLabel('Find, create, or do something').fill('client >');
  await expect(page.locator('.chain-error')).toContainText('Put a component name on each side');
  await page.getByLabel('Find, create, or do something').fill('<img src=x onerror=alert(1)>');
  await expect(page.locator('#composer-dialog img')).toHaveCount(0);
  await page.getByLabel('Find, create, or do something').fill('one > two > three > four > five > six > seven');
  await expect(page.locator('.chain-error')).toContainText('six components or fewer');
});

test('find scope navigates across pages instead of creating a component', async ({ page }) => {
  await page.keyboard.press('ControlOrMeta+f');
  await page.getByLabel('Find, create, or do something').fill('North America');
  await expect(page.locator('.composer-result')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(page.locator('#canvas-title')).toHaveText('A second way forward.');
  await expect(page.locator('#sidecar .panel-title')).toHaveText('North America');
  await expect(page.locator('.node')).toHaveCount(4);
});

test('steps through a route and keeps rehearsal previews out of document storage', async ({ page }) => {
  await page.locator('button[data-lens="traffic"]').click();
  await expect(page.locator('.route-steps li')).toHaveCount(4);
  await page.getByRole('button', { name: 'Next step', exact: true }).click();
  await expect(page.locator('.route-steps li.active')).toContainText('API gateway');
  await page.getByRole('button', { name: 'Try a failure' }).click();
  await expect(page.locator('.failure-label')).toHaveText('Preview only · not applied');
  await expect(page.locator('#node-database')).toHaveClass(/failed/);
  await page.getByRole('button', { name: 'Cancel preview' }).click();
  await expect(page.locator('#node-database')).not.toHaveClass(/failed/);
  await page.getByRole('button', { name: 'Try a failure' }).click();
  await page.getByRole('button', { name: 'Apply to rehearsal' }).click();
  await expect(page.locator('.failure-label')).toHaveText('Rehearsal active');
  expect(await page.evaluate(() => localStorage.getItem('conduitcraft-v5-prototype-notebook'))).toBeNull();
  await page.locator('button[data-lens="design"]').click();
  await expect(page.locator('#node-database')).not.toHaveClass(/failed/);
});

test('playback advances and pauses on leaving Traffic', async ({ page }) => {
  await page.locator('button[data-lens="traffic"]').click();
  await page.getByRole('button', { name: 'Play scenario' }).click();
  await expect(page.locator('.route-steps li.active')).toContainText('API gateway', { timeout: 4000 });
  await page.locator('button[data-lens="design"]').click();
  await expect(page.getByRole('button', { name: 'Play scenario' })).toHaveCount(0);
  await page.waitForTimeout(1700);
  await page.locator('button[data-lens="traffic"]').click();
  await expect(page.locator('.route-steps li.active')).toContainText('The storefront');
});

test('Review previews the exact change, applies it, and supports undo', async ({ page }) => {
  await page.locator('button[data-lens="review"]').click();
  await expect(page.locator('.finding-card')).toHaveCount(2);
  await page.locator('[data-finding="database-replicas"]').click();
  await page.getByRole('button', { name: 'Preview a change' }).click();
  await expect(page.locator('.change-preview')).toContainText('2');
  expect(await page.evaluate(() => localStorage.getItem('conduitcraft-v5-prototype-notebook'))).toBeNull();
  await page.getByRole('button', { name: 'Set modeled replicas to 2' }).click();
  await expect(page.locator('.finding-card')).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.finding-card')).toHaveCount(2);
});

test('flowchart walks explicit branches and returns along the chosen path', async ({ page }) => {
  await page.getByRole('tab', { name: 'Refund flow' }).click();
  await expect(page.locator('.node')).toHaveCount(5);
  await page.locator('button[data-lens="traffic"]').click();
  await page.locator('#sidecar [data-walk-edge]').click();
  await page.locator('#sidecar [data-walk-edge]').click();
  await expect(page.locator('.walk-current')).toHaveText('Eligible for refund?');
  await page.locator('[data-walk-edge="eligible-decline"]').click();
  await expect(page.locator('.walk-current')).toHaveText('Explain the outcome');
  await page.getByRole('button', { name: 'Back a step' }).click();
  await expect(page.locator('.walk-current')).toHaveText('Eligible for refund?');
  await page.locator('[data-walk-edge="eligible-approve"]').click();
  await expect(page.locator('.walk-current')).toHaveText('Issue the refund');
});

test('presentation restores selection, task, and camera', async ({ page }) => {
  await page.getByRole('button', { name: 'Zoom in' }).click();
  const camera = await page.locator('#stage-world').getAttribute('style');
  await page.getByRole('button', { name: 'Present', exact: true }).click();
  await expect(page.locator('body')).toHaveClass('presenting');
  await page.getByRole('button', { name: 'Next scene' }).click();
  await page.getByRole('button', { name: 'Next scene' }).click();
  await expect(page.locator('#node-database')).toHaveClass(/failed/);
  await page.keyboard.press('Escape');
  await expect(page.locator('body')).not.toHaveClass('presenting');
  await expect(page.locator('#node-orders')).toHaveClass(/selected/);
  await expect(page.locator('#node-database')).not.toHaveClass(/failed/);
  await expect(page.locator('#stage-world')).toHaveAttribute('style', camera!);
});

test('downloads a real SVG and labels demo JSON as a prototype format', async ({ page }) => {
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  const svgDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download export' }).click();
  const picture = await svgDownload;
  expect(picture.suggestedFilename()).toBe('checkout-system.svg');
  const svg = await readFile((await picture.path())!, 'utf8');
  expect(svg).toContain('Orders API');
  expect(svg).toContain('Example architecture');
  expect(await page.evaluate((source) => new DOMParser().parseFromString(source, 'image/svg+xml').querySelectorAll('parsererror').length, svg)).toBe(0);
  await page.locator('input[name="export-format"][value="json"]').check();
  const jsonDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download export' }).click();
  const notebook = await jsonDownload;
  const json = JSON.parse(await readFile((await notebook.path())!, 'utf8'));
  expect(json.format).toBe('conduitcraft-v5-prototype');
  expect(json.data.pages).toHaveLength(3);
});

test('connect works with clicks and is reversible', async ({ page }) => {
  await page.getByRole('button', { name: 'Connect components' }).click();
  await page.locator('#node-browser').click();
  await page.locator('#node-cache').click();
  await expect(page.locator('.wire')).toHaveCount(9);
  await page.getByRole('button', { name: 'Undo last change' }).click();
  await expect(page.locator('.wire')).toHaveCount(8);
});

test('dark theme is remembered and welcome closes with focus restored', async ({ page }) => {
  await page.getByRole('button', { name: 'Switch to dark theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Open notebook home' }).click();
  await expect(page.getByRole('heading', { name: 'Make the system make sense.' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Open notebook home' })).toBeFocused();
});

test('has no automated accessibility violations in core views and dialogs', async ({ page }) => {
  for (const lens of ['design', 'traffic', 'review']) {
    await page.locator(`button[data-lens="${lens}"]`).click();
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations, `${lens} accessibility`).toEqual([]);
  }
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Open notebook home' }).click();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Switch to dark theme' }).click();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.keyboard.press('/');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('mobile keeps all lenses and page navigation with a dismissible sheet', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('.sidecar')).not.toBeVisible();
  for (const lens of ['design', 'traffic', 'review']) await expect(page.locator(`button[data-lens="${lens}"]`)).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('mobile.png') });
  await page.locator('#node-orders').click();
  await expect(page.locator('.sidecar')).toBeVisible();
  await expect(page.locator('#sidecar .panel-title')).toHaveText('Orders API');
  await page.getByRole('button', { name: 'Close context panel' }).click();
  await expect(page.locator('.sidecar')).not.toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.getByRole('tab', { name: 'Refund flow' }).click();
  await expect(page.getByRole('tab', { name: 'Refund flow' })).toHaveAttribute('aria-selected', 'true');
  await page.setViewportSize({ width: 320, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('works without network assets after the page is loaded', async ({ page, context }) => {
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Open notebook home' }).click();
  await expect(page.getByRole('heading', { name: 'Make the system make sense.' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('/');
  await page.getByLabel('Find, create, or do something').fill('client > API > database');
  await expect(page.locator('.chain-node')).toHaveCount(3);
});

test('checkpoints restore edits and restoration is undoable', async ({ page }) => {
  await page.getByRole('button', { name: /Checkpoints/ }).click();
  await page.getByRole('button', { name: 'Save a checkpoint' }).click();
  await expect(page.locator('.snapshot-row')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Edit details' }).click();
  await page.getByLabel('Component name').fill('An alternative design');
  await page.getByRole('button', { name: 'Done editing' }).click();
  await expect(page.locator('#node-orders')).toContainText('An alternative design');
  await page.getByRole('button', { name: /Checkpoints/ }).click();
  await page.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(page.locator('#node-orders')).toContainText('Orders API');
  await page.getByRole('button', { name: 'Undo last change' }).click();
  await expect(page.locator('#node-orders')).toContainText('An alternative design');
});

test('storage failures stay honest while keeping the current edit available', async ({ page }) => {
  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException('Storage full', 'QuotaExceededError'); };
  });
  await page.getByRole('button', { name: 'Edit details' }).click();
  await page.getByLabel('Component name').fill('Unsaved idea');
  await page.getByLabel('Purpose', { exact: true }).click();
  await expect(page.locator('#node-orders')).toContainText('Unsaved idea');
  await expect(page.locator('#save-status')).toHaveText('Not saved — export a copy');
  await expect(page.locator('#toast')).toContainText('Browser storage is unavailable');
});

test('reading zoom makes mobile labels readable without changing node geometry', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  const positions = await page.locator('.node').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('style')));
  await page.getByRole('button', { name: 'Read', exact: true }).click();
  await expect(page.locator('#zoom-readout')).toHaveText('90%');
  expect(await page.locator('.node').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('style')))).toEqual(positions);
  await page.getByRole('button', { name: 'Fit diagram' }).click();
  await expect(page.locator('#zoom-readout')).not.toHaveText('90%');
});
