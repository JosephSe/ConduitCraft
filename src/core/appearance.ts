/**
 * Colour, kind and shape changes for a set of components (C2). The contextual toolbar and the inspector both run
 * these, so a change means the same thing from either. Each returns whether anything changed, which is what
 * `mutateWithHistory` needs to decide whether to record an undo step.
 */
import type { ComponentStatus, DiagramEdge, DiagramKind, DiagramNode, NodeKind, NodeShape, QueueOrdering, StreamTone, WireSync } from '../types';
import { FLOWCHART_SHAPES, FLOWCHART_SHAPE_LABELS, flowchartNodeSize } from './diagramKind';
import { normalizeQueue } from './queues';
import { getNodeDimensions } from './layout';
import { NODE_SHAPES, NODE_SHAPE_LABELS, nodeShapeFrame } from './nodeStyle';

export function defaultShapeFor(diagramKind?: DiagramKind): NodeShape {
  return diagramKind === 'flowchart' ? 'rounded' : 'card';
}

export function shapeOptionsFor(diagramKind?: DiagramKind): ReadonlyArray<{ shape: NodeShape; label: string }> {
  return diagramKind === 'flowchart'
    ? FLOWCHART_SHAPES.map((shape) => ({ shape, label: FLOWCHART_SHAPE_LABELS[shape] }))
    : NODE_SHAPES.map((shape) => ({ shape, label: NODE_SHAPE_LABELS[shape] }));
}

export function setAccent(nodes: DiagramNode[], tone: StreamTone): boolean {
  let changed = false;
  for (const n of nodes) {
    if (n.accent === tone) continue;
    n.accent = tone;
    changed = true;
  }
  return changed;
}

/** Resize a flowchart node to fit its shape and title while keeping its centre. */
export function fitFlowchartNode(node: DiagramNode): boolean {
  const frame = flowchartNodeSize(node.shape, node.title);
  if (node.width === frame.width && node.height === frame.height) return false;
  node.x = Math.round(node.x + (node.width - frame.width) / 2);
  node.y = Math.round(node.y + (node.height - frame.height) / 2);
  node.width = frame.width;
  node.height = frame.height;
  return true;
}

/** The size a component has for its kind and shape; a component keeps its centre when it changes size. */
function resize(node: DiagramNode, diagramKind?: DiagramKind): void {
  if (diagramKind === 'flowchart') {
    fitFlowchartNode(node);
    return;
  }
  const frame = nodeShapeFrame(getNodeDimensions(node.kind), node.shape);
  node.x = Math.round(node.x + (node.width - frame.width) / 2);
  node.y = Math.round(node.y + (node.height - frame.height) / 2);
  node.width = frame.width;
  node.height = frame.height;
}

export function setKind(nodes: DiagramNode[], kind: NodeKind, diagramKind?: DiagramKind): boolean {
  let changed = false;
  for (const n of nodes) {
    if (n.kind === kind) continue;
    n.kind = kind;
    resize(n, diagramKind);
    changed = true;
  }
  return changed;
}

export function setShape(nodes: DiagramNode[], shape: NodeShape, diagramKind?: DiagramKind): boolean {
  const fallback = defaultShapeFor(diagramKind);
  let changed = false;
  for (const n of nodes) {
    if ((n.shape ?? fallback) === shape) continue;
    if (diagramKind === 'flowchart' || shape !== 'card') n.shape = shape;
    else delete n.shape;
    resize(n, diagramKind);
    changed = true;
  }
  return changed;
}

/** Set (or with `undefined`, clear) the status of every component. */
export function setStatus(nodes: DiagramNode[], status: ComponentStatus | undefined): boolean {
  let changed = false;
  for (const n of nodes) {
    if (n.status === status) continue;
    if (status === undefined) delete n.status;
    else n.status = status;
    changed = true;
  }
  return changed;
}

type Tagged = Pick<DiagramNode | DiagramEdge, 'tags'>;

/** Add a tag to every item that lacks it (compared ignoring case). */
export function addTag(items: Tagged[], tag: string): boolean {
  const clean = tag.trim();
  if (!clean) return false;
  let changed = false;
  for (const item of items) {
    const tags = item.tags ?? [];
    if (tags.some((t) => t.toLowerCase() === clean.toLowerCase())) continue;
    item.tags = [...tags, clean];
    changed = true;
  }
  return changed;
}

/** Remove a tag from every item that has it; an item left with no tags loses the field. */
export function removeTag(items: Tagged[], tag: string): boolean {
  const clean = tag.trim().toLowerCase();
  if (!clean) return false;
  let changed = false;
  for (const item of items) {
    const tags = item.tags ?? [];
    const kept = tags.filter((t) => t.toLowerCase() !== clean);
    if (kept.length === tags.length) continue;
    if (kept.length === 0) delete item.tags;
    else item.tags = kept;
    changed = true;
  }
  return changed;
}

/** Colour every wire. */
export function setWireTone(edges: DiagramEdge[], tone: StreamTone): boolean {
  let changed = false;
  for (const e of edges) {
    if (e.tone === tone) continue;
    e.tone = tone;
    changed = true;
  }
  return changed;
}

/** Make every wire sync or async (sync is the default, so it clears the field). */
export function setWireSync(edges: DiagramEdge[], sync: WireSync): boolean {
  let changed = false;
  for (const e of edges) {
    if ((e.sync ?? 'sync') === sync) continue;
    if (sync === 'sync') delete e.sync;
    else e.sync = sync;
    changed = true;
  }
  return changed;
}

/** Set the ordering of every queue (K1). Components that are not queues are left alone. */
export function setQueueOrdering(nodes: DiagramNode[], ordering: QueueOrdering): boolean {
  let changed = false;
  for (const n of nodes) {
    if (n.kind !== 'queue' || (n.queue?.ordering ?? 'standard') === ordering) continue;
    n.queue = normalizeQueue({ ...n.queue, ordering });
    if (!n.queue) delete n.queue;
    changed = true;
  }
  return changed;
}

/** Set (or with `undefined`, clear) the maximum depth of every queue (K1). */
export function setQueueMaxDepth(nodes: DiagramNode[], maxDepth: number | undefined): boolean {
  let changed = false;
  for (const n of nodes) {
    if (n.kind !== 'queue') continue;
    const next = normalizeQueue({ ...n.queue, maxDepth });
    if (n.queue?.maxDepth === next?.maxDepth) continue;
    if (next) n.queue = next;
    else delete n.queue;
    changed = true;
  }
  return changed;
}

/**
 * A wire made in the editor into or out of a queue is asynchronous and amber unless the person chose otherwise (K1).
 * Never applied on import or load.
 */
export function queueWireDefaults(
  nodes: ReadonlyArray<Pick<DiagramNode, 'id' | 'kind'>>,
  fromId: string,
  toId: string,
): Partial<Pick<DiagramEdge, 'sync' | 'tone'>> {
  const isQueue = (id: string) => nodes.find((n) => n.id === id)?.kind === 'queue';
  return isQueue(fromId) || isQueue(toId) ? { sync: 'async', tone: 'amber' } : {};
}
