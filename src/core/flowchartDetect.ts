/**
 * Mermaid flowchart recognition. Imported only by the parser, which loads on demand, so this stays
 * out of the studio's entry bundle.
 */
import type { NodeKind, NodeShape, StreamTone } from '../types';

const INFRA =
  /\b(postgres|postgresql|mysql|redis|kafka|alb|lambda|s3|dynamodb|nginx|kubernetes|k8s|grpc|mongodb|elasticsearch|rabbitmq|sqs|sns|pubsub)\b/i;

/**
 * A Mermaid block looks like a flowchart only in combination: a decision plus a branch label or a
 * terminal, two decisions, or two labels and a question. A cylinder or an infrastructure name keeps
 * it an architecture map. A lone stadium or a lone diamond stays an architecture shape showcase.
 */
export function mermaidLooksLikeFlowchart(source: string): boolean {
  if (!source.trim()) return false;
  if (/\[\([^)]+\)\]/.test(source)) return false;
  if (INFRA.test(source)) return false;
  const withoutHex = source.replace(/\{\{[\s\S]*?\}\}/g, '');
  const diamonds = withoutHex.match(/\{[^{}\n]+\}/g)?.length ?? 0;
  const stadiums = source.match(/\(\[[^\]]*\]\)/g)?.length ?? 0;
  const labels = source.match(/\|[^|\n]+?\|/g)?.length ?? 0;
  if (diamonds >= 1 && labels >= 1) return true;
  if (diamonds >= 1 && stadiums >= 1) return true;
  if (stadiums >= 1 && labels >= 1) return true;
  if (diamonds >= 2) return true;
  if (labels >= 2 && source.includes('?')) return true;
  return false;
}

const TO_SERVICE = new Set<NodeKind>(['actor', 'gate', 'bus', 'client', 'core']);

/** Kinds and shapes for a diagram that was recognised as a flowchart. Explicit YAML kinds are left alone. */
export function detectedFlowchartPlate(node: {
  kind: NodeKind;
  shape?: NodeShape;
  title: string;
  accent: StreamTone;
}): { kind: NodeKind; shape: NodeShape; accent: StreamTone } {
  const raw = node.shape ?? 'card';
  let shape: NodeShape;
  if (raw === 'circle') shape = 'pill';
  else if (raw === 'asymmetric') shape = 'trapezoid';
  else if (raw === 'bucket') shape = 'rounded';
  else if (raw === 'card') shape = node.kind === 'core' ? 'card' : 'rounded';
  else shape = raw;

  const kind = TO_SERVICE.has(node.kind) ? 'service' : node.kind;
  let accent = node.accent;
  if (shape === 'pill') {
    const title = node.title.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' ');
    if (/\b(error|fail|failed|abort|cancel|reject|rejected)\b/i.test(title)) accent = 'rose';
    else if (/\b(start|begin|done|success|confirmed|complete|completed)\b/i.test(title)) accent = 'emerald';
  }
  return { kind, shape, accent };
}
