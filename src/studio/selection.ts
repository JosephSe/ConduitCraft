import type { DiagramDocument, DiagramEdge, SelectionTarget } from '../types';
import { CALLOUT_DEFAULT_WIDTH, CALLOUT_EST_HEIGHT } from '../core/callouts';
import { notesCardHeight, notesCardWidth, textLabelRect } from '../core/notesSize';

export interface SelectionChange {
  previous: SelectionTarget;
  selection: SelectionTarget;
}

export function normalizeSelection(selection: SelectionTarget): SelectionTarget {
  if (selection.type === 'multi') {
    return {
      type: 'multi',
      ids: [...selection.ids],
      ...(selection.zoneIds?.length ? { zoneIds: [...selection.zoneIds] } : {}),
      ...(selection.notesIds?.length ? { notesIds: [...selection.notesIds] } : {}),
      ...(selection.frameIds?.length ? { frameIds: [...selection.frameIds] } : {}),
      ...(selection.edgeIds?.length ? { edgeIds: [...selection.edgeIds] } : {}),
      ...(selection.excludedEdgeIds?.length ? { excludedEdgeIds: [...selection.excludedEdgeIds] } : {}),
    };
  }
  if (selection.type === 'none') return { type: 'none' };
  return { type: selection.type, id: selection.id };
}

/** One selected object stays a single target. Several become a multi-select. */
export function selectionOfStage(parts: {
  nodes: readonly string[];
  zones: readonly string[];
  notes: readonly string[];
  frames?: readonly string[];
  edges?: readonly string[];
  excludedEdges?: readonly string[];
}): SelectionTarget {
  const nodes = [...parts.nodes];
  const zones = [...parts.zones];
  const notes = [...parts.notes];
  const frames = [...(parts.frames ?? [])];
  const edges = [...(parts.edges ?? [])];
  const excludedEdges = [...(parts.excludedEdges ?? [])];
  const count = nodes.length + zones.length + notes.length + frames.length + edges.length;
  if (count === 0 && excludedEdges.length === 0) return { type: 'none' };
  if (count === 1 && excludedEdges.length === 0) {
    if (nodes.length === 1) return { type: 'node', id: nodes[0] };
    if (zones.length === 1) return { type: 'zone', id: zones[0] };
    if (notes.length === 1) return { type: 'notes', id: notes[0] };
    if (frames.length === 1) return { type: 'frame', id: frames[0] };
    return { type: 'edge', id: edges[0] };
  }
  return {
    type: 'multi',
    ids: nodes,
    ...(zones.length > 0 ? { zoneIds: zones } : {}),
    ...(notes.length > 0 ? { notesIds: notes } : {}),
    ...(frames.length > 0 ? { frameIds: frames } : {}),
    ...(edges.length > 0 ? { edgeIds: edges } : {}),
    ...(excludedEdges.length > 0 ? { excludedEdgeIds: excludedEdges } : {}),
  };
}

/** Stable identity for a selection. Multi-select order is part of the key. */
export function selectionKey(selection: SelectionTarget): string {
  if (selection.type === 'none') return 'none';
  if (selection.type === 'multi') {
    const nodes = selection.ids.join('\u0000');
    const zones = selection.zoneIds?.join('\u0000') ?? '';
    const notes = selection.notesIds?.join('\u0000') ?? '';
    const frames = selection.frameIds?.join('\u0000') ?? '';
    const edges = selection.edgeIds?.join('\u0000') ?? '';
    const excluded = selection.excludedEdgeIds?.join('\u0000') ?? '';
    if (!zones && !notes && !frames && !edges && !excluded) return `multi:${nodes}`;
    if (!frames && !edges && !excluded) return `multi:${nodes}|${zones}|${notes}`;
    if (!frames) return `multi:${nodes}|${zones}|${notes}|${edges}|${excluded}`;
    return `multi:${nodes}|${zones}|${notes}|${frames}|${edges}|${excluded}`;
  }
  return `${selection.type}:${selection.id}`;
}

