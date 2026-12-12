/**
 * The layered (ELK) auto-layout (D3 / F-11). A second arranger beside `autoLayoutDocument`, which stays the default.
 * ELK is a big library, so this module is only ever loaded on demand (`import('../core/elkLayout')`), and it has no
 * DOM in it: `planElkLayout` works out where everything goes and `applyElkPlan` moves it, so the studio can do the
 * second step inside one undo step.
 *
 * What it honours:
 *  - fixed wire ends (a wire whose source or target side is not "auto") stay on that side of the component;
 *  - zones stay vertical columns. Left-to-right flow partitions across them. Top-to-bottom flow stacks each
 *    column downward. A column too narrow for its components is widened, and the columns after it move right
 *    to keep their gaps, so arranging again finds every component in the same column and changes nothing;
 *  - locked components stay exactly where they are, and are left out of the arranging.
 */
import ELK from 'elkjs/lib/elk.bundled.js';
import type { ElkNode, ElkExtendedEdge, ElkPort } from 'elkjs/lib/elk-api';
import { expandStageToFit, placedNodeSize, type LayoutDirection, type LayoutSpacing } from './layout';
import type { DiagramDocument, PortSide } from '../types';

export interface ElkLayoutOptions {
  direction?: LayoutDirection;
  spacing?: LayoutSpacing;
}

/** Where each moved component goes, plus the direction the diagram now flows. */
export interface ElkPlan {
  direction: LayoutDirection;
  positions: Map<string, { x: number; y: number; width: number; height: number }>;
  /** Where each zone goes when the components were laid out zone by zone. Absent when zones played no part. */
  zones?: Map<string, { x: number; width: number }>;
}

/** What `applyElkPlan` changed. */
export interface ElkApplied {
  /** Components that ended up somewhere else. */
  components: number;
  /** Zones that were moved or widened to hold their components. */
  zones: number;
}

const GAPS: Record<LayoutDirection, Record<LayoutSpacing, { layer: number; node: number }>> = {
  LR: { compact: { layer: 64, node: 32 }, comfortable: { layer: 104, node: 56 }, spacious: { layer: 160, node: 88 } },
  TD: { compact: { layer: 64, node: 32 }, comfortable: { layer: 96, node: 56 }, spacious: { layer: 152, node: 88 } },
};
const SIDE: Record<Exclude<PortSide, 'auto'>, string> = { top: 'NORTH', right: 'EAST', bottom: 'SOUTH', left: 'WEST' };
const snap = (n: number): number => Math.round(n / 16) * 16;
/** The room left between a zone's edge and the components laid out inside it. */
const ZONE_PAD = 24;

let elk: InstanceType<typeof ELK> | null = null;

