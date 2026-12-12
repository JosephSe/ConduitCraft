/**
 * On-demand flowchart check. Four rules, no Review tab and no badge.
 * Pure and DOM-free. Architecture pages are not checked.
 */
import type { DiagramDocument } from '../types';
import {
  flowchartCycles,
  isDecision,
  isExitTerminal,
  nodeTitle,
  nodesThatReachExit,
  outgoingEdges,
} from './flowWalk';

export type FlowCheckCode = 'dead-end' | 'unlabeled-branch' | 'single-exit-decision' | 'no-exit-loop';

export interface FlowIssue {
  code: FlowCheckCode;
  level: 'warning';
  message: string;
  target: { type: 'node' | 'edge'; id: string };
}

export function checkFlowchart(doc: Pick<DiagramDocument, 'diagramKind' | 'nodes' | 'edges'>): FlowIssue[] {
  if (doc.diagramKind !== 'flowchart') return [];
  const issues: FlowIssue[] = [];
  const name = new Map(doc.nodes.map((node) => [node.id, nodeTitle(node)]));

  for (const node of doc.nodes) {
    if (isExitTerminal(node)) continue;
    if (outgoingEdges(doc, node.id).length > 0) continue;
    issues.push({
      code: 'dead-end',
      level: 'warning',
      target: { type: 'node', id: node.id },
      message: `"${name.get(node.id)}" has nowhere to go.`,
    });
  }

  for (const node of doc.nodes) {
    if (!isDecision(node)) continue;
    const outs = outgoingEdges(doc, node.id);
    if (outs.length < 2) continue;
    for (const edge of outs) {
      if (edge.label.trim()) continue;
      issues.push({
        code: 'unlabeled-branch',
        level: 'warning',
        target: { type: 'edge', id: edge.id },
        message: `A branch leaving "${name.get(node.id)}" has no label.`,
      });
    }
  }

  for (const node of doc.nodes) {
    if (!isDecision(node)) continue;
    if (outgoingEdges(doc, node.id).length >= 2) continue;
    issues.push({
      code: 'single-exit-decision',
      level: 'warning',
      target: { type: 'node', id: node.id },
      message: `"${name.get(node.id)}" asks a question but has fewer than two ways out.`,
    });
  }

  const reach = nodesThatReachExit(doc);
  for (const cycle of flowchartCycles(doc)) {
    if (cycle.some((id) => reach.has(id))) continue;
    const id = cycle[0];
    issues.push({
      code: 'no-exit-loop',
      level: 'warning',
      target: { type: 'node', id },
      message: `"${name.get(id) ?? id}" loops with no way out to an end.`,
    });
  }

  return issues;
}
