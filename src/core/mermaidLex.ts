import type { EdgeFlowMode, EdgeRouteMode, NodeKind, NodeShape, StreamTone } from '../types';

const UNSUPPORTED_DIAGRAM_RE =
  /^(sequenceDiagram|classDiagram(?:-v2)?|stateDiagram(?:-v2)?|erDiagram|gantt|pie|gitGraph|journey|mindmap|timeline|quadrantChart|requirementDiagram|C4Context|C4Container|C4Component|C4Dynamic|C4Deployment|sankey-beta|xychart-beta|block-beta|architecture-beta|packet-beta|kanban|radar-beta|zenuml)\b/i;

/** Strip leading %%{init:...}%% directives, %% comments, and blank lines to see if the Mermaid block is a non-flowchart diagram. */
export function detectUnsupportedMermaidDiagram(source: string): string | null {
  let i = 0;
  const len = source.length;
  while (i < len) {
    while (i < len && /\s/.test(source[i])) i++;
    if (i >= len) return null;
    if (source.startsWith('%%{', i)) {
      const close = source.indexOf('}%%', i + 3);
      i = close === -1 ? len : close + 3;
      continue;
    }
    if (source.startsWith('%%', i)) {
      const nl = source.indexOf('\n', i);
      i = nl === -1 ? len : nl + 1;
      continue;
    }
    break;
  }
  const rest = source.slice(i);
  const firstLine = rest.split('\n', 1)[0].trim();
  const match = UNSUPPORTED_DIAGRAM_RE.exec(firstLine);
  return match ? match[1] : null;
}

