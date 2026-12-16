/** Pure viewport framing math. Safe to import from node tests. */
import type { DiagramDocument, DiagramNode, DiagramNotesCard, SelectionTarget } from '../types';
import { NOTES_CARD_WIDTH, notesCardHeight, notesCardWidth, textLabelRect } from '../core/notesSize';

export { NOTES_CARD_WIDTH, notesCardHeight };

export interface WorldRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const FIT_PAD_X = 48;
export const FIT_PAD_Y = 64;
/** Same floor and ceiling as `zoomAround`. */
export const FIT_SCALE_MIN = 0.25;
export const FIT_SCALE_MAX = 1.9;
/** Minimum readable scale when framing small diagrams (e.g. 1-2 nodes) to prevent low-LOD shrinkage. */
export const READABLE_FIT_SCALE_MIN = 0.65;

export function unionRects(rects: WorldRect[]): WorldRect | null {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const rect of rects) {
    if (rect.width <= 0 || rect.height <= 0) continue;
    x0 = Math.min(x0, rect.x);
    y0 = Math.min(y0, rect.y);
    x1 = Math.max(x1, rect.x + rect.width);
    y1 = Math.max(y1, rect.y + rect.height);
  }
  if (!Number.isFinite(x0)) return null;
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

export function nodeRect(node: Pick<DiagramNode, 'x' | 'y' | 'width' | 'height'>): WorldRect {
  return { x: node.x, y: node.y, width: node.width, height: node.height };
}

export function notesRect(
  card: Pick<DiagramNotesCard, 'x' | 'y' | 'items' | 'width'> & Partial<Pick<DiagramNotesCard, 'variant' | 'title' | 'fontSize'>>,
): WorldRect {
  if (card.variant === 'text') return textLabelRect({ ...card, title: card.title ?? '' });
  return {
    x: card.x,
    y: card.y,
    width: notesCardWidth(card),
    height: notesCardHeight(card),
  };
}

/** Swimlane column. For auto height, nodes in the column tighten the vertical span; otherwise the stage height is used. */
export function zoneWorldBounds(
  zone: { x: number; width: number; height?: number },
  stageHeight: number,
  nodes: readonly Pick<DiagramNode, 'x' | 'y' | 'width' | 'height'>[],
): WorldRect {
  if (zone.height !== undefined) return { x: zone.x, y: 0, width: zone.width, height: zone.height };
  const inside = nodes.filter((node) => node.x < zone.x + zone.width && node.x + node.width > zone.x);
  if (inside.length === 0) {
    return { x: zone.x, y: 0, width: zone.width, height: stageHeight };
  }
  let top = 0;
  let bottom = 0;
  for (const node of inside) {
    top = Math.min(top, node.y);
    bottom = Math.max(bottom, node.y + node.height);
  }
  return {
    x: zone.x,
    y: top,
    width: zone.width,
    height: Math.max(bottom - top, 120),
  };
}

function nodesByIds(doc: DiagramDocument, ids: readonly string[]): WorldRect[] {
  const rects: WorldRect[] = [];
  for (const id of ids) {
    const node = doc.nodes.find((candidate) => candidate.id === id);
    if (node) rects.push(nodeRect(node));
  }
  return rects;
}

export function contentWorldBounds(doc: DiagramDocument): WorldRect | null {
  return unionRects([
    ...doc.nodes.map(nodeRect),
    ...doc.zones.map((zone) => zoneWorldBounds(zone, doc.stageHeight, doc.nodes)),
    ...doc.notesCards.map(notesRect),
  ]);
}

/** Margin around the components in a scenario GIF, in stage pixels. */
export const SCENARIO_PICTURE_PAD = 32;

/** Every coordinate pair in an absolute SVG path (M, L, C, Q), including curve control points. */
function pathRect(pathD: string): WorldRect | null {
  const nums = (pathD.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/gi) ?? []).map(Number);
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    xs.push(nums[i]);
    ys.push(nums[i + 1]);
  }
  if (xs.length === 0) return null;
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  // A straight wire is a line; give it some thickness so the union keeps it.
  return { x, y, width: Math.max(1, Math.max(...xs) - x), height: Math.max(1, Math.max(...ys) - y) };
}

/**
 * The part of the stage a scenario GIF shows: the components, the wires between them, the frames around them and the
 * packet label drawn above the lit component of each hop, plus a small margin. Swimlanes, notes and the empty stage
 * around them are left out, so the animation is not mostly blank. Clamped to the stage.
 */
export function scenarioPictureBounds(
  doc: Pick<DiagramDocument, 'nodes' | 'frames' | 'stageWidth' | 'stageHeight'>,
  wires: readonly { pathD: string }[],
  steps: readonly { nodes: readonly string[]; label?: string }[],
  pad = SCENARIO_PICTURE_PAD,
): WorldRect | null {
  const rects: WorldRect[] = doc.nodes.map(nodeRect);
  for (const wire of wires) {
    const r = pathRect(wire.pathD);
    if (r) rects.push(r);
  }
  for (const f of doc.frames ?? []) rects.push({ x: f.x, y: f.y, width: f.width, height: f.height });
  for (const step of steps) {
    const anchor = doc.nodes.find((n) => n.id === step.nodes[0]);
    if (!anchor) continue;
    // The packet pill sits 62px above the component's middle (see paintScenario).
    const label = step.label || anchor.title || '';
    const w = Math.max(80, label.length * 7.5 + 44);
    const cx = anchor.x + anchor.width / 2;
    const cy = anchor.y + anchor.height / 2 - 62;
    rects.push({ x: cx - w / 2, y: cy - 16, width: w, height: 32 });
  }
  return padToStage(rects, doc, pad);
}