/** Work out the layered layout without touching the document. Resolves to null when there is nothing to arrange. */
export async function planElkLayout(doc: DiagramDocument, options: ElkLayoutOptions = {}): Promise<ElkPlan | null> {
  const direction: LayoutDirection = options.direction ?? doc.direction ?? 'LR';
  const gaps = GAPS[direction][options.spacing ?? 'comfortable'];
  const movable = doc.nodes.filter((n) => !n.locked);
  if (movable.length === 0) return null;
  const ids = new Set(movable.map((n) => n.id));

  // The size each component will have once arranged, the same as the built-in layout uses.
  const sizes = new Map(
    movable.map((n) => {
      const frame = placedNodeSize(n, doc.diagramKind);
      return [n.id, { width: frame.width, height: frame.height }] as const;
    }),
  );

  // Zones are vertical columns. Left-to-right flow partitions along them. Top-to-bottom flow keeps the columns
  // and stacks each one downward. Either way, every movable component has to sit in a column first.
  const zoneOf = new Map<string, number>();
  const zones = [...doc.zones].sort((a, b) => a.x - b.x);
  if (zones.length > 0) {
    for (const n of movable) {
      const cx = n.x + n.width / 2;
      const index = zones.findIndex((z) => cx >= z.x && cx < z.x + z.width);
      if (index >= 0) zoneOf.set(n.id, index);
    }
  }
  const useZones = zoneOf.size === movable.length && new Set(zoneOf.values()).size > 1;
  const partition = useZones && direction === 'LR';

  const wires = doc.edges.filter((e) => e.from !== e.to && e.route !== 'under' && ids.has(e.from) && ids.has(e.to));
  const ports = new Map<string, ElkPort[]>();
  const portFor = (nodeId: string, wireId: string, end: 's' | 't', side: PortSide): string | undefined => {
    if (side === 'auto') return undefined;
    const id = `${wireId}:${end}`;
    const list = ports.get(nodeId) ?? [];
    list.push({ id, width: 0, height: 0, layoutOptions: { 'elk.port.side': SIDE[side] } });
    ports.set(nodeId, list);
    return id;
  };
  const edges: ElkExtendedEdge[] = wires.map((e) => ({
    id: e.id,
    sources: [portFor(e.from, e.id, 's', e.sourcePort) ?? e.from],
    targets: [portFor(e.to, e.id, 't', e.targetPort) ?? e.to],
  }));

  const root: ElkNode = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': direction === 'LR' ? 'RIGHT' : 'DOWN',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.spacing.nodeNode': String(gaps.node),
      'elk.layered.spacing.nodeNodeBetweenLayers': String(gaps.layer),
      'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
      ...(partition ? { 'elk.partitioning.activate': 'true' } : {}),
    },
    children: movable.map((n) => {
      const own = ports.get(n.id);
      return {
        id: n.id,
        ...sizes.get(n.id)!,
        ...(own ? { ports: own, layoutOptions: { 'elk.portConstraints': 'FIXED_SIDE' } } : {}),
        ...(partition ? { layoutOptions: { ...(own ? { 'elk.portConstraints': 'FIXED_SIDE' } : {}), 'elk.partitioning.partition': String(zoneOf.get(n.id)) } } : {}),
      };
    }),
    edges,
  };

  elk ??= new ELK();
  const laid = await elk.layout(root);
  const placed = (laid.children ?? []).filter((c) => c.x !== undefined && c.y !== undefined);
  if (placed.length === 0) return null;

  // Keep the arranged block where the movable components were, so locked ones around them keep their neighbours.
  const hasLocked = movable.length < doc.nodes.length;
  const anchorX = hasLocked ? Math.min(...movable.map((n) => n.x)) : 72;
  const anchorY = hasLocked ? Math.min(...movable.map((n) => n.y)) : direction === 'LR' ? 196 : 96;
  const minX = Math.min(...placed.map((c) => c.x!));
  const minY = Math.min(...placed.map((c) => c.y!));

  const positions: ElkPlan['positions'] = new Map();
  for (const c of placed) {
    const size = sizes.get(c.id)!;
    positions.set(c.id, { x: snap(anchorX + c.x! - minX), y: snap(anchorY + c.y! - minY), ...size });
  }
  if (!useZones) return { direction, positions };
  if (direction === 'TD') {
    return { direction, positions, zones: packColumnsDown(placed, positions, zones, zoneOf, sizes, gaps.node) };
  }

  // ELK keeps the partitions apart but knows nothing of where the zones are, so each partition is moved into its
  // own zone: centred in it, with the zone widened when the partition does not fit.
  const blocks = new Map<number, { left: number; right: number }>();
  for (const c of placed) {
    const index = zoneOf.get(c.id)!;
    const right = c.x! + sizes.get(c.id)!.width;
    const block = blocks.get(index);
    blocks.set(index, block ? { left: Math.min(block.left, c.x!), right: Math.max(block.right, right) } : { left: c.x!, right });
  }
  const zonePlan: NonNullable<ElkPlan['zones']> = new Map();
  const shift = new Map<number, number>();
  let previousRight = 0;
  zones.forEach((z, i) => {
    const block = blocks.get(i);
    const span = block ? block.right - block.left : 0;
    const needed = Math.ceil((span + ZONE_PAD * 2) / 16) * 16;
    // A zone keeps its gap to the one before it; a locked zone stays exactly where it is, at its own width.
    const gap = i === 0 ? 0 : z.x - (zones[i - 1].x + zones[i - 1].width);
    const x = z.locked || i === 0 ? z.x : previousRight + gap;
    const width = z.locked ? z.width : Math.max(z.width, needed);
    zonePlan.set(z.id, { x, width });
    if (block) shift.set(i, x + (width - span) / 2 - block.left);
    previousRight = x + width;
  });
  for (const c of placed) {
    const at = positions.get(c.id)!;
    at.x = snap(c.x! + shift.get(zoneOf.get(c.id)!)!);
  }
  return { direction, positions, zones: zonePlan };
}

