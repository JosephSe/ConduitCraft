/** Keyed stage rendering. Existing elements are updated in place; listeners stay bound. */
import type { DiagramNode, DiagramNotesCard, DiagramZone, PortSide, RoutedDiagramEdge } from '../types';
import { getNotesItemIconMeta } from '../types';
import { NOTES_CARD_WIDTH, clampNotesWidth, clampTextWidth, notesCardWidth, textFontSize } from '../core/notesSize';
import { expandStageToFit, relatedNodeIds, routeDiagramEdges } from '../core/layout';
import { frameAndDescendantIds, notesInFrames } from '../core/frameOps';
import { wireEndAngle } from '../core/wireGeom';
import {
  WIRE_BADGE_LINE_HEIGHT,
  wireBadgeWidth,
  WIRE_BADGE_PAD_Y,
  WIRE_BADGE_SINGLE_HEIGHT,
  effectiveWireSync,
} from '../core/wire';
import { createFlowchartMarkerSvg, createHumanOutlineSvg, createNodeIconSvg } from '../ui/icons';
import { FLOWCHART_MARKER_BY_ID } from '../core/diagramKind';
import {
  cylinderPlate,
  pipePlate,
  queueDrawsPipe,
  nodeShapeContentPadding,
  nodeShapePlate,
  drawnShape,
  balancerDrawsTrapezoid,
  sanitizeIconImage,
  storeDrawsBucket,
  storeDrawsCylinder,
} from '../core/nodeStyle';
import {
  SVG_NS,
  draftWire,
  nodesLayer,
  notesLayer,
  propPanelHeading,
  wireHandlesSvg,
  wireLabelsSvg,
  wiresGroup,
  workspace,
  framesLayer,
  zonesLayer,
} from './dom';
import {
  app,
  getSelectedNodeIds,
  isSelectedNode,
  isSelectedNotes,
  isSelectedZone,
  beginHistoryGesture,
  endHistoryGesture,
  pushHistory,
  pushHistoryNudge,
  screenToWorld,
  setSelection,
  openComponentLevel,
} from './state';
import { renderPropertyEditor } from './inspectorChunk';
import { MIN_LANE_HEIGHT } from '../core/swimlane';
import { applySelection, requestInspectorRefresh, renderStageSize } from './render';
import {
  beginPortWireDrag,
  createEdgeConnection,
  deleteSelected,
  retargetEdgeEnd,
  wireDropTarget,
  type WireEnd,
} from './interactions';
import { renameNodeInline, renameNotesInline, renameWireInline, renameZoneInline } from './inlineRename';
import { reconcileKeyed } from './reconcile';
import { stackZIndices } from '../core/stack';
import { CALLOUT_EST_HEIGHT, CALLOUT_ICONS, calloutTailAt, calloutTailSide, calloutTone, calloutWidth, syncCallouts } from '../core/callouts';
import { effectiveTone, matchesTag } from '../core/meta';
import { flowScale } from '../core/wire';
import { queueCardText, streamLanes } from '../core/queues';
import { paintBacklog, paintDlqLinks } from './queueBacklog';
import { chaosDistance, chaosLensActive, chaosStatusOf, isPreview } from './chaos';
import { wireTraffic } from '../core/wireTraffic';
import { scheduleMinimapPaint } from './minimap';
import { clearGuides, paintGuides } from './guideOverlay';
import { distancesTo, laneBottomGuide, snapToGuides } from './guides';
import {
  toggleEdgeInSelection,
  toggleFrameInSelection,
  toggleNodeInSelection,
  toggleNotesInSelection,
  toggleZoneInSelection,
} from './selection';

export function toggleSelectedNode(id: string): void {
  const next = toggleNodeInSelection(app.selection, id);
  applySelection(next);
}

export function toggleSelectedZone(id: string): void {
  const next = toggleZoneInSelection(app.selection, id);
  applySelection(next);
}

export function toggleSelectedNotes(id: string): void {
  const next = toggleNotesInSelection(app.selection, id);
  applySelection(next);
}

export function toggleSelectedFrame(id: string): void {
  const next = toggleFrameInSelection(app.selection, id);
  applySelection(next);
}

export function toggleSelectedEdge(edgeId: string): void {
  const next = toggleEdgeInSelection(app.selection, edgeId, app.doc.edges);
  applySelection(next);
  renderWiresOnly();
}

function liveZone(id: string): DiagramZone | undefined {
  return app.doc.zones.find((zone) => zone.id === id);
}

function liveNotes(id: string): DiagramNotesCard | undefined {
  return app.doc.notesCards.find((card) => card.id === id);
}

function liveNode(id: string): DiagramNode | undefined {
  return app.doc.nodes.find((node) => node.id === id);
}

export function renderZones(): void {
  reconcileKeyed(
    zonesLayer,
    app.doc.zones,
    (zone) => zone.id,
    (el) => (el as HTMLElement).dataset.zoneId,
    () => 'zone',
    createZoneBanner,
    (el, zone) => paintZone(el as HTMLElement, zone),
  );
  scheduleMinimapPaint();
}

function createZoneBanner(zone: DiagramZone): HTMLElement {
  const banner = document.createElement('div');
  banner.className = 'zone-banner';
  banner.dataset.zoneId = zone.id;

  const left = document.createElement('span');
  const numSpan = document.createElement('span');
  numSpan.className = 'zone-num';
  const titleSpan = document.createElement('span');
  titleSpan.className = 'zone-title';
  left.append(numSpan, titleSpan);

  const right = document.createElement('span');
  right.className = 'zone-sub';

  const resizeHandle = document.createElement('div');
  resizeHandle.className = 'zone-resize-handle';
  resizeHandle.title = 'Drag to resize swimlane width';
  const heightHandle = document.createElement('div');
  heightHandle.className = 'zone-height-handle';
  heightHandle.title = 'Drag to resize swimlane height';
  banner.append(left, right, resizeHandle, heightHandle);

  let dragStartX = 0;
  let origX = zone.x;
  let moved = false;
  banner.addEventListener('pointerdown', (e) => {
    if (app.workspaceMode !== 'design' || e.button !== 0 || e.target === resizeHandle || e.target === heightHandle) return;
    const current = liveZone(banner.dataset.zoneId || '');
    if (!current) return;
    e.stopPropagation();

    const isToggleZone =
      e.shiftKey ||
      e.metaKey ||
      e.ctrlKey ||
      (app.selectionUnselectMode && isSelectedZone(current.id));

    if (isToggleZone) {
      toggleSelectedZone(current.id);
      return;
    }

    applySelection({ type: 'zone', id: current.id }, { refreshIfUnchanged: true });
    if (current.locked) return;
    dragStartX = e.clientX;
    origX = current.x;
    moved = false;
    banner.setPointerCapture(e.pointerId);
  });
  banner.addEventListener('click', (e) => {
    if (e.shiftKey || e.metaKey || e.ctrlKey || app.selectionUnselectMode) {
      e.stopPropagation();
    }
  });
  banner.addEventListener('dblclick', (e) => {
    if (app.workspaceMode !== 'design' || e.target === resizeHandle || e.target === heightHandle) return;
    e.stopPropagation();
    renameZoneInline(banner.dataset.zoneId || '');
  });
  banner.addEventListener('pointermove', (e) => {
    if (!banner.hasPointerCapture(e.pointerId)) return;
    const current = liveZone(banner.dataset.zoneId || '');
    if (!current) return;
    const dx = (e.clientX - dragStartX) / app.scale;
    if (!moved && Math.abs(dx) > 3) {
      beginHistoryGesture();
      pushHistory();
      moved = true;
      banner.classList.add('dragging');
    }
    if (moved) {
      const rawX = Math.max(16, origX + dx);
      current.x = app.snapToGrid ? Math.round(rawX / 16) * 16 : Math.round(rawX);
      banner.style.setProperty('--zx', String(current.x));
      expandStageToFit(app.doc);
      scheduleMinimapPaint();
    }
  });
  const endZoneDrag = () => {
    const didMove = moved;
    moved = false;
    banner.classList.remove('dragging');
    if (didMove) {
      endHistoryGesture();
      renderPropertyEditor();
    }
  };
  banner.addEventListener('pointerup', (e) => {
    e.stopPropagation();
    endZoneDrag();
  });
  banner.addEventListener('lostpointercapture', endZoneDrag);

  for (const handle of [resizeHandle, heightHandle]) {
    const vertical = handle === heightHandle;
    let start = 0;
    let size = 0;
    let resized = false;
    handle.addEventListener('pointerdown', (e) => {
      if (app.workspaceMode !== 'design' || e.button !== 0) return;
      const current = liveZone(banner.dataset.zoneId || '');
      if (!current || current.locked) return;
      e.stopPropagation();
      applySelection({ type: 'zone', id: current.id });
      start = vertical ? e.clientY : e.clientX;
      size = vertical ? current.height ?? app.doc.stageHeight : current.width;
      resized = false;
      handle.setPointerCapture(e.pointerId);
    });
    handle.addEventListener('pointermove', (e) => {
      if (!handle.hasPointerCapture(e.pointerId)) return;
      const current = liveZone(banner.dataset.zoneId || '');
      if (!current) return;
      const delta = ((vertical ? e.clientY : e.clientX) - start) / app.scale;
      if (!resized && Math.abs(delta) > 3) {
        beginHistoryGesture();
        pushHistory();
        resized = true;
      }
      if (resized) {
        const raw = Math.max(vertical ? MIN_LANE_HEIGHT : 160, size + delta);
        const guide = vertical && !e.metaKey && !e.ctrlKey
          ? laneBottomGuide(current, app.doc.zones, app.doc.stageHeight, raw, SNAP_SCREEN_PX / app.scale)
          : undefined;
        if (guide) paintGuides({ guides: [guide], spacing: [] });
        else if (vertical) clearGuides();
        current[vertical ? 'height' : 'width'] = guide?.pos ?? (app.snapToGrid ? Math.round(raw / 16) * 16 : Math.round(raw));
        paintZoneSize(banner, current);
        scheduleMinimapPaint();
      }
    });
    const endZoneResize = () => {
      if (!resized) return;
      resized = false;
      if (vertical) clearGuides();
      // Keep auto-height lanes stationary as snap targets until the drag ends.
      expandStageToFit(app.doc);
      endHistoryGesture();
      renderStageSize();
      renderPropertyEditor();
    };
    handle.addEventListener('pointerup', (e) => {
      e.stopPropagation();
      endZoneResize();
    });
    handle.addEventListener('lostpointercapture', endZoneResize);
  }

  return banner;
}

function paintZoneSize(banner: HTMLElement, zone: DiagramZone): void {
  banner.style.setProperty('--zw', String(zone.width));
  if (zone.height === undefined) banner.style.removeProperty('--zh');
  else banner.style.setProperty('--zh', `${zone.height}px`);
}

function paintZone(banner: HTMLElement, zone: DiagramZone): void {
  banner.style.setProperty('--zx', String(zone.x));
  paintZoneSize(banner, zone);
  banner.querySelector<HTMLElement>('.zone-height-handle')!.hidden = !!zone.locked;
  const num = banner.querySelector('.zone-num');
  if (num) num.textContent = `${zone.number} `;
  const title = banner.querySelector('.zone-title');
  if (title) title.textContent = zone.title;
  const sub = banner.querySelector('.zone-sub');
  if (sub) sub.textContent = zone.subtitle;
}

export function renderNotesCards(paintOrder = true): void {
  // Callouts follow their component, and go with it (move, layout, delete, undo): place them before drawing.
  syncCallouts(app.doc);
  reconcileKeyed(
    notesLayer,
    app.doc.notesCards,
    (card) => card.id,
    (el) => (el as HTMLElement).dataset.notesId,
    () => 'notes',
    createNotesCard,
    (el, card) => paintNotesCard(el as HTMLElement, card),
  );
  if (paintOrder) paintStackOrder();
  scheduleMinimapPaint();
}

/**
 * Components, notes and text share one front-to-back order (Bring to Front, Send to Back). They live in two layers,
 * so the order is drawn with a z-index on each element; notes under every component keep none and stay under the wires.
 */