export function resolveSelectionUpdate(
  current: SelectionTarget,
  next: SelectionTarget,
): { changed: boolean; selection: SelectionTarget } {
  const selection = normalizeSelection(next);
  if (selectionKey(current) === selectionKey(selection)) {
    return { changed: false, selection: current };
  }
  return { changed: true, selection };
}

/** Check if an edge is currently highlighted or active within the given selection. */
export function isEdgeActiveInSelection(
  current: SelectionTarget,
  edgeId: string,
  docEdges: readonly DiagramEdge[],
): boolean {
  if (current.type === 'none') return false;
  if (current.type === 'edge') return current.id === edgeId;
  if (current.type === 'node') {
    const edge = docEdges.find((e) => e.id === edgeId);
    if (!edge) return false;
    return edge.from === current.id || edge.to === current.id;
  }
  if (current.type === 'multi') {
    if (current.excludedEdgeIds?.includes(edgeId)) return false;
    if (current.edgeIds?.includes(edgeId)) return true;
    const edge = docEdges.find((e) => e.id === edgeId);
    if (!edge) return false;
    return current.ids.includes(edge.from) || current.ids.includes(edge.to);
  }
  return false;
}

interface SelectionParts {
  nodes: string[];
  zones: string[];
  notes: string[];
  frames: string[];
  edges: string[];
  excludedEdges: string[];
}

function partsOf(sel: SelectionTarget): SelectionParts {
  return {
    nodes: sel.type === 'node' ? [sel.id] : sel.type === 'multi' ? [...sel.ids] : [],
    zones: sel.type === 'zone' ? [sel.id] : sel.type === 'multi' ? [...(sel.zoneIds ?? [])] : [],
    notes: sel.type === 'notes' ? [sel.id] : sel.type === 'multi' ? [...(sel.notesIds ?? [])] : [],
    frames: sel.type === 'frame' ? [sel.id] : sel.type === 'multi' ? [...(sel.frameIds ?? [])] : [],
    edges: sel.type === 'edge' ? [sel.id] : sel.type === 'multi' ? [...(sel.edgeIds ?? [])] : [],
    excludedEdges: sel.type === 'multi' ? [...(sel.excludedEdgeIds ?? [])] : [],
  };
}

function toggleId(list: readonly string[], id: string): string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

/** Toggle individual node selection (add if absent, unselect if present). */
export function toggleNodeInSelection(current: SelectionTarget, nodeId: string): SelectionTarget {
  const parts = partsOf(current);
  parts.nodes = toggleId(parts.nodes, nodeId);
  return selectionOfStage(parts);
}

/** Toggle individual edge/connector selection (unselect if highlighted/present, select if absent). */
export function toggleEdgeInSelection(
  current: SelectionTarget,
  edgeId: string,
  docEdges: readonly DiagramEdge[],
): SelectionTarget {
  const parts = partsOf(current);
  const edge = docEdges.find((e) => e.id === edgeId);
  const touchesSelectedNode = edge
    ? parts.nodes.includes(edge.from) || parts.nodes.includes(edge.to)
    : false;
  const inEdgeIds = parts.edges.includes(edgeId);
  const inExcluded = parts.excludedEdges.includes(edgeId);
  const isActive = (touchesSelectedNode || inEdgeIds) && !inExcluded;

  if (isActive) {
    if (inEdgeIds) parts.edges = parts.edges.filter((id) => id !== edgeId);
    if (touchesSelectedNode && !inExcluded) parts.excludedEdges.push(edgeId);
  } else {
    if (inExcluded) parts.excludedEdges = parts.excludedEdges.filter((id) => id !== edgeId);
    if (!touchesSelectedNode && !parts.edges.includes(edgeId)) parts.edges.push(edgeId);
  }
  return selectionOfStage(parts);
}

