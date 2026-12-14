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
import { FRAME_HEADER_HEIGHT, FRAME_MIN_HEIGHT, FRAME_MIN_WIDTH, FRAME_PADDING } from './frames';
import { frameAndDescendantIds, frameAround, frameAtCentre, type FrameRect } from './frameOps';
import type { DiagramDocument, DiagramFrame, PortSide } from '../types';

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
  /** Refitted unlocked frames around their arranged members. */
  frames?: Map<string, FrameRect>;
}

/** What `applyElkPlan` changed. */
export interface ElkApplied {
  /** Components that ended up somewhere else. */
  components: number;
  /** Frames that moved or resized around their arranged members. */
  frames: number;
  /** Zones that were moved or widened to hold their components. */
  zones: number;
}

const GAPS: Record<LayoutDirection, Record<LayoutSpacing, { layer: number; node: number }>> = {
  LR: { compact: { layer: 64, node: 32 }, comfortable: { layer: 104, node: 56 }, spacious: { layer: 160, node: 88 } },
  TD: { compact: { layer: 64, node: 32 }, comfortable: { layer: 96, node: 56 }, spacious: { layer: 152, node: 88 } },
};
const SIDE: Record<Exclude<PortSide, 'auto'>, string> = { top: 'NORTH', right: 'EAST', bottom: 'SOUTH', left: 'WEST' };
const START_TITLE_RE = /^(start|begin|entry|intake|application\b)|\b(start|begin|received|submitted|initiated|triggered)\b/i;

function nodeEntryTier(node: DiagramDocument['nodes'][number], inDeg: number, outDeg: number): number {
  if (inDeg > 0 || outDeg === 0) return 2;
  if (node.kind === 'store' || node.shape === 'bucket') return 3;
  if (node.shape === 'pill' || node.shape === 'circle' || node.kind === 'actor' || node.kind === 'client' || node.kind === 'scheduler') return 0;
  return START_TITLE_RE.test(node.title.replace(/<[^>]+>/g, ' ').trim()) ? 1 : 2;
}

const snap = (n: number): number => Math.round(n / 16) * 16;
/** The room left between a zone's edge and the components laid out inside it. */
const ZONE_PAD = 24;

let elk: InstanceType<typeof ELK> | null = null;

function resolveEffectiveFrameMaps(doc: DiagramDocument): {
  frames: DiagramFrame[];
  nodeFrame: Map<string, string>;
  frameParent: Map<string, string>;
} {
  const frames = doc.frames ?? [];
  const frameIds = new Set(frames.map((f) => f.id));
  const nodeFrame = new Map<string, string>();
  const frameParent = new Map<string, string>();
  if (!frames.length) return { frames, nodeFrame, frameParent };
  for (const n of doc.nodes) {
    const fid = n.frameId && frameIds.has(n.frameId) ? n.frameId : frameAtCentre(frames, n)?.id;
    if (fid) nodeFrame.set(n.id, fid);
  }
  for (const f of frames) {
    if (f.parentId && frameIds.has(f.parentId)) {
      frameParent.set(f.id, f.parentId);
      continue;
    }
    const inside = frameAndDescendantIds(frames, f.id);
    const area = f.width * f.height;
    let best: DiagramFrame | undefined;
    for (const o of frames) {
      const oArea = o.width * o.height;
      if (inside.has(o.id) || oArea <= area) continue;
      if (f.x >= o.x && f.y >= o.y && f.x + f.width <= o.x + o.width && f.y + f.height <= o.y + o.height) {
        if (!best || oArea < best.width * best.height) best = o;
      }
    }
    if (best) frameParent.set(f.id, best.id);
  }
  return { frames, nodeFrame, frameParent };
}

function computeFramePlan(
  doc: DiagramDocument,
  frames: DiagramFrame[],
  anchoredFrames: Set<string>,
  nodeFrame: Map<string, string>,
  frameParent: Map<string, string>,
  positions: ElkPlan['positions'],
): Map<string, FrameRect> | undefined {
  if (!frames.length) return undefined;
  const childrenOf = new Map<string | undefined, DiagramFrame[]>();
  for (const f of frames) {
    const pid = frameParent.get(f.id);
    const list = childrenOf.get(pid) ?? [];
    list.push(f);
    childrenOf.set(pid, list);
  }
  const out = new Map<string, FrameRect>();
  const visit = (f: DiagramFrame): FrameRect | null => {
    const kidRects = (childrenOf.get(f.id) ?? []).map(visit).filter((r): r is FrameRect => Boolean(r));
    const direct = doc.nodes
      .filter((n) => nodeFrame.get(n.id) === f.id)
      .map((n) => positions.get(n.id) ?? n);
    if (!direct.length && !kidRects.length) return null;
    if (anchoredFrames.has(f.id)) return { x: f.x, y: f.y, width: f.width, height: f.height };
    const r = frameAround([...direct, ...kidRects]);
    const rect: FrameRect = {
      x: Math.round(r.x),
      y: Math.round(r.y),
      width: Math.max(FRAME_MIN_WIDTH, Math.round(r.width)),
      height: Math.max(FRAME_MIN_HEIGHT, Math.round(r.height)),
    };
    out.set(f.id, rect);
    return rect;
  };
  for (const top of childrenOf.get(undefined) ?? []) visit(top);
  return out.size ? out : undefined;
}

