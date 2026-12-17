import { expect, test, type Page } from '@playwright/test';
import { seedStorage } from './helpers';

const node = (id: string, title: string, x: number, y: number) => ({
  id,
  kind: 'core',
  accent: 'blue',
  icon: 'code',
  title,
  subtitle: '',
  eyebrow: 'SERVICE',
  footerLeft: '',
  chip: '',
  zoneLabel: '',
  interfaceLabel: '',
  summary: '',
  metrics: [],
  code: '{}',
  x,
  y,
  width: 220,
  height: 150,
});

async function loadElbowDiagram(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => sessionStorage.setItem('conduitcraft-home-shown', '1'));
  const doc = {
    title: 'Elbow Bend Test',
    direction: 'LR',
    stageWidth: 1400,
    stageHeight: 700,
    brand: { name: '', accent: '', logo: '' },
    nodes: [node('a', 'Left Service', 120, 140), node('b', 'Right Service', 720, 380)],
    edges: [
      {
        id: 'e-elbow',
        from: 'a',
        to: 'b',
        sourcePort: 'right',
        targetPort: 'left',
        tone: 'blue',
        route: 'orthogonal',
        label: 'RPC',
        animated: false,
      },
    ],
    zones: [],
    notesCards: [],
    simulations: [],
  };
  await seedStorage(page, { diagrams: [{ id: 'autosave', title: doc.title, updatedAt: Date.now(), doc }] });
  await page.goto('/');
  await page.locator('#btn-restore-open').click();
  await expect(page.locator('.conduit-group[data-edge-id="e-elbow"]')).toHaveCount(1);
}

test('rounded elbow exposes directional handle, inspector slider, and reset', async ({ page }) => {
  await loadElbowDiagram(page);

  await page.locator('.conduit-group[data-edge-id="e-elbow"] .conduit-hit').click({ force: true });
  const handle = page.locator('#wire-handles-svg .conduit-waypoint-handle[data-edge-id="e-elbow"]');
  await expect(handle).toBeVisible();
  await expect(handle).toHaveAttribute('data-bend-axis', 'x');

  const rail = page.locator('.conduit-group[data-edge-id="e-elbow"] .conduit-rail');
  const initialD = (await rail.getAttribute('d'))!;
  const box = (await handle.boundingBox())!;
  const startCx = box.x + box.width / 2;
  const startCy = box.y + box.height / 2;

  await page.mouse.move(startCx, startCy);
  await page.mouse.down();
  await page.mouse.move(startCx - 110, startCy, { steps: 6 });
  await page.mouse.up();

  const movedD = (await rail.getAttribute('d'))!;
  expect(movedD).not.toBe(initialD);

  const slider = page.locator('#prop-edge-bend');
  await expect(slider).toBeVisible();
  const min = Number(await slider.getAttribute('min'));
  const max = Number(await slider.getAttribute('max'));
  const targetVal = Math.round((min + max * 3) / 4);
  await slider.fill(String(targetVal));
  await slider.dispatchEvent('change');

  const sliderD = (await rail.getAttribute('d'))!;
  expect(sliderD).not.toBe(movedD);

  // Reset via inspector button restores initial automatic midpoint
  await page.getByRole('button', { name: 'Reset bend position' }).click();
  await expect(rail).toHaveAttribute('d', initialD);

  // Drag again and reset via double-click on the handle
  await slider.fill(String(targetVal));
  await slider.dispatchEvent('change');
  expect(await rail.getAttribute('d')).not.toBe(initialD);
  await handle.dblclick({ force: true });
  await expect(rail).toHaveAttribute('d', initialD);
});
