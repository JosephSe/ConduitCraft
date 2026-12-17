/**
 * Pure data model and helpers for the inline MAP KEY (DK4).
 * Lists custom-added text legends in layout order (left-to-right or top-down) and computes tone selection targets.
 */
import { MAX_LEGEND_LABEL, colourKey, effectiveTone, type ColourBy } from './meta';
import { TONE_META } from '../shared/tones';
import type { DiagramDocument, LegendEntry, StreamTone } from '../types';

export interface MapKeyRow {
  tone: StreamTone;
  label: string;
  description?: string;
  dashed: boolean;
  editable: boolean;
  filterable: boolean;
}

export interface ToneSelectionTargets {
  nodeIds: string[];
  edgeIds: string[];
  excludedEdgeIds: string[];
  notesIds: string[];
}

const TONE_ORDER = Object.keys(TONE_META) as StreamTone[];

/**
 * Collect the rows to show in the MAP KEY for `doc` under `colourBy`.
 * Under `'tone'`, returns only tones with custom-added text legends in `doc.legend`, ordered by first layout
 * appearance across nodes and wires (with unused custom entries appended in legend order).
 * Each row is dashed iff at least one wire of that tone exists and every wire of that tone is async.
 */
export function collectMapKeyRows(
  doc: Pick<DiagramDocument, 'nodes' | 'edges' | 'legend' | 'direction'>,
  colourBy: ColourBy,
): MapKeyRow[] {
  if (colourBy !== 'tone') {
    return colourKey(doc, colourBy).map((entry) => ({
      tone: entry.tone,
      label: entry.label,
      dashed: false,
      editable: false,
      filterable: false,
    }));
  }

  const customEntries: LegendEntry[] = [];
  const customByTone = new Map<StreamTone, LegendEntry>();
  for (const entry of doc.legend ?? []) {
    const label = entry.label.trim();
    if (!label || customByTone.has(entry.tone)) continue;
    const normalized: LegendEntry = {
      tone: entry.tone,
      label,
      ...(entry.description ? { description: entry.description } : {}),
    };
    customByTone.set(entry.tone, normalized);
    customEntries.push(normalized);
  }
  if (customEntries.length === 0) return [];

  const coords = new Map<string, { x: number; y: number }>();
  for (const node of doc.nodes) {
    coords.set(node.id, { x: node.x, y: node.y });
  }

  const topDown = doc.direction === 'TD';
  const items: Array<{ tone: StreamTone; primary: number; secondary: number; order: number }> = [];
  doc.nodes.forEach((node, index) => {
    items.push({
      tone: node.accent,
      primary: topDown ? node.y : node.x,
      secondary: topDown ? node.x : node.y,
      order: index,
    });
  });
  doc.edges.forEach((edge, index) => {
    const pos = coords.get(edge.from) ?? coords.get(edge.to);
    items.push({
      tone: edge.tone,
      primary: pos ? (topDown ? pos.y : pos.x) : Number.POSITIVE_INFINITY,
      secondary: pos ? (topDown ? pos.x : pos.y) : Number.POSITIVE_INFINITY,
      order: doc.nodes.length + index,
    });
  });
  items.sort((a, b) => a.primary - b.primary || a.secondary - b.secondary || a.order - b.order);

  const layoutRank = new Map<StreamTone, number>();
  for (const item of items) {
    if (!layoutRank.has(item.tone)) layoutRank.set(item.tone, layoutRank.size);
  }

  const allAsync = new Map<StreamTone, boolean>();
  for (const edge of doc.edges) {
    const prev = allAsync.get(edge.tone);
    if (prev === undefined) {
      allAsync.set(edge.tone, edge.sync === 'async');
    } else if (prev && edge.sync !== 'async') {
      allAsync.set(edge.tone, false);
    }
  }

  const ordered = customEntries
    .map((entry, idx) => ({
      entry,
      rank: layoutRank.get(entry.tone) ?? Number.POSITIVE_INFINITY,
      idx,
    }))
    .sort((a, b) => a.rank - b.rank || a.idx - b.idx);

  return ordered.map(({ entry }) => ({
    tone: entry.tone,
    label: entry.label,
    ...(entry.description ? { description: entry.description } : {}),
    dashed: allAsync.get(entry.tone) === true,
    editable: true,
    filterable: true,
  }));
}

/**
 * Collect all node IDs and edge IDs matching `tone`, plus non-matching touching edges to exclude from
 * multi-selection spotlight so only matching components and wires stay highlighted.
 */
export function selectToneTargets(
  doc: Pick<DiagramDocument, 'nodes' | 'edges'> & Partial<Pick<DiagramDocument, 'notesCards'>>,
  tone: StreamTone,
  colourBy: ColourBy = 'tone',
): ToneSelectionTargets {
  const nodeIds: string[] = [];
  const nodeIdSet = new Set<string>();
  for (const node of doc.nodes) {
    if (effectiveTone(doc, node, colourBy) === tone) {
      nodeIds.push(node.id);
      nodeIdSet.add(node.id);
    }
  }

  const edgeIds: string[] = [];
  const excludedEdgeIds: string[] = [];
  for (const edge of doc.edges) {
    if (edge.tone === tone) {
      edgeIds.push(edge.id);
    } else if (nodeIdSet.has(edge.from) || nodeIdSet.has(edge.to)) {
      excludedEdgeIds.push(edge.id);
    }
  }

  const notesIds: string[] = [];
  for (const card of doc.notesCards ?? []) {
    if (card.variant === 'callout' && card.anchorId && nodeIdSet.has(card.anchorId)) {
      notesIds.push(card.id);
    }
  }

  return { nodeIds, edgeIds, excludedEdgeIds, notesIds };
}

/**
 * Update or remove the custom legend label for `tone`, preserving any existing description
 * and sorting entries in canonical `TONE_META` order. Returns `undefined` when no custom labels remain.
 */
export function updateLegendLabel(
  legend: readonly LegendEntry[] | undefined,
  tone: StreamTone,
  rawLabel: string,
): LegendEntry[] | undefined {
  const label = rawLabel.trim().slice(0, MAX_LEGEND_LABEL);
  const existing = legend?.find((entry) => entry.tone === tone);
  const rest = (legend ?? []).filter((entry) => entry.tone !== tone);
  const next: LegendEntry[] = label
    ? [...rest, { tone, label, ...(existing?.description ? { description: existing.description } : {}) }]
    : rest;
  next.sort((a, b) => TONE_ORDER.indexOf(a.tone) - TONE_ORDER.indexOf(b.tone));
  return next.length ? next : undefined;
}
