/**
 * The dock's component half (6.4, 7.1, 7.2): six favourite cut-outs, click to arm, and the "All components" button.
 * The tool buttons (Select, Wire, Hand, Text, Frame) are wired at the end of this file. A favourite can be dragged onto the sheet, or clicked: the pointer then
 * carries a ghost of the component and the next click on the sheet places it (Shift keeps placing, Esc puts it back).
 * From the keyboard, Enter places it at the centre of the view, as the old palette did.
 */
import { getNodeDimensions } from '../core/layout';
import { FLOWCHART_STENCILS, findFlowchartStencil, findStencil, type StencilDefinition } from '../templates/presets';
import { TONE_CSS } from '../shared/tones';
import { cutoutDrawing, renderCutoutMarkup } from '../ui/cutout';
import { FAVOURITE_COUNT, normaliseFavourites } from './dockFavourites';
import { hudStatusTip, viewport } from './dom';
import { findPaletteCommand } from './palette';
import { addNodeAt, attachStencilDragAndDrop } from './interactions';
import { TOOL_TIPS } from './pointerTool';
import { app, screenToWorld } from './state';

const STORAGE_KEY = 'conduitcraft:dock-favourites';
export function getFavourites(): string[] {
  try {
    return normaliseFavourites(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'));
  } catch {
    return normaliseFavourites(null);
  }
}

function showingFlowchart(): boolean {
  return document.documentElement.dataset.diagramKind === 'flowchart';
}

function stencilById(id: string): StencilDefinition | undefined {
  return findStencil(id) ?? findFlowchartStencil(id);
}

function favouriteIds(): string[] {
  return showingFlowchart() ? FLOWCHART_STENCILS.map((s) => s.id) : getFavourites();
}

/** Replace one slot (S4's tray drops a cut-out onto the dock through this). */
export function setFavourite(index: number, id: string): void {
  if (showingFlowchart()) return;
  const list = getFavourites();
  if (index < 0 || index >= FAVOURITE_COUNT || !findStencil(id)) return;
  list[index] = id;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Storage unavailable: the change lasts until reload.
  }
  renderFavourites();
}

let armedId: string | null = null;
let armedName: string | undefined;
let ghost: HTMLElement | null = null;

function favButtons(): HTMLButtonElement[] {
  return Array.from(document.querySelectorAll<HTMLButtonElement>('.dock-fav'));
}

function syncArmed(): void {
  const workspace = document.getElementById('workspace');
  if (workspace) {
    if (armedId) workspace.dataset.armed = armedId;
    else delete workspace.dataset.armed;
  }
  for (const btn of favButtons()) btn.setAttribute('aria-pressed', String(btn.dataset.stencilId === armedId));
}

export function disarm(): void {
  if (!armedId) return;
  armedId = null;
  ghost?.remove();
  ghost = null;
  syncArmed();
  hudStatusTip.textContent = TOOL_TIPS[app.pointerTool];
}

function moveGhost(x: number, y: number): void {
  ghost?.style.setProperty('--gx', String(x));
  ghost?.style.setProperty('--gy', String(y));
}

export function arm(id: string, x?: number, y?: number, name?: string): void {
  const stencil = stencilById(id);
  if (!stencil) return;
  ghost?.remove();
  armedId = id;
  armedName = name;
  const drawing = cutoutDrawing(stencil);
  ghost = document.createElement('div');
  ghost.className = 'stencil-drag-ghost cutout-carry is-full';
  ghost.style.setProperty('--t', TONE_CSS[stencil.accent][0]);
  // The size it will have on the sheet at the current zoom, so the next click lands where the outline shows.
  ghost.style.setProperty('--carry-w', `${drawing.width * app.scale}px`);
  ghost.style.setProperty('--carry-h', `${drawing.height * app.scale}px`);
  ghost.innerHTML = renderCutoutMarkup(stencil, { carried: true });
  document.body.appendChild(ghost);
  moveGhost(x ?? window.innerWidth / 2, y ?? window.innerHeight / 2);
  syncArmed();
  hudStatusTip.textContent = `Click the sheet to place ${stencil.paletteTitle}. Shift keeps placing, Esc puts it back.`;
}