export function paintStackOrder(): void {
  const z = stackZIndices(app.doc);
  const apply = (el: HTMLElement, id: string | undefined) => {
    const value = id === undefined ? undefined : z.get(id);
    if (value === undefined) el.style.removeProperty('z-index');
    else el.style.zIndex = String(value);
  };
  for (const layer of [nodesLayer, notesLayer]) {
    // A page without one of the layers (a test fixture) has nothing to order there.
    for (const el of Array.from(layer?.children ?? []) as HTMLElement[]) {
      apply(el, el.dataset.node ?? el.dataset.notesId);
      // A callout sent under every component still sits above the wires (3), so it stays readable.
      if (el.classList.contains('is-callout') && !el.style.zIndex) el.style.zIndex = '4';
    }
  }
}

function createNotesCard(card: DiagramNotesCard): HTMLElement {
  const aside = document.createElement('aside');
  aside.className = 'blueprint-spec';
  aside.dataset.notesId = card.id;

  const header = document.createElement('div');
  header.className = 'blueprint-spec-header';
  const hTitle = document.createElement('span');
  hTitle.className = 'notes-title';
  const hCode = document.createElement('span');
  hCode.className = 'notes-code';
  header.append(hTitle, hCode);

  const list = document.createElement('ul');
  list.className = 'blueprint-spec-list';
  const resizeHandle = document.createElement('div');
  resizeHandle.className = 'notes-resize-handle';
  resizeHandle.title = 'Drag to change the width. Double-click to reset it.';
  aside.append(header, list, resizeHandle);

  const isToggleNotesEvent = (e: MouseEvent | PointerEvent) => {
    return (
      e.shiftKey ||
      e.metaKey ||
      e.ctrlKey ||
      (app.selectionUnselectMode && isSelectedNotes(card.id))
    );
  };

  aside.addEventListener('pointerdown', (e) => {
    if (app.workspaceMode !== 'design' || e.button !== 0 || e.target === resizeHandle) return;
    const current = liveNotes(aside.dataset.notesId || '');
    if (!current) return;
    e.stopPropagation();
    if (isToggleNotesEvent(e)) {
      toggleSelectedNotes(current.id);
      return;
    }
    applySelection({ type: 'notes', id: current.id });
  });
  aside.addEventListener('pointerup', (e) => {
    if (app.workspaceMode === 'design') e.stopPropagation();
  });
  aside.addEventListener('click', (e) => {
    if (app.blockPointerClick) return;
    if (app.workspaceMode !== 'design') return;
    const current = liveNotes(aside.dataset.notesId || '');
    if (!current) return;
    e.stopPropagation();
    if (isToggleNotesEvent(e)) return;
    applySelection({ type: 'notes', id: current.id }, { expectedHeading: 'NOTE' });
  });

  let startX = 0;
  let startY = 0;
  let origX = card.x;
  let origY = card.y;
  let moved = false;
  header.addEventListener('pointerdown', (e) => {
    if (app.workspaceMode !== 'design' || e.button !== 0) return;
    const current = liveNotes(aside.dataset.notesId || '');
    if (!current) return;
    e.stopPropagation();
    if (isToggleNotesEvent(e)) {
      toggleSelectedNotes(current.id);
      return;
    }
    if (current.groupId && !e.altKey) {
      const gNodeIds = app.doc.nodes.filter((n) => n.groupId === current.groupId).map((n) => n.id);
      const gNoteIds = app.doc.notesCards.filter((c) => c.groupId === current.groupId).map((c) => c.id);
      if (gNodeIds.length + gNoteIds.length > 1) {
        applySelection({ type: 'multi', ids: gNodeIds, notesIds: gNoteIds });
      } else {
        applySelection({ type: 'notes', id: current.id });
      }
    } else {
      applySelection({ type: 'notes', id: current.id });
    }
    if (current.locked) return;
    startX = e.clientX;
    startY = e.clientY;
    origX = current.x;
    origY = current.y;
    moved = false;
    header.setPointerCapture(e.pointerId);
  });
  header.addEventListener('pointermove', (e) => {
    if (!header.hasPointerCapture(e.pointerId)) return;
    const current = liveNotes(aside.dataset.notesId || '');
    if (!current) return;
    const dx = (e.clientX - startX) / app.scale;
    const dy = (e.clientY - startY) / app.scale;
    if (!moved && Math.hypot(dx, dy) > 4) {
      beginHistoryGesture();
      pushHistory();
      moved = true;
      header.classList.add('dragging');
    }
    if (moved) {
      const nx = Math.max(16, origX + dx);
      const ny = Math.max(16, origY + dy);
      current.x = app.snapToGrid ? Math.round(nx / 16) * 16 : Math.round(nx);
      current.y = app.snapToGrid ? Math.round(ny / 16) * 16 : Math.round(ny);
      aside.style.setProperty('--bx', String(current.x));
      aside.style.setProperty('--by', String(current.y));
      if (current.variant === 'callout') {
        // The new place is the new offset from its component, so save, undo and copy keep it.
        syncCallouts(app.doc);
        paintCalloutTail(aside, current);
      }
      expandStageToFit(app.doc);
      scheduleMinimapPaint();
    }
  });
  const endNotesDrag = () => {
    const didMove = moved;
    moved = false;
    header.classList.remove('dragging');
    if (didMove) endHistoryGesture();
  };
  header.addEventListener('pointerup', (e) => {
    e.stopPropagation();
    endNotesDrag();
  });
  header.addEventListener('lostpointercapture', endNotesDrag);
  header.addEventListener('dblclick', (e) => {
    if (app.workspaceMode !== 'design') return;
    e.stopPropagation();
    renameNotesInline(aside.dataset.notesId || '');
  });

  // Width: drag the right edge. The height is never stored; it follows the wrapped items.
  let resizeStartX = 0;
  let origW = NOTES_CARD_WIDTH;
  let resized = false;
  resizeHandle.addEventListener('pointerdown', (e) => {
    if (app.workspaceMode !== 'design' || e.button !== 0) return;
    const current = liveNotes(aside.dataset.notesId || '');
    if (!current) return;
    e.stopPropagation();
    applySelection({ type: 'notes', id: current.id });
    if (current.locked) return;
    resizeStartX = e.clientX;
    // A text label without a width is as wide as its words: start from what is drawn.
    origW =
      current.variant === 'text'
        ? (clampTextWidth(current.width) ?? aside.offsetWidth)
        : current.variant === 'callout'
          ? calloutWidth(current)
          : notesCardWidth(current);
    resized = false;
    resizeHandle.setPointerCapture(e.pointerId);
  });
  resizeHandle.addEventListener('pointermove', (e) => {
    if (!resizeHandle.hasPointerCapture(e.pointerId)) return;
    const current = liveNotes(aside.dataset.notesId || '');
    if (!current) return;
    const dw = (e.clientX - resizeStartX) / app.scale;
    if (!resized && Math.abs(dw) > 3) {
      beginHistoryGesture();
      pushHistory();
      resized = true;
      aside.classList.add('resizing');
    }
    if (resized) {
      const raw = origW + dw;
      const snapped = app.snapToGrid ? Math.round(raw / 16) * 16 : raw;
      current.width = current.variant === 'text' ? clampTextWidth(snapped) : clampNotesWidth(snapped);
      aside.style.setProperty('--nw', String(current.width));
      aside.classList.toggle('has-width', current.variant === 'text');
      expandStageToFit(app.doc);
      scheduleMinimapPaint();
    }
  });
  const endNotesResize = () => {
    if (!resized) return;
    resized = false;
    aside.classList.remove('resizing');
    endHistoryGesture();
    renderPropertyEditor();
  };
  resizeHandle.addEventListener('pointerup', (e) => {
    e.stopPropagation();
    endNotesResize();
  });
  resizeHandle.addEventListener('lostpointercapture', endNotesResize);
  resizeHandle.addEventListener('click', (e) => e.stopPropagation());
  resizeHandle.addEventListener('dblclick', (e) => {
    if (app.workspaceMode !== 'design') return;
    e.stopPropagation();
    const current = liveNotes(aside.dataset.notesId || '');
    if (!current || current.locked || current.width === undefined) return;
    pushHistory();
    delete current.width;
    aside.style.removeProperty('--nw');
    aside.classList.remove('has-width');
    scheduleMinimapPaint();
    renderPropertyEditor();
  });

  return aside;
}

/** The callout styles load with the first callout (outside the entry stylesheet). */
let calloutStyles: Promise<unknown> | undefined;
let flowMarkerStyles: Promise<unknown> | undefined;

/** A callout's tail points at its component from the nearest side of the bubble. */
function paintCalloutTail(aside: HTMLElement, card: DiagramNotesCard): void {
  const node = app.doc.nodes.find((n) => n.id === card.anchorId);
  if (!node) {
    delete aside.dataset.accent;
    return;
  }
  aside.dataset.accent = effectiveTone(app.doc, node, app.colourBy);
  const w = calloutWidth(card);
  const h = aside.offsetHeight || CALLOUT_EST_HEIGHT;
  const side = calloutTailSide(card, node, w, h);
  aside.dataset.tail = side;
  // Along that side, the tail lines up with the component's middle.
  aside.style.setProperty('--ta', `${calloutTailAt(card, node, side, w, h)}px`);
}

/**
 * Put every callout where its component now is. Called whenever components move (`renderWiresOnly`), so a callout
 * follows a drag, a nudge or a resize frame by frame without redrawing the notes.
 */
function repaintCallouts(): void {
  if (!app.doc.notesCards.some((c) => c.variant === 'callout')) return;
  syncCallouts(app.doc);
  for (const el of Array.from(notesLayer?.children ?? []) as HTMLElement[]) {
    if (!el.classList.contains('is-callout')) continue;
    const card = liveNotes(el.dataset.notesId || '');
    if (!card) continue;
    el.style.setProperty('--bx', String(card.x));
    el.style.setProperty('--by', String(card.y));
    paintCalloutTail(el, card);
  }
}

function paintNotesCard(aside: HTMLElement, card: DiagramNotesCard): void {
  aside.style.setProperty('--bx', String(card.x));
  aside.style.setProperty('--by', String(card.y));
  const isCallout = card.variant === 'callout';
  if (isCallout) calloutStyles ??= import('../styles/studio/callouts.css');
  aside.classList.toggle('is-callout', isCallout);
  // A card never changes variant, so a callout's element is only ever painted as a callout.
  if (isCallout) {
    let icon = aside.querySelector<HTMLElement>('.callout-icon');
    const tone = calloutTone(card);
    aside.dataset.tone = tone;
    if (!icon) {
      icon = document.createElement('span');
      icon.className = 'callout-icon';
      icon.setAttribute('aria-hidden', 'true');
      aside.querySelector('.blueprint-spec-header')?.prepend(icon);
    }
    icon.textContent = CALLOUT_ICONS[tone];
    aside.style.setProperty('--nw', String(calloutWidth(card)));
    const title = aside.querySelector('.notes-title');
    if (title) title.textContent = card.title;
    paintCalloutTail(aside, card);
    return;
  }
  const isText = card.variant === 'text';
  const width = isText ? clampTextWidth(card.width) : card.width !== undefined ? notesCardWidth(card) : undefined;
  if (width !== undefined) aside.style.setProperty('--nw', String(width));
  else aside.style.removeProperty('--nw');
  aside.classList.toggle('is-text', isText);
  aside.classList.toggle('has-width', isText && width !== undefined);
  if (isText && card.fontSize !== undefined) aside.style.setProperty('--tfs', String(textFontSize(card)));
  else aside.style.removeProperty('--tfs');
  if (isText && card.color) aside.style.setProperty('--tc', `var(--cc-${card.color})`);
  else aside.style.removeProperty('--tc');
  const title = aside.querySelector('.notes-title');
  if (title) title.textContent = card.title;
  const code = aside.querySelector('.notes-code');
  if (code) code.textContent = card.code;

  const sig = JSON.stringify(card.items);
  if (aside.dataset.itemsSig === sig) return;
  aside.dataset.itemsSig = sig;
  const list = aside.querySelector('.blueprint-spec-list');
  if (!list) return;
  list.replaceChildren();
  for (const item of card.items) {
    const li = document.createElement('li');
    const iconMeta = getNotesItemIconMeta(item.icon);
    if (iconMeta.value !== 'none') {
      const iconSpan = document.createElement('span');
      iconSpan.className = `spec-icon spec-check icon-${iconMeta.value}`;
      iconSpan.setAttribute('aria-hidden', 'true');
      iconSpan.textContent = iconMeta.glyph;
      li.appendChild(iconSpan);
    }
    const body = document.createElement('span');
    if (item.title) {
      const strong = document.createElement('strong');
      strong.textContent = `${item.title}: `;
      body.append(strong);
    }
    body.append(document.createTextNode(item.text));
    li.append(body);
    list.appendChild(li);
  }
}

