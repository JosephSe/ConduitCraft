import { expect, test, type Page } from '@playwright/test';
import {
  captureExports,
  clearSelection,
  dropFile,
  openExportDialog,
  openLumenRelay,
  placeComponent,
  runPaletteCommand,
} from './helpers';

const PASSPORT_MERMAID = `flowchart TD
  d1{"Passport about to be printed?"} -->|Yes| d2{"All final checks done?"}
  d2 -->|Yes| step["Passport Printed"]
  step --> endNode(["Passport Printed, new passport number allocated"])`;

const ALL_SHAPES_MERMAID = `flowchart TD
  s_pill(["Terminal Pill Label"])
  s_round["Rounded Step Label"]
  s_diam{"Decision Diamond?"}
  s_io[/"Input Output Label"\\]
  s_hex{{"Wait Event Hexagon"}}
  s_card[["Subflow Card Label"]]
  s_pill --> s_round --> s_diam --> s_io --> s_hex --> s_card`;

const EXPECTED_PASSPORT_LABELS = [
  'Passport about to be printed?',
  'All final checks done?',
  'Passport Printed',
  'Passport Printed, new passport number allocated',
];

async function openFlowchart(page: Page, mmd = PASSPORT_MERMAID, name = 'passport-flow.mmd'): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.locator('#canvas-viewport')).toBeVisible();
  await dropFile(page, name, mmd);
  await expect(page.locator('html')).toHaveAttribute('data-diagram-kind', 'flowchart');
  await expect(page.locator('.arch-node')).toHaveCount(mmd === PASSPORT_MERMAID ? 4 : 6);
  await clearSelection(page);
}

/** Drive `#canvas-viewport` wheel zoom (`ctrlKey: true`) so `applyTransform()` lands on the exact target zoom. */
async function setExactCanvasZoom(page: Page, targetScale: number): Promise<void> {
  await page.evaluate(async (target) => {
    const vp = document.getElementById('canvas-viewport')!;
    const world = document.getElementById('stage-world')!;
    const rect = vp.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    // Matches PINCH_ZOOM_PER_PX = 0.01 and MAX_DELTA_PX = 120 in src/studio/camera.ts.
    for (let i = 0; i < 30; i += 1) {
      const current = Number(world.style.zoom || 1);
      if (Math.abs(current - target) < 0.0005) break;
      const neededDelta = -Math.log(target / current) / 0.01;
      const clampedDelta = Math.max(-110, Math.min(110, neededDelta));
      vp.dispatchEvent(
        new WheelEvent('wheel', {
          deltaY: clampedDelta,
          deltaMode: 0,
          ctrlKey: true,
          clientX: cx,
          clientY: cy,
          bubbles: true,
          cancelable: true,
        }),
      );
    }
    await document.fonts.ready;
  }, targetScale);
}

interface ClearanceIssue {
  title: string;
  shape: string;
  reason: string;
  clearance: number;
}

/**
 * Inspect actual rendered line rects (`Range.getClientRects()`) in diagram coordinates
 * against the actual outline (diamond edges, pill semicircular caps, rounded/card borders)
 * rather than trusting only bounding boxes.
 */
