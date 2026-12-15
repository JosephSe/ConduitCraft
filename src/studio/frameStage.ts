/**
 * Frames on the canvas (F-09): drawing them with the Frame tool, dragging a frame by its title strip (its contents
 * move with it), resizing, and the frame panel in the inspector. Loaded the first time a diagram has a frame or
 * the Frame tool is picked, so it stays out of the entry bundle. The geometry rules live in `core/frames.ts`.
 */
import '../styles/frames.css';
import type { DiagramFrame } from '../types';
import { FRAME_MIN_HEIGHT, FRAME_MIN_WIDTH } from '../core/frames';
import {
  adoptByGeometry,
  createFrame,
  duplicateFrame,
  frameAndDescendantIds,
  groupIntoFrame,
  moveFrame,
  notesInFrames,
  removeFrame,
} from '../core/frameOps';
import { expandStageToFit } from '../core/layout';
import { nextUid } from '../templates/presets';
import { announce } from './a11y';
import { framesLayer, stageWorld, viewport } from './dom';
import { commitRename, startTextEdit } from './inlineRename';
import { notify } from './toast';
import { makeTextInput, makeToneField, renderPropertyEditor } from './inspector';
import { scheduleMinimapPaint } from './minimap';
import { setPointerTool } from './pointerTool';
import { reconcileKeyed } from './reconcile';
import { applySelection, renderAll, renderNodes, renderNotesCards, renderWiresOnly, renderZones } from './render';
import { toggleSelectedFrame } from './keyedStage';
import { app, beginHistoryGesture, endHistoryGesture, isSelectedFrame, performUndo, pushHistory, pushHistoryNudge, screenToWorld, setSelection } from './state';

const area = (f: DiagramFrame) => f.width * f.height;
const snap = (v: number) => (app.snapToGrid ? Math.round(v / 16) * 16 : Math.round(v));
const liveFrame = (id: string) => app.doc.frames?.find((f) => f.id === id);

/**
 * True while a frame is being dragged. Ownership is fixed for the whole gesture: re-adopting by geometry on every
 * move would pick up each component the frame passes over and carry it off.
 */
let frameDragActive = false;

export function renderFrames(): void {
  // Who owns what follows from where things sit, so it is settled before anything is drawn (except mid-drag).
  if (!frameDragActive) adoptByGeometry(app.doc);
  // Larger frames first, so a frame inside another is drawn on top of it.
  const frames = [...(app.doc.frames ?? [])].sort((a, b) => area(b) - area(a));
  reconcileKeyed(
    framesLayer,
    frames,
    (f) => f.id,
    (el) => (el as HTMLElement).dataset.frameId,
    () => 'frame',
    createFrameBox,
    (el, f) => paintFrame(el as HTMLElement, f),
  );
  scheduleMinimapPaint();
}

function paintFrame(box: HTMLElement, frame: DiagramFrame): void {
  box.style.setProperty('--fx', String(frame.x));
  box.style.setProperty('--fy', String(frame.y));
  box.style.setProperty('--fw', String(frame.width));
  box.style.setProperty('--fh', String(frame.height));
  box.dataset.tone = frame.tone;
  box.classList.toggle('is-locked', Boolean(frame.locked));
  box.classList.toggle('is-selected', isSelectedFrame(frame.id));
  box.setAttribute('aria-label', `Frame ${frame.title}`);
  const bar = box.querySelector('.frame-title-bar');
  if (bar && bar.textContent !== frame.title) bar.textContent = frame.title;
}

/** After components were moved by hand: settle who is inside which frame, and redraw. */
export function settleFrames(): void {
  if (adoptByGeometry(app.doc)) renderFrames();
}