/** Exclude all connected edges in the current multi-selection. */
export function excludeAllEdgesInSelection(
  current: SelectionTarget,
  docEdges: readonly DiagramEdge[],
): SelectionTarget {
  if (current.type !== 'multi') return current;
  const touchingEdgeIds = docEdges
    .filter((e) => current.ids.includes(e.from) || current.ids.includes(e.to))
    .map((e) => e.id);
  const nextExcluded = Array.from(new Set([...(current.excludedEdgeIds ?? []), ...touchingEdgeIds]));
  return {
    type: 'multi',
    ids: [...current.ids],
    ...(current.zoneIds?.length ? { zoneIds: [...current.zoneIds] } : {}),
    ...(current.notesIds?.length ? { notesIds: [...current.notesIds] } : {}),
    ...(current.frameIds?.length ? { frameIds: [...current.frameIds] } : {}),
    ...(nextExcluded.length > 0 ? { excludedEdgeIds: nextExcluded } : {}),
  };
}

/** Toggle individual swimlane stage selection (add if absent, unselect if present). */
export function toggleZoneInSelection(current: SelectionTarget, zoneId: string): SelectionTarget {
  const parts = partsOf(current);
  parts.zones = toggleId(parts.zones, zoneId);
  return selectionOfStage(parts);
}

/** Toggle individual notes card selection (add if absent, unselect if present). */
export function toggleNotesInSelection(current: SelectionTarget, notesId: string): SelectionTarget {
  const parts = partsOf(current);
  parts.notes = toggleId(parts.notes, notesId);
  return selectionOfStage(parts);
}

/** Toggle individual frame selection (add if absent, unselect if present). */
export function toggleFrameInSelection(current: SelectionTarget, frameId: string): SelectionTarget {
  const parts = partsOf(current);
  parts.frames = toggleId(parts.frames, frameId);
  return selectionOfStage(parts);
}

/** Restore/re-include all excluded edges in the current multi-selection. */
export function includeAllEdgesInSelection(current: SelectionTarget): SelectionTarget {
  if (current.type !== 'multi') return current;
  return {
    type: 'multi',
    ids: [...current.ids],
    ...(current.zoneIds?.length ? { zoneIds: [...current.zoneIds] } : {}),
    ...(current.notesIds?.length ? { notesIds: [...current.notesIds] } : {}),
    ...(current.frameIds?.length ? { frameIds: [...current.frameIds] } : {}),
    ...(current.edgeIds?.length ? { edgeIds: [...current.edgeIds] } : {}),
  };
}

/** Get list of all currently active (highlighted/selected) edge IDs in the selection. */
export function getActiveEdgeIdsInSelection(
  current: SelectionTarget,
  docEdges: readonly DiagramEdge[],
): string[] {
  if (current.type === 'edge') return [current.id];
  if (current.type === 'node') {
    return docEdges
      .filter((e) => e.from === current.id || e.to === current.id)
      .map((e) => e.id);
  }
  if (current.type === 'multi') {
    const selectedNodes = new Set(current.ids);
    const explicitEdges = new Set(current.edgeIds ?? []);
    const excludedEdges = new Set(current.excludedEdgeIds ?? []);
    return docEdges
      .filter((e) => {
        const touches = selectedNodes.has(e.from) || selectedNodes.has(e.to);
        const explicit = explicitEdges.has(e.id);
        return (touches || explicit) && !excludedEdges.has(e.id);
      })
      .map((e) => e.id);
  }
  return [];
}

export interface MarqueeRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface MarqueeHits {
  nodes: string[];
  zones: string[];
  notes: string[];
  frames: string[];
}

export interface MarqueeMeasured {
  notesSize?: (id: string) => { width: number; height: number } | null;
  zoneBannerHeight?: (id: string) => number | null;
  frameTitleRect?: (id: string) => { x: number; y: number; width: number; height: number } | null;
}

