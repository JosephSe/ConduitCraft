/**
 * Flowchart pages share the architecture document. Absent `diagramKind` means an architecture map.
 * Pure and DOM-free. Does not import layout, so layout can call `flowchartNodeSize` without a cycle.
 */
import type { DiagramKind, FlowchartMarker, NodeShape, StreamTone } from '../types';
import { fitFlowchartNodeSize } from './flowchartText';

export type { DiagramKind, FlowchartMarker };

export interface FlowchartMarkerMeta {
  id: FlowchartMarker;
  label: string;
  description: string;
  tone: StreamTone;
}

/** Ordered flowchart step markers: rendered in this canonical order on nodes and in the Inspector. */
export const FLOWCHART_MARKERS: readonly FlowchartMarkerMeta[] = [
  { id: 'human', label: 'Human', description: 'Human in the loop (person at computer)', tone: 'violet' },
  { id: 'slow', label: 'Slow', description: 'Slow step — takes time to complete', tone: 'amber' },
  { id: 'ai', label: 'AI / Auto', description: 'Automated or AI-assisted step', tone: 'cyan' },
  { id: 'approval', label: 'Approval', description: 'Approval or sign-off gate', tone: 'emerald' },
  { id: 'warning', label: 'Bottleneck', description: 'Risk, bottleneck, or manual fallback', tone: 'rose' },
  { id: 'external', label: 'External', description: 'External service or webhook', tone: 'blue' },
  { id: 'notify', label: 'Notify', description: 'Sends notification, email, or alert', tone: 'fuchsia' },
];

export const FLOWCHART_MARKER_BY_ID: Readonly<Record<FlowchartMarker, FlowchartMarkerMeta>> = Object.fromEntries(
  FLOWCHART_MARKERS.map((m) => [m.id, m]),
) as Readonly<Record<FlowchartMarker, FlowchartMarkerMeta>>;

/** Toggles `marker` and returns active markers in canonical `FLOWCHART_MARKERS` order, or undefined when empty. */
export function toggleFlowchartMarker(
  current: readonly FlowchartMarker[] | undefined,
  marker: FlowchartMarker,
): FlowchartMarker[] | undefined {
  const active = new Set(current ?? []);
  if (active.has(marker)) active.delete(marker);
  else active.add(marker);
  const next = FLOWCHART_MARKERS.map((m) => m.id).filter((id) => active.has(id));
  return next.length ? next : undefined;
}

export const FLOWCHART_SHAPES = [
  'pill',
  'rounded',
  'diamond',
  'parallelogram',
  'circle',
  'offpage',
  'card',
  'document',
  'cylinder',
  'hexagon',
  'delay',
  'manual-input',
  'trapezoid',
  'asymmetric',
] as const;

export type FlowchartShape = (typeof FLOWCHART_SHAPES)[number];

export const FLOWCHART_SHAPE_LABELS: Record<FlowchartShape, string> = {
  pill: 'Start / End',
  rounded: 'Step',
  diamond: 'Decision',
  parallelogram: 'Input / Output',
  circle: 'Connector',
  offpage: 'Off-page connector',
  card: 'Subflow',
  document: 'Document',
  cylinder: 'Database',
  hexagon: 'Wait / Event',
  delay: 'Delay',
  'manual-input': 'Manual input',
  trapezoid: 'Manual operation',
  asymmetric: 'Display / Flag',
};

export function diagramKindOf(doc: { diagramKind?: DiagramKind } | null | undefined): DiagramKind {
  return doc?.diagramKind === 'flowchart' ? 'flowchart' : 'architecture';
}

function baseFlowchartNodeSize(shape: NodeShape | undefined): { width: number; height: number } {
  switch (shape) {
    case 'pill':
      return { width: 156, height: 52 };
    case 'circle':
      return { width: 84, height: 84 };
    case 'offpage':
      return { width: 84, height: 68 };
    case 'diamond':
      return { width: 196, height: 104 };
    case 'document':
      return { width: 196, height: 76 };
    case 'cylinder':
      return { width: 164, height: 80 };
    case 'hexagon':
      return { width: 188, height: 72 };
    case 'delay':
      return { width: 180, height: 68 };
    case 'card':
      return { width: 204, height: 76 };
    case 'parallelogram':
    case 'trapezoid':
    case 'asymmetric':
    case 'manual-input':
    default:
      return { width: 196, height: 72 };
  }
}

/** Compact plate size. Grows only when a title would crowd or cross the shape outline. */
export function flowchartNodeSize(shape: NodeShape | undefined, title?: string): { width: number; height: number } {
  return fitFlowchartNodeSize(shape, baseFlowchartNodeSize(shape), title);
}