export function renameFrameInline(id: string): void {
  if (app.workspaceMode !== 'design') return;
  const frame = liveFrame(id);
  if (!frame) return;
  if (frame.locked) {
    notify(`"${frame.title}" is locked. Unlock it to rename.`);
    return;
  }
  const textEl = document.querySelector(`.frame-box[data-frame-id="${CSS.escape(id)}"] .frame-title-bar`);
  startTextEdit(textEl, frame.title, 'Frame name', (value) =>
    commitRename('Frame', () => {
      const live = liveFrame(id);
      if (live) live.title = value;
    }, value),
  );
}

/** Delete the selected frame. The components inside stay where they are. */
export function deleteFrame(id: string): void {
  const frame = liveFrame(id);
  if (!frame) return;
  if (frame.locked) {
    notify(`Cannot delete locked frame "${frame.title}"`);
    return;
  }
  pushHistory();
  removeFrame(app.doc, id);
  setSelection({ type: 'none' });
  renderAll(true);
  notify('Deleted frame. Its components stay.', { action: { label: 'Undo', onClick: () => performUndo() } });
}

/** Repaint the frames, the components they own, the notes and the wires after a gesture changed positions. */
function repaintAfterChange(includeZones = false): void {
  expandStageToFit(app.doc);
  renderFrames();
  if (includeZones) renderZones();
  renderNodes();
  renderNotesCards();
  renderWiresOnly();
}

/** Make a frame around the selected components and notes (Group into frame). */
export function groupSelectionToFrame(): void {
  const sel = app.selection;
  const nodeIds = sel.type === 'node' ? [sel.id] : sel.type === 'multi' ? sel.ids : [];
  const noteIds = sel.type === 'notes' ? [sel.id] : sel.type === 'multi' ? (sel.notesIds ?? []) : [];
  if (nodeIds.length + noteIds.length === 0) {
    notify('Select components to put in a frame');
    return;
  }
  pushHistory();
  const frame = groupIntoFrame(app.doc, nodeIds, noteIds, nextUid('frame'));
  if (!frame) return;
  expandStageToFit(app.doc);
  setSelection({ type: 'frame', id: frame.id });
  renderAll(true);
  announce(`Grouped into a frame. ${app.doc.nodes.filter((n) => n.frameId === frame.id).length} components inside it.`);
}

/** Duplicate the selected frame with everything in it. */
export function duplicateSelectedFrame(): void {
  const sel = app.selection;
  if (sel.type !== 'frame') return;
  pushHistory();
  const copy = duplicateFrame(app.doc, sel.id, nextUid);
  if (!copy) return;
  expandStageToFit(app.doc);
  setSelection({ type: 'frame', id: copy.id });
  renderAll(true);
  notify('Duplicated frame and what is in it');
}

/** Move a frame and what it holds from the keyboard. */
export function nudgeFrame(id: string, dx: number, dy: number): boolean {
  const frame = liveFrame(id);
  if (!frame) return false;
  if (frame.locked) {
    notify(`"${frame.title}" is locked. Unlock it to move it.`);
    return false;
  }
  pushHistoryNudge();
  moveFrame(app.doc, id, dx, dy);
  repaintAfterChange();
  announce(`Frame ${frame.title} moved`);
  return true;
}

