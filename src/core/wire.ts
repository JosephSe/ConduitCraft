/** Wire protocol, sync mode and latency (F-17): what they mean on the canvas and how they are read from a file. */
import type { DiagramEdge, DiagramKind, DiagramNode, WireProtocol, WireSync } from '../types';

export const WIRE_PROTOCOLS: readonly WireProtocol[] = ['http', 'grpc', 'graphql', 'kafka', 'amqp', 'sql', 'custom'];

export const WIRE_PROTOCOL_NAMES: Record<WireProtocol, string> = {
  http: 'HTTP',
  grpc: 'gRPC',
  graphql: 'GraphQL',
  kafka: 'Kafka',
  amqp: 'AMQP',
  sql: 'SQL',
  custom: 'Custom',
};

export const WIRE_BADGE_PAD_X = 7;
export const WIRE_BADGE_PAD_Y = 5;
export const WIRE_BADGE_LINE_HEIGHT = 14;
export const WIRE_BADGE_SINGLE_HEIGHT = 22;
export const WIRE_BADGE_MIN_WIDTH = 28;
export const WIRE_BADGE_MIN_WRAP_WIDTH = 72;

/** Proportional advance-width estimate (px) for 11px weight-500 condensed Instrument Sans wire pills. */
export function estimateWireLabelWidth(text: string): number {
  let width = 0;
  for (const ch of text) {
    if (ch === ' ') width += 2.7;
    else if ("iltfrjI1.,:;!'|-·".includes(ch)) width += 3.2;
    else if ('mwMW@%'.includes(ch)) width += 7.8;
    else if (ch >= 'A' && ch <= 'Z') width += 6.3;
    else width += 5.3;
  }
  return width * 1.04;
}