async function measureRenderedFlowchart(page: Page) {
  return page.evaluate(() => {
    const world = document.getElementById('stage-world')!;
    const scale = Number(world.style.zoom || 1);
    const k = world.style.getPropertyValue('--k');
    const lod = world.dataset.lod ?? '';
    const nodes = [...document.querySelectorAll<HTMLElement>('#stage-world .arch-node')];
    const items = nodes.map((node) => {
      const shape = node.dataset.shape || 'rounded';
      const titleEl = node.querySelector<HTMLElement>('.node-title')!;
      const hitEl = node.querySelector<HTMLElement>('.node-select-hit')!;
      const cs = getComputedStyle(titleEl);
      const hitCs = getComputedStyle(hitEl);
      const nw = Number(node.style.getPropertyValue('--nw')) || node.offsetWidth;
      const nh = Number(node.style.getPropertyValue('--nh')) || node.offsetHeight;
      const hitRect = hitEl.getBoundingClientRect();

      const lineRects: Array<{ left: number; top: number; right: number; bottom: number }> = [];
      const walker = document.createTreeWalker(titleEl, NodeFilter.SHOW_TEXT);
      let textNode = walker.nextNode();
      while (textNode) {
        const range = document.createRange();
        range.selectNodeContents(textNode);
        for (const r of range.getClientRects()) {
          if (r.width < 0.5 || r.height < 0.5) continue;
          // Convert screen delta from hitRect into diagram coordinates.
          lineRects.push({
            left: (r.left - hitRect.left) / scale,
            top: (r.top - hitRect.top) / scale,
            right: (r.right - hitRect.left) / scale,
            bottom: (r.bottom - hitRect.top) / scale,
          });
        }
        textNode = walker.nextNode();
      }

      const issues: ClearanceIssue[] = [];
      const title = (titleEl.textContent ?? '').trim();
      if (titleEl.scrollWidth > titleEl.clientWidth + 1.5 || titleEl.scrollHeight > titleEl.clientHeight + 1.5) {
        issues.push({ title, shape, reason: 'title-scroll-overflow', clearance: -1 });
      }

      const border = shape === 'diamond' || shape === 'hexagon' || shape === 'trapezoid' || shape === 'circle' || shape === 'asymmetric' ? 1.5 : 1.25;
      for (const line of lineRects) {
        const corners: Array<[number, number]> = [
          [line.left, line.top],
          [line.right, line.top],
          [line.left, line.bottom],
          [line.right, line.bottom],
        ];
        if (shape === 'diamond') {
          const cx = nw / 2;
          const cy = nh / 2;
          const a = nw / 2 - border;
          const b = nh / 2 - border;
          for (const [x, y] of corners) {
            const dx = Math.abs(x - cx);
            const dy = Math.abs(y - cy);
            const clearance = (1 - dx / a - dy / b) / Math.hypot(1 / a, 1 / b);
            if (clearance < 5.5) {
              issues.push({ title, shape, reason: 'diamond-edge', clearance });
            }
          }
        } else if (shape === 'pill') {
          const cx = nw / 2;
          const cy = nh / 2;
          const rIn = nh / 2 - border;
          const straight = Math.max(0, nw / 2 - nh / 2);
          for (const [x, y] of corners) {
            const dx = Math.abs(x - cx);
            const dy = Math.abs(y - cy);
            const clearance = dx <= straight ? rIn - dy : rIn - Math.hypot(dx - straight, dy);
            if (clearance < 5.5) {
              issues.push({ title, shape, reason: 'pill-outline', clearance });
            }
          }
        } else {
          const inset = shape === 'card' ? 6.25 : border;
          const minX = inset;
          const maxX = nw - inset;
          const minY = inset;
          const maxY = nh - inset;
          for (const [x, y] of corners) {
            const clearance = Math.min(x - minX, maxX - x, y - minY, maxY - y);
            if (clearance < 5.5) {
              issues.push({ title, shape, reason: 'box-outline', clearance });
            }
          }
        }
      }

      return {
        title,
        shape,
        width: nw,
        height: nh,
        fontFamily: cs.fontFamily,
        fontSize: cs.fontSize,
        fontWeight: cs.fontWeight,
        lineHeight: cs.lineHeight,
        textAlign: cs.textAlign,
        whiteSpace: cs.whiteSpace,
        webkitLineClamp: cs.webkitLineClamp,
        paddingTop: hitCs.paddingTop,
        paddingBottom: hitCs.paddingBottom,
        lineCount: lineRects.length,
        issues,
      };
    });

    return {
      scale,
      k,
      lod,
      instrumentLoaded: document.fonts.check('500 14px "Instrument Sans"'),
      items,
    };
  });
}

test('passport flowchart renders 14px/500/1.2 Instrument Sans with full labels inside shape outlines at 98% and 100%', async ({ page }) => {
  await openFlowchart(page);

  for (const targetScale of [0.98, 1.0]) {
    await setExactCanvasZoom(page, targetScale);
    const m = await measureRenderedFlowchart(page);
    expect(m.instrumentLoaded).toBe(true);
    expect(m.k).toBe('1');
    expect(m.lod).toBe('high');
    expect(m.items.map((item) => item.title)).toEqual(EXPECTED_PASSPORT_LABELS);

    for (const item of m.items) {
      expect(item.fontFamily).toContain('Instrument Sans');
      expect(item.fontSize).toBe('14px');
      expect(item.fontWeight).toBe('500');
      expect(item.lineHeight).toBe('16.8px');
      expect(item.textAlign).toBe('center');
      expect(item.whiteSpace).toBe('pre-line');
      expect(parseFloat(item.paddingTop)).toBeGreaterThanOrEqual(7);
      expect(parseFloat(item.paddingBottom)).toBeGreaterThanOrEqual(7);
      expect(item.issues, `${item.title} at ${targetScale * 100}%`).toEqual([]);
    }

    // Short labels keep exact compact default sizes; only the overflowing terminal pill widens.
    expect(m.items[0]).toMatchObject({ shape: 'diamond', width: 196, height: 104 });
    expect(m.items[1]).toMatchObject({ shape: 'diamond', width: 196, height: 104 });
    expect(m.items[2]).toMatchObject({ shape: 'rounded', width: 196, height: 72 });
    expect(m.items[3].shape).toBe('pill');
    expect(m.items[3].width).toBeGreaterThan(156);
    expect(m.items[3].height).toBe(52);
  }
});