function placeArmed(clientX: number, clientY: number): void {
  if (!armedId) return;
  const stencil = stencilById(armedId);
  const dims =
    stencil?.preset?.width && stencil.preset.height
      ? { width: stencil.preset.width, height: stencil.preset.height }
      : getNodeDimensions(stencil?.kind ?? 'service');
  const [wx, wy] = screenToWorld(clientX, clientY);
  addNodeAt(armedId, wx - dims.width / 2, wy - dims.height / 2, armedName);
}

function renderFavourites(): void {
  const host = document.getElementById('dock-favs');
  if (!host) return;
  host.replaceChildren();
  for (const id of favouriteIds()) {
    const stencil = stencilById(id);
    if (!stencil) continue;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dock-fav cut';
    btn.dataset.stencilId = stencil.id;
    btn.dataset.stencilKind = stencil.kind;
    btn.setAttribute('aria-pressed', 'false');
    btn.setAttribute('aria-label', `${stencil.paletteTitle}: click to place, or drag onto the sheet`);
    btn.setAttribute('data-tip', stencil.paletteTitle);
    btn.setAttribute('data-tip-pos', 'top');
    btn.style.setProperty('--t', TONE_CSS[stencil.accent][0]);
    btn.innerHTML = renderCutoutMarkup(stencil);
    attachStencilDragAndDrop(btn, stencil.id, stencil.paletteTitle, {
      // A tap or click carries the component to the sheet; a drag takes it there directly.
      onTap: (e) => (armedId === stencil.id ? disarm() : arm(stencil.id, e.clientX, e.clientY)),
    });
    host.appendChild(btn);
  }
  syncArmed();
}

const TOOL_ACTION: Record<string, string> = {
  select: 'tool-select',
  connect: 'tool-connect',
  hand: 'tool-hand',
  text: 'tool-text',
  frame: 'tool-frame',
};

/**
 * The tool buttons are another surface for the same actions the palette and shortcuts run: clicking Select or Wire
 * runs `tool-select` / `tool-connect`, and the pressed state follows `data-tool` on the workspace, so it stays right
 * however the tool was changed.
 */
function initDockTools(): void {
  const workspace = document.getElementById('workspace');
  if (!workspace) return;
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-rail-tool]'));
  const sync = () => {
    const tool = workspace.dataset.tool || 'select';
    for (const btn of buttons) btn.setAttribute('aria-pressed', String(btn.dataset.railTool === tool));
  };
  for (const btn of buttons) {
    btn.addEventListener('click', () => {
      const id = TOOL_ACTION[btn.dataset.railTool ?? ''];
      if (id) findPaletteCommand(id)?.run();
      // Keep the sheet unobstructed when switching to a tool.
      void import('./composer').then((m) => m.closeComposer());
    });
  }
  new MutationObserver(sync).observe(workspace, { attributes: true, attributeFilter: ['data-tool'] });
  sync();
}

export function initDock(): void {
  initDockTools();
  renderFavourites();

  document.addEventListener('pointermove', (e) => {
    if (ghost) moveGhost(e.clientX, e.clientY);
  });
  // The next press on the sheet places the component. Capture phase, so selecting or panning does not also happen.
  viewport.addEventListener(
    'pointerdown',
    (e) => {
      if (!armedId || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      placeArmed(e.clientX, e.clientY);
      if (!e.shiftKey) disarm();
    },
    true,
  );
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && armedId) {
        e.stopImmediatePropagation();
        disarm();
      }
    },
    true,
  );
  // Choosing a tool, or leaving Design, puts the component back.
  new MutationObserver(() => {
    if (armedId && (app.pointerTool !== 'select' || app.workspaceMode !== 'design')) disarm();
  }).observe(document.getElementById('workspace')!, { attributes: true, attributeFilter: ['data-tool', 'data-mode'] });
  let shownKind = document.documentElement.dataset.diagramKind ?? 'architecture';
  new MutationObserver(() => {
    const next = document.documentElement.dataset.diagramKind ?? 'architecture';
    if (next === shownKind) return;
    shownKind = next;
    disarm();
    renderFavourites();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-diagram-kind'] });

  // "Add or find anything" opens the unified composer (§7). Lazy-loaded on first use.
  document.getElementById('btn-all-components')?.addEventListener('click', (e) => {
    void import('./composer').then((m) => m.toggleComposer(e.currentTarget as HTMLElement));
  });
}
