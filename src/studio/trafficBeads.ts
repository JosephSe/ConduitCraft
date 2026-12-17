import type { WireSync } from '../types';
import {
  type BeadPart,
  BEAD_SLOW_FACTOR,
  advanceBead,
  beadCount,
  beadParts,
  beadSpeed,
  beadStart,
  beadVisible,
  diamondPoints,
} from '../core/beads';

/**
 * Traffic beads (v4 concept): while the Traffic lens is on, each animated wire carries glowing beads that a
 * requestAnimationFrame loop moves along it. The loop starts every time the lens turns to Traffic and stops when it
 * leaves, so switching lenses never leaves the flow frozen. The CSS capsule on `.conduit-stream` stays as the fallback
 * (and is what pictures and GIF exports draw): a wire with beads carries `data-beads`, which hides it.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

interface Bead {
  pos: number;
  speed: number;
  reverse: boolean;
  g: SVGGElement;
  parts: SVGGeometryElement[];
}

interface WireBeads {
  d: string;
  transform: string;
  key: string;
  sync: WireSync;
  partsDef: readonly BeadPart[];
  group: SVGGElement;
  length: number;
  path: SVGPathElement;
  layer: SVGGElement;
  beads: Bead[];
}

const wires = new Map<SVGGElement, WireBeads>();
let frame = 0;
let last = 0;
let wireObserver: MutationObserver | null = null;
let dirty = true;

const reducedMotion = (): boolean => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

function eligible(g: SVGGElement): SVGPathElement | null {
  if (g.dataset.animated !== 'true' || g.classList.contains('is-chaos-cut')) return null;
  const path = g.querySelector<SVGPathElement>('.conduit-stream');
  if (!path?.getAttribute('d') || typeof path.getTotalLength !== 'function') return null;
  return path;
}

function drop(g: SVGGElement): void {
  wires.get(g)?.layer.remove();
  wires.delete(g);
  delete g.dataset.beads;
}

function build(g: SVGGElement, path: SVGPathElement): WireBeads | null {
  const length = path.getTotalLength();
  if (!(length > 1)) return null;
  const twoWay = g.dataset.flow === 'both';
  const rawSync = g.dataset.beadMode ?? g.dataset.sync;
  const syncMode: WireSync = rawSync === 'async' || rawSync === 'manual' ? rawSync : 'sync';
  const partsDef = beadParts(syncMode);
  const flowScale = Number.parseFloat(g.style.getPropertyValue('--flow-scale')) || 1;
  const speed = beadSpeed(syncMode, flowScale);
  const count = beadCount(length, twoWay, syncMode);
  const layer = document.createElementNS(SVG_NS, 'g');
  layer.setAttribute('class', 'cc-beads');
  layer.setAttribute('aria-hidden', 'true');
  const transform = path.getAttribute('transform') ?? '';
  if (transform) layer.setAttribute('transform', transform);
  const id = g.dataset.edgeId ?? '';
  const beads: Bead[] = [];
  for (let i = 0; i < count; i += 1) {
    const bead = document.createElementNS(SVG_NS, 'g');
    bead.setAttribute('class', 'cc-bead');
    const parts = partsDef.map((part) => {
      const el = document.createElementNS(SVG_NS, part.ring ? 'polygon' : 'circle');
      el.setAttribute(
        'class',
        part.ring
          ? 'cc-bead-ring'
          : part.halo
            ? 'cc-bead-halo'
            : part.core
              ? 'cc-bead-dot cc-bead-core'
              : 'cc-bead-dot',
      );
      if (!part.ring) el.setAttribute('r', String(part.r));
      if (part.opacity < 1) el.setAttribute('opacity', String(part.opacity));
      return el;
    });
    bead.append(...parts);
    layer.append(bead);
    beads.push({ pos: beadStart(i, count, length, id), speed, reverse: twoWay && i % 2 === 1, g: bead, parts });
  }
  // Above the rail and the (hidden) stream, below the port dot and the label badge.
  path.after(layer);
  g.dataset.beads = 'true';
  return { d: path.getAttribute('d') ?? '', transform, key: `${g.dataset.flow}|${g.dataset.beadMode ?? g.dataset.sync}|${flowScale}`, sync: syncMode, partsDef, group: g, length, path, layer, beads };
}

function place(wire: WireBeads, bead: Bead): void {
  const { length, path, partsDef } = wire;
  if (wire.sync !== 'async') {
    const visible = beadVisible(bead.pos, length);
    bead.g.style.opacity = visible ? '' : '0';
    if (!visible) return;
    partsDef.forEach((part, i) => {
      const along = Math.max(0, Math.min(length, bead.pos - part.back));
      const pt = path.getPointAtLength(bead.reverse ? length - along : along);
      bead.parts[i].setAttribute('cx', pt.x.toFixed(1));
      bead.parts[i].setAttribute('cy', pt.y.toFixed(1));
    });
    return;
  }

  let anyVisible = false;
  partsDef.forEach((part, i) => {
    const partPos = bead.pos - part.back;
    const el = bead.parts[i];
    if (partPos < 0 || partPos > length) {
      el.style.display = 'none';
      return;
    }
    anyVisible = true;
    el.style.display = '';
    const pt = path.getPointAtLength(bead.reverse ? length - partPos : partPos);
    if (part.ring) {
      el.setAttribute('points', diamondPoints(pt.x, pt.y, part.r));
    } else {
      el.setAttribute('cx', pt.x.toFixed(1));
      el.setAttribute('cy', pt.y.toFixed(1));
    }
  });
  bead.g.style.opacity = anyVisible ? '' : '0';
}

function sync(root: ParentNode): void {
  const seen = new Set<SVGGElement>();
  for (const g of root.querySelectorAll<SVGGElement>('.conduit-group')) {
    const path = eligible(g);
    if (!path) {
      if (wires.has(g)) drop(g);
      continue;
    }
    seen.add(g);
    const have = wires.get(g);
    const flowScale = Number.parseFloat(g.style.getPropertyValue('--flow-scale')) || 1;
    const key = `${g.dataset.flow}|${g.dataset.beadMode ?? g.dataset.sync}|${flowScale}`;
    if (
      have &&
      have.path === path &&
      have.layer.isConnected &&
      have.d === path.getAttribute('d') &&
      have.transform === (path.getAttribute('transform') ?? '') &&
      have.key === key
    ) {
      continue;
    }
    if (have) drop(g);
    const built = build(g, path);
    if (built) wires.set(g, built);
  }
  for (const g of [...wires.keys()]) if (!seen.has(g)) drop(g);
}

function isBeadMutation(m: MutationRecord): boolean {
  if (m.target instanceof Element && m.target.closest('.cc-beads')) return true;
  if (m.type === 'attributes' && m.attributeName === 'data-beads') return true;
  if (m.type === 'childList') {
    const ownLayerOnly = (nodes: NodeList) =>
      nodes.length > 0 && Array.from(nodes).every((n) => n instanceof Element && n.classList.contains('cc-beads'));
    if (ownLayerOnly(m.addedNodes) && m.removedNodes.length === 0) return true;
    if (ownLayerOnly(m.removedNodes) && m.addedNodes.length === 0) return true;
  }
  return false;
}

function stop(): void {
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
  wireObserver?.disconnect();
  wireObserver = null;
  for (const g of [...wires.keys()]) drop(g);
}

function start(workspace: HTMLElement): void {
  if (frame || reducedMotion()) return;
  dirty = true;
  const target = workspace.querySelector('#wires-group') ?? workspace;
  wireObserver?.disconnect();
  wireObserver = new MutationObserver((records) => {
    if (records.some((r) => !isBeadMutation(r))) dirty = true;
  });
  wireObserver.observe(target, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['d', 'transform', 'class', 'style', 'data-animated', 'data-flow', 'data-sync', 'data-bead-mode', 'data-traffic'],
  });
  last = performance.now();
  const tick = (now: number) => {
    const dt = Math.min(50, now - last);
    last = now;
    let didSync = false;
    if (dirty) {
      dirty = false;
      didSync = true;
      sync(workspace);
    }
    const paused = document.body.classList.contains('motion-paused');
    if (!paused || didSync) {
      for (const wire of wires.values()) {
        // A wire into or out of a degraded or slowed component runs slower (set by the wire painter under a failure).
        const factor = wire.group.dataset.traffic === 'slow' ? BEAD_SLOW_FACTOR : 1;
        for (const bead of wire.beads) {
          if (!paused) bead.pos = advanceBead(bead.pos, bead.speed * factor, dt, wire.length);
          place(wire, bead);
        }
      }
    }
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
}

/** Run the beads whenever the workspace is in the Traffic lens. Called by `bootTrafficBeads` on the first Traffic visit. */
export function initTrafficBeads(workspace: HTMLElement): void {
  const apply = () => (workspace.dataset.lens === 'traffic' && !reducedMotion() ? start(workspace) : stop());
  new MutationObserver(apply).observe(workspace, { attributes: true, attributeFilter: ['data-lens'] });
  window.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change', apply);
  apply();
}