export function renderWiresOnly(): void {
  repaintCallouts();
  const routed = routeDiagramEdges(app.doc);
  const nodeById = new Map(app.doc.nodes.map((n) => [n.id, n]));
  const chaosActive = chaosLensActive();
  const changedStreams: SVGPathElement[] = [];
  reconcileKeyed(
    wiresGroup,
    routed,
    (edge) => edge.id,
    (el) => (el as SVGElement).dataset.edgeId,
    () => 'wire',
    (edge) => createWireGroup(edge.id),
    (el, edge) => paintWire(el as SVGGElement, edge, nodeById, chaosActive, changedStreams),
  );
  if (changedStreams.length > 0) {
    const lengths = changedStreams.map((s) => Math.round(s.getTotalLength?.() ?? 0));
    for (let i = 0; i < changedStreams.length; i += 1) {
      changedStreams[i].style.setProperty('--cc-len', String(lengths[i]));
    }
  }
  const activeLabelIds = new Set(routed.filter((e) => e.label && e.badgePos && e.badgeWidth).map((e) => e.id));
  for (const badge of wireLabelsSvg?.querySelectorAll<SVGGElement>('.conduit-badge-hit') ?? []) {
    if (!activeLabelIds.has(badge.dataset.edgeId || '')) badge.remove();
  }
  pruneEndpointHandles();
  scheduleMinimapPaint();
}

/** Remove handles whose wire is no longer the selected one (or no longer exists). */
function pruneEndpointHandles(): void {
  const sel = app.selection;
  const selectedId =
    app.workspaceMode === 'design' && sel.type === 'edge' && app.doc.edges.some((e) => e.id === sel.id) ? sel.id : null;
  for (const handle of wireHandlesSvg.querySelectorAll<SVGElement>('.conduit-endpoint-handle, .conduit-waypoint-handle')) {
    if (handle.dataset.edgeId !== selectedId) handle.remove();
  }
}

const wirePainters = new WeakMap<
  SVGGElement,
  (
    edge: RoutedDiagramEdge,
    nodeById: Map<string, DiagramNode>,
    chaosActive: boolean,
    changedStreams: SVGPathElement[],
  ) => void
>();

/** A smooth curve between two world points, matching the preview drawn while creating a wire. */
function draftCurve(a: [number, number], b: [number, number]): string {
  const midX = Math.round((a[0] + b[0]) / 2);
  return `M ${a[0]} ${a[1]} C ${midX} ${a[1]}, ${midX} ${b[1]}, ${b[0]} ${b[1]}`;
}

/**
 * A grab handle on one end of the selected wire, drawn in an overlay above the nodes. Dragging it onto another component (or port) re-attaches that end;
 * releasing anywhere else, or pressing Escape, leaves the wire as it was.
 */
function createEndpointHandle(edgeId: string, end: WireEnd): SVGCircleElement {
  const handle = document.createElementNS(SVG_NS, 'circle');
  handle.setAttribute('class', 'conduit-endpoint-handle');
  handle.setAttribute('r', '6.5');
  handle.dataset.end = end;
  handle.dataset.edgeId = edgeId;
  // Pointer-only affordance: the wire inspector offers Source and Target selectors for keyboard users.
  handle.setAttribute('aria-hidden', 'true');
  let dragging = false;
  let fixedPt: [number, number] = [0, 0];
  let hoveredPort: HTMLElement | null = null;

  const finish = (commit: boolean, ev?: PointerEvent): void => {
    if (!dragging) return;
    dragging = false;
    handle.classList.remove('is-dragging');
    hoveredPort?.classList.remove('is-target-port');
    hoveredPort = null;
    app.activeWireDraft = null;
    delete workspace.dataset.wiring;
    draftWire.setAttribute('hidden', '');
    if (!commit || !ev) return;
    const target = wireDropTarget(ev.clientX, ev.clientY);
    if (target) retargetEdgeEnd(edgeId, end, target.nodeId, target.port);
  };

  handle.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || app.workspaceMode !== 'design') return;
    e.stopPropagation();
    e.preventDefault();
    const routed = routeDiagramEdges(app.doc).find((r) => r.id === edgeId);
    if (!routed) return;
    fixedPt = end === 'to' ? routed.startPoint : routed.endPoint;
    dragging = true;
    handle.classList.add('is-dragging');
    handle.setPointerCapture(e.pointerId);
    workspace.dataset.wiring = 'true';
    draftWire.removeAttribute('hidden');
    draftWire.setAttribute('d', draftCurve(fixedPt, fixedPt));
    // Registering as the active draft lets Escape cancel it, exactly like a wire being drawn.
    app.activeWireDraft = {
      sourceNodeId: end === 'to' ? routed.from : routed.to,
      sourcePort: 'auto',
      startPt: fixedPt,
      hoveredPortBtn: null,
      cancel: () => {
        if (handle.hasPointerCapture(e.pointerId)) handle.releasePointerCapture(e.pointerId);
      },
    };
  });

  handle.addEventListener('pointermove', (e) => {
    if (!dragging || !handle.hasPointerCapture(e.pointerId)) return;
    const [wx, wy] = screenToWorld(e.clientX, e.clientY);
    const hit = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
    const port = hit?.closest('.node-port') as HTMLElement | null;
    if (hoveredPort && hoveredPort !== port) hoveredPort.classList.remove('is-target-port');
    hoveredPort = port;
    port?.classList.add('is-target-port');
    draftWire.setAttribute('d', end === 'to' ? draftCurve(fixedPt, [wx, wy]) : draftCurve([wx, wy], fixedPt));
  });
  handle.addEventListener('pointerup', (e) => {
    e.stopPropagation();
    finish(true, e);
  });
  // Escape (and any interruption) releases pointer capture, which lands here without a commit.
  handle.addEventListener('lostpointercapture', () => finish(false));
  return handle;
}