/** The union of `rects`, grown by `pad` and clamped to the stage. Null when there is nothing to frame. */
function padToStage(rects: WorldRect[], doc: Pick<DiagramDocument, 'stageWidth' | 'stageHeight'>, pad: number): WorldRect | null {
  const box = unionRects(rects);
  if (!box) return null;
  const x0 = Math.max(0, Math.floor(box.x - pad));
  const y0 = Math.max(0, Math.floor(box.y - pad));
  const x1 = Math.min(Math.max(1, doc.stageWidth), Math.ceil(box.x + box.width + pad));
  const y1 = Math.min(Math.max(1, doc.stageHeight), Math.ceil(box.y + box.height + pad));
  if (x1 <= x0 || y1 <= y0) return null;
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/** Height of a swimlane's title banner at the top of the stage. */
const ZONE_BANNER_HEIGHT = 48;

/**
 * The part of the stage a whole-diagram picture (PNG, GIF) shows: components, wires, frames, notes, text labels and
 * swimlanes (a lane from its banner down to its lowest component), with a small margin. The empty stage padding
 * around them is left out. Clamped to the stage.
 */
export function diagramPictureBounds(
  doc: Pick<DiagramDocument, 'nodes' | 'zones' | 'notesCards' | 'frames' | 'stageWidth' | 'stageHeight'>,
  wires: readonly { pathD: string }[],
  pad = SCENARIO_PICTURE_PAD,
): WorldRect | null {
  const rects: WorldRect[] = doc.nodes.map(nodeRect);
  for (const wire of wires) {
    const r = pathRect(wire.pathD);
    if (r) rects.push(r);
  }
  for (const f of doc.frames ?? []) rects.push({ x: f.x, y: f.y, width: f.width, height: f.height });
  for (const card of doc.notesCards) {
    rects.push(notesRect(card));
  }
  for (const zone of doc.zones) {
    const inside = doc.nodes.filter((n) => n.x < zone.x + zone.width && n.x + n.width > zone.x);
    const bottom = Math.max(ZONE_BANNER_HEIGHT, ...inside.map((n) => n.y + n.height));
    rects.push({ x: zone.x, y: 0, width: zone.width, height: zone.height ?? bottom });
  }
  return padToStage(rects, doc, pad);
}

/**
 * World bounds for the current selection.
 * An empty selection frames every node, zone, and notes card.
 */
export function selectionWorldBounds(doc: DiagramDocument, selection: SelectionTarget): WorldRect | null {
  if (selection.type === 'none') return contentWorldBounds(doc);
  if (selection.type === 'node') return unionRects(nodesByIds(doc, [selection.id]));
  if (selection.type === 'multi') {
    const rects = nodesByIds(doc, selection.ids);
    for (const id of selection.zoneIds ?? []) {
      const zone = doc.zones.find((candidate) => candidate.id === id);
      if (zone) rects.push(zoneWorldBounds(zone, doc.stageHeight, doc.nodes));
    }
    for (const id of selection.notesIds ?? []) {
      const card = doc.notesCards.find((candidate) => candidate.id === id);
      if (card) rects.push(notesRect(card));
    }
    for (const id of selection.frameIds ?? []) {
      const frame = doc.frames?.find((candidate) => candidate.id === id);
      if (frame) rects.push({ x: frame.x, y: frame.y, width: frame.width, height: frame.height });
    }
    for (const id of selection.edgeIds ?? []) {
      const edge = doc.edges.find((candidate) => candidate.id === id);
      if (edge) {
        rects.push(...nodesByIds(doc, [edge.from, edge.to]));
        if (edge.waypoint) {
          const [wx, wy] = edge.waypoint;
          rects.push({ x: wx - 8, y: wy - 8, width: 16, height: 16 });
        }
      }
    }
    return unionRects(rects);
  }
  if (selection.type === 'notes') {
    const card = doc.notesCards.find((candidate) => candidate.id === selection.id);
    return card ? notesRect(card) : null;
  }
  if (selection.type === 'zone') {
    const zone = doc.zones.find((candidate) => candidate.id === selection.id);
    return zone ? zoneWorldBounds(zone, doc.stageHeight, doc.nodes) : null;
  }
  if (selection.type === 'frame') {
    const frame = doc.frames?.find((candidate) => candidate.id === selection.id);
    return frame ? { x: frame.x, y: frame.y, width: frame.width, height: frame.height } : null;
  }
  if (selection.type === 'edge') {
    const edge = doc.edges.find((candidate) => candidate.id === selection.id);
    if (!edge) return null;
    const rects = nodesByIds(doc, [edge.from, edge.to]);
    if (edge.waypoint) {
      const [wx, wy] = edge.waypoint;
      rects.push({ x: wx - 8, y: wy - 8, width: 16, height: 16 });
    }
    return unionRects(rects);
  }
  return null;
}

export interface ViewportFrame {
  scale: number;
  panX: number;
  panY: number;
}

/** Center `bounds` in the viewport. Scale stays inside the studio zoom range. */
export function frameRectInViewport(
  viewportWidth: number,
  viewportHeight: number,
  bounds: WorldRect,
  minScale = FIT_SCALE_MIN,
  maxScale = FIT_SCALE_MAX,
): ViewportFrame | null {
  if (viewportWidth <= 0 || viewportHeight <= 0) return null;
  if (bounds.width <= 0 || bounds.height <= 0) return null;
  const availW = Math.max(32, viewportWidth - FIT_PAD_X);
  const availH = Math.max(32, viewportHeight - FIT_PAD_Y);
  const raw = Math.min(availW / bounds.width, availH / bounds.height);
  const scale = Math.min(maxScale, Math.max(minScale, raw));
  return {
    scale,
    panX: (viewportWidth - bounds.width * scale) / 2 - bounds.x * scale,
    panY: (viewportHeight - bounds.height * scale) / 2 - bounds.y * scale,
  };
}

/**
 * Frame the diagram document in the viewport.
 * When framing small diagrams (e.g. 1-2 nodes), does not shrink them into a tiny fraction
 * of the 1680x920 stage at default laptop Fit zoom; clamps to a readable minimum zoom (>= READABLE_FIT_SCALE_MIN).
 */
export function frameDocumentInViewport(
  viewportWidth: number,
  viewportHeight: number,
  doc: DiagramDocument,
  wires: readonly { pathD: string }[] = [],
): ViewportFrame | null {
  if (viewportWidth <= 0 || viewportHeight <= 0) return null;

  if (doc.nodes.length === 0 && doc.zones.length === 0 && doc.notesCards.length === 0) {
    return {
      scale: 1,
      panX: Math.round((viewportWidth - doc.stageWidth) / 2),
      panY: Math.max(0, Math.round((viewportHeight - doc.stageHeight) / 2)),
    };
  }

  // Frame the diagram itself (components, wires, frames, notes and swimlanes), not the padded stage around it, so it
  // fills the view and sits in the middle of it.
  // The same rectangle a PNG export shows, margin included, so Fit and the picture agree.
  const content = diagramPictureBounds(doc, wires) ?? contentWorldBounds(doc);
  if (!content) return null;
  // Small diagrams (1-4 nodes, no swimlanes) keep a readable minimum zoom.
  const small = doc.nodes.length <= 4 && doc.zones.length === 0;
  const padX = small ? 80 : 48;
  const padY = small ? 80 : 64;
  const availW = Math.max(32, viewportWidth - padX);
  const availH = Math.max(32, viewportHeight - padY);
  const raw = Math.min(availW / Math.max(1, content.width), availH / Math.max(1, content.height));
  const scale = small
    ? Math.min(1.0, Math.max(READABLE_FIT_SCALE_MIN, raw))
    : Math.max(FIT_SCALE_MIN, Math.min(1.12, raw));
  return {
    scale,
    panX: (viewportWidth - content.width * scale) / 2 - content.x * scale,
    panY: (viewportHeight - content.height * scale) / 2 - content.y * scale,
  };
}

export interface MinimapMap {
  scale: number;
  originX: number;
  originY: number;
}

export function minimapMap(
  stageWidth: number,
  stageHeight: number,
  canvasWidth: number,
  canvasHeight: number,
  pad = 6,
): MinimapMap {
  const innerW = Math.max(1, canvasWidth - pad * 2);
  const innerH = Math.max(1, canvasHeight - pad * 2);
  const scale = Math.min(innerW / Math.max(1, stageWidth), innerH / Math.max(1, stageHeight));
  return {
    scale,
    originX: (canvasWidth - stageWidth * scale) / 2,
    originY: (canvasHeight - stageHeight * scale) / 2,
  };
}

export function worldToMinimap(map: MinimapMap, x: number, y: number): [number, number] {
  return [map.originX + x * map.scale, map.originY + y * map.scale];
}

export function minimapToWorld(map: MinimapMap, px: number, py: number): [number, number] {
  return [(px - map.originX) / map.scale, (py - map.originY) / map.scale];
}

export function viewportWorldRect(
  viewportWidth: number,
  viewportHeight: number,
  panX: number,
  panY: number,
  scale: number,
): WorldRect {
  const safe = scale || 1;
  return {
    x: -panX / safe,
    y: -panY / safe,
    width: viewportWidth / safe,
    height: viewportHeight / safe,
  };
}

export function panToCenterWorld(
  worldX: number,
  worldY: number,
  viewportWidth: number,
  viewportHeight: number,
  scale: number,
): { panX: number; panY: number } {
  return {
    panX: viewportWidth / 2 - worldX * scale,
    panY: viewportHeight / 2 - worldY * scale,
  };
}