/** Work out the layered layout without touching the document. Resolves to null when there is nothing to arrange. */
export async function planElkLayout(doc: DiagramDocument, options: ElkLayoutOptions = {}): Promise<ElkPlan | null> {
  const direction: LayoutDirection = options.direction ?? doc.direction ?? 'LR';
  const gaps = GAPS[direction][options.spacing ?? 'comfortable'];
  const { frames, nodeFrame, frameParent } = resolveEffectiveFrameMaps(doc);
  const lockedFrames = new Set(frames.filter((f) => f.locked).map((f) => f.id));
  for (let grew = true; grew; ) {
    grew = false;
    for (const f of frames) {
      const pid = frameParent.get(f.id);
      if (pid && lockedFrames.has(pid) && !lockedFrames.has(f.id)) {
        lockedFrames.add(f.id);
        grew = true;
      }
    }
  }
  const anchoredFrames = new Set(lockedFrames);
  for (const n of doc.nodes) {
    if (!n.locked) continue;
    for (let fid = nodeFrame.get(n.id); fid && !anchoredFrames.has(fid); fid = frameParent.get(fid)) {
      anchoredFrames.add(fid);
    }
  }
  const movable = doc.nodes.filter((n) => !n.locked && !(nodeFrame.has(n.id) && anchoredFrames.has(nodeFrame.get(n.id)!)));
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

  const unlockedFrames = frames.filter((f) => !anchoredFrames.has(f.id));
  const unlockedFrameSet = new Set(unlockedFrames.map((f) => f.id));
  const useFrames = !useZones && unlockedFrames.length > 0 && movable.some((n) => {
    const fid = nodeFrame.get(n.id);
    return Boolean(fid && unlockedFrameSet.has(fid));
  });

  const fullIn = new Map<string, number>();
  const fullOut = new Map<string, number>();
  for (const e of doc.edges) {
    if (e.from === e.to || e.route === 'under') continue;
    fullOut.set(e.from, (fullOut.get(e.from) ?? 0) + 1);
    fullIn.set(e.to, (fullIn.get(e.to) ?? 0) + 1);
  }
  const nodeEntries = new Map(movable.map((n) => [n.id, nodeEntryTier(n, fullIn.get(n.id) ?? 0, fullOut.get(n.id) ?? 0)]));
  const minEntry = movable.length ? Math.min(...movable.map((n) => nodeEntries.get(n.id)!)) : 2;
  const primaryStartIds = new Set(
    minEntry <= 1
      ? movable.filter((n) => nodeEntries.get(n.id) === minEntry && (fullIn.get(n.id) ?? 0) === 0).map((n) => n.id)
      : [],
  );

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

  const leafNode = (n: DiagramDocument['nodes'][number]): ElkNode => {
    const own = ports.get(n.id);
    const isStart = !useZones && primaryStartIds.has(n.id);
    const opts: Record<string, string> = {};
    if (own) opts['elk.portConstraints'] = 'FIXED_SIDE';
    if (partition) opts['elk.partitioning.partition'] = String(zoneOf.get(n.id));
    if (isStart) opts['elk.layered.layering.layerConstraint'] = 'FIRST_SEPARATE';
    return {
      id: n.id,
      ...sizes.get(n.id)!,
      ...(own ? { ports: own } : {}),
      ...(Object.keys(opts).length ? { layoutOptions: opts } : {}),
    };
  };

  let children: ElkNode[];
  if (useFrames) {
    const padTop = FRAME_HEADER_HEIGHT + FRAME_PADDING;
    const framePad = `[top=${padTop},left=${FRAME_PADDING},bottom=${FRAME_PADDING},right=${FRAME_PADDING}]`;
    const childFramesOf = new Map<string | undefined, DiagramFrame[]>();
    for (const f of unlockedFrames) {
      const pid = frameParent.get(f.id);
      const key = pid && unlockedFrameSet.has(pid) ? pid : undefined;
      const list = childFramesOf.get(key) ?? [];
      list.push(f);
      childFramesOf.set(key, list);
    }
    const startFrameIds = new Set<string>();
    for (const sid of primaryStartIds) {
      for (let fid = nodeFrame.get(sid); fid && unlockedFrameSet.has(fid); fid = frameParent.get(fid)) {
        startFrameIds.add(fid);
      }
    }
    const buildCompound = (f: DiagramFrame): ElkNode | null => {
      const direct = movable.filter((n) => nodeFrame.get(n.id) === f.id).map(leafNode);
      const nested = (childFramesOf.get(f.id) ?? []).map(buildCompound).filter((c): c is ElkNode => Boolean(c));
      if (!direct.length && !nested.length) return null;
      return {
        id: `__frame_${f.id}`,
        layoutOptions: {
          'elk.algorithm': 'layered',
          'elk.direction': direction === 'LR' ? 'RIGHT' : 'DOWN',
          'elk.padding': framePad,
          'elk.spacing.nodeNode': String(gaps.node),
          'elk.layered.spacing.nodeNodeBetweenLayers': String(gaps.layer),
          ...(startFrameIds.has(f.id) ? { 'elk.layered.layering.layerConstraint': 'FIRST_SEPARATE' } : {}),
        },
        children: [...nested, ...direct],
      };
    };
    const topCompounds = (childFramesOf.get(undefined) ?? []).map(buildCompound).filter((c): c is ElkNode => Boolean(c));
    const freeNodes = movable
      .filter((n) => {
        const fid = nodeFrame.get(n.id);
        return !fid || !unlockedFrameSet.has(fid);
      })
      .map(leafNode);
    children = [...topCompounds, ...freeNodes];
  } else {
    children = movable.map(leafNode);
  }

  const root: ElkNode = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': direction === 'LR' ? 'RIGHT' : 'DOWN',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.spacing.nodeNode': String(gaps.node),
      'elk.layered.spacing.nodeNodeBetweenLayers': String(gaps.layer),
      ...(useFrames ? { 'elk.hierarchyHandling': 'INCLUDE_CHILDREN' } : { 'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES' }),
      ...(partition ? { 'elk.partitioning.activate': 'true' } : {}),
    },
    children,
    edges,
  };

  elk ??= new ELK();
  const laid = await elk.layout(root);
  const placed: Array<{ id: string; x: number; y: number }> = [];
  const collectPlaced = (node: ElkNode, ox: number, oy: number): void => {
    const nx = ox + (node.x ?? 0);
    const ny = oy + (node.y ?? 0);
    if (!node.id.startsWith('__frame_') && sizes.has(node.id)) {
      placed.push({ id: node.id, x: nx, y: ny });
    }
    for (const ch of node.children ?? []) collectPlaced(ch, nx, ny);
  };
  for (const ch of laid.children ?? []) collectPlaced(ch, 0, 0);
  if (placed.length === 0) return null;

  // Keep the arranged block where the movable components were, so locked ones around them keep their neighbours.
  const hasLocked = movable.length < doc.nodes.length;
  const anchorX = hasLocked ? Math.max(useFrames ? 40 : 0, Math.min(...movable.map((n) => n.x))) : 72;
  const anchorY = hasLocked ? Math.max(useFrames ? 76 : 0, Math.min(...movable.map((n) => n.y))) : direction === 'LR' ? 196 : 96;
  const minX = Math.min(...placed.map((c) => c.x));
  const minY = Math.min(...placed.map((c) => c.y));

  const positions: ElkPlan['positions'] = new Map();
  for (const c of placed) {
    const size = sizes.get(c.id)!;
    positions.set(c.id, { x: snap(anchorX + c.x - minX), y: snap(anchorY + c.y - minY), ...size });
  }
  if (!useZones) {
    const framePlan = useFrames ? computeFramePlan(doc, frames, anchoredFrames, nodeFrame, frameParent, positions) : undefined;
    return { direction, positions, ...(framePlan ? { frames: framePlan } : {}) };
  }
  if (direction === 'TD') {
    const zonedCols = packColumnsDown(placed, positions, zones, zoneOf, sizes, gaps.node);
    const framePlan = unlockedFrames.length ? computeFramePlan(doc, frames, anchoredFrames, nodeFrame, frameParent, positions) : undefined;
    return { direction, positions, zones: zonedCols, ...(framePlan ? { frames: framePlan } : {}) };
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
    at.x = snap(c.x + shift.get(zoneOf.get(c.id)!)!);
  }
  const framePlan = unlockedFrames.length ? computeFramePlan(doc, frames, anchoredFrames, nodeFrame, frameParent, positions) : undefined;
  return { direction, positions, zones: zonePlan, ...(framePlan ? { frames: framePlan } : {}) };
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

/** Move the components (and the zones/frames, when the plan places them) to where the plan says. */
export function applyElkPlan(doc: DiagramDocument, plan: ElkPlan): ElkApplied {
  let moved = 0;
  let framesMoved = 0;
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
  for (const f of doc.frames ?? []) {
    const to = plan.frames?.get(f.id);
    if (!to || f.locked) continue;
    if (f.x !== to.x || f.y !== to.y || f.width !== to.width || f.height !== to.height) framesMoved++;
    f.x = to.x;
    f.y = to.y;
    f.width = to.width;
    f.height = to.height;
  }
  expandStageToFit(doc);
  return { components: moved, frames: framesMoved, zones: zonesMoved };
}
