import type { WireSync } from '../types';

/**
 * Traffic beads (v4 concept): idle traffic is drawn as small glowing beads that run along each live wire from its
 * source to its target. A wire carries about one bead per 300 px, spread evenly, and each bead runs at a steady speed
 * (150 px a second for a sync call, 105 for an async one, 52 for a human/manual handoff, slowed or sped up by latency).
 */

/** Pixels of wire per bead. */
export const BEAD_SPACING = 300;
export const BEAD_SPACING_MANUAL = 520;
/** A bead runs this far past the end of the wire (hidden) before it starts again, so beads do not pile up at the target. */
export const BEAD_RUN_OUT = 40;
/** Speed in px per second. */
export const BEAD_SPEED_SYNC = 150;
export const BEAD_SPEED_ASYNC = 105;
export const BEAD_SPEED_MANUAL = 52;
export interface BeadPart {
  readonly back: number;
  readonly r: number;
  readonly opacity: number;
  readonly core: boolean;
  readonly ring?: boolean;
  readonly halo?: boolean;
}

/** Each sync bead is a head, a core, and two fading tail dots behind it (offsets in px back along the wire). */
export const BEAD_PARTS: readonly BeadPart[] = [
  { back: 22, r: 2.2, opacity: 0.3, core: false },
  { back: 12, r: 3.2, opacity: 0.55, core: false },
  { back: 0, r: 4.4, opacity: 1, core: false },
  { back: 0, r: 1.7, opacity: 1, core: true },
];

/** Async wires carry discrete separated hollow diamonds (lead + trailing diamond) rather than a blurred comet. */
export const ASYNC_BEAD_PARTS: readonly BeadPart[] = [
  { back: 17, r: 3.8, opacity: 0.85, core: false, ring: true },
  { back: 0, r: 5.4, opacity: 1, core: false, ring: true },
];

/** Human/manual wires carry a single slow soft-halo dot with no comet tail. */
export const MANUAL_BEAD_PARTS: readonly BeadPart[] = [
  { back: 0, r: 7.2, opacity: 0.75, core: false, halo: true },
  { back: 0, r: 3.4, opacity: 1, core: false },
];

/** Packet geometry for a wire's flow mode: solid comet (sync), hollow diamonds (async), or slow halo dot (manual). */
export function beadParts(mode: boolean | WireSync): readonly BeadPart[] {
  if (mode === 'manual') return MANUAL_BEAD_PARTS;
  return mode === true || mode === 'async' ? ASYNC_BEAD_PARTS : BEAD_PARTS;
}

/** Polygon points string for a hollow diamond centered at (x, y) with half-width/height r. */
export function diamondPoints(x: number, y: number, r: number): string {
  const xf = x.toFixed(1);
  const yf = y.toFixed(1);
  return `${xf},${(y - r).toFixed(1)} ${(x + r).toFixed(1)},${yf} ${xf},${(y + r).toFixed(1)} ${(x - r).toFixed(1)},${yf}`;
}

/** How many beads a wire of this length carries. A two-way wire carries at least one each way. */
export function beadCount(length: number, twoWay = false, mode?: WireSync): number {
  const spacing = mode === 'manual' ? BEAD_SPACING_MANUAL : BEAD_SPACING;
  const count = Math.max(1, Math.round(Math.max(0, length) / spacing));
  return twoWay ? Math.max(2, count) : count;
}

/** Speed in px per second. `flowScale` is the wire's latency scale (1 is normal, larger is slower; see `latencyScale`). */
export function beadSpeed(mode: boolean | WireSync, flowScale = 1): number {
  const base =
    mode === 'manual'
      ? BEAD_SPEED_MANUAL
      : mode === true || mode === 'async'
        ? BEAD_SPEED_ASYNC
        : BEAD_SPEED_SYNC;
  return base / (flowScale > 0 && Number.isFinite(flowScale) ? flowScale : 1);
}

/** A small stable phase from the wire id, so neighbouring wires do not pulse in step. */
function idPhase(id: string): number {
  return (id.length * 37) % 60;
}

/** Where bead `index` of `count` starts on a wire of `length` px. */
export function beadStart(index: number, count: number, length: number, id: string): number {
  return ((index / Math.max(1, count)) * length + idPhase(id)) % (length + BEAD_RUN_OUT);
}