function createWireGroup(edgeId: string): SVGGElement {
  const g = document.createElementNS(SVG_NS, 'g');
  g.setAttribute('class', 'conduit-group');
  g.dataset.edgeId = edgeId;
  g.setAttribute('tabindex', '0');
  g.setAttribute('role', 'button');

  const isToggleWireEvent = (e: MouseEvent | PointerEvent) => {
    return (
      e.shiftKey ||
      e.metaKey ||
      e.ctrlKey ||
      (app.selectionUnselectMode && (app.selection.type === 'multi' || app.selection.type === 'node'))
    );
  };

  const selectWire = (e: Event) => {
    e.stopPropagation();
    const id = g.dataset.edgeId || '';
    if (app.workspaceMode === 'design') {
      if (
        app.selection.type !== 'edge' ||
        app.selection.id !== id ||
        propPanelHeading.textContent !== 'Wire properties'
      ) {
        applySelection({ type: 'edge', id }, { expectedHeading: 'Wire properties' });
        renderWiresOnly();
      }
    } else {
      applySelection({ type: 'node', id: g.dataset.to || '' }, { refreshIfUnchanged: true });
    }
  };

  // Double-click a wire to edit its label where you clicked. (The waypoint handle's own double-click, which
  // resets the bend, stops propagation, so it never reaches here.)
  g.addEventListener('dblclick', (e) => {
    if (app.workspaceMode !== 'design') return;
    e.stopPropagation();
    renameWireInline(g.dataset.edgeId || '', { x: e.clientX, y: e.clientY });
  });

  g.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (e.shiftKey) {
        toggleSelectedEdge(edgeId);
        return;
      }
      selectWire(e);
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && app.workspaceMode === 'design') {
      e.preventDefault();
      e.stopPropagation();
      setSelection({ type: 'edge', id: g.dataset.edgeId || '' });
      deleteSelected();
    }
  });

  const hit = document.createElementNS(SVG_NS, 'path');
  hit.setAttribute('class', 'conduit-hit');
  hit.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (isToggleWireEvent(e)) {
      e.stopPropagation();
      toggleSelectedEdge(edgeId);
      return;
    }
    selectWire(e);
  });
  hit.addEventListener('pointerup', (e) => e.stopPropagation());
  hit.addEventListener('click', (e) => {
    if (isToggleWireEvent(e as MouseEvent)) {
      e.stopPropagation();
      return;
    }
    selectWire(e);
  });

  const casing = document.createElementNS(SVG_NS, 'path');
  casing.setAttribute('class', 'conduit-casing');
  const sel = document.createElementNS(SVG_NS, 'path');
  sel.setAttribute('class', 'conduit-sel');
  const glow = document.createElementNS(SVG_NS, 'path');
  glow.setAttribute('class', 'conduit-glow');
  const rail = document.createElementNS(SVG_NS, 'path');
  rail.setAttribute('class', 'conduit-rail');
  const stream = document.createElementNS(SVG_NS, 'path');
  stream.setAttribute('class', 'conduit-stream');
  const streamRev = document.createElementNS(SVG_NS, 'path');
  streamRev.setAttribute('class', 'conduit-stream-reverse');
  const arrowWrap = document.createElementNS(SVG_NS, 'g');
  arrowWrap.setAttribute('class', 'conduit-arrow-wrap');
  const arrow = document.createElementNS(SVG_NS, 'path');
  arrow.setAttribute('class', 'conduit-arrow');
  arrow.setAttribute('d', 'M 0 0 L -10 -5.5 L -10 5.5 Z');
  arrowWrap.appendChild(arrow);
  const stopWrap = document.createElementNS(SVG_NS, 'g');
  stopWrap.setAttribute('class', 'conduit-stop');
  const portDot = document.createElementNS(SVG_NS, 'circle');
  portDot.setAttribute('class', 'port-dot');
  portDot.setAttribute('cx', '0');
  portDot.setAttribute('cy', '0');
  portDot.setAttribute('r', '3.6');
  stopWrap.appendChild(portDot);
  const paths = [hit, casing, sel, glow, rail, stream, streamRev];
  g.append(hit, casing, sel, glow, rail, stream, streamRev, arrowWrap, stopWrap);

  let currentEdge: RoutedDiagramEdge | null = null;
  let badge: SVGGElement | null = null;
  let badgeRect: SVGRectElement | null = null;
  let badgeText: SVGTextElement | null = null;
  const setHover = (on: boolean) => {
    g.classList.toggle('is-hovered', on);
    badge?.classList.toggle('is-hovered', on);
  };
  g.addEventListener('pointerenter', () => setHover(true));
  g.addEventListener('pointerleave', () => setHover(false));
  const ensureBadge = (edge: RoutedDiagramEdge) => {
    currentEdge = edge;
    if (!edge.label || !edge.badgePos || !edge.badgeWidth) {
      badge?.remove();
      badge = null;
      badgeRect = null;
      badgeText = null;
      return;
    }
    if (!badge) {
      badge = document.createElementNS(SVG_NS, 'g');
      badge.setAttribute('class', 'conduit-badge-hit');
      badge.dataset.edgeId = edgeId;
      badgeRect = document.createElementNS(SVG_NS, 'rect');
      badgeRect.setAttribute('class', 'route-pill-bg');
      badgeRect.setAttribute('y', '-11');
      badgeRect.setAttribute('height', '22');
      badgeRect.setAttribute('rx', '7');
      badgeText = document.createElementNS(SVG_NS, 'text');
      badgeText.setAttribute('class', 'route-pill-text');
      badgeText.setAttribute('text-anchor', 'middle');
      badgeText.setAttribute('y', '4');
      badge.append(badgeRect, badgeText);
      badge.addEventListener('pointerenter', () => setHover(true));
      badge.addEventListener('pointerleave', () => setHover(false));
      // In Design, drag the label to place it anywhere; it keeps that offset from its automatic spot.
      let labelDrag: { pointerId: number; x: number; y: number; from: [number, number]; moved: boolean } | null = null;
      badge.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        if (isToggleWireEvent(e)) {
          e.stopPropagation();
          toggleSelectedEdge(edgeId);
          return;
        }
        selectWire(e);
        if (app.workspaceMode !== 'design') return;
        // Start from where the label is drawn now (it may have been nudged clear of another), so it never jumps.
        const shown = currentEdge;
        const from: [number, number] =
          shown?.badgePos && shown.labelAnchor
            ? [shown.badgePos[0] - shown.labelAnchor[0], shown.badgePos[1] - shown.labelAnchor[1]]
            : [0, 0];
        const [wx, wy] = screenToWorld(e.clientX, e.clientY);
        labelDrag = { pointerId: e.pointerId, x: wx, y: wy, from, moved: false };
        badge?.setPointerCapture(e.pointerId);
      });
      badge.addEventListener('pointermove', (e) => {
        if (!labelDrag || labelDrag.pointerId !== e.pointerId) return;
        const [wx, wy] = screenToWorld(e.clientX, e.clientY);
        const dx = wx - labelDrag.x;
        const dy = wy - labelDrag.y;
        if (!labelDrag.moved) {
          if (Math.hypot(dx, dy) * app.scale < 3) return;
          beginHistoryGesture();
          labelDrag.moved = true;
          badge?.classList.add('is-dragging');
        }
        const target = app.doc.edges.find((ed) => ed.id === edgeId);
        if (!target) return;
        pushHistory();
        const nx = Math.round(labelDrag.from[0] + dx);
        const ny = Math.round(labelDrag.from[1] + dy);
        if (nx === 0 && ny === 0) delete target.labelOffset;
        else target.labelOffset = [nx, ny];
        renderWiresOnly();
      });
      const endLabelDrag = () => {
        const moved = labelDrag?.moved;
        labelDrag = null;
        badge?.classList.remove('is-dragging');
        if (moved) {
          endHistoryGesture();
          renderPropertyEditor();
        }
      };
      badge.addEventListener('pointerup', (e) => {
        e.stopPropagation();
        endLabelDrag();
      });
      badge.addEventListener('lostpointercapture', endLabelDrag);
      badge.addEventListener('click', (e) => {
        if (isToggleWireEvent(e as MouseEvent)) {
          e.stopPropagation();
          return;
        }
        selectWire(e);
      });
      badge.addEventListener('dblclick', (e) => {
        if (app.workspaceMode !== 'design') return;
        e.stopPropagation();
        renameWireInline(edgeId, { x: e.clientX, y: e.clientY });
      });
      (wireLabelsSvg ?? g).appendChild(badge);
    }
    badge.dataset.tone = edge.tone;
    badge.dataset.fits = edge.labelFits ? '1' : '0';
    badge.classList.toggle('is-selected', g.classList.contains('is-selected'));
    badge.classList.toggle('is-highlighted', g.classList.contains('is-highlighted'));
    badge.classList.toggle('is-dimmed', g.classList.contains('is-dimmed'));
    badge.classList.toggle('is-tag-dimmed', g.classList.contains('is-tag-dimmed'));
    badge.classList.toggle('is-hovered', g.classList.contains('is-hovered'));
    const lines = edge.badgeLines && edge.badgeLines.length > 0 ? edge.badgeLines : [edge.label];
    const bh = Math.round(
      edge.badgeHeight ??
        (lines.length <= 1 ? WIRE_BADGE_SINGLE_HEIGHT : lines.length * WIRE_BADGE_LINE_HEIGHT + WIRE_BADGE_PAD_Y * 2),
    );
    const protoSig = `${edge.protocol ?? ''}|${lines.join('\n')}`;
    if (badgeText && badgeText.dataset.sig !== protoSig) {
      badgeText.dataset.sig = protoSig;
      if (lines.length <= 1) {
        badgeText.setAttribute('y', '4');
        const sepIdx = edge.protocol ? edge.label.indexOf(' · ') : -1;
        if (edge.protocol && edge.label.length > 0) {
          const protoPart = sepIdx > 0 ? edge.label.slice(0, sepIdx) : edge.label;
          const restPart = sepIdx > 0 ? edge.label.slice(sepIdx) : '';
          badgeText.replaceChildren();
          const tProto = document.createElementNS(SVG_NS, 'tspan');
          tProto.setAttribute('class', 'route-pill-proto');
          tProto.textContent = protoPart;
          badgeText.append(tProto);
          if (restPart) badgeText.append(document.createTextNode(restPart));
        } else {
          badgeText.textContent = edge.label;
        }
      } else {
        badgeText.removeAttribute('y');
        badgeText.replaceChildren();
        const firstY = Math.round((-((lines.length - 1) * WIRE_BADGE_LINE_HEIGHT) / 2 + 4) * 10) / 10;
        lines.forEach((line, idx) => {
          const tspan = document.createElementNS(SVG_NS, 'tspan');
          tspan.setAttribute('x', '0');
          tspan.setAttribute('y', String(Math.round((firstY + idx * WIRE_BADGE_LINE_HEIGHT) * 10) / 10));
          if (idx === 0 && edge.protocol && line.length > 0) {
            const sepIdx = line.indexOf(' · ');
            if (sepIdx > 0 || line === edge.label) {
              const protoPart = sepIdx > 0 ? line.slice(0, sepIdx) : line;
              const restPart = sepIdx > 0 ? line.slice(sepIdx) : '';
              const tProto = document.createElementNS(SVG_NS, 'tspan');
              tProto.setAttribute('class', 'route-pill-proto');
              tProto.textContent = protoPart;
              tspan.append(tProto);
              if (restPart) tspan.append(document.createTextNode(restPart));
            } else {
              tspan.textContent = line;
            }
          } else {
            tspan.textContent = line;
          }
          badgeText!.append(tspan);
        });
      }
    }
    let bw = Math.round(edge.badgeWidth);
    if (badgeText) {
      try {
        const bbox = badgeText.getBBox();
        if (bbox.width > 0) {
          bw = wireBadgeWidth(bbox.width);
        }
      } catch {
        // Hidden/unmounted SVG: keep layout estimate.
      }
    }
    badgeRect?.setAttribute('x', String(-Math.round(bw / 2)));
    badgeRect?.setAttribute('y', String(-Math.round(bh / 2)));
    badgeRect?.setAttribute('width', String(bw));
    badgeRect?.setAttribute('height', String(bh));
    badge.setAttribute('transform', `translate(${edge.badgePos[0]}, ${edge.badgePos[1]})`);
  };

  let commentG: SVGGElement | null = null;
  const ensureComment = (edge: RoutedDiagramEdge) => {
    if (!edge.comment) {
      commentG?.remove();
      commentG = null;
      return;
    }
    if (!commentG) {
      commentG = document.createElementNS(SVG_NS, 'g');
      commentG.setAttribute('class', 'conduit-comment-badge');
      const circ = document.createElementNS(SVG_NS, 'circle');
      circ.setAttribute('r', '7.5');
      circ.setAttribute('class', 'conduit-comment-bg');
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', 'M -3.5 -2.5 h 7 v 5 h -4.5 l -2.5 2 z');
      path.setAttribute('class', 'conduit-comment-icon');
      commentG.append(circ, path);
      g.appendChild(commentG);
    }
    const pos = edge.badgePos || [
      Math.round((edge.startPoint[0] + edge.endPoint[0]) / 2),
      Math.round((edge.startPoint[1] + edge.endPoint[1]) / 2),
    ];
    const offset = edge.badgeWidth ? Math.round(edge.badgeWidth / 2) + 12 : 0;
    commentG.setAttribute('transform', `translate(${pos[0] + offset}, ${pos[1] - 8})`);
    commentG.setAttribute('data-tip', edge.comment.length > 70 ? `${edge.comment.slice(0, 67)}…` : edge.comment);
    commentG.setAttribute('aria-label', `Review comment: ${edge.comment}`);
  };

  const bindWaypointHandle = (handle: SVGElement) => {
    handle.setAttribute('class', 'conduit-waypoint-handle');
    handle.dataset.edgeId = edgeId;
    let wpDragging = false;
    handle.addEventListener('pointerdown', (e) => {
      if ((e as PointerEvent).button !== 0) return;
      e.stopPropagation();
      beginHistoryGesture();
      wpDragging = true;
      handle.classList.add('is-dragging');
      handle.setPointerCapture((e as PointerEvent).pointerId);
    });
    handle.addEventListener('pointermove', (e) => {
      const pe = e as PointerEvent;
      if (!wpDragging || !handle.hasPointerCapture(pe.pointerId)) return;
      const [wx, wy] = screenToWorld(pe.clientX, pe.clientY);
      const targetEdge = app.doc.edges.find((ed) => ed.id === edgeId);
      if (!targetEdge) return;
      pushHistory();
      const axis = handle.dataset.bendAxis;
      const fixed = Number(handle.dataset.bendFixed);
      const snap = (v: number) => (app.snapToGrid ? Math.round(v / 8) * 8 : Math.round(v));
      if (axis === 'x') {
        targetEdge.waypoint = [snap(wx - Number(handle.dataset.laneOff || 0)), Math.round(fixed)];
      } else if (axis === 'y') {
        targetEdge.waypoint = [Math.round(fixed), snap(wy - Number(handle.dataset.laneOff || 0))];
      } else {
        targetEdge.waypoint = [
          app.snapToGrid ? Math.round(wx / 8) * 8 : wx,
          app.snapToGrid ? Math.round(wy / 8) * 8 : wy,
        ];
      }
      renderWiresOnly();
    });
    const stopWpDrag = (e: Event) => {
      e.stopPropagation();
      if (!wpDragging) return;
      wpDragging = false;
      handle.classList.remove('is-dragging');
      endHistoryGesture();
      renderPropertyEditor();
    };
    handle.addEventListener('pointerup', stopWpDrag);
    handle.addEventListener('lostpointercapture', () => {
      if (!wpDragging) return;
      wpDragging = false;
      handle.classList.remove('is-dragging');
      endHistoryGesture();
    });
    handle.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      const targetEdge = app.doc.edges.find((ed) => ed.id === edgeId);
      if (!targetEdge?.waypoint) return;
      pushHistory();
      delete targetEdge.waypoint;
      renderWiresOnly();
      renderPropertyEditor();
    });
  };

  const ensureWaypoint = (edge: RoutedDiagramEdge) => {
    const selected = app.workspaceMode === 'design' && app.selection.type === 'edge' && app.selection.id === edge.id;
    let overlayHandle =
      Array.from(wireHandlesSvg.querySelectorAll<SVGElement>('.conduit-waypoint-handle')).find(
        (h) => h.dataset.edgeId === edge.id,
      ) ?? null;
    let inlineHandle = g.querySelector<SVGElement>('.conduit-waypoint-handle');
    if (!selected) {
      overlayHandle?.remove();
      inlineHandle?.remove();
      return;
    }
    const bh = edge.bendHandle;
    if (bh) {
      inlineHandle?.remove();
      if (!overlayHandle) {
        overlayHandle = document.createElementNS(SVG_NS, 'rect');
        bindWaypointHandle(overlayHandle);
        wireHandlesSvg.appendChild(overlayHandle);
      }
      const laneX = edge.laneOffset?.[0] ?? 0;
      const laneY = edge.laneOffset?.[1] ?? 0;
      overlayHandle.dataset.bendAxis = bh.axis;
      overlayHandle.dataset.bendFixed = String(bh.axis === 'x' ? bh.pos[1] : bh.pos[0]);
      overlayHandle.dataset.laneOff = String(bh.axis === 'x' ? laneX : laneY);
      const horiz = bh.axis === 'y';
      overlayHandle.setAttribute('x', horiz ? '-14' : '-4');
      overlayHandle.setAttribute('y', horiz ? '-4' : '-14');
      overlayHandle.setAttribute('width', horiz ? '28' : '8');
      overlayHandle.setAttribute('height', horiz ? '8' : '28');
      overlayHandle.setAttribute('rx', '4');
      overlayHandle.setAttribute('transform', `translate(${bh.pos[0] + laneX}, ${bh.pos[1] + laneY})`);
      overlayHandle.setAttribute(
        'aria-label',
        horiz ? 'Drag up or down to move bend, double-click to reset' : 'Drag left or right to move bend, double-click to reset',
      );
    } else {
      overlayHandle?.remove();
      if (!inlineHandle) {
        inlineHandle = document.createElementNS(SVG_NS, 'circle');
        bindWaypointHandle(inlineHandle);
        g.appendChild(inlineHandle);
      }
      inlineHandle.setAttribute('r', '5.5');
      inlineHandle.setAttribute('aria-label', 'Drag to bend wire path, double-click to reset');
      const wpPos = edge.waypoint ?? (edge.labelOffset ? edge.labelAnchor : edge.badgePos) ?? [
        Math.round((edge.startPoint[0] + edge.endPoint[0]) / 2),
        Math.round((edge.startPoint[1] + edge.endPoint[1]) / 2),
      ];
      inlineHandle.setAttribute('cx', String(wpPos[0]));
      inlineHandle.setAttribute('cy', String(wpPos[1]));
    }
  };

  const ensureEndpoints = (edge: RoutedDiagramEdge) => {
    const selected = app.workspaceMode === 'design' && app.selection.type === 'edge' && app.selection.id === edge.id;
    if (!selected) return; // handles of unselected wires are removed by pruneEndpointHandles()
    const laneTx =
      edge.laneOffset && (edge.laneOffset[0] !== 0 || edge.laneOffset[1] !== 0)
        ? `translate(${edge.laneOffset[0]}, ${edge.laneOffset[1]})`
        : null;
    for (const end of ['from', 'to'] as const) {
      let handle = Array.from(wireHandlesSvg.querySelectorAll<SVGCircleElement>('.conduit-endpoint-handle')).find(
        (h) => h.dataset.edgeId === edge.id && h.dataset.end === end,
      );
      if (!handle) {
        handle = createEndpointHandle(edge.id, end);
        wireHandlesSvg.appendChild(handle);
      }
      const pt = end === 'from' ? edge.startPoint : edge.endPoint;
      handle.setAttribute('cx', String(pt[0]));
      handle.setAttribute('cy', String(pt[1]));
      if (laneTx) handle.setAttribute('transform', laneTx);
      else handle.removeAttribute('transform');
    }
  };

  let lastPathD = '';
  let lastLaneTx: string | null | undefined = undefined;

  wirePainters.set(g, (edge, nodeById, chaosActive, changedStreams) => {
    const fromNode = nodeById.get(edge.from);
    const toNode = nodeById.get(edge.to);
    const fromName = fromNode?.title || edge.from;
    const toName = toNode?.title || edge.to;
    g.dataset.tone = edge.tone;
    g.dataset.from = edge.from;
    g.dataset.to = edge.to;
    g.dataset.animated = edge.animated ? 'true' : 'false';
    g.dataset.sync = edge.sync === 'async' || edge.sync === 'manual' ? edge.sync : 'sync';
    g.dataset.beadMode = effectiveWireSync(edge, fromNode, toNode, app.doc.diagramKind);
    // A slower call makes the dashes flow more slowly (and a faster one more quickly), from the latency.
    g.style.setProperty('--flow-scale', String(flowScale(edge.latencyMs)));
    // With a tag filter on, a wire stays bright when it has the tag or both of the components it joins do.
    const endsMatch = Boolean(fromNode && toNode && matchesTag(fromNode, app.tagFilter) && matchesTag(toNode, app.tagFilter));
    g.classList.toggle('is-tag-dimmed', !(matchesTag(edge, app.tagFilter) || endsMatch));
    // Under a failure a wire carries nothing when either end is down or cut off, and runs slower at a degraded end.
    const traffic = chaosActive ? wireTraffic(chaosStatusOf(edge.from), chaosStatusOf(edge.to)) : 'live';
    g.classList.toggle('is-chaos-cut', traffic === 'cut');
    if (traffic === 'slow') g.dataset.traffic = 'slow';
    else delete g.dataset.traffic;
    g.dataset.flow = edge.flow || 'forward';
    g.classList.toggle('is-selected', app.selection.type === 'edge' && app.selection.id === edge.id);
    const flowText = edge.flow === 'both' ? 'bidirectional' : `from ${fromName} to ${toName}`;
    g.setAttribute(
      'aria-label',
      `Wire ${flowText}${edge.label ? `, ${edge.label}` : ''}, ${edge.route} routing`,
    );
    const laneTx =
      edge.laneOffset && (edge.laneOffset[0] !== 0 || edge.laneOffset[1] !== 0)
        ? `translate(${edge.laneOffset[0]}, ${edge.laneOffset[1]})`
        : null;
    const pathChanged = edge.pathD !== lastPathD;
    const txChanged = laneTx !== lastLaneTx;
    if (pathChanged || txChanged) {
      for (const path of paths) {
        if (pathChanged) path.setAttribute('d', edge.pathD);
        if (txChanged) {
          if (laneTx) path.setAttribute('transform', laneTx);
          else path.removeAttribute('transform');
        }
      }
      if (pathChanged) {
        lastPathD = edge.pathD;
        changedStreams.push(stream);
      }
    }
    const txPrefix = laneTx ? `${laneTx} ` : '';
    if (edge.flow === 'both') {
      arrowWrap.setAttribute('hidden', '');
    } else {
      arrowWrap.removeAttribute('hidden');
      const angle = wireEndAngle(edge.pathD, edge.endPoint);
      arrowWrap.setAttribute(
        'transform',
        `${txPrefix}translate(${edge.endPoint[0]}, ${edge.endPoint[1]}) rotate(${angle.toFixed(1)})`,
      );
    }
    stopWrap.setAttribute('transform', `${txPrefix}translate(${edge.startPoint[0]}, ${edge.startPoint[1]})`);
    if (txChanged) {
      lastLaneTx = laneTx;
    }
    ensureBadge(edge);
    ensureComment(edge);
    ensureWaypoint(edge);
    ensureEndpoints(edge);
  });

  return g;
}

