/**
 * Flowchart branch rules shared by the chain grammar, the properties chips, and keyboard building.
 * Pure and DOM-free. Terminals tint from the title; Yes/No wires pick a tone and a port.
 */
import type { PortSide, StreamTone } from '../types';

const ROSE = /\b(error|fail|failed|abort|cancel|reject|rejected)\b/i;
const EMERALD = /\b(start|begin|done|success|confirmed|complete|completed)\b/i;

const YES = new Set(['yes', 'true', 'ok', 'valid', 'approved', 'pass']);
const NO = new Set(['no', 'false', 'invalid', 'error', 'fail', 'timeout']);

export type BranchRole = 'yes' | 'no';
export type FlowDir = 'left' | 'right' | 'up' | 'down';

/** Pill colour for a Start/End title. Anything else stays blue. */
export function flowchartTerminalTone(title: string): StreamTone {
  if (ROSE.test(title)) return 'rose';
  if (EMERALD.test(title)) return 'emerald';
  return 'blue';
}

/** Affirmative and negative branch labels. Anything else is an ordinary label. */
export function branchRole(label: string): BranchRole | null {
  const key = label.trim().toLowerCase();
  if (YES.has(key)) return 'yes';
  if (NO.has(key)) return 'no';
  return null;
}

/**
 * Where a Yes or No wire prefers to leave and arrive.
 * Yes takes the forward side (bottom when the page flows down, right when it flows across).
 * No takes the perpendicular side.
 */
export function branchPorts(
  role: BranchRole,
  direction: 'LR' | 'TD',
): { sourcePort: Exclude<PortSide, 'auto'>; targetPort: Exclude<PortSide, 'auto'> } {
  if (role === 'yes') {
    return direction === 'TD'
      ? { sourcePort: 'bottom', targetPort: 'top' }
      : { sourcePort: 'right', targetPort: 'left' };
  }
  return direction === 'TD'
    ? { sourcePort: 'right', targetPort: 'left' }
    : { sourcePort: 'bottom', targetPort: 'top' };
}

export interface FlowOp {
  sync: 'sync' | 'async';
  /** Set for `-Label->` and `~Label~>`. Absent for `>` and `~>`. */
  label?: string;
}

export interface FlowPiece {
  text: string;
  /** `(Text)` rather than a bare name. */
  terminal: boolean;
  /** The operator that follows this name, when another name comes after it. */
  op?: FlowOp;
}

/** True when the text contains a wire operator (`>`, `~>`, `-Label->`, `~Label~>`). */
export function looksLikeChain(input: string): boolean {
  return splitChains(input).some((chain) => findOp(chain, 0) !== null);
}

/** Comma-separated flowchart chains. A comma inside `(Text)` does not split. */
export function flowchartChains(input: string): FlowPiece[][] {
  return splitChains(input)
    .map((chain) => parseFlowchartChain(chain))
    .filter((pieces) => pieces.length > 0);
}

/** One flowchart chain, split on `>` / `~>` / `-Label->` / `~Label~>` outside of `(terminals)`. */
export function parseFlowchartChain(chain: string): FlowPiece[] {
  const pieces: FlowPiece[] = [];
  let rest = chain.trim();
  while (rest) {
    let text = '';
    let terminal = false;
    if (rest.startsWith('(')) {
      const close = rest.indexOf(')');
      if (close > 0) {
        text = rest.slice(1, close).trim();
        terminal = true;
        rest = rest.slice(close + 1).trimStart();
      }
    }
    if (!terminal) {
      const ahead = findOp(rest, 0);
      if (!ahead) {
        text = rest.trim();
        rest = '';
      } else {
        text = rest.slice(0, ahead.index).trim();
        rest = rest.slice(ahead.index).trimStart();
      }
    }
    if (!text) {
      const skipped = findOp(rest, 0);
      if (!skipped || skipped.index !== 0) break;
      rest = rest.slice(skipped.length).trimStart();
      continue;
    }
    const op = findOp(rest, 0);
    if (op && op.index === 0) {
      pieces.push({ text, terminal, op: { sync: op.sync, ...(op.label ? { label: op.label } : {}) } });
      rest = rest.slice(op.length).trimStart();
      continue;
    }
    pieces.push({ text, terminal });
    break;
  }
  return pieces;
}

/**
 * The label a Decision grows on Alt+Arrow.
 * The first branch is Yes. A perpendicular arrow, once Yes exists, is No.
 */
export function decisionBranch(
  outgoing: ReadonlyArray<{ label: string; sourcePort: PortSide }>,
  dir: FlowDir,
): { label: 'Yes' | 'No'; tone: 'emerald' | 'rose' } | null {
  const yes = outgoing.find((edge) => branchRole(edge.label) === 'yes');
  if (!yes) return { label: 'Yes', tone: 'emerald' };
  if (outgoing.some((edge) => branchRole(edge.label) === 'no')) return null;
  const yesAxis = portAxis(yes.sourcePort);
  if (!yesAxis || yesAxis === dirAxis(dir)) return null;
  return { label: 'No', tone: 'rose' };
}

function dirAxis(dir: FlowDir): 'h' | 'v' {
  return dir === 'left' || dir === 'right' ? 'h' : 'v';
}

function portAxis(port: PortSide): 'h' | 'v' | null {
  if (port === 'left' || port === 'right') return 'h';
  if (port === 'top' || port === 'bottom') return 'v';
  return null;
}

function splitChains(input: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '(') depth++;
    else if (ch === ')' && depth > 0) depth--;
    else if (ch === ',' && depth === 0) {
      parts.push(input.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(input.slice(start));
  return parts;
}

interface FoundOp {
  index: number;
  length: number;
  sync: 'sync' | 'async';
  label?: string;
}

function findOp(s: string, from: number): FoundOp | null {
  for (let i = from; i < s.length; i++) {
    const labeled = readLabeled(s, i);
    if (labeled) return labeled;
    if (s.startsWith('~>', i)) return { index: i, length: 2, sync: 'async' };
    if (s[i] === '>') return { index: i, length: 1, sync: 'sync' };
  }
  return null;
}

function readLabeled(s: string, i: number): FoundOp | null {
  const opener = s[i];
  if (opener !== '-' && opener !== '~') return null;
  // A hyphen inside a name (Pre-check, Two-factor) is not a wire. The opener follows a space.
  if (i > 0 && !/\s/.test(s[i - 1] ?? '')) return null;
  const closer = opener === '-' ? '->' : '~>';
  const end = s.indexOf(closer, i + 1);
  if (end < 0) return null;
  if (opener === '-' && s.slice(i + 1, end).includes('>')) return null;
  const label = s.slice(i + 1, end).trim();
  if (!label) return null;
  return {
    index: i,
    length: end + closer.length - i,
    sync: opener === '-' ? 'sync' : 'async',
    label,
  };
}