/** The next position after `dtMs`, wrapping at the end of the run-out. */
export function advanceBead(pos: number, speed: number, dtMs: number, length: number): number {
  const loop = length + BEAD_RUN_OUT;
  if (loop <= 0) return 0;
  const next = (pos + (speed * dtMs) / 1000) % loop;
  return next < 0 ? next + loop : next;
}

/** A bead past the end of the wire is hidden until it wraps. */
export function beadVisible(pos: number, length: number): boolean {
  return pos <= length;
}


import { BEAD_SLOW_FACTOR, wireTraffic } from './wireTraffic';

/** A bead position along a wire for a given phase in a seamless loop. */
export interface LoopBeadPosition {
  pos: number;
  reverse: boolean;
  visible: boolean;
  opacity?: number;
}

export interface LoopBeadOptions {
  twoWay?: boolean;
  async?: boolean;
  sync?: WireSync;
  flowScale?: number;
  slow?: boolean;
  id?: string;
  phase: number;
  loopDurationMs: number;
}

/**
 * Deterministic bead positions for a normalized loop phase in [0, 1).
 * Fast/normal wires use a continuous periodic train whose spacing divides one loop's travel;
 * slow and human/manual wires keep their live sparse bead count with a shifted-phase cross-fade
 * so packets never crowd together while still moving at exact px/s speed and looping seamlessly.
 */
export function beadPositionsForPhase(length: number, options: LoopBeadOptions): LoopBeadPosition[] {
  if (!(length > 1)) return [];
  const mode: WireSync = options.sync ?? (options.async ? 'async' : 'sync');
  const rawSpeed = beadSpeed(mode, options.flowScale) * (options.slow ? BEAD_SLOW_FACTOR : 1);
  const durationSec = Math.max(0.1, options.loopDurationMs / 1000);
  const travel = rawSpeed * durationSec;
  const loop = length + BEAD_RUN_OUT;
  const baseSpacing = mode === 'manual' ? BEAD_SPACING_MANUAL : BEAD_SPACING;
  const phase = ((options.phase % 1) + 1) % 1;
  const seed = idPhase(options.id ?? '');
  const maxTail = mode === 'async' ? ASYNC_BEAD_PARTS[0].back : 0;
  const minContinuousSpacing = mode === 'manual' ? Math.min(BEAD_SPACING_MANUAL, loop) : Math.min(180, loop);

  if (travel < minContinuousSpacing) {
    const count = beadCount(length, Boolean(options.twoWay), mode);
    const u = (phase + 0.5) % 1;
    const FADE_EDGE = 0.14;
    const fade = u < FADE_EDGE ? u / FADE_EDGE : u > 1 - FADE_EDGE ? (1 - u) / FADE_EDGE : 1;
    const jitter = (seed / 60 - 0.5) * Math.min(60, length * 0.3);
    const out: LoopBeadPosition[] = [];
    for (let i = 0; i < count; i += 1) {
      const center = ((i + 0.5) / count) * length + jitter;
      const start = (((center - 0.5 * travel) % loop) + loop) % loop;
      const pos = (start + u * travel) % loop;
      const visible = pos <= length + maxTail && fade > 0.01;
      out.push({ pos, reverse: Boolean(options.twoWay) && i % 2 === 1, visible, opacity: fade });
    }
    return out;
  }

  const targetSpacing = Math.min(baseSpacing, loop);
  const cycles = Math.max(1, Math.round(travel / targetSpacing));
  const spacing = travel / cycles;
  const out: LoopBeadPosition[] = [];

  const addGroup = (reverse: boolean) => {
    const offset = (((cycles * phase) % 1) + 1) % 1;
    const base = (seed + (reverse ? spacing / 2 : 0)) % spacing;
    const first = (base + offset * spacing) % spacing;
    for (let pos = first; pos <= length + maxTail; pos += spacing) {
      out.push({ pos, reverse, visible: true, opacity: 1 });
    }
  };

  addGroup(false);
  if (options.twoWay) addGroup(true);
  return out;
}

export { BEAD_SLOW_FACTOR, wireTraffic };