/** Decode common HTML entities and unwrap Mermaid markdown strings ("`...`") in node/edge labels. */
export function cleanMermaidLabel(raw: string): string {
  let s = raw.trim();
  if ((s.startsWith('"') && s.endsWith('"') && s.length >= 2) || (s.startsWith("'") && s.endsWith("'") && s.length >= 2)) {
    s = s.slice(1, -1);
  }
  s = s.replace(/\\"/g, '"');
  // Mermaid markdown string: `**Bold** text`
  if (s.startsWith('`') && s.endsWith('`') && s.length >= 2) {
    s = s.slice(1, -1).replace(/\*\*([^*]+)\*\*/g, '$1').replace(/__([^_]+)__/g, '$1');
  }
  return s
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;|#quot;/gi, '"')
    .replace(/&#39;|&apos;|#39;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .trim();
}

export interface MermaidStatement {
  text: string;
  line: number;
}

/**
 * Preprocess raw Mermaid source into logical statements while keeping original 1-based line numbers.
 * - Strips %%{...}%% directives (including multi-line) and trailing %% comments outside quotes.
 * - Preserves newlines inside unclosed double-quoted labels.
 * - Splits on `;` only outside quotes and outside bracket/paren/brace nesting.
 */
export function preprocessMermaidStatements(source: string, lineBase = 1): MermaidStatement[] {
  const out: MermaidStatement[] = [];
  let buf = '';
  let stmtLine = lineBase;
  let line = lineBase;
  let inQuote = false;
  let depth = 0;
  let skippingAccDescr = false;
  let accBraceDepth = 0;

  const flush = () => {
    const trimmed = buf.trim();
    if (trimmed) out.push({ text: trimmed, line: stmtLine });
    buf = '';
  };

  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    const next = source[i + 1];

    if (skippingAccDescr) {
      if (ch === '\n') line++;
      else if (ch === '{') accBraceDepth++;
      else if (ch === '}') {
        accBraceDepth--;
        if (accBraceDepth <= 0) skippingAccDescr = false;
      }
      continue;
    }

    // Directives and comments outside quotes
    if (!inQuote && ch === '%' && next === '%') {
      if (source[i + 2] === '{') {
        const close = source.indexOf('}%%', i + 3);
        const end = close === -1 ? source.length : close + 3;
        for (let k = i; k < end; k++) if (source[k] === '\n') line++;
        i = end - 1;
        continue;
      }
      // Line comment: skip until newline (do not consume the newline itself)
      const nl = source.indexOf('\n', i + 2);
      i = nl === -1 ? source.length - 1 : nl - 1;
      continue;
    }

    if (ch === '"' && source[i - 1] !== '\\') {
      if (!buf.trim()) stmtLine = line;
      inQuote = !inQuote;
      buf += ch;
      continue;
    }

    if (ch === '\n') {
      if (inQuote) {
        buf += '\n';
        line++;
        continue;
      }
      flush();
      line++;
      stmtLine = line;
      continue;
    }

    if (!inQuote) {
      if (ch === '[' || ch === '(' || ch === '{') {
        if (!buf.trim()) stmtLine = line;
        // Detect multi-line `accDescr { ... }`
        if (ch === '{' && /^\s*accDescr\s*$/i.test(buf)) {
          buf = '';
          skippingAccDescr = true;
          accBraceDepth = 1;
          continue;
        }
        depth++;
        buf += ch;
        continue;
      }
      if (ch === ']' || ch === ')' || ch === '}') {
        if (depth > 0) depth--;
        buf += ch;
        continue;
      }
      if (ch === ';' && depth === 0) {
        // Do not split on HTML entities like &amp;
        if (!/&[A-Za-z0-9#]+$/.test(buf)) {
          flush();
          stmtLine = line;
          continue;
        }
      }
    }

    if (!buf.trim() && !/\s/.test(ch)) stmtLine = line;
    buf += ch;
  }

  flush();
  return out;
}

const MATCH_CLOSE: Record<string, string> = { '[': ']', '(': ')', '{': '}' };

/** Skip past a `"..."` string starting at `pos`, returning index after closing quote. */
function skipQuoted(s: string, pos: number): number {
  let i = pos + 1;
  while (i < s.length) {
    if (s[i] === '"' && s[i - 1] !== '\\') return i + 1;
    i++;
  }
  return s.length;
}

/** Skip a balanced bracketed group starting at `pos`, returning index after closing delimiter. */
function skipBalanced(s: string, pos: number): number {
  const stack: string[] = [MATCH_CLOSE[s[pos]]];
  let i = pos + 1;
  while (i < s.length && stack.length > 0) {
    const ch = s[i];
    if (ch === '"') {
      i = skipQuoted(s, i);
      continue;
    }
    if (ch === '[' || ch === '(' || ch === '{') {
      stack.push(MATCH_CLOSE[ch]);
    } else if (ch === stack[stack.length - 1]) {
      stack.pop();
    }
    i++;
  }
  return i;
}

/**
 * Try to match a Mermaid edge connector at `s[pos]`. Returns the end index (including optional `|label|`)
 * or -1 if `s[pos]` does not start a connector.
 */
function matchConnectorAt(s: string, pos: number): number {
  const rest = s.slice(pos);

  // `o` or `x` left head is only a connector if not immediately preceded by an identifier character
  if ((rest[0] === 'o' || rest[0] === 'x') && pos > 0 && /[A-Za-z0-9_.]/.test(s[pos - 1])) {
    return -1;
  }

  let endOffset = -1;

  // 1. Inline-labeled connectors (`-- text -->`, `== text ==>`, `-. text .->`)
  // Scan past quoted substrings so `>`, `-`, `.` inside quotes never terminate early.
  const inlineStart = /^(?:--\s+|==\s+|-\.\s+)/.exec(rest);
  if (inlineStart) {
    const kind = rest.slice(0, 2);
    let i = pos + inlineStart[0].length;
    while (i < s.length) {
      if (s[i] === '"') {
        i = skipQuoted(s, i);
        continue;
      }
      if (/\s/.test(s[i - 1] ?? '')) {
        const tail = s.slice(i);
        const closeMatch =
          kind === '--'
            ? /^-{2,}[>ox]?(?=\s|$|[A-Za-z0-9_[\]({>"'])/.exec(tail)
            : kind === '=='
              ? /^={2,}[>ox]?(?=\s|$|[A-Za-z0-9_[\]({>"'])/.exec(tail)
              : /^\.(?:->|-[>ox]?|[>ox])(?=\s|$|[A-Za-z0-9_[\]({>"'])/.exec(tail);
        if (closeMatch) {
          endOffset = i + closeMatch[0].length - pos;
          break;
        }
      }
      i++;
    }
  }

  // 2. Plain arrows (solid, thick, dotted, invisible, with optional <, o, x endpoints)
  if (endOffset === -1) {
    const arrowRe =
      /^(?:[<ox]?-+[.-]+-[>ox]?|[<ox]?-+\.+>|[<ox]?={2,}[>ox]?|[<ox]?-{2,}[>ox]|[<ox]?-{3,}|~{3,})/;
    const m = arrowRe.exec(rest);
    if (m) endOffset = m[0].length;
  }

  if (endOffset === -1) return -1;

  let end = pos + endOffset;
  // Consume optional `|label|` after the connector, respecting quotes inside `|...|`
  let j = end;
  while (j < s.length && (s[j] === ' ' || s[j] === '\t')) j++;
  if (s[j] === '|') {
    let k = j + 1;
    while (k < s.length) {
      if (s[k] === '"') {
        k = skipQuoted(s, k);
        continue;
      }
      if (s[k] === '|') {
        end = k + 1;
        break;
      }
      k++;
    }
  }
  return end;
}

/**
 * Split a Mermaid edge statement (`A["x --> y"] -->|ok| B & C`) into node groups and connectors,
 * ignoring connectors inside quotes and bracketed node labels.
 */
export function splitEdgeChain(stmt: string): { nodes: string[]; connectors: string[] } | null {
  const nodes: string[] = [];
  const connectors: string[] = [];
  let segStart = 0;
  let i = 0;

  while (i < stmt.length) {
    const ch = stmt[i];
    if (ch === '"') {
      i = skipQuoted(stmt, i);
      continue;
    }
    if (ch === '[' || ch === '(' || ch === '{') {
      i = skipBalanced(stmt, i);
      continue;
    }
    if (ch === '>' && i > 0 && !/[\s\-=.]/.test(stmt[i - 1])) {
      // Asymmetric node `id>Label]`
      const closeBracket = stmt.indexOf(']', i + 1);
      if (closeBracket !== -1) {
        i = closeBracket + 1;
        continue;
      }
    }

    const connEnd = matchConnectorAt(stmt, i);
    if (connEnd !== -1) {
      const left = stmt.slice(segStart, i).trim();
      const conn = stmt.slice(i, connEnd).trim();
      if (left) {
        nodes.push(left);
        connectors.push(conn);
        segStart = connEnd;
        i = connEnd;
        continue;
      }
    }
    i++;
  }

  if (connectors.length === 0) return null;
  nodes.push(stmt.slice(segStart).trim());
  return { nodes, connectors };
}

/** Split `A["X & Y"] & B` on `&` only outside quotes and brackets. */
export function splitAmpersandOutsideLabels(group: string): string[] {
  const parts: string[] = [];
  let start = 0;
  let i = 0;
  while (i < group.length) {
    const ch = group[i];
    if (ch === '"') {
      i = skipQuoted(group, i);
      continue;
    }
    if (ch === '[' || ch === '(' || ch === '{') {
      i = skipBalanced(group, i);
      continue;
    }
    if (ch === '&') {
      parts.push(group.slice(start, i).trim());
      start = i + 1;
    }
    i++;
  }
  parts.push(group.slice(start).trim());
  return parts;
}

export function parseConnectorToken(rawArrow: string): {
  label: string;
  tone: StreamTone;
  route: EdgeRouteMode;
  flow: EdgeFlowMode;
  invisible?: boolean;
} {
  let s = rawArrow.trim();
  let label = '';

  // Extract trailing `|...|` pipe label (respecting quotes)
  if (s.endsWith('|')) {
    let openPipe = -1;
    for (let i = 0; i < s.length - 1; i++) {
      if (s[i] === '"') {
        i = skipQuoted(s, i) - 1;
        continue;
      }
      if (s[i] === '|') openPipe = i;
    }
    if (openPipe !== -1) {
      label = cleanMermaidLabel(s.slice(openPipe + 1, -1));
      s = s.slice(0, openPipe).trim();
    }
  }

  if (/^~+$/.test(s)) {
    return { label, tone: 'blue', route: 'auto', flow: 'forward', invisible: true };
  }

  // Thick connectors
  if (s.startsWith('==') || s.startsWith('<==') || s.startsWith('o==') || s.startsWith('x==')) {
    if (!label) {
      const m = s.match(/^==\s+([\s\S]+?)\s+==[=>ox]?$/);
      if (m) label = cleanMermaidLabel(m[1]);
    }
    const last = s[s.length - 1];
    const bidir =
      s.startsWith('<') ||
      (s.startsWith('o') && last === 'o') ||
      (s.startsWith('x') && last === 'x') ||
      (last !== '>' && last !== 'o' && last !== 'x');
    return { label, tone: 'emerald', route: 'auto', flow: bidir ? 'both' : 'forward' };
  }

  // Dotted connectors
  if (s.startsWith('-.') || s.startsWith('<-.') || s.startsWith('o-.') || s.startsWith('x-.') || /^--+\./.test(s)) {
    if (!label) {
      const m = s.match(/^-\.\s+([\s\S]+?)\s+\.(?:->|-[>ox]?|[>ox])$/);
      if (m) label = cleanMermaidLabel(m[1]);
    }
    const last = s[s.length - 1];
    const bidir =
      s.startsWith('<') ||
      (s.startsWith('o') && last === 'o') ||
      (s.startsWith('x') && last === 'x') ||
      (last !== '>' && last !== 'o' && last !== 'x');
    return { label, tone: 'rose', route: 'auto', flow: bidir ? 'both' : 'forward' };
  }

  // Solid connectors
  if (!label) {
    const m = s.match(/^--\s+([\s\S]+?)\s+--[->ox]?$/);
    if (m) label = cleanMermaidLabel(m[1]);
  }
  const last = s[s.length - 1];
  const bidir =
    s.startsWith('<') ||
    (s.startsWith('o') && last === 'o') ||
    (s.startsWith('x') && last === 'x') ||
    (last !== '>' && last !== 'o' && last !== 'x');
  return { label, tone: 'blue', route: 'auto', flow: bidir ? 'both' : 'forward' };
}

/** Verify that `body` starts with `open`, ends with `close`, and its outer delimiter stays open through the whole interior. */
function unwrapBalancedShape(body: string, open: string, close: string): string | null {
  if (!body.startsWith(open) || !body.endsWith(close) || body.length < open.length + close.length + 1) {
    return null;
  }
  const innerStart = open.length;
  const innerEnd = body.length - close.length;
  // Special case: asymmetric `>...]` has no opening bracket pair for `>`; only reject if an unquoted `]` appears earlier
  if (open === '>') {
    let i = innerStart;
    while (i < innerEnd) {
      if (body[i] === '"') {
        i = skipQuoted(body, i);
        continue;
      }
      if (body[i] === ']') return null;
      i++;
    }
    return body.slice(innerStart, innerEnd);
  }

  const stack: string[] = [];
  for (let k = 0; k < open.length; k++) {
    const expected = MATCH_CLOSE[open[k]];
    if (expected) stack.push(expected);
  }
  const requiredDepth = stack.length;

  let i = innerStart;
  while (i < innerEnd) {
    const ch = body[i];
    if (ch === '"') {
      i = skipQuoted(body, i);
      continue;
    }
    if (ch === '[' || ch === '(' || ch === '{') {
      stack.push(MATCH_CLOSE[ch]);
    } else if (ch === ']' || ch === ')' || ch === '}') {
      if (stack.length > 0 && ch === stack[stack.length - 1]) {
        stack.pop();
      }
      if (stack.length < requiredDepth) return null;
    }
    i++;
  }
  return stack.length >= requiredDepth ? body.slice(innerStart, innerEnd) : null;
}

const V11_SHAPE_MAP: Record<string, { kind: NodeKind; shape?: NodeShape }> = {
  cyl: { kind: 'store' },
  cylinder: { kind: 'store' },
  db: { kind: 'store' },
  'lin-cyl': { kind: 'store' },
  'h-cyl': { kind: 'store' },
  diam: { kind: 'gate', shape: 'diamond' },
  diamond: { kind: 'gate', shape: 'diamond' },
  decision: { kind: 'gate', shape: 'diamond' },
  stadium: { kind: 'actor', shape: 'pill' },
  pill: { kind: 'actor', shape: 'pill' },
  terminal: { kind: 'actor', shape: 'pill' },
  hex: { kind: 'gate', shape: 'hexagon' },
  hexagon: { kind: 'gate', shape: 'hexagon' },
  prepare: { kind: 'gate', shape: 'hexagon' },
  circ: { kind: 'actor', shape: 'circle' },
  circle: { kind: 'actor', shape: 'circle' },
  'dbl-circ': { kind: 'actor', shape: 'circle' },
  'sm-circ': { kind: 'actor', shape: 'circle' },
  'fr-circ': { kind: 'actor', shape: 'circle' },
  subproc: { kind: 'core', shape: 'card' },
  'fr-rect': { kind: 'core', shape: 'card' },
  subprocess: { kind: 'core', shape: 'card' },
  'lean-r': { kind: 'client', shape: 'parallelogram' },
  'lean-l': { kind: 'client', shape: 'parallelogram' },
  parallelogram: { kind: 'client', shape: 'parallelogram' },
  'trap-b': { kind: 'balancer' },
  'trap-t': { kind: 'balancer' },
  trapezoid: { kind: 'balancer' },
  rounded: { kind: 'bus', shape: 'rounded' },
  event: { kind: 'bus', shape: 'rounded' },
  flag: { kind: 'client', shape: 'asymmetric' },
  'notch-rect': { kind: 'client', shape: 'asymmetric' },
  doc: { kind: 'service', shape: 'document' },
  document: { kind: 'service', shape: 'document' },
  delay: { kind: 'service', shape: 'delay' },
  'half-rounded-rectangle': { kind: 'service', shape: 'delay' },
  'sl-rect': { kind: 'service', shape: 'manual-input' },
  'manual-input': { kind: 'service', shape: 'manual-input' },
  offpage: { kind: 'service', shape: 'offpage' },
  'off-page': { kind: 'service', shape: 'offpage' },
  'off-page-connector': { kind: 'service', shape: 'offpage' },
  rect: { kind: 'service', shape: 'card' },
  proc: { kind: 'service', shape: 'card' },
};

function parseV11Attributes(attrs: string): { shape?: string; label?: string } {
  const result: { shape?: string; label?: string } = {};
  const shapeM = /\bshape\s*:\s*(?:"([^"]*)"|'([^']*)'|([A-Za-z0-9_-]+))/i.exec(attrs);
  if (shapeM) result.shape = (shapeM[1] ?? shapeM[2] ?? shapeM[3] ?? '').trim().toLowerCase();
  const labelM = /\blabel\s*:\s*(?:"((?:[^"\\]|\\.)*)"|'([^']*)'|([^,}]+))/i.exec(attrs);
  if (labelM) result.label = (labelM[1] ?? labelM[2] ?? labelM[3] ?? '').trim();
  return result;
}

const SHAPE_SPECS: Array<{ open: string; close: string; kind: NodeKind; shape?: NodeShape }> = [
  { open: '([', close: '])', kind: 'actor', shape: 'pill' },
  { open: '(((', close: ')))', kind: 'actor', shape: 'circle' },
  { open: '((', close: '))', kind: 'actor', shape: 'circle' },
  { open: '[[', close: ']]', kind: 'core', shape: 'card' },
  { open: '[(', close: ')]', kind: 'store' },
  { open: '{{', close: '}}', kind: 'gate', shape: 'hexagon' },
  { open: '{', close: '}', kind: 'gate', shape: 'diamond' },
  { open: '[/', close: '\\]', kind: 'balancer' },
  { open: '>', close: ']', kind: 'client', shape: 'asymmetric' },
  { open: '[/', close: '/]', kind: 'client', shape: 'card' },
  { open: '[\\', close: '\\]', kind: 'client', shape: 'card' },
  { open: '(', close: ')', kind: 'bus', shape: 'rounded' },
  { open: '[', close: ']', kind: 'service', shape: 'card' },
];

export interface ParsedNodeToken {
  id: string;
  label?: string;
  inferredKind?: NodeKind;
  shape?: NodeShape;
  className?: string;
}

export function parseBalancedNodeToken(token: string): ParsedNodeToken | null {
  let trimmed = token.trim();
  if (!trimmed) return null;

  let className: string | undefined;
  const classMatch = trimmed.match(/:::([\w-]+(?:,[\w-]+)*)$/);
  if (classMatch) {
    className = classMatch[1].split(',')[0].trim();
    trimmed = trimmed.slice(0, classMatch.index).trim();
  }
  if (!trimmed) return null;

  // Mermaid v11 syntax: id@{ shape: cyl, label: "Database" }
  const v11Match = trimmed.match(/^([\p{L}\p{N}_][\p{L}\p{N}_.-]*)\s*@\{([\s\S]+)\}$/u);
  if (v11Match) {
    const id = v11Match[1];
    const { shape: rawShape, label } = parseV11Attributes(v11Match[2]);
    const mapped = (rawShape && V11_SHAPE_MAP[rawShape]) || { kind: 'service' as NodeKind, shape: 'card' as NodeShape };
    return { id, label: label ?? id, inferredKind: mapped.kind, shape: mapped.shape, className };
  }

  const headMatch = trimmed.match(/^([\p{L}\p{N}_][\p{L}\p{N}_.-]*)\s*([\s\S]*)$/u);
  if (!headMatch) return null;
  const id = headMatch[1];
  const body = headMatch[2].trim();
  if (!body) return { id, className };

  for (const spec of SHAPE_SPECS) {
    const inner = unwrapBalancedShape(body, spec.open, spec.close);
    if (inner !== null) {
      return { id, label: inner, inferredKind: spec.kind, shape: spec.shape, className };
    }
  }

  return null;
}