function paintWire(
  g: SVGGElement,
  edge: RoutedDiagramEdge,
  nodeById: Map<string, DiagramNode>,
  chaosActive: boolean,
  changedStreams: SVGPathElement[],
): void {
  wirePainters.get(g)?.(edge, nodeById, chaosActive, changedStreams);
}

export function renderNodes(paintOrder = true): void {
  reconcileKeyed(
    nodesLayer,
    app.doc.nodes,
    (node) => node.id,
    (el) => (el as HTMLElement).dataset.node,
    (node) => node.kind,
    createNodeElement,
    (el, node) => paintNode(el as HTMLElement, node),
  );
  if (paintOrder) paintStackOrder();
  scheduleMinimapPaint();
}

function createNodeElement(node: DiagramNode): HTMLElement {
  const nodeId = node.id;
  const wrapper = document.createElement('div');
  wrapper.id = 'node-' + nodeId;
  wrapper.className = 'arch-node';
  wrapper.dataset.node = nodeId;
  wrapper.dataset.nodeId = nodeId;
  wrapper.dataset.kind = node.kind;

  const selectBtn = document.createElement('button');
  selectBtn.type = 'button';
  selectBtn.className = 'node-select-hit';

  if (node.kind === 'actor') {
    const fig = document.createElement('span');
    fig.className = 'actor-figure';
    fig.appendChild(createHumanOutlineSvg(false));
    const cap = document.createElement('span');
    cap.className = 'actor-caption';
    const tSpan = document.createElement('span');
    tSpan.className = 'node-title';
    cap.appendChild(tSpan);
    selectBtn.append(fig, cap);
  } else if (node.kind === 'client') {
    const top = document.createElement('div');
    top.className = 'node-top';
    const iconBox = document.createElement('span');
    iconBox.className = 'node-icon';
    const chip = document.createElement('span');
    chip.className = 'micro-chip';
    top.append(iconBox, chip);
    const mid = document.createElement('div');
    const titleSpan = document.createElement('span');
    titleSpan.className = 'node-title';
    const subSpan = document.createElement('span');
    subSpan.className = 'node-sub';
    mid.append(titleSpan, subSpan);
    selectBtn.append(top, mid);
  } else {
    const top = document.createElement('div');
    top.className = 'node-top';
    const iconBox = document.createElement('span');
    iconBox.className = 'node-icon';
    const eyebrow = document.createElement('span');
    eyebrow.className = 'node-eyebrow';
    const light = document.createElement('span');
    light.className = 'node-light';
    top.append(iconBox, light);
    const mid = document.createElement('div');
    const titleSpan = document.createElement('span');
    titleSpan.className = 'node-title';
    const subSpan = document.createElement('span');
    subSpan.className = 'node-sub';
    mid.append(titleSpan, subSpan);
    const footer = document.createElement('div');
    footer.className = 'node-footer';
    const fLeft = document.createElement('span');
    fLeft.className = 'node-footer-label';
    const chip = document.createElement('span');
    chip.className = 'micro-chip';
    footer.append(eyebrow, fLeft, chip);
    selectBtn.append(top, mid, footer);
  }

  const dragHandle = document.createElement('button');
  dragHandle.type = 'button';
  dragHandle.className = 'node-drag-handle';
  dragHandle.textContent = '⋮⋮';

  let lastPointerWasDrag = false;
  const isToggleNodeEvent = (e: MouseEvent | PointerEvent) => {
    return (
      e.shiftKey ||
      e.metaKey ||
      e.ctrlKey ||
      (app.selectionUnselectMode && isSelectedNode(nodeId))
    );
  };

  const attachNodeMove = (triggerEl: HTMLElement, isHandle: boolean) => {
    let startClientX = 0;
    let startClientY = 0;
    let origX = 0;
    let origY = 0;
    let groupStartPositions: Map<string, [number, number]> | null = null;
    let groupZonePositions: Map<string, number> | null = null;
    let groupNotesPositions: Map<string, [number, number]> | null = null;
    let groupFramePositions: Map<string, [number, number]> | null = null;
    let groupNodeEls: Map<string, HTMLElement> | null = null;
    let groupZoneEls: Map<string, HTMLElement> | null = null;
    let groupNotesEls: Map<string, HTMLElement> | null = null;
    let groupFrameEls: Map<string, HTMLElement> | null = null;
    let hasMoved = false;

    triggerEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const current = liveNode(nodeId);
      if (!current) return;

      if (app.workspaceMode === 'design' && app.pointerTool === 'connect' && !isHandle) {
        beginPortWireDrag(e, current, 'auto', triggerEl);
        return;
      }
      if (app.workspaceMode === 'data') {
        e.stopPropagation();
        return;
      }

      e.stopPropagation();
      lastPointerWasDrag = false;

      if (isToggleNodeEvent(e)) {
        toggleSelectedNode(current.id);
        return;
      }

      if (!isSelectedNode(current.id)) {
        if (current.groupId && !e.altKey) {
          const gNodeIds = app.doc.nodes.filter((n) => n.groupId === current.groupId).map((n) => n.id);
          const gNoteIds = app.doc.notesCards.filter((c) => c.groupId === current.groupId).map((c) => c.id);
          if (gNodeIds.length + gNoteIds.length > 1) {
            applySelection({ type: 'multi', ids: gNodeIds, notesIds: gNoteIds });
          } else {
            applySelection({ type: 'node', id: current.id });
          }
        } else {
          applySelection({ type: 'node', id: current.id });
        }
      } else if (app.selection.type === 'node' && propPanelHeading.textContent !== 'Component properties') {
        requestInspectorRefresh();
      }

      if (current.locked) {
        return;
      }

      startClientX = e.clientX;
      startClientY = e.clientY;
      origX = current.x;
      origY = current.y;
      if (app.selection.type === 'multi' && app.selection.ids.includes(current.id)) {
        const allFrameIds = new Set<string>();
        for (const fid of app.selection.frameIds ?? []) {
          for (const id of frameAndDescendantIds(app.doc.frames ?? [], fid)) allFrameIds.add(id);
        }
        groupFramePositions = allFrameIds.size
          ? new Map(
              (app.doc.frames ?? [])
                .filter((f) => allFrameIds.has(f.id))
                .map((f) => [f.id, [f.x, f.y] as [number, number]]),
            )
          : null;
        if (groupFramePositions) {
          groupFrameEls = new Map();
          for (const child of framesLayer.children) {
            if (child instanceof HTMLElement && child.dataset.frameId && groupFramePositions.has(child.dataset.frameId)) {
              groupFrameEls.set(child.dataset.frameId, child);
            }
          }
        } else {
          groupFrameEls = null;
        }
        const ids = new Set(app.selection.ids);
        for (const n of app.doc.nodes) {
          if (n.frameId && allFrameIds.has(n.frameId)) ids.add(n.id);
        }
        groupStartPositions = new Map(
          app.doc.nodes.filter((n) => ids.has(n.id)).map((n) => [n.id, [n.x, n.y] as [number, number]]),
        );
        groupNodeEls = new Map();
        for (const child of nodesLayer.children) {
          if (child instanceof HTMLElement && child.dataset.node && groupStartPositions.has(child.dataset.node)) {
            groupNodeEls.set(child.dataset.node, child);
          }
        }
        const zoneIds = app.selection.zoneIds ?? [];
        groupZonePositions = zoneIds.length
          ? new Map(app.doc.zones.filter((zone) => zoneIds.includes(zone.id)).map((zone) => [zone.id, zone.x]))
          : null;
        if (groupZonePositions) {
          groupZoneEls = new Map();
          for (const child of zonesLayer.children) {
            if (child instanceof HTMLElement && child.dataset.zoneId && groupZonePositions.has(child.dataset.zoneId)) {
              groupZoneEls.set(child.dataset.zoneId, child);
            }
          }
        } else {
          groupZoneEls = null;
        }
        const notesIds = new Set(app.selection.notesIds ?? []);
        for (const c of notesInFrames(app.doc, allFrameIds)) notesIds.add(c.id);
        groupNotesPositions = notesIds.size
          ? new Map(
              app.doc.notesCards
                .filter((card) => notesIds.has(card.id))
                .map((card) => [card.id, [card.x, card.y] as [number, number]]),
            )
          : null;
        if (groupNotesPositions) {
          groupNotesEls = new Map();
          for (const child of notesLayer.children) {
            if (child instanceof HTMLElement && child.dataset.notesId && groupNotesPositions.has(child.dataset.notesId)) {
              groupNotesEls.set(child.dataset.notesId, child);
            }
          }
        } else {
          groupNotesEls = null;
        }
      } else {
        groupStartPositions = null;
        groupZonePositions = null;
        groupNotesPositions = null;
        groupFramePositions = null;
        groupNodeEls = null;
        groupZoneEls = null;
        groupNotesEls = null;
        groupFrameEls = null;
      }
      hasMoved = false;
      triggerEl.setPointerCapture(e.pointerId);
    });

    triggerEl.addEventListener('pointermove', (e) => {
      if (!triggerEl.hasPointerCapture(e.pointerId)) return;
      // In Connect mode this element holds pointer capture for the wire being drawn. Its drag origin was
      // never set, so without this guard the node would jump to the pointer and add a spurious undo step.
      if (app.activeWireDraft) return;
      const current = liveNode(nodeId);
      if (!current) return;
      const dx = (e.clientX - startClientX) / app.scale;
      const dy = (e.clientY - startClientY) / app.scale;

      if (!hasMoved && Math.hypot(dx, dy) > 4) {
        beginHistoryGesture();
        pushHistory();
        hasMoved = true;
        wrapper.classList.add('is-dragging-node');
        if (isHandle) dragHandle.classList.add('dragging');
        if (!isSelectedNode(current.id)) setSelection({ type: 'node', id: current.id });
        updateVisualSelectionHighlights();
      }

      if (!hasMoved) return;
      const groupSize =
        (groupStartPositions?.size ?? 0) +
        (groupZonePositions?.size ?? 0) +
        (groupNotesPositions?.size ?? 0) +
        (groupFramePositions?.size ?? 0);
      if (groupStartPositions && groupSize > 1) {
        let stepDx = app.snapToGrid ? Math.round(dx / 16) * 16 : Math.round(dx);
        let stepDy = app.snapToGrid ? Math.round(dy / 16) * 16 : Math.round(dy);
        // The whole group stops at the edge together, so nothing in it moves relative to the rest (a callout and its
        // component keep their offset).
        const stop = (sx: number, sy: number, minY: number) => {
          stepDx = Math.max(stepDx, Math.min(0, 16 - sx));
          stepDy = Math.max(stepDy, Math.min(0, minY - sy));
        };
        for (const [sx, sy] of groupStartPositions.values()) stop(sx, sy, 24);
        for (const [sx, sy] of groupFramePositions?.values() ?? []) stop(sx, sy, 24);
        for (const [sx, sy] of groupNotesPositions?.values() ?? []) stop(sx, sy, 16);
        for (const sx of groupZonePositions?.values() ?? []) stop(sx, 16, 16);
        if (groupFramePositions) {
          for (const [id, [sx, sy]] of groupFramePositions) {
            const frame = app.doc.frames?.find((f) => f.id === id);
            if (!frame) continue;
            frame.x = Math.max(16, sx + stepDx);
            frame.y = Math.max(24, sy + stepDy);
            const el = groupFrameEls?.get(id);
            if (el) {
              el.style.setProperty('--fx', String(frame.x));
              el.style.setProperty('--fy', String(frame.y));
            }
          }
        }
        for (const [id, [sx, sy]] of groupStartPositions.entries()) {
          const member = liveNode(id);
          if (!member) continue;
          member.x = Math.max(16, sx + stepDx);
          member.y = Math.max(24, sy + stepDy);
          const el = groupNodeEls?.get(id);
          if (el) {
            el.style.setProperty('--nx', String(member.x));
            el.style.setProperty('--ny', String(member.y));
          }
        }
        if (groupZonePositions) {
          for (const [id, sx] of groupZonePositions) {
            const zone = liveZone(id);
            if (!zone) continue;
            zone.x = Math.max(16, sx + stepDx);
            groupZoneEls?.get(id)?.style.setProperty('--zx', String(zone.x));
          }
        }
        if (groupNotesPositions) {
          for (const [id, [sx, sy]] of groupNotesPositions) {
            const card = liveNotes(id);
            if (!card) continue;
            card.x = Math.max(16, sx + stepDx);
            card.y = Math.max(16, sy + stepDy);
            const el = groupNotesEls?.get(id);
            if (el) {
              el.style.setProperty('--bx', String(card.x));
              el.style.setProperty('--by', String(card.y));
            }
          }
        }
      } else {
        const [snappedX, snappedY] = computeSnappedPosition(current, origX + dx, origY + dy, {
          suspend: e.metaKey || e.ctrlKey,
          distances: e.altKey,
        });
        current.x = snappedX;
        current.y = snappedY;
        wrapper.style.setProperty('--nx', String(current.x));
        wrapper.style.setProperty('--ny', String(current.y));
      }
      expandStageToFit(app.doc);
      renderWiresOnly();
      paintDlqLinks();
      scheduleMinimapPaint();
    });

    const endMove = () => {
      const movedDuringDrag = hasMoved;
      hasMoved = false;
      groupStartPositions = null;
      groupZonePositions = null;
      groupNotesPositions = null;
      groupFramePositions = null;
      groupNodeEls = null;
      groupZoneEls = null;
      groupNotesEls = null;
      groupFrameEls = null;
      clearGuides();
      wrapper.classList.remove('is-dragging-node');
      dragHandle.classList.remove('dragging');
      if (movedDuringDrag) {
        // A component dropped inside (or pulled out of) a frame joins (or leaves) it.
        if (app.doc.frames?.length) void import('./frameStage').then((m) => m.settleFrames());
        endHistoryGesture();
        renderPropertyEditor();
      }
    };

    triggerEl.addEventListener('pointerup', (e) => {
      e.stopPropagation();
      if (app.blockPointerClick || app.multiPointer) {
        endMove();
        return;
      }
      const wasMoved = hasMoved;
      lastPointerWasDrag = wasMoved;
      endMove();
      const current = liveNode(nodeId);
      if (!current || wasMoved || isToggleNodeEvent(e)) return;
      if (app.workspaceMode === 'design') {
        applySelection({ type: 'node', id: current.id }, { expectedHeading: 'Component properties' });
      } else {
        applySelection({ type: 'node', id: current.id }, { refreshIfUnchanged: true });
      }
    });
    triggerEl.addEventListener('lostpointercapture', endMove);
  };

  attachNodeMove(selectBtn, false);
  attachNodeMove(dragHandle, true);
  selectBtn.addEventListener('dblclick', (e) => {
    if (app.workspaceMode !== 'design' || app.pointerTool !== 'select') return;
    if (e.shiftKey || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    e.stopPropagation();
    renameNodeInline(nodeId);
  });

  selectBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (app.blockPointerClick) return;
    if (lastPointerWasDrag) {
      lastPointerWasDrag = false;
      return;
    }
    const current = liveNode(nodeId);
    if (!current) return;
    if (isToggleNodeEvent(e)) {
      if (app.workspaceMode === 'data') toggleSelectedNode(current.id);
      return;
    }
    if (app.workspaceMode === 'data') {
      applySelection({ type: 'node', id: current.id }, { refreshIfUnchanged: true });
    } else if (app.pointerTool === 'connect') {
      if (app.connectSourceNodeId && app.connectSourceNodeId !== current.id) {
        createEdgeConnection(app.connectSourceNodeId, current.id, 'auto', 'auto');
      } else {
        app.connectSourceNodeId = current.id;
        applySelection({ type: 'node', id: current.id }, { refreshIfUnchanged: true });
      }
    } else {
      applySelection({ type: 'node', id: current.id }, { expectedHeading: 'Component properties' });
    }
  });

  dragHandle.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 4 : 16;
    let dx = 0;
    let dy = 0;
    if (e.key === 'ArrowLeft') dx = -step;
    else if (e.key === 'ArrowRight') dx = step;
    else if (e.key === 'ArrowUp') dy = -step;
    else if (e.key === 'ArrowDown') dy = step;
    else return;
    const current = liveNode(nodeId);
    if (!current) return;
    e.preventDefault();
    pushHistoryNudge();
    current.x = Math.max(16, current.x + dx);
    current.y = Math.max(24, current.y + dy);
    wrapper.style.setProperty('--nx', String(current.x));
    wrapper.style.setProperty('--ny', String(current.y));
    expandStageToFit(app.doc);
    renderWiresOnly();
    applySelection({ type: 'node', id: current.id }, { refreshIfUnchanged: true });
  });

  wrapper.append(selectBtn, dragHandle);

  const portSides: Array<Exclude<PortSide, 'auto'>> = ['top', 'right', 'bottom', 'left'];
  for (const side of portSides) {
    const portBtn = document.createElement('button');
    portBtn.type = 'button';
    portBtn.className = 'node-port';
    portBtn.dataset.port = side;
    portBtn.dataset.nodeId = nodeId;
    portBtn.addEventListener('pointerdown', (e) => {
      if (app.workspaceMode !== 'design' || e.button !== 0) return;
      const current = liveNode(nodeId);
      if (!current) return;
      beginPortWireDrag(e, current, side, portBtn);
    });
    wrapper.appendChild(portBtn);
  }

  return wrapper;
}