test('flowchart labels scale cleanly across all zoom & LoD thresholds without architecture takeover', async ({ page }) => {
  await openFlowchart(page);

  const zooms = [
    { scale: 0.5, lod: 'low' },
    { scale: 0.54, lod: 'low' },
    { scale: 0.55, lod: 'medium' },
    { scale: 0.75, lod: 'medium' },
    { scale: 0.79, lod: 'medium' },
    { scale: 0.8, lod: 'high' },
    { scale: 0.98, lod: 'high' },
    { scale: 1.0, lod: 'high' },
    { scale: 1.25, lod: 'high' },
  ];

  for (const { scale, lod } of zooms) {
    await setExactCanvasZoom(page, scale);
    const m = await measureRenderedFlowchart(page);
    expect(m.lod).toBe(lod);
    for (const item of m.items) {
      expect(item.fontFamily, `${item.title} @ ${scale}`).toContain('Instrument Sans');
      expect(item.fontWeight, `${item.title} @ ${scale}`).toBe('500');
      if (scale < 0.98) {
        const expectedSize = Math.min(34, Math.max(14, 13 / scale));
        expect(Math.abs(parseFloat(item.fontSize) - expectedSize), `${item.title} @ ${scale}`).toBeLessThanOrEqual(0.5);
      } else {
        expect(item.fontSize, `${item.title} @ ${scale}`).toBe('14px');
        expect(item.lineHeight, `${item.title} @ ${scale}`).toBe('16.8px');
        expect(item.webkitLineClamp, `${item.title} @ ${scale}`).toBe('none');
        expect(item.issues, `${item.title} @ ${scale}`).toEqual([]);
      }
    }
  }
});

test('passport flowchart keeps safe clearance in light and dark themes and under font fallback', async ({ page }) => {
  await openFlowchart(page);
  await setExactCanvasZoom(page, 0.98);
  const light = await measureRenderedFlowchart(page);
  for (const item of light.items) expect(item.issues).toEqual([]);

  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'graphite';
  });
  const dark = await measureRenderedFlowchart(page);
  for (const item of dark.items) expect(item.issues).toEqual([]);

  // Font-fallback check: block local woff2 fonts in a fresh page.
  await page.route('**/*.woff2', (route) => route.abort());
  await openFlowchart(page);
  await setExactCanvasZoom(page, 0.98);
  const fallback = await measureRenderedFlowchart(page);
  for (const item of fallback.items) {
    expect(item.fontSize).toBe('14px');
    expect(item.fontWeight).toBe('500');
    expect(item.issues).toEqual([]);
  }
});

test('all six flowchart primitives hold centered 14px/500 labels inside their outlines', async ({ page }) => {
  await openFlowchart(page, ALL_SHAPES_MERMAID, 'all-shapes.mmd');
  await setExactCanvasZoom(page, 0.98);
  const m = await measureRenderedFlowchart(page);
  expect(m.items).toHaveLength(6);
  for (const item of m.items) {
    expect(item.fontSize).toBe('14px');
    expect(item.fontWeight).toBe('500');
    expect(item.issues, `${item.shape}`).toEqual([]);
  }
});

test('architecture control keeps existing title typography and low-zoom LoD enlargement untouched', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await openLumenRelay(page);
  await expect(page.locator('.arch-node').first()).toBeVisible();
  await clearSelection(page);
  await setExactCanvasZoom(page, 0.5);
  await expect(page.locator('#stage-world')).toHaveAttribute('data-lod', 'low');

  const arch = await page.evaluate(() => {
    const title = document.querySelector<HTMLElement>('.arch-node .node-title')!;
    const cs = getComputedStyle(title);
    return {
      diagramKind: document.documentElement.dataset.diagramKind,
      fontFamily: cs.fontFamily,
      fontWeight: cs.fontWeight,
      fontSize: parseFloat(cs.fontSize),
    };
  });
  expect(arch.diagramKind).toBe('architecture');
  expect(arch.fontFamily).toContain('Bricolage Grotesque');
  expect(arch.fontWeight).toBe('700');
  expect(arch.fontSize).toBeGreaterThanOrEqual(29);
});

