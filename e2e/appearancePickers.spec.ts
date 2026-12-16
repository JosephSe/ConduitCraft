import { expect, test, type Page } from '@playwright/test';
import { openLumenRelay, undo } from './helpers';

async function open(page: Page) {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/');
  await openLumenRelay(page);
  await expect(page.locator('.arch-node').first()).toBeVisible();
}

async function selectThree(page: Page) {
  const hits = page.locator('.arch-node .node-select-hit');
  await hits.nth(0).click();
  await hits.nth(1).click({ modifiers: ['Shift'] });
  await hits.nth(2).click({ modifiers: ['Shift'] });
}

test('Colour on the toolbar recolours three selected components in one undo step', async ({ page }) => {
  await open(page);
  await selectThree(page);
  const toolbar = page.locator('.context-toolbar');
  await expect(toolbar.locator('[data-picker="colour"]')).toBeVisible();
  const first3 = page.locator('.arch-node').filter({ has: page.locator('.node-select-hit') });
  const accentOf = (i: number) => first3.nth(i).getAttribute('data-accent');
  const before = [await accentOf(0), await accentOf(1), await accentOf(2)];

  await toolbar.locator('[data-picker="colour"]').click();
  await page.getByRole('menuitemradio', { name: /Exception/ }).click();
  await expect(page.locator('.appearance-popover')).toHaveCount(0);

  for (const i of [0, 1, 2]) await expect(first3.nth(i)).toHaveAttribute('data-accent', 'rose');

  await undo(page);
  for (const i of [0, 1, 2]) await expect(first3.nth(i)).toHaveAttribute('data-accent', before[i]!);
});

test('Kind and Shape open pickers, and Escape closes one', async ({ page }) => {
  await open(page);
  await page.locator('.arch-node .node-select-hit').first().click();
  const toolbar = page.locator('.context-toolbar');
  await toolbar.locator('[data-picker="shape"]').click();
  await expect(page.getByRole('menuitemradio', { name: 'Hexagon' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.appearance-popover')).toHaveCount(0);

  await toolbar.locator('[data-picker="kind"]').click();
  await expect(page.locator('.appearance-popover [role="menuitemradio"]').first()).toBeVisible();
});

test('Flowchart components show flowchart primitives in Shape, hide Kind, and use flowchart bulk fields', async ({ page }) => {
  await open(page);
  await page.locator('#page-add').click();
  await page.getByRole('menuitem', { name: 'New flowchart page' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-diagram-kind', 'flowchart');

  await page.locator('.dock-fav[data-stencil-id="flow-step"]').click();
  await page.locator('#canvas-viewport').click({ position: { x: 500, y: 350 } });
  await page.locator('.dock-fav[data-stencil-id="flow-step"]').click();
  await page.locator('#canvas-viewport').click({ position: { x: 820, y: 350 } });
  await expect(page.locator('.arch-node')).toHaveCount(2);

  const first = page.locator('.arch-node').first();
  await first.locator('.node-select-hit').click();
  const toolbar = page.locator('.context-toolbar');
  await expect(toolbar.locator('[data-picker="kind"]')).toHaveCount(0);
  await expect(toolbar.locator('[data-picker="shape"]')).toBeVisible();

  await toolbar.locator('[data-picker="shape"]').click();
  const items = page.locator('.appearance-popover [role="menuitemradio"]');
  const expectedFlowLabels = [
    'Start / End',
    'Step',
    'Decision',
    'Input / Output',
    'Connector',
    'Off-page connector',
    'Subflow',
    'Document',
    'Database',
    'Wait / Event',
    'Delay',
    'Manual input',
    'Manual operation',
    'Display / Flag',
  ];
  await expect(items).toHaveText(expectedFlowLabels);
  await expect(page.getByRole('menuitemradio', { name: 'Step' })).toHaveAttribute('aria-checked', 'true');

  await page.getByRole('menuitemradio', { name: 'Decision' }).click();
  await expect(page.locator('.appearance-popover')).toHaveCount(0);
  await expect(first).toHaveAttribute('data-shape', 'diamond');

  await undo(page);
  await expect(first).toHaveAttribute('data-shape', 'rounded');

  await page.locator('.arch-node .node-select-hit').nth(1).click({ modifiers: ['Shift'] });
  const bulk = page.locator('.bulk-fields');
  await expect(bulk.getByLabel('Shape')).toBeVisible();
  await expect(bulk.getByLabel('Kind')).toHaveCount(0);
  const options = await bulk.getByLabel('Shape').locator('option').allTextContents();
  expect(options).toEqual(['Change…', ...expectedFlowLabels]);
});