function createFrameBox(frame: DiagramFrame): HTMLElement {
  const box = document.createElement('div');
  box.className = 'frame-box';
  box.dataset.frameId = frame.id;
  box.setAttribute('role', 'group');
  const bar = document.createElement('div');
  bar.className = 'frame-title-bar';
  const handle = document.createElement('div');
  handle.className = 'frame-resize-handle';
  handle.title = 'Drag to resize the frame';
  box.append(bar, handle);

  // --- Move: dragging the title strip carries the frame, the frames inside it and what they own (plus any multi-selection).
  let start: { x: number; y: number } | null = null;
  let origins = new Map<string, [number, number]>();
  let moved = false;
  let draggedInMulti = false;
  let draggedZones = false;

  const isToggleFrameEvent = (e: MouseEvent | PointerEvent) =>
    e.shiftKey || e.metaKey || e.ctrlKey || (app.selectionUnselectMode && isSelectedFrame(frame.id));

  bar.addEventListener('pointerdown', (e) => {
    if (app.workspaceMode !== 'design' || e.button !== 0) return;
    const current = liveFrame(frame.id);
    if (!current) return;
    e.stopPropagation();
    if (isToggleFrameEvent(e)) {
      toggleSelectedFrame(current.id);
      return;
    }
    const inMulti = app.selection.type === 'multi' && (app.selection.frameIds ?? []).includes(current.id);
    if (!inMulti) applySelection({ type: 'frame', id: current.id }, { refreshIfUnchanged: true });
    if (current.locked) return;

    const frameIds = new Set<string>();
    const seedFrames = inMulti ? (app.selection.type === 'multi' ? (app.selection.frameIds ?? []) : []) : [current.id];
    for (const fid of seedFrames) {
      for (const id of frameAndDescendantIds(app.doc.frames ?? [], fid)) frameIds.add(id);
    }
    const nodeIds = new Set<string>(inMulti && app.selection.type === 'multi' ? app.selection.ids : []);
    for (const n of app.doc.nodes) if (n.frameId && frameIds.has(n.frameId)) nodeIds.add(n.id);
    const noteIds = new Set<string>(inMulti && app.selection.type === 'multi' ? (app.selection.notesIds ?? []) : []);
    for (const c of notesInFrames(app.doc, frameIds)) noteIds.add(c.id);
    const zoneIds = new Set<string>(inMulti && app.selection.type === 'multi' ? (app.selection.zoneIds ?? []) : []);

    origins = new Map();
    for (const f of app.doc.frames ?? []) if (frameIds.has(f.id)) origins.set(`f:${f.id}`, [f.x, f.y]);
    for (const n of app.doc.nodes) if (nodeIds.has(n.id)) origins.set(`n:${n.id}`, [n.x, n.y]);
    for (const c of app.doc.notesCards) if (noteIds.has(c.id)) origins.set(`c:${c.id}`, [c.x, c.y]);
    for (const z of app.doc.zones) if (zoneIds.has(z.id)) origins.set(`z:${z.id}`, [z.x, 16]);
    start = { x: e.clientX, y: e.clientY };
    moved = false;
    draggedInMulti = inMulti;
    draggedZones = zoneIds.size > 0;
    bar.setPointerCapture(e.pointerId);
  });
  bar.addEventListener('pointermove', (e) => {
    if (!start || !bar.hasPointerCapture(e.pointerId)) return;
    const dx = (e.clientX - start.x) / app.scale;
    const dy = (e.clientY - start.y) / app.scale;
    if (!moved && Math.hypot(dx, dy) > 4) {
      beginHistoryGesture();
      pushHistory();
      moved = true;
      frameDragActive = true;
      box.classList.add('dragging');
    }
    if (!moved) return;
    let stepX = snap(dx);
    let stepY = snap(dy);
    for (const [key, [ox, oy]] of origins) {
      const minY = key.startsWith('c:') || key.startsWith('z:') ? 16 : 24;
      stepX = Math.max(stepX, Math.min(0, 16 - ox));
      stepY = Math.max(stepY, Math.min(0, minY - oy));
    }
    for (const f of app.doc.frames ?? []) {
      const o = origins.get(`f:${f.id}`);
      if (o) {
        f.x = Math.max(16, o[0] + stepX);
        f.y = Math.max(24, o[1] + stepY);
      }
    }
    for (const n of app.doc.nodes) {
      const o = origins.get(`n:${n.id}`);
      if (o) {
        n.x = Math.max(16, o[0] + stepX);
        n.y = Math.max(24, o[1] + stepY);
      }
    }
    for (const c of app.doc.notesCards) {
      const o = origins.get(`c:${c.id}`);
      if (o) {
        c.x = Math.max(16, o[0] + stepX);
        c.y = Math.max(16, o[1] + stepY);
      }
    }
    if (draggedZones) {
      for (const z of app.doc.zones) {
        const o = origins.get(`z:${z.id}`);
        if (o) z.x = Math.max(16, o[0] + stepX);
      }
    }
    repaintAfterChange(draggedZones);
  });
  const endMove = () => {
    const didMove = moved;
    start = null;
    moved = false;
    draggedInMulti = false;
    draggedZones = false;
    box.classList.remove('dragging');
    if (didMove) {
      // Settle ownership once, where the frame was dropped.
      frameDragActive = false;
      renderFrames();
      endHistoryGesture();
      renderPropertyEditor();
    }
  };
  bar.addEventListener('pointerup', (e) => {
    e.stopPropagation();
    const wasMoved = moved;
    const wasInMulti = draggedInMulti;
    endMove();
    if (!wasMoved && wasInMulti && !isToggleFrameEvent(e)) {
      applySelection({ type: 'frame', id: frame.id }, { refreshIfUnchanged: true });
    }
  });
  bar.addEventListener('lostpointercapture', endMove);
  bar.addEventListener('dblclick', (e) => {
    if (app.workspaceMode !== 'design') return;
    e.stopPropagation();
    renameFrameInline(frame.id);
  });

  // --- Resize from the bottom-right handle.
  let resizeStart: { x: number; y: number; w: number; h: number } | null = null;
  let resized = false;
  handle.addEventListener('pointerdown', (e) => {
    if (app.workspaceMode !== 'design' || e.button !== 0) return;
    const current = liveFrame(frame.id);
    if (!current || current.locked) return;
    e.stopPropagation();
    applySelection({ type: 'frame', id: current.id });
    resizeStart = { x: e.clientX, y: e.clientY, w: current.width, h: current.height };
    resized = false;
    handle.setPointerCapture(e.pointerId);
  });
  handle.addEventListener('pointermove', (e) => {
    const current = liveFrame(frame.id);
    if (!resizeStart || !current || !handle.hasPointerCapture(e.pointerId)) return;
    const dw = (e.clientX - resizeStart.x) / app.scale;
    const dh = (e.clientY - resizeStart.y) / app.scale;
    if (!resized && Math.hypot(dw, dh) > 4) {
      beginHistoryGesture();
      pushHistory();
      resized = true;
    }
    if (!resized) return;
    current.width = Math.max(FRAME_MIN_WIDTH, snap(resizeStart.w + dw));
    current.height = Math.max(FRAME_MIN_HEIGHT, snap(resizeStart.h + dh));
    expandStageToFit(app.doc);
    renderFrames();
  });
  const endResize = () => {
    resizeStart = null;
    if (!resized) return;
    resized = false;
    // What now lies inside the frame belongs to it, and what no longer does is let go.
    adoptByGeometry(app.doc);
    endHistoryGesture();
    renderAll(true);
  };
  handle.addEventListener('pointerup', (e) => {
    e.stopPropagation();
    endResize();
  });
  handle.addEventListener('lostpointercapture', endResize);

  return box;
}