function glyphKey(image: string | undefined, fallback: string): string {
  return image ? `img:${image.length}:${image.slice(-32)}` : fallback;
}

function ensureShapePlate(hit: HTMLElement, plateKind: string): SVGSVGElement {
  let svg = hit.querySelector<SVGSVGElement>('.node-shape-plate');
  if (!svg || svg.dataset.plate !== plateKind) {
    svg?.remove();
    svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'node-shape-plate');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.setAttribute('overflow', 'visible');
    svg.dataset.plate = plateKind;
    hit.prepend(svg);
  }
  return svg;
}

function paintShapePlate(hit: HTMLElement, node: DiagramNode): void {
  hit.style.padding = nodeShapeContentPadding(node.kind, node.shape, node.width, node.height, app.doc.diagramKind);
  const cylinder = storeDrawsCylinder(node.kind, node.shape)
    ? cylinderPlate(node.width, node.height, storeDrawsBucket(node.kind, node.shape))
    : null;
  const pipe = queueDrawsPipe(node.kind, node.shape) ? pipePlate(node.width, node.height, streamLanes(node)) : null;
  const plate = cylinder || pipe
    ? null
    : nodeShapePlate(drawnShape(node.kind, node.shape), node.width, node.height, app.doc.direction);
  if (!cylinder && !pipe && !plate) {
    hit.querySelector('.node-shape-plate')?.remove();
    return;
  }
  if (pipe) {
    const pipeSvg = ensureShapePlate(hit, 'pipe');
    pipeSvg.setAttribute('viewBox', `0 0 ${pipe.width} ${pipe.height}`);
    let body = pipeSvg.querySelector<SVGPathElement>('.pipe-body');
    let cap = pipeSvg.querySelector<SVGEllipseElement>('.pipe-cap');
    if (!body || !cap) {
      pipeSvg.replaceChildren();
      body = document.createElementNS(SVG_NS, 'path');
      body.setAttribute('class', 'node-shape-geom pipe-body');
      cap = document.createElementNS(SVG_NS, 'ellipse');
      cap.setAttribute('class', 'node-shape-geom pipe-cap');
      pipeSvg.append(body, cap);
    }
    body.setAttribute('d', pipe.body);
    // A stream shows its partitions as thin lanes (K6).
    let lanes = pipeSvg.querySelector<SVGPathElement>('.node-shape-lanes');
    if (pipe.lanes) {
      if (!lanes) {
        lanes = document.createElementNS(SVG_NS, 'path');
        lanes.setAttribute('class', 'node-shape-lanes');
        body.after(lanes);
      }
      lanes.setAttribute('d', pipe.lanes);
    } else {
      lanes?.remove();
    }
    cap.setAttribute('cx', String(pipe.cx));
    cap.setAttribute('cy', String(pipe.cy));
    cap.setAttribute('rx', String(pipe.rx));
    cap.setAttribute('ry', String(pipe.ry));
    return;
  }
  const svg = ensureShapePlate(hit, cylinder ? 'cylinder' : plate!.kind);
  const w = cylinder ? cylinder.width : Math.max(1, Math.round(node.width));
  const h = cylinder ? cylinder.height : Math.max(1, Math.round(node.height));
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  if (cylinder) {
    let body = svg.querySelector<SVGPathElement>('.cylinder-body');
    let lid = svg.querySelector<SVGEllipseElement>('.cylinder-lid');
    if (!body || !lid) {
      svg.replaceChildren();
      body = document.createElementNS(SVG_NS, 'path');
      body.setAttribute('class', 'node-shape-geom cylinder-body');
      lid = document.createElementNS(SVG_NS, 'ellipse');
      lid.setAttribute('class', 'node-shape-geom cylinder-lid');
      svg.append(body, lid);
    }
    body.setAttribute('d', cylinder.body);
    lid.setAttribute('cx', String(cylinder.cx));
    lid.setAttribute('cy', String(cylinder.cy));
    lid.setAttribute('rx', String(cylinder.rx));
    lid.setAttribute('ry', String(cylinder.ry));
    return;
  }
  const tag = plate!.kind === 'ellipse' ? 'ellipse' : plate!.kind === 'path' ? 'path' : 'polygon';
  let geom = svg.querySelector<SVGElement>('.node-shape-geom');
  if (!geom || geom.localName !== tag) {
    geom?.remove();
    geom = document.createElementNS(SVG_NS, tag);
    geom.setAttribute('class', 'node-shape-geom');
    svg.appendChild(geom);
  }
  if (plate!.kind === 'ellipse') {
    geom.setAttribute('cx', String(plate!.cx));
    geom.setAttribute('cy', String(plate!.cy));
    geom.setAttribute('rx', String(plate!.rx));
    geom.setAttribute('ry', String(plate!.ry));
    geom.removeAttribute('points');
    geom.removeAttribute('d');
  } else if (plate!.kind === 'path') {
    geom.setAttribute('d', plate!.d);
    geom.removeAttribute('points');
  } else {
    geom.setAttribute('points', plate!.points);
    geom.removeAttribute('d');
  }
}