function rectsIntersect(r: MarqueeRect, x: number, y: number, w: number, h: number): boolean {
  return x + w >= r.x1 && x <= r.x2 && y + h >= r.y1 && y <= r.y2;
}

/** Find diagram items intersecting the world-space marquee rectangle. */
export function marqueeHitsInDoc(
  doc: Pick<DiagramDocument, 'nodes' | 'zones' | 'notesCards' | 'frames'>,
  rawRect: MarqueeRect,
  measured?: MarqueeMeasured,
): MarqueeHits {
  const rect: MarqueeRect = {
    x1: Math.min(rawRect.x1, rawRect.x2),
    y1: Math.min(rawRect.y1, rawRect.y2),
    x2: Math.max(rawRect.x1, rawRect.x2),
    y2: Math.max(rawRect.y1, rawRect.y2),
  };

  const nodes = doc.nodes
    .filter((n) => rectsIntersect(rect, n.x, n.y, n.width, n.height))
    .map((n) => n.id);

  const notes = doc.notesCards
    .filter((card) => {
      const m = measured?.notesSize?.(card.id);
      if (m && m.width > 0 && m.height > 0) {
        return rectsIntersect(rect, card.x, card.y, m.width, m.height);
      }
      if (card.variant === 'text') {
        const tr = textLabelRect({ ...card, title: card.title ?? '' });
        return rectsIntersect(rect, tr.x, tr.y, tr.width, tr.height);
      }
      if (card.variant === 'callout') {
        return rectsIntersect(rect, card.x, card.y, card.width ?? CALLOUT_DEFAULT_WIDTH, CALLOUT_EST_HEIGHT);
      }
      return rectsIntersect(rect, card.x, card.y, notesCardWidth(card), notesCardHeight(card));
    })
    .map((card) => card.id);

  // Only match a swimlane's top banner header so dragging across nodes inside a swimlane doesn't select the lane.
  const zones = doc.zones
    .filter((z) => rectsIntersect(rect, z.x, 0, z.width, measured?.zoneBannerHeight?.(z.id) ?? 56))
    .map((z) => z.id);

  // Match a frame when the marquee encloses it or crosses its title bar, so dragging inside a frame selects only its contents.
  const frames = (doc.frames ?? [])
    .filter((f) => {
      const enclosed = f.x >= rect.x1 && f.x + f.width <= rect.x2 && f.y >= rect.y1 && f.y + f.height <= rect.y2;
      if (enclosed) return true;
      const title = measured?.frameTitleRect?.(f.id) ?? {
        x: f.x + 12,
        y: f.y - 12,
        width: Math.min(Math.max(f.width - 24, 24), Math.max(60, (f.title?.length ?? 5) * 7 + 20)),
        height: 24,
      };
      return rectsIntersect(rect, title.x, title.y, title.width, title.height);
    })
    .map((f) => f.id);

  return { nodes, zones, notes, frames };
}

function appendUnique(base: readonly string[], extra: readonly string[]): string[] {
  if (extra.length === 0) return [...base];
  const seen = new Set(base);
  const out = [...base];
  for (const id of extra) {
    if (!seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

/** Convert marquee hit results into a SelectionTarget, optionally merging into the current selection. */
export function selectionFromMarquee(
  hits: MarqueeHits,
  additive: boolean,
  current: SelectionTarget,
): SelectionTarget {
  if (!additive) {
    return selectionOfStage({ nodes: hits.nodes, zones: hits.zones, notes: hits.notes, frames: hits.frames });
  }
  const base = partsOf(current);
  return selectionOfStage({
    nodes: appendUnique(base.nodes, hits.nodes),
    zones: appendUnique(base.zones, hits.zones),
    notes: appendUnique(base.notes, hits.notes),
    frames: appendUnique(base.frames, hits.frames),
    edges: base.edges,
    excludedEdges: base.excludedEdges,
  });
}