/** Word-wrap a wire label to `maxTextWidth`, preserving deliberate newline breaks without truncating. */
export function wrapWireLabel(text: string, maxTextWidth: number): string[] {
  const limit = Math.max(36, maxTextWidth);
  const paragraphs = text.split(/\r?\n/);
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      if (paragraphs.length > 1) lines.push('');
      continue;
    }
    let current = '';
    for (const word of words) {
      if (!current) {
        if (estimateWireLabelWidth(word) <= limit) {
          current = word;
          continue;
        }
        let chunk = '';
        for (const ch of word) {
          if (chunk && estimateWireLabelWidth(chunk + ch) > limit) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        current = chunk;
        continue;
      }
      const candidate = `${current} ${word}`;
      if (estimateWireLabelWidth(candidate) <= limit) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines.length > 0 ? lines : [''];
}

/** Width of the capsule around a measured or estimated line of wire text. */
export function wireBadgeWidth(textWidth: number): number {
  return Math.max(WIRE_BADGE_MIN_WIDTH, Math.ceil(textWidth) + WIRE_BADGE_PAD_X * 2);
}

/** Measure and wrap a wire badge so its capsule hugs the text tightly with no excess side space. */
export function layoutWireBadge(
  label: string,
  maxCapsuleWidth?: number,
): { lines: string[]; width: number; height: number } {
  const singleW = wireBadgeWidth(estimateWireLabelWidth(label));
  const hasNewline = /[\r\n]/.test(label);
  if (!hasNewline && (maxCapsuleWidth === undefined || maxCapsuleWidth <= 0 || singleW <= maxCapsuleWidth)) {
    return { lines: [label], width: singleW, height: WIRE_BADGE_SINGLE_HEIGHT };
  }
  const targetCapsuleW = Math.max(WIRE_BADGE_MIN_WRAP_WIDTH, maxCapsuleWidth ?? singleW);
  const maxTextW = Math.max(40, targetCapsuleW - WIRE_BADGE_PAD_X * 2);
  const lines = wrapWireLabel(label, maxTextW);
  if (lines.length <= 1 && !hasNewline) {
    return { lines: [label], width: singleW, height: WIRE_BADGE_SINGLE_HEIGHT };
  }
  const maxLineW = Math.max(...lines.map((line) => estimateWireLabelWidth(line)), 0);
  const width = wireBadgeWidth(maxLineW);
  const height = lines.length <= 1 ? WIRE_BADGE_SINGLE_HEIGHT : lines.length * WIRE_BADGE_LINE_HEIGHT + WIRE_BADGE_PAD_Y * 2;
  return { lines, width, height };
}

/** The text on a wire's chip: the protocol as a prefix, then the label ("gRPC · charge card"). */
export function wireLabelText(edge: Pick<DiagramEdge, 'label' | 'protocol'>): string {
  const label = edge.label ?? '';
  if (!edge.protocol) return label;
  const name = WIRE_PROTOCOL_NAMES[edge.protocol];
  return label ? `${name} · ${label}` : name;
}

export function isAsyncWire(edge: Pick<DiagramEdge, 'sync'>): boolean {
  return edge.sync === 'async';
}

export function isHumanNode(
  node: Pick<DiagramNode, 'kind' | 'shape' | 'markers'> | undefined,
  diagramKind?: DiagramKind,
): boolean {
  return Boolean(
    node &&
      ((diagramKind !== 'flowchart' && node.kind === 'actor') ||
        node.shape === 'manual-input' ||
        (diagramKind === 'flowchart' && node.shape === 'trapezoid') ||
        node.markers?.includes('human')),
  );
}

export function effectiveWireSync(
  edge: Pick<DiagramEdge, 'sync'>,
  fromNode?: Pick<DiagramNode, 'kind' | 'shape' | 'markers'>,
  toNode?: Pick<DiagramNode, 'kind' | 'shape' | 'markers'>,
  diagramKind?: DiagramKind,
): WireSync {
  if (edge.sync === 'async' || edge.sync === 'manual') return edge.sync;
  return isHumanNode(fromNode, diagramKind) || isHumanNode(toNode, diagramKind) ? 'manual' : 'sync';
}

/**
 * Reads the F-17 fields from untrusted input. Unknown protocols and bad numbers are dropped, and defaults
 * (synchronous, no latency) are left absent so a plain wire stays plain in the saved file.
 */
export function normalizeWireFields(raw: Record<string, unknown>): Partial<Pick<DiagramEdge, 'protocol' | 'sync' | 'latencyMs'>> {
  const out: Partial<Pick<DiagramEdge, 'protocol' | 'sync' | 'latencyMs'>> = {};
  if (typeof raw.protocol === 'string' && (WIRE_PROTOCOLS as readonly string[]).includes(raw.protocol)) {
    out.protocol = raw.protocol as WireProtocol;
  }
  if (raw.sync === 'async' || raw.sync === 'manual') out.sync = raw.sync;
  if (typeof raw.latencyMs === 'number' && Number.isFinite(raw.latencyMs) && raw.latencyMs >= 0) {
    out.latencyMs = Math.round(raw.latencyMs);
  }
  return out;
}

/** Latency a wire is assumed to have when none is set; the step delay is unchanged at this value. */
export const REFERENCE_LATENCY_MS = 50;

/**
 * How long a packet takes to cross from one step to the next, given the typical latency of the wires it crosses.
 * The slowest wire sets the pace. A wire at the reference latency keeps the base delay, slower wires stretch it and
 * faster ones shorten it. The curve is the square root of the ratio to the reference, so every tenfold step in latency
 * reads as a clear change: 5 ms runs about three times as fast as 50 ms, 500 ms about three times as slow. It is held
 * between a quarter and four times the base, so a 5 s call cannot stall playback.
 */
export const LATENCY_SCALE_MIN = 0.25;
export const LATENCY_SCALE_MAX = 4;

export function latencyScale(latenciesMs: readonly number[]): number {
  const slowest = Math.max(...latenciesMs.filter((ms) => Number.isFinite(ms) && ms >= 0), -1);
  if (slowest < 0) return 1;
  const scale = Math.sqrt(slowest / REFERENCE_LATENCY_MS);
  return Math.round(Math.min(LATENCY_SCALE_MAX, Math.max(LATENCY_SCALE_MIN, scale)) * 100) / 100;
}

export function hopDelayMs(baseMs: number, latenciesMs: readonly number[]): number {
  return Math.round(baseMs * latencyScale(latenciesMs));
}

/**
 * How much slower (above 1) or faster (below 1) a wire's flowing dashes move than the standard pace, from its
 * latency. Unset latency is 1. Uses the same curve as `hopDelayMs`, so the dashes and the playback agree.
 */
export function flowScale(latencyMs: number | undefined): number {
  return latencyMs === undefined ? 1 : latencyScale([latencyMs]);
}

/** Latencies of the wires that run from any component in one step to any in the next. */
export function latenciesBetween(
  edges: readonly Pick<DiagramEdge, 'from' | 'to' | 'latencyMs'>[],
  fromNodes: readonly string[],
  toNodes: readonly string[],
): number[] {
  const out: number[] = [];
  for (const e of edges) {
    if (typeof e.latencyMs === 'number' && fromNodes.includes(e.from) && toNodes.includes(e.to)) out.push(e.latencyMs);
  }
  return out;
}