function paintCustomImage(slot: HTMLElement, image: string): void {
  const img = document.createElement('img');
  img.className = 'node-custom-icon';
  img.alt = '';
  img.src = image;
  slot.replaceChildren(img);
}

/** Last content and shape plate painted into each node element, so unchanged nodes skip DOM work. */
const paintedNodeContent = new WeakMap<HTMLElement, { sig: string; image: string | undefined }>();
const paintedNodePlate = new WeakMap<HTMLElement, string>();

const CHAOS_BADGES: Record<string, string> = {
  failed: 'Failed',
  degraded: 'Degraded',
  unreachable: 'Unreachable',
  rerouted: 'Rerouted',
  'at-risk': 'Potential disruption',
  buffering: 'Buffering',
  delayed: 'Delayed',
  slowed: 'Slowed',
  bypassed: 'Bypassed',
};

/** Failure state from a chaos run (F-01): a data attribute for the styles and a small badge for the words. */
function paintChaos(wrapper: HTMLElement, nodeId: string): void {
  const status = chaosLensActive() ? chaosStatusOf(nodeId) : null;
  const before = wrapper.dataset.chaos;
  if (status) wrapper.dataset.chaos = status;
  else delete wrapper.dataset.chaos;
  if (status && before !== status && status !== 'failed') wrapper.style.setProperty('--cc-lag', `${Math.min(chaosDistance(nodeId), 12) * 40}ms`);
  if (before === 'failed' && !status) {
    wrapper.classList.add('is-restored');
    setTimeout(() => wrapper.classList.remove('is-restored'), 700);
  }
  if (status && isPreview()) wrapper.dataset.chaosPreview = 'true';
  else delete wrapper.dataset.chaosPreview;
  let badge = wrapper.querySelector<HTMLElement>(':scope > .chaos-badge');
  if (!status) {
    badge?.remove();
    return;
  }
  if (!badge) {
    badge = document.createElement('span');
    badge.className = 'chaos-badge';
    wrapper.appendChild(badge);
  }
  if (before !== status) badge.textContent = CHAOS_BADGES[status];
}

function paintNode(wrapper: HTMLElement, node: DiagramNode): void {
  wrapper.id = 'node-' + node.id;
  wrapper.dataset.node = node.id;
  wrapper.dataset.nodeId = node.id;
  wrapper.dataset.kind = node.kind;
  wrapper.dataset.accent = effectiveTone(app.doc, node, app.colourBy);
  wrapper.classList.toggle('is-tag-dimmed', !matchesTag(node, app.tagFilter));
  paintChaos(wrapper, node.id);
  paintBacklog(wrapper, node);
  if (node.external) wrapper.dataset.external = 'true';
  else delete wrapper.dataset.external;
  if (storeDrawsCylinder(node.kind, node.shape)) {
    wrapper.dataset.shape = 'cylinder';
    if (storeDrawsBucket(node.kind, node.shape)) wrapper.dataset.bucket = 'true';
    else delete wrapper.dataset.bucket;
  }
  else if (queueDrawsPipe(node.kind, node.shape)) wrapper.dataset.shape = 'pipe';
  else if (balancerDrawsTrapezoid(node.kind, node.shape)) wrapper.dataset.shape = 'trapezoid';
  else if (node.shape && (node.shape !== 'card' || app.doc.diagramKind === 'flowchart')) wrapper.dataset.shape = node.shape;
  else delete wrapper.dataset.shape;
  if (app.doc.diagramKind === 'flowchart' && node.shape === 'diamond' && !node.title.trim().endsWith('?')) wrapper.dataset.flowMark = '?';
  else delete wrapper.dataset.flowMark;
  wrapper.style.setProperty('--nx', String(node.x));
  wrapper.style.setProperty('--ny', String(node.y));
  wrapper.style.setProperty('--nw', String(node.width));
  wrapper.style.setProperty('--nh', String(node.height));
  const hit = wrapper.querySelector<HTMLElement>('.node-select-hit');
  if (hit) {
    const plateSig = `${app.doc.diagramKind ?? ''}|${app.doc.direction}|${node.kind}|${node.shape ?? ''}|${node.width}|${node.height}|${node.queue?.partitions ?? ''}`;
    if (paintedNodePlate.get(wrapper) !== plateSig) {
      paintedNodePlate.set(wrapper, plateSig);
      paintShapePlate(hit, node);
    }
  }

  const isLocked = Boolean(node.locked);
  wrapper.dataset.locked = String(isLocked);

  // Everything above is geometry and always re-applied, so a cancelled drag or resize is restored.
  // The text, badges and icon below are only ever written here, so skip them when nothing changed;
  // replacing text nodes dirties layout for every node on every render.
  const contentSig = JSON.stringify([
    app.doc.diagramKind,
    node.kind,
    node.locked,
    node.status,
    node.comment,
    node.title,
    node.subtitle,
    node.chip,
    node.icon,
    node.eyebrow,
    node.external,
    node.footerLeft,
    node.queue,
    node.balancer,
    node.cache,
    node.limiter,
    node.schedule,
    node.linkTarget?.pageId,
    node.linkTarget?.nodeId,
    node.markers,
  ]);
  const painted = paintedNodeContent.get(wrapper);
  if (painted && painted.sig === contentSig && painted.image === node.iconImage) return;
  paintedNodeContent.set(wrapper, { sig: contentSig, image: node.iconImage });
  let lockBadge = wrapper.querySelector<HTMLElement>('.node-lock-badge');
  if (isLocked) {
    if (!lockBadge) {
      lockBadge = document.createElement('span');
      lockBadge.className = 'node-lock-badge';
      lockBadge.setAttribute('aria-label', 'Locked component');
      lockBadge.innerHTML = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`;
      wrapper.appendChild(lockBadge);
    }
  } else {
    lockBadge?.remove();
  }

  // Status badge
  let statusBadge = wrapper.querySelector<HTMLElement>('.node-status-badge');
  if (node.status) {
    wrapper.dataset.status = node.status;
    if (!statusBadge) {
      statusBadge = document.createElement('span');
      statusBadge.className = 'node-status-badge';
      wrapper.appendChild(statusBadge);
    }
    statusBadge.dataset.status = node.status;
    const label = node.status === 'at-risk' ? 'At Risk' : node.status.charAt(0).toUpperCase() + node.status.slice(1);
    statusBadge.setAttribute('data-tip', `Status: ${label}`);
    statusBadge.setAttribute('aria-label', `Component status: ${label}`);
    statusBadge.innerHTML = `<span class="status-dot"></span><span class="status-text">${label}</span>`;
  } else {
    delete wrapper.dataset.status;
    statusBadge?.remove();
  }

  // Level badge (F-03): opens the component as a nested level. Always shown once it has one.
  let levelBadge = wrapper.querySelector<HTMLButtonElement>('.node-level-badge');
  if (!levelBadge) {
    levelBadge = document.createElement('button');
    levelBadge.type = 'button';
    levelBadge.className = 'node-level-badge';
    levelBadge.addEventListener('pointerdown', (e) => e.stopPropagation());
    levelBadge.addEventListener('click', (e) => {
      e.stopPropagation();
      openComponentLevel(wrapper.dataset.node || wrapper.dataset.nodeId || '');
    });
    wrapper.appendChild(levelBadge);
  }
  const innerCount = node.child ? node.child.nodes.length : 0;
  const linked = !node.child && Boolean(node.linkTarget && (node.linkTarget.pageId || node.linkTarget.nodeId));
  levelBadge.textContent = node.child ? `⤵ ${innerCount}` : linked ? '↗' : '⤵';
  levelBadge.dataset.hasChild = node.child || linked ? 'true' : 'false';
  levelBadge.setAttribute(
    'data-tip',
    node.child ? `Open level (${innerCount} inside) · ⌘↵` : linked ? 'Open the linked page' : 'Open as a level · ⌘↵',
  );
  // The visible count is part of the name, so speech input ("click 4") and screen readers agree with the screen.
  levelBadge.setAttribute(
    'aria-label',
    node.child
      ? `Open ${node.title} as a level, ${innerCount} inside`
      : linked
        ? `Open the subflow linked from ${node.title}`
        : `Open ${node.title} as a level`,
  );

  // Comment badge
  let commentBadge = wrapper.querySelector<HTMLElement>('.node-comment-badge');
  if (node.comment) {
    if (!commentBadge) {
      commentBadge = document.createElement('span');
      commentBadge.className = 'node-comment-badge';
      // A plain span may not carry a label; as an image it can, and screen readers read the comment.
      commentBadge.setAttribute('role', 'img');
      commentBadge.innerHTML = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`;
      wrapper.appendChild(commentBadge);
    }
    commentBadge.setAttribute('data-tip', node.comment.length > 70 ? `${node.comment.slice(0, 67)}…` : node.comment);
    commentBadge.setAttribute('aria-label', `Review comment: ${node.comment}`);
  } else {
    commentBadge?.remove();
  }

  // Flowchart step markers (e.g., Human in the loop, Slow / timer)
  let flowMarkers = wrapper.querySelector<HTMLElement>('.node-flow-markers');
  if (app.doc.diagramKind === 'flowchart' && node.markers?.length) {
    flowMarkerStyles ??= import('../styles/studio/flowMarkers.css');
    if (!flowMarkers) {
      flowMarkers = document.createElement('span');
      flowMarkers.className = 'node-flow-markers';
      wrapper.appendChild(flowMarkers);
    }
    const items = node.markers.map((marker) => {
      const meta = FLOWCHART_MARKER_BY_ID[marker];
      const badge = document.createElement('span');
      badge.className = 'node-flow-marker';
      badge.dataset.marker = marker;
      badge.dataset.tone = meta.tone;
      badge.setAttribute('role', 'img');
      badge.setAttribute('aria-label', `${meta.label}: ${meta.description}`);
      badge.setAttribute('data-tip', `${meta.label} — ${meta.description}`);
      badge.appendChild(createFlowchartMarkerSvg(marker, 12));
      return badge;
    });
    flowMarkers.replaceChildren(...items);
  } else {
    flowMarkers?.remove();
  }

  const title = wrapper.querySelector('.node-title');
  if (title) title.textContent = node.title;
  const dragHandle = wrapper.querySelector('.node-drag-handle');
  dragHandle?.setAttribute('aria-label', `Move ${node.title} with arrow keys or drag`);
  for (const port of wrapper.querySelectorAll<HTMLElement>('.node-port')) {
    port.setAttribute('aria-label', `Connect from ${node.title} ${port.dataset.port} port`);
  }

  const customIcon = sanitizeIconImage(node.iconImage);

  if (node.kind === 'actor') {
    const cap = wrapper.querySelector('.actor-caption');
    let role = cap?.querySelector('.actor-role');
    if (node.subtitle) {
      if (!role && cap) {
        role = document.createElement('span');
        role.className = 'actor-role';
        cap.appendChild(role);
      }
      if (role) role.textContent = node.subtitle;
    } else {
      role?.remove();
    }
    const figure = wrapper.querySelector<HTMLElement>('.actor-figure');
    if (figure) {
      const key = glyphKey(customIcon, 'outline');
      if (figure.dataset.glyph !== key) {
        figure.dataset.glyph = key;
        if (customIcon) paintCustomImage(figure, customIcon);
        else figure.replaceChildren(createHumanOutlineSvg(false));
      }
    }
    return;
  }

  const sub = wrapper.querySelector('.node-sub');
  if (sub) sub.textContent = node.subtitle;
  const chip = wrapper.querySelector('.micro-chip');
  const cardText = queueCardText(node);
  if (chip) chip.textContent = cardText.chip;
  const iconBox = wrapper.querySelector<HTMLElement>('.node-icon');
  if (iconBox) {
    const key = glyphKey(customIcon, node.icon);
    if (iconBox.dataset.icon !== key) {
      iconBox.dataset.icon = key;
      if (customIcon) paintCustomImage(iconBox, customIcon);
      else iconBox.replaceChildren(createNodeIconSvg(node.icon, node.kind === 'client' ? 16 : 19));
    }
  }
  if (node.kind !== 'client') {
    const eyebrow = wrapper.querySelector('.node-eyebrow');
    if (eyebrow) eyebrow.textContent = node.external ? 'External' : node.eyebrow;
    const footer = wrapper.querySelector('.node-footer-label');
    if (footer) footer.textContent = cardText.footer;
  }
}