/**
 * Top-to-bottom flow keeps each swimlane as a vertical column. ELK has already stacked the components downward;
 * this only slides each row sideways so it sits inside its column, widening a column that is too narrow.
 */
function packColumnsDown(
  placed: ReadonlyArray<{ id: string; x?: number }>,
  positions: ElkPlan['positions'],
  zones: DiagramDocument['zones'],
  zoneOf: Map<string, number>,
  sizes: Map<string, { width: number; height: number }>,
  nodeGap: number,
): NonNullable<ElkPlan['zones']> {
  const byZone = new Map<number, Array<{ id: string; elkX: number; y: number; height: number }>>();
  for (const node of placed) {
    const at = positions.get(node.id);
    const index = zoneOf.get(node.id);
    if (!at || index === undefined) continue;
    const column = byZone.get(index) ?? [];
    column.push({ id: node.id, elkX: node.x ?? 0, y: at.y, height: at.height });
    byZone.set(index, column);
  }

  // A decision and a step in one layer do not share a y: ELK centres the shorter one. They still
  // overlap vertically, so they belong in one row instead of both being centred on the same x.
  const rows: Array<{ index: number; items: Array<{ id: string; elkX: number }> }> = [];
  const widthOf = new Map<number, number>();
  for (const [index, column] of byZone) {
    column.sort((a, b) => a.y - b.y || a.elkX - b.elkX || a.id.localeCompare(b.id));
    let group: typeof column = [];
    let bottom = 0;
    const close = () => {
      if (group.length === 0) return;
      group.sort((a, b) => a.elkX - b.elkX || a.id.localeCompare(b.id));
      const span = group.reduce((sum, item) => sum + (sizes.get(item.id)?.width ?? 0), 0) + Math.max(0, group.length - 1) * nodeGap;
      widthOf.set(index, Math.max(widthOf.get(index) ?? 0, span));
      rows.push({ index, items: group });
      group = [];
    };
    for (const node of column) {
      if (group.length > 0 && node.y < bottom) {
        group.push(node);
        bottom = Math.max(bottom, node.y + node.height);
      } else {
        close();
        group = [node];
        bottom = node.y + node.height;
      }
    }
    close();
  }

  const zonePlan: NonNullable<ElkPlan['zones']> = new Map();
  let previousRight = 0;
  zones.forEach((zone, index) => {
    const span = widthOf.get(index) ?? 0;
    const needed = Math.ceil((span + ZONE_PAD * 2) / 16) * 16;
    const gap = index === 0 ? 0 : zone.x - (zones[index - 1].x + zones[index - 1].width);
    const x = zone.locked || index === 0 ? zone.x : previousRight + gap;
    const width = zone.locked ? zone.width : Math.max(zone.width, needed);
    zonePlan.set(zone.id, { x, width });
    previousRight = x + width;
  });

  for (const row of rows) {
    const zone = zonePlan.get(zones[row.index]?.id ?? '');
    if (!zone) continue;
    const span =
      row.items.reduce((sum, item) => sum + (sizes.get(item.id)?.width ?? 0), 0) + Math.max(0, row.items.length - 1) * nodeGap;
    let cursor = zone.x + (zone.width - span) / 2;
    for (const item of row.items) {
      const at = positions.get(item.id);
      if (!at) continue;
      at.x = snap(cursor);
      cursor += (sizes.get(item.id)?.width ?? 0) + nodeGap;
    }
  }
  return zonePlan;
}

/** Move the components (and the zones, when the plan places them) to where the plan says. */
export function applyElkPlan(doc: DiagramDocument, plan: ElkPlan): ElkApplied {
  let moved = 0;
  let zonesMoved = 0;
  doc.direction = plan.direction;
  for (const z of doc.zones) {
    const to = plan.zones?.get(z.id);
    if (!to || (z.x === to.x && z.width === to.width)) continue;
    zonesMoved++;
    z.x = to.x;
    z.width = to.width;
  }
  for (const n of doc.nodes) {
    const to = plan.positions.get(n.id);
    if (!to || n.locked) continue;
    if (n.x !== to.x || n.y !== to.y) moved++;
    n.x = to.x;
    n.y = to.y;
    n.width = to.width;
    n.height = to.height;
  }
  expandStageToFit(doc);
  return { components: moved, zones: zonesMoved };
}