// ---------------------------------------------------------------------------
// The Frame tool: drag on the canvas to draw a frame; a plain click makes a default-sized one.
// ---------------------------------------------------------------------------
const DEFAULT_FRAME_WIDTH = 288;
const DEFAULT_FRAME_HEIGHT = 192;
let draft: HTMLElement | null = null;
let origin: [number, number] | null = null;
let drawPointer = -1;

function draftRect(to: [number, number]) {
  const [ox, oy] = origin ?? to;
  return { x: Math.min(ox, to[0]), y: Math.min(oy, to[1]), width: Math.abs(to[0] - ox), height: Math.abs(to[1] - oy) };
}

function endDraw(): void {
  draft?.remove();
  draft = null;
  origin = null;
  drawPointer = -1;
}

/** Start drawing at a screen point. Also called by `pointerTool.ts` for a press made while this chunk was loading. */
export function beginFrameDraw(clientX: number, clientY: number, pointerId: number): void {
  origin = screenToWorld(clientX, clientY);
  drawPointer = pointerId;
  draft = document.createElement('div');
    draft.className = 'frame-draft';
    draft.style.setProperty('--fx', String(origin[0]));
    draft.style.setProperty('--fy', String(origin[1]));
    draft.style.setProperty('--fw', '0');
  draft.style.setProperty('--fh', '0');
  stageWorld.appendChild(draft);
  try {
    viewport.setPointerCapture(pointerId);
  } catch {
    // The pointer is already up (a press made while this chunk loaded): the caller finishes the frame.
  }
}

