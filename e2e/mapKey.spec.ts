import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { dropFile, openLumenRelay, runPaletteCommand } from './helpers';

test('Showcase View 1 shows the inline Map key in layout order with custom legends only and passes axe', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await runPaletteCommand(page, 'Load Showcase');
  await expect(page.locator('.arch-node').first()).toBeVisible({ timeout: 20_000 });

  const keyCard = page.locator('#legend-card');
  await expect(keyCard).toBeVisible();

  const labels = await keyCard.locator('.map-key-row .map-key-label').allTextContents();
  expect(labels.length).toBe(5);
  expect(new Set(labels).size).toBe(5);
  expect(labels).toContain('Fan requests');
  expect(labels).toContain('Seats & orders');

  const swatchBox = await keyCard.locator('.map-key-swatch').first().boundingBox();
  expect(swatchBox).not.toBeNull();
  expect(Math.round(swatchBox!.width)).toBe(18);
  expect(Math.round(swatchBox!.height)).toBe(3);

  const axe = await new AxeBuilder({ page })
    .include('#legend-card')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(axe.violations).toEqual([]);
});

test('hover, focus, and click on a Map key item highlight/select all matching components and wires', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await runPaletteCommand(page, 'Load Showcase');
  await expect(page.locator('.conduit-group').first()).toBeVisible({ timeout: 20_000 });

  const rows = page.locator('#legend-card-list .map-key-row[data-tone]');
  const count = await rows.count();
  expect(count).toBeGreaterThanOrEqual(2);

  const firstRow = rows.first();
  const firstTone = (await firstRow.getAttribute('data-tone'))!;
  const secondRow = rows.nth(1);
  const secondTone = (await secondRow.getAttribute('data-tone'))!;
  expect(secondTone).not.toBe(firstTone);

  await firstRow.hover();
  await expect(page.locator('#stage-world')).toHaveAttribute('data-key', firstTone);

  const wireOpacity = async (tone: string) =>
    page.locator(`.conduit-group[data-tone="${tone}"]`).first().evaluate((el) => getComputedStyle(el).opacity);

  await expect.poll(() => wireOpacity(firstTone)).toBe('1');
  await expect.poll(async () => Number(await wireOpacity(secondTone))).toBeCloseTo(0.13, 2);

  await page.mouse.move(400, 200);
  await expect(page.locator('#stage-world')).not.toHaveAttribute('data-key', /.+/);

  await secondRow.focus();
  await expect(page.locator('#stage-world')).toHaveAttribute('data-key', secondTone);
  await expect.poll(() => wireOpacity(secondTone)).toBe('1');
  await expect.poll(async () => Number(await wireOpacity(firstTone))).toBeCloseTo(0.13, 2);

  // Clicking a legend item selects & highlights all components, wires, and anchored callouts in that color.
  await firstRow.click();
  await expect(firstRow).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#stage-world')).toHaveAttribute('data-key', firstTone);
  const matchingNodeCount = await page.locator(`.arch-node[data-accent="${firstTone}"]`).count();
  expect(matchingNodeCount).toBeGreaterThan(0);
  await expect(page.locator(`.arch-node[data-accent="${firstTone}"] .node-select-hit[aria-pressed="true"]`)).toHaveCount(matchingNodeCount);

  // Clicking the active legend item again clears selection; moving away clears hover/focus highlight.
  await firstRow.click();
  await expect(firstRow).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.arch-node .node-select-hit[aria-pressed="true"]')).toHaveCount(0);
  await page.mouse.move(400, 200);
  await firstRow.evaluate((el) => (el as HTMLElement).blur());
  await expect(page.locator('#stage-world')).not.toHaveAttribute('data-key', /.+/);
});