test('flowchart nodes can be selected and inline-renamed cleanly without clipping the edit overlay', async ({ page }) => {
  await openFlowchart(page);
  await setExactCanvasZoom(page, 0.98);

  const stepTitle = page.locator('.arch-node', { hasText: 'Passport Printed' }).first().locator('.node-title');
  await stepTitle.dblclick();
  const editor = page.locator('.inline-edit-input');
  await expect(editor).toBeVisible();
  await expect(editor).toBeFocused();
  const clipped = await editor.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return r.left < 0 || r.top < 0 || r.right > window.innerWidth || r.bottom > window.innerHeight || r.height < 24;
  });
  expect(clipped).toBe(false);

  await editor.fill('Passport Issued');
  await editor.press('Enter');
  await expect(editor).toHaveCount(0);
  await expect(page.locator('.arch-node .node-title', { hasText: 'Passport Issued' })).toBeVisible();
});

test('SVG, standalone HTML, and PNG stage picture exports match flowchart 14px/500 typography', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();
  await page.addInitScript(() => sessionStorage.setItem('conduitcraft-home-shown', '1'));
  await captureExports(page);

  await openFlowchart(page);
  await setExactCanvasZoom(page, 0.98);

  const exportText = async (buttonId: string, index: number) => {
    await openExportDialog(page);
    await page.locator(buttonId).click();
    await expect.poll(() => page.evaluate(() => (window as any).__exports.length)).toBeGreaterThanOrEqual(index);
    return page.evaluate(async (n) => {
      const w = window as any;
      const { url } = w.__exports[n - 1];
      return await (w.__blobs.get(url) as Blob).text();
    }, index);
  };

  const svg = await exportText('#btn-export-svg', 1);
  expect(svg).toContain('font-size="14" font-weight="500"');
  expect(svg).not.toContain('font-size="17" font-weight="600"');
  expect(svg).toContain('<tspan');
  for (const word of ['Passport', 'printed?', 'checks', 'done?', 'allocated']) {
    expect(svg).toContain(word);
  }

  const html = await exportText('#btn-export-html', 2);
  expect(html).toContain('data-diagram-kind="flowchart"');

  // Open standalone HTML in a clean page and verify computed styles and zero clipping.
  const viewer = await context.newPage();
  await viewer.setViewportSize({ width: 1280, height: 800 });
  await viewer.setContent(html);
  await viewer.evaluate(() => document.fonts.ready);
  const viewerCheck = await viewer.evaluate(() => {
    const titles = [...document.querySelectorAll<HTMLElement>('.arch-node .node-title')];
    return titles.map((el) => {
      const cs = getComputedStyle(el);
      return {
        text: el.textContent?.trim(),
        fontFamily: cs.fontFamily,
        fontSize: cs.fontSize,
        fontWeight: cs.fontWeight,
        lineHeight: cs.lineHeight,
        overflow: el.scrollWidth > el.clientWidth + 1.5 || el.scrollHeight > el.clientHeight + 1.5,
      };
    });
  });
  expect(viewerCheck.map((v) => v.text)).toEqual(EXPECTED_PASSPORT_LABELS);
  for (const v of viewerCheck) {
    expect(v.fontFamily).toContain('Instrument Sans');
    expect(v.fontSize).toBe('14px');
    expect(v.fontWeight).toBe('500');
    expect(v.lineHeight).toBe('16.8px');
    expect(v.overflow).toBe(false);
  }

  // Also verify stage picture PNG export and multi-page HTML export switching between architecture and flowchart pages.
  await openExportDialog(page);
  await page.locator('#btn-export-png').click();
  await expect.poll(() => page.evaluate(() => (window as any).__exports.length)).toBeGreaterThanOrEqual(3);
  const pngSize = await page.evaluate(async () => {
    const w = window as any;
    const { url } = w.__exports[2];
    const blob: Blob = w.__blobs.get(url);
    return blob.size;
  });
  expect(pngSize).toBeGreaterThan(1000);

  // Add an architecture page alongside the flowchart page and verify standalone HTML switches typography cleanly.
  if (await page.locator('#export-dialog').isVisible()) {
    await page.keyboard.press('Escape');
    await expect(page.locator('#export-dialog')).toBeHidden();
  }
  await page.locator('#page-add').click();
  await page.getByRole('menuitem', { name: 'New architecture page' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-diagram-kind', 'architecture');
  await placeComponent(page, 'service');
  await expect(page.locator('.arch-node')).toHaveCount(1);
  await clearSelection(page);

  const multiHtml = await exportText('#btn-export-html', 4);
  await viewer.setContent(multiHtml);
  await viewer.evaluate(() => document.fonts.ready);
  await expect(viewer.locator('.export-page-tab')).toHaveCount(2);

  // Exported multi-page HTML opens on page 0 (flowchart); switching to tab 1 opens the architecture page, and back restores flowchart.
  const initialFlowCheck = await viewer.evaluate(() => {
    const cs = getComputedStyle(document.querySelector<HTMLElement>('.arch-node .node-title')!);
    return {
      kind: document.documentElement.dataset.diagramKind,
      fontSize: cs.fontSize,
      fontWeight: cs.fontWeight,
      lineHeight: cs.lineHeight,
    };
  });
  expect(initialFlowCheck).toEqual({
    kind: 'flowchart',
    fontSize: '14px',
    fontWeight: '500',
    lineHeight: '16.8px',
  });

  await viewer.locator('.export-page-tab').nth(1).click();
  await viewer.evaluate(() => document.fonts.ready);
  const archCheck = await viewer.evaluate(() => {
    const cs = getComputedStyle(document.querySelector<HTMLElement>('.arch-node .node-title')!);
    return {
      kind: document.documentElement.dataset.diagramKind,
      fontFamily: cs.fontFamily,
      fontSize: cs.fontSize,
    };
  });
  expect(archCheck.kind).not.toBe('flowchart');
  expect(archCheck.fontFamily).toContain('Instrument Sans');
  expect(archCheck.fontSize).toBe('15px');

  await viewer.locator('.export-page-tab').first().click();
  await viewer.evaluate(() => document.fonts.ready);
  const flowTabCheck = await viewer.evaluate(() => {
    const cs = getComputedStyle(document.querySelector<HTMLElement>('.arch-node .node-title')!);
    return {
      kind: document.documentElement.dataset.diagramKind,
      fontSize: cs.fontSize,
      fontWeight: cs.fontWeight,
      lineHeight: cs.lineHeight,
    };
  });
  expect(flowTabCheck).toEqual({
    kind: 'flowchart',
    fontSize: '14px',
    fontWeight: '500',
    lineHeight: '16.8px',
  });

  await context.close();
});

test('flowchart wire capsules hug their text without dead space and wrap multi-line instead of hiding on short wires', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();
  await page.addInitScript(() => sessionStorage.setItem('conduitcraft-home-shown', '1'));
  await captureExports(page);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.locator('#canvas-viewport')).toBeVisible();

  // Long wire: single-line capsule hugs text tightly, short "No" capsule is < 50px wide;
  // Short wire (100px span): wraps multi-line and stays visible instead of hiding.
  const longWireDoc = {
    title: 'Wire capsules',
    diagramKind: 'flowchart',
    direction: 'LR',
    stageWidth: 1680,
    stageHeight: 920,
    brand: { name: '', accent: '', logo: '' },
    nodes: [
      { id: 'd1', kind: 'service', shape: 'diamond', accent: 'blue', icon: 'code', title: 'Passport check?', subtitle: '', eyebrow: '', footerLeft: '', chip: '', zoneLabel: '', interfaceLabel: '', summary: '', metrics: [], code: '{}', x: 80, y: 120, width: 196, height: 104 },
      { id: 's1', kind: 'service', shape: 'rounded', accent: 'blue', icon: 'code', title: 'Manual review', subtitle: '', eyebrow: '', footerLeft: '', chip: '', zoneLabel: '', interfaceLabel: '', summary: '', metrics: [], code: '{}', x: 640, y: 136, width: 196, height: 72 },
      { id: 's2', kind: 'service', shape: 'rounded', accent: 'blue', icon: 'code', title: 'Auto pass', subtitle: '', eyebrow: '', footerLeft: '', chip: '', zoneLabel: '', interfaceLabel: '', summary: '', metrics: [], code: '{}', x: 80, y: 340, width: 196, height: 72 },
      { id: 's3', kind: 'service', shape: 'rounded', accent: 'blue', icon: 'code', title: 'Short wire target', subtitle: '', eyebrow: '', footerLeft: '', chip: '', zoneLabel: '', interfaceLabel: '', summary: '', metrics: [], code: '{}', x: 376, y: 340, width: 196, height: 72 },
    ],
    edges: [
      { id: 'e_long', from: 'd1', to: 's1', sourcePort: 'right', targetPort: 'left', tone: 'blue', route: 'auto', label: 'Yes - partial match or false positive', animated: true },
      { id: 'e_no', from: 'd1', to: 's2', sourcePort: 'bottom', targetPort: 'top', tone: 'rose', route: 'auto', label: 'No', animated: true },
      // Wire span is 100px (376 - 276), shorter than the single-line label width: must wrap multi-line and stay visible.
      { id: 'e_short', from: 's2', to: 's3', sourcePort: 'right', targetPort: 'left', tone: 'emerald', route: 'auto', label: 'Yes - partial match or false positive', animated: true },
    ],
    zones: [],
    notesCards: [],
    simulations: [],
  };

  await dropFile(page, 'wire-capsules.blueprint.json', JSON.stringify(longWireDoc));
  await expect(page.locator('#wire-labels-svg .conduit-badge-hit')).toHaveCount(3);
  await setExactCanvasZoom(page, 0.98);

  const metrics = await page.evaluate(() => {
    const scale = Number(document.getElementById('stage-world')!.style.zoom || 1);
    return ['e_long', 'e_no', 'e_short'].map((id) => {
      const badge = document.querySelector<SVGGElement>(`#wire-labels-svg .conduit-badge-hit[data-edge-id="${id}"]`)!;
      const bg = badge.querySelector<SVGRectElement>('.route-pill-bg')!;
      const text = badge.querySelector<SVGTextElement>('.route-pill-text')!;
      const bgBox = bg.getBoundingClientRect();
      const textBox = text.getBoundingClientRect();
      return {
        id,
        visible: getComputedStyle(badge).display !== 'none',
        fits: badge.dataset.fits,
        tspanCount: text.querySelectorAll('tspan').length,
        pillWidth: bgBox.width / scale,
        pillHeight: bgBox.height / scale,
        textWidth: textBox.width / scale,
        sidePaddingTotal: (bgBox.width - textBox.width) / scale,
        textFitsInsidePill: textBox.left >= bgBox.left + 2 && textBox.right <= bgBox.right - 2 && textBox.top >= bgBox.top && textBox.bottom <= bgBox.bottom,
      };
    });
  });

  const longM = metrics.find((m) => m.id === 'e_long')!;
  expect(longM.visible).toBe(true);
  expect(longM.sidePaddingTotal).toBeGreaterThanOrEqual(10);
  expect(longM.sidePaddingTotal).toBeLessThanOrEqual(20);
  expect(longM.textFitsInsidePill).toBe(true);

  const noM = metrics.find((m) => m.id === 'e_no')!;
  expect(noM.visible).toBe(true);
  expect(noM.pillWidth).toBeLessThan(50);
  expect(noM.textFitsInsidePill).toBe(true);

  const shortM = metrics.find((m) => m.id === 'e_short')!;
  expect(shortM.visible).toBe(true);
  expect(shortM.fits).toBe('1');
  expect(shortM.tspanCount).toBeGreaterThanOrEqual(2);
  expect(shortM.pillHeight).toBeGreaterThan(28);
  expect(shortM.pillWidth).toBeLessThan(longM.pillWidth);
  expect(shortM.textFitsInsidePill).toBe(true);

  // Verify SVG and standalone HTML exports preserve multi-line wrapped wire capsules.
  await openExportDialog(page);
  await page.locator('#btn-export-svg').click();
  await expect.poll(() => page.evaluate(() => (window as any).__exports.length)).toBeGreaterThanOrEqual(1);
  const svg = await page.evaluate(async () => {
    const w = window as any;
    return await (w.__blobs.get(w.__exports[0].url) as Blob).text();
  });
  expect(svg).toContain('Yes - partial match');
  expect(svg).toContain('false positive');

  await openExportDialog(page);
  await page.locator('#btn-export-html').click();
  await expect.poll(() => page.evaluate(() => (window as any).__exports.length)).toBeGreaterThanOrEqual(2);
  const html = await page.evaluate(async () => {
    const w = window as any;
    return await (w.__blobs.get(w.__exports[1].url) as Blob).text();
  });
  const viewer = await context.newPage();
  await viewer.setViewportSize({ width: 1280, height: 800 });
  await viewer.setContent(html);
  await viewer.evaluate(() => document.fonts.ready);
  const shortExportTspans = await viewer.locator('[data-edge="e_short"] .route-pill-text tspan').count();
  expect(shortExportTspans).toBeGreaterThanOrEqual(2);

  await context.close();
});