viewport.addEventListener(
  'pointerdown',
  (e) => {
    if (app.pointerTool !== 'frame' || app.workspaceMode !== 'design' || e.button !== 0) return;
    // Capture phase, ahead of whatever is under the pointer: drawing a frame around components must not move them.
    e.stopImmediatePropagation();
    e.preventDefault();
    beginFrameDraw(e.clientX, e.clientY, e.pointerId);
  },
  true,
);

viewport.addEventListener(
  'pointermove',
  (e) => {
    if (!origin || !draft || e.pointerId !== drawPointer) return;
    e.stopImmediatePropagation();
    const r = draftRect(screenToWorld(e.clientX, e.clientY));
    draft.style.setProperty('--fx', String(r.x));
    draft.style.setProperty('--fy', String(r.y));
    draft.style.setProperty('--fw', String(r.width));
    draft.style.setProperty('--fh', String(r.height));
  },
  true,
);

viewport.addEventListener(
  'pointerup',
  (e) => {
    if (!origin || e.pointerId !== drawPointer) return;
    e.stopImmediatePropagation();
    finishFrameDraw(e.clientX, e.clientY);
  },
  true,
);

/** Finish the frame being drawn at a screen point: add it, select it, and go back to Select. */
export function finishFrameDraw(clientX: number, clientY: number): void {
  if (!origin) return;
  const end = screenToWorld(clientX, clientY);
  const dragged = draftRect(end);
  endDraw();
  const tiny = dragged.width < 24 && dragged.height < 24;
  const rect = tiny ? { x: dragged.x, y: dragged.y, width: DEFAULT_FRAME_WIDTH, height: DEFAULT_FRAME_HEIGHT } : dragged;
  pushHistory();
  const frame = createFrame(
    nextUid('frame'),
    { x: Math.max(16, snap(rect.x)), y: Math.max(24, snap(rect.y)), width: snap(rect.width), height: snap(rect.height) },
    'blue',
  );
  (app.doc.frames ??= []).push(frame);
  adoptByGeometry(app.doc);
  expandStageToFit(app.doc);
  setSelection({ type: 'frame', id: frame.id });
  setPointerTool('select');
  renderAll(true);
  announce(`Added a frame. ${app.doc.nodes.filter((n) => n.frameId === frame.id).length} components inside it.`);
}

viewport.addEventListener('lostpointercapture', (e) => {
  if (e.pointerId === drawPointer) endDraw();
});

// ---------------------------------------------------------------------------
// Inspector panel
// ---------------------------------------------------------------------------
/** The frame's fields for the properties card: its name goes in the card header, the rest in the body. */
export function frameFields(id: string): { title: HTMLInputElement; fields: HTMLElement[] } | undefined {
  const frame = liveFrame(id);
  if (!frame) return undefined;
  const title = makeTextInput(frame.title, (v) => {
    frame.title = v;
    renderFrames();
  });
  const tone = makeToneField('frame-tone', frame.tone, (tone) => {
    pushHistory();
    frame.tone = tone;
    renderFrames();
  });
  const hint = document.createElement('p');
  hint.className = 'prop-hint';
  hint.textContent = 'Components inside a frame move with it. Drag the title strip to move, the corner to resize.';
  return { title, fields: [tone, hint] };
}
