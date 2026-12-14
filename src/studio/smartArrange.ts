/**
 * Smart Auto-Layout runner. Loaded on first use alongside `mermaidLayout.ts` so none of the smart layout engine
 * sits in the entry bundle. Arranges components inside one undo step with a 320 ms glide transition.
 */
import type { AutoLayoutOptions } from '../core/layout';
import { smartAutoLayout, type SmartLayoutResult } from '../core/mermaidLayout';
import { wiresGroup } from './dom';
import { renderAll } from './render';
import { app, fitToViewport, mutateWithHistory, performUndo } from './state';
import { notify } from './toast';

const GLIDE_MS = 320;
let busy = false;

const reducedMotion = (): boolean => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

export async function arrangeSmart(options: AutoLayoutOptions = {}, label?: string): Promise<void> {
  if (busy || app.doc.nodes.length === 0) return;
  busy = true;
  try {
    const isSel = Boolean(options.selectionOnly && options.selectedNodeIds && options.selectedNodeIds.length >= 2);
    const lockedFrames = new Set((app.doc.frames ?? []).filter((f) => f.locked).map((f) => f.id));
    for (let grew = true; grew; ) {
      grew = false;
      for (const f of app.doc.frames ?? []) {
        if (f.parentId && lockedFrames.has(f.parentId) && !lockedFrames.has(f.id)) {
          lockedFrames.add(f.id);
          grew = true;
        }
      }
    }
    if (isSel) {
      const selSet = new Set(options.selectedNodeIds);
      const unlocked = app.doc.nodes.filter((n) => selSet.has(n.id) && !n.locked && !(n.frameId && lockedFrames.has(n.frameId)));
      if (unlocked.length < 2) {
        notify('Selected components are locked, so there is nothing to arrange.');
        return;
      }
    } else {
      const anyMovable = app.doc.nodes.some((n) => !n.locked && !(n.frameId && lockedFrames.has(n.frameId)));
      if (!anyMovable) {
        notify('Every component is locked, so there is nothing to arrange.');
        return;
      }
    }

    const before = new Map(app.doc.nodes.map((n) => [n.id, { x: n.x, y: n.y }]));
    const prevDir = app.doc.direction;
    let result: SmartLayoutResult = { components: 0, frames: 0, zones: 0 };
    const changed = mutateWithHistory(() => {
      result = smartAutoLayout(app.doc, options);
      return result.components > 0 || result.frames > 0 || result.zones > 0 || app.doc.direction !== prevDir;
    });
    if (!changed) {
      notify('Already arranged this way.');
      return;
    }

    renderAll(true);
    fitToViewport();
    glide(before);

    const base = label || 'Applied auto-layout';
    const extras: string[] = [];
    if (result.frames > 0) extras.push(`${result.frames} ${result.frames === 1 ? 'frame' : 'frames'}`);
    if (result.zones > 0) extras.push(`${result.zones} ${result.zones === 1 ? 'swimlane' : 'swimlanes'}`);
    const suffix = extras.length > 0 ? ` (fitted ${extras.join(' and ')})` : '';
    notify(`${base}${suffix}`, { action: { label: 'Undo', onClick: () => performUndo() } });
  } finally {
    busy = false;
  }
}

function glide(before: Map<string, { x: number; y: number }>): void {
  if (reducedMotion()) return;
  for (const n of app.doc.nodes) {
    const was = before.get(n.id);
    const el = document.getElementById('node-' + n.id);
    if (!was || !el || (was.x === n.x && was.y === n.y)) continue;
    el.animate(
      [{ transform: `translate(${was.x - n.x}px, ${was.y - n.y}px)` }, { transform: 'translate(0, 0)' }],
      { duration: GLIDE_MS, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' },
    );
  }
  wiresGroup.animate([{ opacity: 0.15 }, { opacity: 1 }], { duration: GLIDE_MS, easing: 'ease-out' });
}