test('flowchart component and frame titles both enlarge at low LoD zoom', async ({ page }) => {
  const mmd = `flowchart TD
  subgraph Auth["Authentication"]
    a(["Start"]) -->|Yes| b{"Valid?"}
  end`;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.locator('#canvas-viewport')).toBeVisible();
  await dropFile(page, 'frame-zoom.mmd', mmd);
  await expect(page.locator('html')).toHaveAttribute('data-diagram-kind', 'flowchart');
  await expect(page.locator('.frame-title-bar')).toHaveCount(1);
  await clearSelection(page);

  for (const scale of [0.4, 0.5, 0.55, 0.65, 0.75, 0.85, 1.0, 1.25]) {
    await setExactCanvasZoom(page, scale);
    const measured = await page.evaluate(() => {
      const bar = document.querySelector<HTMLElement>('.frame-title-bar')!;
      const nodeTitle = document.querySelector<HTMLElement>('.node-title')!;
      const barCs = getComputedStyle(bar);
      const nodeCs = getComputedStyle(nodeTitle);
      return {
        barFontSize: parseFloat(barCs.fontSize),
        nodeFontSize: parseFloat(nodeCs.fontSize),
      };
    });
    const expectedBar = Math.min(34, Math.max(12, 12 / scale));
    const expectedNode = Math.min(34, Math.max(14, 13 / scale));
    expect(Math.abs(measured.barFontSize - expectedBar), `frame fontSize @ ${scale}`).toBeLessThanOrEqual(0.5);
    expect(Math.abs(measured.nodeFontSize - expectedNode), `node fontSize @ ${scale}`).toBeLessThanOrEqual(0.5);
  }
});

