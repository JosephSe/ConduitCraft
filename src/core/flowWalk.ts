/**
 * Flowchart path walk (Phase 3). Pure and DOM-free.
 * A decision takes one branch. The presenter picks it; a step with one outgoing line does not ask.
 */
import type { DiagramDocument, DiagramEdge, DiagramNode } from '../types';

const START_WORD = /\b(start|begin)\b/i;
const EXIT_WORD = /\b(end|return|done|success|confirmed|complete|completed|error|fail|failed|abort|cancel|reject|rejected)\b/i;

type FlowNode = Pick<DiagramNode, 'id' | 'shape' | 'title'>;
type FlowDoc = Pick<DiagramDocument, 'nodes' | 'edges'> & { diagramKind?: DiagramDocument['diagramKind'] };

export function isDecision(node: Pick<DiagramNode, 'shape' | 'title'>): boolean {
  return node.shape === 'diamond' || node.title.trim().endsWith('?');
}

/** An End or Return pill. A start pill is not one, so a start with no line out is still a dead end. */
export function isExitTerminal(node: Pick<DiagramNode, 'shape' | 'title'>): boolean {
  if (node.shape !== 'pill' && node.shape !== 'circle') return false;
  return EXIT_WORD.test(node.title);
}

export function isStartTerminal(node: Pick<DiagramNode, 'shape' | 'title'>): boolean {
  if (node.shape !== 'pill' && node.shape !== 'circle') return false;
  return START_WORD.test(node.title) && !isExitTerminal(node);
}

export function outgoingEdges(doc: Pick<DiagramDocument, 'edges'>, id: string): DiagramEdge[] {
  return doc.edges.filter((edge) => edge.from === id);
}

/** The selected step, otherwise Start, otherwise a node nothing points at. */
export function walkStartId(doc: FlowDoc, selectedId?: string): string | null {
  if (selectedId && doc.nodes.some((node) => node.id === selectedId)) return selectedId;
  const start = doc.nodes.find((node) => isStartTerminal(node));
  if (start) return start.id;
  const into = new Set(doc.edges.map((edge) => edge.to));
  const root = doc.nodes.find((node) => !into.has(node.id));
  return root?.id ?? doc.nodes[0]?.id ?? null;
}

export interface WalkChoice {
  edgeId: string;
  to: string;
  label: string;
}

/**
 * Branches that wait for a pick. A decision always asks, even with one line out.
 * A step asks only when two or more lines leave it.
 */
export function branchChoices(doc: FlowDoc, id: string): WalkChoice[] {
  const node = doc.nodes.find((item) => item.id === id);
  if (!node) return [];
  const outs = outgoingEdges(doc, id);
  if (outs.length === 0) return [];
  if (!isDecision(node) && outs.length < 2) return [];
  return outs.map((edge, index) => ({
    edgeId: edge.id,
    to: edge.to,
    label: edge.label.trim() || `Branch ${index + 1}`,
  }));
}

/** Nodes that can follow edges to an End or Return pill. */
export function nodesThatReachExit(doc: FlowDoc): Set<string> {
  const back = new Map<string, string[]>();
  for (const node of doc.nodes) back.set(node.id, []);
  for (const edge of doc.edges) {
    const list = back.get(edge.to);
    if (list && back.has(edge.from)) list.push(edge.from);
  }
  const reach = new Set(doc.nodes.filter((node) => isExitTerminal(node)).map((node) => node.id));
  const stack = [...reach];
  while (stack.length > 0) {
    const id = stack.pop()!;
    for (const prev of back.get(id) ?? []) {
      if (reach.has(prev)) continue;
      reach.add(prev);
      stack.push(prev);
    }
  }
  return reach;
}

/** Each simple cycle once, as the node ids in walk order from the back-edge. */
export function flowchartCycles(doc: FlowDoc): string[][] {
  const next = new Map<string, string[]>();
  for (const node of doc.nodes) next.set(node.id, []);
  for (const edge of doc.edges) {
    if (next.has(edge.from) && next.has(edge.to)) next.get(edge.from)!.push(edge.to);
  }
  const color = new Map<string, 0 | 1 | 2>();
  const stack: string[] = [];
  const found: string[][] = [];
  const seen = new Set<string>();
  const visit = (id: string): void => {
    color.set(id, 1);
    stack.push(id);
    for (const to of next.get(id) ?? []) {
      const state = color.get(to) ?? 0;
      if (state === 1) {
        const cycle = stack.slice(stack.indexOf(to));
        const key = [...cycle].sort().join('\0');
        if (!seen.has(key)) {
          seen.add(key);
          found.push(cycle);
        }
      } else if (state === 0) visit(to);
    }
    stack.pop();
    color.set(id, 2);
  };
  for (const node of doc.nodes) if ((color.get(node.id) ?? 0) === 0) visit(node.id);
  return found;
}

export function nodeTitle(node: FlowNode): string {
  return node.title.trim() || node.id;
}