/** How close, in screen pixels, an edge or centre must be to another component's before it snaps. */
const SNAP_SCREEN_PX = 6;

/**
 * Where a dragged component lands: snapped to the other components' edges and centres, to the centre of its swimlane
 * (and to equal spacing), else to the grid. Holding Cmd or Ctrl suspends snapping; holding Alt shows the distance to the nearest neighbours.
 */
function computeSnappedPosition(
  movingNode: DiagramNode,
  rawX: number,
  rawY: number,
  modifiers: { suspend: boolean; distances: boolean },
): [number, number] {
  const nextX = Math.max(16, rawX);
  const nextY = Math.max(24, rawY);
  const grid = (v: number) => (app.snapToGrid ? Math.round(v / 16) * 16 : Math.round(v));
  if (modifiers.suspend) {
    clearGuides();
    return [grid(nextX), grid(nextY)];
  }
  const others = app.doc.nodes.filter((n) => n.id !== movingNode.id);
  const rect = { x: nextX, y: nextY, width: movingNode.width, height: movingNode.height };
  // The swimlane that holds the component's centre offers its own centre line, drawn from the top of the lane.
  const centre = nextX + movingNode.width / 2;
  const lane = app.doc.zones.find((zone) => centre >= zone.x && centre < zone.x + zone.width);
  const laneCentres = lane ? [{ axis: 'x' as const, pos: lane.x + lane.width / 2, from: 0, to: nextY }] : [];
  const result = snapToGuides(rect, others, SNAP_SCREEN_PX / app.scale, laneCentres);
  const x = result.snappedX ? Math.round(result.x) : grid(nextX);
  const y = result.snappedY ? Math.round(result.y) : grid(nextY);
  paintGuides(result, modifiers.distances ? distancesTo({ ...rect, x, y }, others) : []);
  return [x, y];
}

export function updateVisualSelectionHighlights(): void {
  paintDlqLinks();
  const nodeWrappers = Array.from(nodesLayer.querySelectorAll<HTMLElement>('.arch-node'));
  const conduitGroups = Array.from(wiresGroup.querySelectorAll<SVGGElement>('.conduit-group'));
  const zoneBanners = Array.from(zonesLayer.querySelectorAll<HTMLElement>('.zone-banner'));
  const notesCards = Array.from(notesLayer.querySelectorAll<HTMLElement>('.blueprint-spec'));

  for (const fb of framesLayer.querySelectorAll<HTMLElement>('.frame-box')) {
    const fid = fb.dataset.frameId || '';
    const frameSelected =
      (app.selection.type === 'frame' && fid === app.selection.id) ||
      (app.selection.type === 'multi' && (app.selection.frameIds ?? []).includes(fid));
    fb.classList.toggle('is-selected', frameSelected);
  }
  for (const zb of zoneBanners) {
    const zoneSelected =
      (app.selection.type === 'zone' && zb.dataset.zoneId === app.selection.id) ||
      (app.selection.type === 'multi' && (app.selection.zoneIds ?? []).includes(zb.dataset.zoneId || ''));
    zb.classList.toggle('is-selected', zoneSelected);
  }
  for (const nc of notesCards) {
    const notesSelected =
      (app.selection.type === 'notes' && nc.dataset.notesId === app.selection.id) ||
      (app.selection.type === 'multi' && (app.selection.notesIds ?? []).includes(nc.dataset.notesId || ''));
    nc.classList.toggle('is-selected', notesSelected);
    nc.classList.remove('is-dimmed');
  }

  const selectedIds = getSelectedNodeIds();
  const multiEdges = app.selection.type === 'multi' ? (app.selection.edgeIds ?? []) : [];
  const excludedEdges =
    app.selection.type === 'multi' ? new Set(app.selection.excludedEdgeIds ?? []) : new Set<string>();
  const hasEdges = multiEdges.length > 0;
  const spotlight =
    (selectedIds.length > 0 || hasEdges) &&
    (app.workspaceMode === 'data' || selectedIds.length > 1 || hasEdges || excludedEdges.size > 0);
  if (spotlight) {
    const selected = new Set(selectedIds);
    const related = relatedNodeIds(app.doc, selectedIds);
    for (const nc of notesCards) {
      if (!nc.classList.contains('is-callout')) continue;
      const anchorId = liveNotes(nc.dataset.notesId || '')?.anchorId;
      if (anchorId && !related.has(anchorId)) nc.classList.add('is-dimmed');
    }
    for (const w of nodeWrappers) {
      const id = w.dataset.node || '';
      const hit = w.querySelector('.node-select-hit');
      const isSelected = selected.has(id);
      hit?.setAttribute('aria-pressed', String(isSelected));
      w.classList.toggle('is-related', related.has(id) && !isSelected);
      w.classList.toggle('is-dimmed', !related.has(id));
    }
    for (const g of conduitGroups) {
      const edgeId = g.dataset.edgeId || '';
      const fromId = g.dataset.from || '';
      const toId = g.dataset.to || '';
      const touches = selected.has(fromId) || selected.has(toId);
      const isExplicit = multiEdges.includes(edgeId);
      const isExcluded = excludedEdges.has(edgeId);
      const active = (touches || isExplicit) && !isExcluded;
      g.classList.toggle('is-highlighted', active);
      g.classList.toggle('is-dimmed', !active);
      g.classList.toggle('is-selected', isExplicit && !isExcluded);
      const badgeEl = wireLabelsSvg?.querySelector<SVGElement>(`.conduit-badge-hit[data-edge-id="${edgeId}"]`);
      if (badgeEl) {
        badgeEl.classList.toggle('is-highlighted', active);
        badgeEl.classList.toggle('is-dimmed', !active);
        badgeEl.classList.toggle('is-selected', isExplicit && !isExcluded);
      }
    }
    return;
  }

  for (const w of nodeWrappers) {
    const id = w.dataset.node || '';
    const hit = w.querySelector('.node-select-hit');
    hit?.setAttribute('aria-pressed', String(isSelectedNode(id)));
    w.classList.remove('is-dimmed', 'is-related');
  }
  for (const g of conduitGroups) {
    const edgeId = g.dataset.edgeId || '';
    const isSel = app.selection.type === 'edge' && edgeId === app.selection.id;
    const fromId = g.dataset.from || '';
    const toId = g.dataset.to || '';
    const touchesNode = isSelectedNode(fromId) || isSelectedNode(toId);
    g.classList.toggle('is-selected', isSel);
    g.classList.toggle('is-highlighted', touchesNode || isSel);
    g.classList.remove('is-dimmed');
    const badgeEl = wireLabelsSvg?.querySelector<SVGElement>(`.conduit-badge-hit[data-edge-id="${edgeId}"]`);
    if (badgeEl) {
      badgeEl.classList.toggle('is-selected', isSel);
      badgeEl.classList.toggle('is-highlighted', touchesNode || isSel);
      badgeEl.classList.remove('is-dimmed');
    }
  }
  if (app.doc.diagramKind === 'flowchart') void import('./flowBuild').then((m) => m.syncDecisionSpurs());
  else document.querySelectorAll('.flow-spur').forEach((el) => el.remove());
}
