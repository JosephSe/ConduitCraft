/**
 * Flowchart pages share the architecture document. Absent `diagramKind` means an architecture map.
 * Pure and DOM-free. Does not import layout, so layout can call `flowchartNodeSize` without a cycle.
 */
import type { DiagramKind, NodeShape } from '../types';

export type { DiagramKind };

export const FLOWCHART_SHAPES = ['pill', 'rounded', 'diamond', 'trapezoid', 'hexagon', 'card'] as const;

export type FlowchartShape = (typeof FLOWCHART_SHAPES)[number];

export const FLOWCHART_SHAPE_LABELS: Record<FlowchartShape, string> = {
  pill: 'Start / End',
  rounded: 'Step',
  diamond: 'Decision',
  trapezoid: 'Input / Output',
  hexagon: 'Wait / Event',
  card: 'Subflow',
};

export function diagramKindOf(doc: { diagramKind?: DiagramKind } | null | undefined): DiagramKind {
  return doc?.diagramKind === 'flowchart' ? 'flowchart' : 'architecture';
}

/** Compact plate size. The diamond box is the wide rhombus; layout must not inflate it. */
export function flowchartNodeSize(shape: NodeShape | undefined): { width: number; height: number } {
  switch (shape) {
    case 'pill':
    case 'circle':
      return { width: 156, height: 52 };
    case 'diamond':
      return { width: 196, height: 104 };
    case 'trapezoid':
    case 'asymmetric':
      return { width: 196, height: 72 };
    case 'hexagon':
      return { width: 188, height: 72 };
    case 'card':
      return { width: 204, height: 76 };
    default:
      return { width: 196, height: 72 };
  }
}