test('inline editing wraps long text inside a flowchart Start/End pill instead of scrolling horizontally', async ({ page }) => {
  const mmd = `flowchart TD
  startNode(["Review items used and follow-up actions required before closing"]) -->|Yes| nextStep{"Confirm?"}`;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.locator('#canvas-viewport')).toBeVisible();
  await dropFile(page, 'pill-wrap.mmd', mmd);
  await expect(page.locator('html')).toHaveAttribute('data-diagram-kind', 'flowchart');
  await clearSelection(page);
  await setExactCanvasZoom(page, 1.0);

  const pillTitle = page.locator('.arch-node[data-shape="pill"] .node-title').first();
  await pillTitle.dblclick();

  const editor = page.locator('.inline-edit-input');
  await expect(editor).toBeVisible();
  await expect(editor).toBeFocused();

  const initial = await editor.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return {
      tagName: el.tagName,
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      height: r.height,
      top: r.top,
      bottom: r.bottom,
    };
  });
  expect(initial.tagName).toBe('TEXTAREA');
  expect(initial.scrollWidth).toBeLessThanOrEqual(initial.clientWidth);
  expect(initial.height).toBeGreaterThan(44);

  const longer = 'Review items used and follow-up actions required before closing this incident report and archiving logs';
  await editor.fill(longer);
  const grown = await editor.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return {
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      height: r.height,
      top: r.top,
      bottom: r.bottom,
      viewportHeight: window.innerHeight,
    };
  });
  expect(grown.scrollWidth).toBeLessThanOrEqual(grown.clientWidth);
  expect(grown.height).toBeGreaterThanOrEqual(initial.height);
  expect(grown.top).toBeGreaterThanOrEqual(0);
  expect(grown.bottom).toBeLessThanOrEqual(grown.viewportHeight);

  await editor.fill('Start');
  const shrunk = await editor.evaluate((el) => el.getBoundingClientRect().height);
  expect(shrunk).toBeLessThan(initial.height);

  await editor.fill('Updated Start Label');
  await editor.press('Enter');
  await expect(editor).toHaveCount(0);
  await expect(pillTitle).toHaveText('Updated Start Label');
});