test('Map key hover and click fade non-matching callouts and highlight/select matching callouts', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const seeded = {
    title: 'Callout key',
    nodes: [
      { id: 'n1', kind: 'service', title: 'API', subtitle: '', x: 260, y: 260, width: 180, height: 110, accent: 'blue' },
      { id: 'n2', kind: 'store', title: 'DB', subtitle: '', x: 580, y: 260, width: 180, height: 110, accent: 'emerald' },
    ],
    edges: [],
    zones: [],
    notesCards: [
      { id: 'c1', title: 'Blue callout', code: '', x: 260, y: 180, items: [], variant: 'callout', anchorId: 'n1', dx: 0, dy: -80 },
      { id: 'c2', title: 'Emerald callout', code: '', x: 580, y: 180, items: [], variant: 'callout', anchorId: 'n2', dx: 0, dy: -80 },
    ],
    legend: [
      { tone: 'blue', label: 'Primary' },
      { tone: 'emerald', label: 'Data' },
    ],
    simulations: [],
  };
  await dropFile(page, 'callout-key.blueprint.json', JSON.stringify({ kind: 'conduitcraft.blueprint', version: 15, document: seeded }));

  const calloutBlue = page.locator('.blueprint-spec.is-callout[data-accent="blue"]');
  const calloutEmerald = page.locator('.blueprint-spec.is-callout[data-accent="emerald"]');
  await expect(calloutBlue).toHaveCount(1);
  await expect(calloutEmerald).toHaveCount(1);
  await expect(calloutBlue).toHaveCSS('border-radius', '10px');

  const blueRow = page.locator('#legend-card-list .map-key-row[data-tone="blue"]');
  await blueRow.hover();
  await expect.poll(async () => Number(await calloutBlue.evaluate((el) => getComputedStyle(el).opacity))).toBe(1);
  await expect.poll(async () => Number(await calloutEmerald.evaluate((el) => getComputedStyle(el).opacity))).toBeCloseTo(0.25, 2);

  await blueRow.click();
  await expect(calloutBlue).toHaveClass(/is-selected/);
  await expect(calloutEmerald).not.toHaveClass(/is-selected/);
  await expect.poll(async () => Number(await calloutEmerald.evaluate((el) => getComputedStyle(el).opacity))).toBeCloseTo(0.25, 2);
});

test('Map key stays hidden without custom legends and appears with dashed swatch for async-only custom legend', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem('conduitcraft-first-run-seen', '1'));
  await page.goto('/');

  await expect(page.locator('#legend-card')).toBeHidden();

  await page.locator('#dock .dock-fav').nth(0).click();
  await page.mouse.click(420, 320);
  await page.locator('#dock .dock-fav').nth(1).click();
  await page.mouse.click(720, 320);
  await expect(page.locator('.arch-node')).toHaveCount(2);

  await page.keyboard.press('w');
  const updated = await page.locator('.arch-node').evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    }),
  );
  await page.mouse.move(updated[0].x + updated[0].w / 2, updated[0].y + updated[0].h / 2);
  await page.mouse.down();
  await page.mouse.move(updated[1].x + updated[1].w / 2, updated[1].y + updated[1].h / 2, { steps: 8 });
  await page.mouse.up();

  await expect(page.locator('.conduit-group')).toHaveCount(1);
  // Still hidden because no custom legend label has been added yet.
  await expect(page.locator('#legend-card')).toBeHidden();

  // Select the wire and switch it to async.
  const mid = await page.evaluate(() => {
    const path = document.querySelector<SVGPathElement>('.conduit-group .conduit-hit');
    const ctm = path?.getScreenCTM();
    if (!path || !ctm) return null;
    const p = path.getPointAtLength(path.getTotalLength() / 2);
    const pt = new DOMPoint(p.x, p.y).matrixTransform(ctm);
    return { x: pt.x, y: pt.y };
  });
  expect(mid).not.toBeNull();
  await page.keyboard.press('v');
  await page.mouse.click(mid!.x, mid!.y);
  await page.locator('#prop-edge-sync').selectOption('async');

  // Add a custom legend for blue in Document Inspector.
  await page.locator('#canvas-viewport').click({ position: { x: 8, y: 8 } });
  if ((await page.locator('#workspace').getAttribute('data-inspector-collapsed')) === 'true') await page.keyboard.press(']');
  await page.locator('#prop-legend-blue').fill('Async bus');

  await expect(page.locator('#legend-card')).toBeVisible();
  await expect(page.locator('#legend-card-list .map-key-label')).toHaveText(['Async bus']);
  await expect(page.locator('#legend-card-list .map-key-swatch.is-dashed')).toHaveCount(1);

  // Without custom legends (like Lumen Relay), Map key remains hidden.
  await openLumenRelay(page);
  await expect(page.locator('#legend-card')).toBeHidden();
});
