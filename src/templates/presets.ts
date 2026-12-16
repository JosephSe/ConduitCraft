import type {
  DiagramDocument,
  DiagramEdge,
  DiagramNode,
  DiagramNotesCard,
  DiagramZone,
  NodeIconName,
  NodeKind,
  NodeShape,
  StreamTone,
} from '../types';
import { flowchartNodeSize } from '../core/diagramKind';
import { getNodeDimensions } from '../core/layout';

/*
 * Adding a new NodeKind: go through every line of this list.
 *  1. `NodeKind` union: src/types.ts
 *  2. `KINDS` set: src/exporter/blueprintJson.ts
 *  3. `getNodeDimensions`: src/core/layout.ts
 *  4. `STENCIL_CATALOG` entry: this file
 *  5. Rail button in index.html (icon, data-tip, aria-label, data-stencil-id) and the responsive toolbar overflow
 *  6. Command palette entry: src/studio/palette.ts
 *  7. Blueprint-file alias parsing: `normalizeNodeKind` in src/core/parser.ts
 *  8. Mermaid writer for the embedded block: the `switch (node.kind)` in src/core/parser.ts
 *  9. Studio rendering: src/studio/keyedStage.ts (plate, data-kind, data-shape)
 * 10. SVG export: src/exporter/diagramSvg.ts
 * 11. HTML export: src/exporter/standaloneHtml.ts
 * 12. Text description: src/core/describe.ts
 * 13. Container-image guess: `kindForImage` in src/importers/common.ts
 * 14. Guide kind table (docs/guide.md) and a help topic (src/core/helpTopics.ts)
 * 15. Tests: showcase, portableExport, nodeStyle, schema, palette, and round-trips (Blueprint file, JSON, share link)
 */

export interface StencilDefinition {
  /** Unique palette id. Equal to `kind` unless two stencils share a kind (for example a stream and a queue). */
  id: string;
  kind: NodeKind;
  /** Outline applied to nodes made from this stencil. */
  shape?: NodeShape;
  /** Extra fields applied after the defaults. */
  preset?: Partial<DiagramNode>;
  paletteTitle: string;
  paletteSub: string;
  defaultTitle: string;
  defaultSubtitle: string;
  eyebrow: string;
  footerLeft: string;
  chip: string;
  icon: NodeIconName;
  accent: StreamTone;
  interfaceLabel: string;
  /** Stencil ids of the four kinds most likely to follow this one on a wire (7.4). */
  next?: [string, string, string, string];
}

export const STENCIL_CATALOG: StencilDefinition[] = [
  {
    id: 'actor',
    next: ['gate', 'balancer', 'service', 'client'],
    kind: 'actor',
    paletteTitle: 'Actor',
    paletteSub: 'Human outline role',
    defaultTitle: 'Actor',
    defaultSubtitle: 'Human Role',
    eyebrow: 'Actor',
    footerLeft: 'Interactive Session',
    chip: 'ROLE',
    icon: 'actor',
    accent: 'blue',
    interfaceLabel: 'Web / SSO Session',
  },
  {
    id: 'core',
    next: ['store', 'queue', 'service', 'cache'],
    kind: 'core',
    paletteTitle: 'Core System',
    paletteSub: 'Primary platform card',
    defaultTitle: 'Core System',
    defaultSubtitle: 'Primary Application',
    eyebrow: 'Platform',
    footerLeft: 'Core Runtime',
    chip: 'TIER 1',
    icon: 'monitor',
    accent: 'blue',
    interfaceLabel: 'HTTPS / Internal RPC',
  },
  {
    id: 'service',
    next: ['store', 'queue', 'cache', 'service'],
    kind: 'service',
    paletteTitle: 'Service / API',
    paletteSub: 'Microservice or endpoint',
    defaultTitle: 'Service API',
    defaultSubtitle: 'Request Processor',
    eyebrow: 'Service',
    footerLeft: 'REST / gRPC',
    chip: 'API',
    icon: 'code',
    accent: 'blue',
    interfaceLabel: 'REST / gRPC mTLS',
  },
  {
    id: 'queue',
    next: ['service', 'stream', 'store', 'bus'],
    kind: 'queue',
    paletteTitle: 'Message Queue',
    paletteSub: 'Buffers work between services',
    defaultTitle: 'Queue',
    defaultSubtitle: 'Work Queue',
    eyebrow: 'Queue',
    footerLeft: 'Point to point',
    chip: 'ASYNC',
    icon: 'queue',
    accent: 'amber',
    interfaceLabel: 'AMQP / SQS',
  },
  {
    id: 'balancer',
    next: ['service', 'core', 'cache', 'gate'],
    kind: 'balancer',
    paletteTitle: 'Load Balancer',
    paletteSub: 'Spreads traffic over instances',
    defaultTitle: 'Load Balancer',
    defaultSubtitle: 'Traffic Distributor',
    eyebrow: 'Balancer',
    footerLeft: 'L4 / L7',
    chip: 'RR',
    icon: 'balancer',
    accent: 'violet',
    interfaceLabel: 'HTTP / TCP',
  },
  {
    id: 'cache',
    next: ['store', 'service', 'core', 'object-store'],
    kind: 'cache',
    paletteTitle: 'Cache',
    paletteSub: 'Answers repeat reads fast',
    defaultTitle: 'Cache',
    defaultSubtitle: 'Fast Read Layer',
    eyebrow: 'Cache',
    footerLeft: 'In-memory',
    chip: 'HIT 80%',
    icon: 'bolt',
    accent: 'emerald',
    interfaceLabel: 'GET / SET',
  },
  {
    id: 'limiter',
    next: ['service', 'core', 'cache', 'balancer'],
    kind: 'limiter',
    paletteTitle: 'Rate Limiter',
    paletteSub: 'Turns away traffic over a limit',
    defaultTitle: 'Rate Limiter',
    defaultSubtitle: 'Traffic Throttle',
    eyebrow: 'Limiter',
    footerLeft: 'Admit / reject',
    chip: '4/5',
    icon: 'gauge',
    accent: 'violet',
    interfaceLabel: 'HTTP 429',
  },
  {
    id: 'scheduler',
    next: ['queue', 'service', 'bus', 'store'],
    kind: 'scheduler',
    paletteTitle: 'Scheduler',
    paletteSub: 'Starts work on a timer',
    defaultTitle: 'Scheduler',
    defaultSubtitle: 'Cron Trigger',
    eyebrow: 'Schedule',
    footerLeft: 'Timer',
    chip: 'CRON',
    icon: 'clock',
    accent: 'blue',
    interfaceLabel: 'Cron / Timer',
  },
  {
    id: 'stream',
    next: ['service', 'store', 'object-store', 'queue'],
    kind: 'queue',
    preset: { queue: { delivery: 'fanout' } },
    paletteTitle: 'Stream / Log',
    paletteSub: 'Every reader gets every message',
    defaultTitle: 'Stream',
    defaultSubtitle: 'Event Log',
    eyebrow: 'Log',
    footerLeft: 'Fan-out, replayable',
    chip: 'STREAM',
    icon: 'stream',
    accent: 'amber',
    interfaceLabel: 'Kafka / Kinesis',
  },
  {
    id: 'bus',
    next: ['service', 'queue', 'stream', 'store'],
    kind: 'bus',
    paletteTitle: 'Event Broker',
    paletteSub: 'Pub/sub event bus',
    defaultTitle: 'Event Broker',
    defaultSubtitle: 'Async Stream Router',
    eyebrow: 'Connector',
    footerLeft: 'Pub/Sub Stream',
    chip: 'ASYNC',
    icon: 'bridge',
    accent: 'amber',
    interfaceLabel: 'Event Stream / Queue',
  },
  {
    id: 'gate',
    next: ['balancer', 'service', 'limiter', 'core'],
    kind: 'gate',
    paletteTitle: 'Control Gate',
    paletteSub: 'Decision or policy gate',
    defaultTitle: 'Control Gate',
    defaultSubtitle: 'Policy & Routing Engine',
    eyebrow: 'Gateway',
    footerLeft: 'Policy Check',
    chip: 'GATE',
    icon: 'shield',
    accent: 'violet',
    interfaceLabel: 'Signed Policy Gate',
  },
  {
    id: 'store',
    next: ['cache', 'object-store', 'service', 'queue'],
    kind: 'store',
    paletteTitle: 'Data Store',
    paletteSub: 'Database, cache, or ledger',
    defaultTitle: 'Data Store',
    defaultSubtitle: 'Persistent Storage',
    eyebrow: 'Storage',
    footerLeft: 'Read / Write API',
    chip: 'STORE',
    icon: 'database',
    accent: 'emerald',
    interfaceLabel: 'Transactional Storage',
  },
  {
    id: 'object-store',
    next: ['service', 'cache', 'store', 'queue'],
    kind: 'store',
    shape: 'bucket',
    paletteTitle: 'Object Storage',
    paletteSub: 'Blobs and files',
    defaultTitle: 'Object Storage',
    defaultSubtitle: 'Blobs and files',
    eyebrow: 'Storage',
    footerLeft: 'Objects',
    chip: 'OBJECTS',
    icon: 'bucket',
    accent: 'emerald',
    interfaceLabel: 'S3 API',
  },
  {
    id: 'client',
    next: ['gate', 'balancer', 'service', 'limiter'],
    kind: 'client',
    paletteTitle: 'External Client',
    paletteSub: 'Compact consumer node',
    defaultTitle: 'External Client',
    defaultSubtitle: 'Downstream Consumer',
    eyebrow: 'Consumer',
    footerLeft: 'API Client',
    chip: 'SYNC',
    icon: 'agency',
    accent: 'emerald',
    interfaceLabel: 'Consumer API',
  },
];

function flowStencil(
  partial: Pick<StencilDefinition, 'id' | 'paletteTitle' | 'paletteSub' | 'defaultTitle' | 'shape' | 'accent'>,
): StencilDefinition {
  const size = flowchartNodeSize(partial.shape);
  return {
    kind: 'service',
    icon: 'code',
    defaultSubtitle: '',
    eyebrow: '',
    footerLeft: '',
    chip: '',
    interfaceLabel: '',
    ...partial,
    preset: {
      width: size.width,
      height: size.height,
      shape: partial.shape,
      subtitle: '',
      eyebrow: '',
      footerLeft: '',
      chip: '',
      interfaceLabel: '',
      summary: '',
      metrics: [],
    },
  };
}

/** Dock and composer primitives. Kept out of `STENCIL_CATALOG` so an architecture page never offers them. */
export const FLOWCHART_STENCILS: StencilDefinition[] = [
  flowStencil({ id: 'flow-terminal', paletteTitle: 'Start / End', paletteSub: 'Pill', defaultTitle: 'Start', shape: 'pill', accent: 'emerald' }),
  flowStencil({ id: 'flow-step', paletteTitle: 'Step', paletteSub: 'Rounded', defaultTitle: 'Step', shape: 'rounded', accent: 'blue' }),
  flowStencil({ id: 'flow-decision', paletteTitle: 'Decision', paletteSub: 'Diamond', defaultTitle: 'Decision', shape: 'diamond', accent: 'blue' }),
  flowStencil({ id: 'flow-io', paletteTitle: 'Input / Output', paletteSub: 'Parallelogram', defaultTitle: 'Input', shape: 'parallelogram', accent: 'blue' }),
  flowStencil({ id: 'flow-connector', paletteTitle: 'Connector', paletteSub: 'Circle', defaultTitle: 'A', shape: 'circle', accent: 'blue' }),
  flowStencil({ id: 'flow-offpage', paletteTitle: 'Off-page connector', paletteSub: 'Pentagon', defaultTitle: 'A', shape: 'offpage', accent: 'blue' }),
  flowStencil({ id: 'flow-subflow', paletteTitle: 'Subflow', paletteSub: 'Card', defaultTitle: 'Subflow', shape: 'card', accent: 'blue' }),
  flowStencil({ id: 'flow-document', paletteTitle: 'Document', paletteSub: 'Document', defaultTitle: 'Document', shape: 'document', accent: 'blue' }),
  flowStencil({ id: 'flow-database', paletteTitle: 'Database', paletteSub: 'Cylinder', defaultTitle: 'Database', shape: 'cylinder', accent: 'blue' }),
  flowStencil({ id: 'flow-wait', paletteTitle: 'Wait / Event', paletteSub: 'Hexagon', defaultTitle: 'Wait', shape: 'hexagon', accent: 'blue' }),
  flowStencil({ id: 'flow-delay', paletteTitle: 'Delay', paletteSub: 'Delay', defaultTitle: 'Delay', shape: 'delay', accent: 'blue' }),
  flowStencil({ id: 'flow-manual-input', paletteTitle: 'Manual input', paletteSub: 'Manual input', defaultTitle: 'Manual input', shape: 'manual-input', accent: 'blue' }),
  flowStencil({ id: 'flow-manual-op', paletteTitle: 'Manual operation', paletteSub: 'Trapezoid', defaultTitle: 'Manual op', shape: 'trapezoid', accent: 'blue' }),
  flowStencil({ id: 'flow-display', paletteTitle: 'Display / Flag', paletteSub: 'Banner', defaultTitle: 'Display', shape: 'asymmetric', accent: 'blue' }),
];

/** Primary flowchart stencils surfaced directly on the dock; the rest live in the Composer tray. */
export const FLOWCHART_DOCK_IDS = [
  'flow-terminal',
  'flow-step',
  'flow-decision',
  'flow-io',
  'flow-connector',
  'flow-offpage',
  'flow-subflow',
] as const;

export function findFlowchartStencil(id: string): StencilDefinition | undefined {
  return FLOWCHART_STENCILS.find((s) => s.id === id);
}

export const STREAM_TONE_OPTIONS: Array<{
  id: StreamTone;
  label: string;
  cssVar: string;
}> = [
  { id: 'blue', label: 'Primary (Blue)', cssVar: 'var(--cc-blue)' },
  { id: 'emerald', label: 'Success / Output (Emerald)', cssVar: 'var(--cc-emerald)' },
  { id: 'rose', label: 'Exception / Return (Rose)', cssVar: 'var(--cc-rose)' },
  { id: 'violet', label: 'Control / Policy (Violet)', cssVar: 'var(--cc-violet)' },
  { id: 'amber', label: 'Async / Event (Amber)', cssVar: 'var(--cc-amber)' },
  { id: 'cyan', label: 'Data (Cyan)', cssVar: 'var(--cc-cyan)' },
  { id: 'fuchsia', label: 'Security (Fuchsia)', cssVar: 'var(--cc-fuchsia)' },
];

export function createBlankDocument(): DiagramDocument {
  return {
    title: 'Untitled Architecture',
    systemTag: '',
    statusLabel: '',
    direction: 'LR',
    stageWidth: 1680,
    stageHeight: 920,
    overviewSummary:
      'Interactive architecture and animated data-flow diagram. Add components from the palette, connect ports to create live animated streams, or import a Mermaid (.mmd) or Blueprint (.md) file.',
    brand: { name: '', accent: '', logo: '' },
    zones: [],
    notesCards: [],
    nodes: [],
    edges: [],
    simulations: [],
  };
}

let uidCounter = 1;
export function nextUid(prefix: string): string {
  uidCounter += 1;
  return `${prefix}-${Date.now().toString(36).slice(-4)}-${uidCounter}`;
}

/** Find a stencil by id first, then by kind. */
export function findStencil(idOrKind: string): StencilDefinition | undefined {
  return STENCIL_CATALOG.find((s) => s.id === idOrKind) ?? STENCIL_CATALOG.find((s) => s.kind === idOrKind);
}

/** One stencil per kind (the first of each), for pickers that choose a kind rather than a look. */
export function kindStencils(): StencilDefinition[] {
  const seen = new Set<NodeKind>();
  return STENCIL_CATALOG.filter((s) => (seen.has(s.kind) ? false : (seen.add(s.kind), true)));
}

/** The four stencils most likely to follow a component of this kind on a wire (7.4). Falls back to the service stencils. */
export function likelyNext(kindOrStencilId: string): StencilDefinition[] {
  const ids = findStencil(kindOrStencilId)?.next ?? ['service', 'store', 'queue', 'cache'];
  return ids.map((id) => findStencil(id)).filter((s): s is StencilDefinition => Boolean(s));
}

export function createWireEdge(
  from: string,
  to: string,
  extra: Partial<Omit<DiagramEdge, 'id' | 'from' | 'to'>> = {},
): DiagramEdge {
  return {
    id: nextUid('edge'),
    from,
    to,
    sourcePort: 'auto',
    targetPort: 'auto',
    tone: 'blue',
    route: 'auto',
    label: '',
    animated: true,
    ...extra,
  };
}

export function createNodeFromStencil(
  kindOrStencilId: NodeKind | string,
  x: number,
  y: number,
  existingCount: number,
): DiagramNode {
  const stencil = findStencil(kindOrStencilId) ?? findFlowchartStencil(kindOrStencilId) ?? STENCIL_CATALOG[1];
  const kind = stencil.kind;
  const dims = getNodeDimensions(kind);
  const indexSuffix = existingCount + 1;
  const id = `${kind}-${indexSuffix}-${Math.random().toString(36).slice(2, 5)}`;
  const title = `${stencil.defaultTitle} ${indexSuffix}`;

  return {
    id,
    kind,
    accent: stencil.accent,
    icon: stencil.icon,
    title,
    subtitle: stencil.defaultSubtitle,
    eyebrow: stencil.eyebrow,
    footerLeft: stencil.footerLeft,
    chip: stencil.chip,
    zoneLabel: 'ARCHITECTURE STAGE',
    interfaceLabel: stencil.interfaceLabel,
    summary: `${title} (${stencil.defaultSubtitle}) processes data within the architecture flow.`,
    metrics: [
      { label: 'Component Type', value: stencil.paletteTitle },
      { label: 'Interface', value: stencil.interfaceLabel },
    ],
    code: JSON.stringify(
      {
        id,
        component: title,
        type: kind,
        status: 'ACTIVE',
      },
      null,
      2,
    ),
    x: Math.round(x / 16) * 16,
    y: Math.round(y / 16) * 16,
    width: dims.width,
    height: dims.height,
    ...(stencil.shape ? { shape: stencil.shape } : {}),
    ...(stencil.preset ?? {}),
  };
}

export function createSwimlaneZone(index: number, x: number): DiagramZone {
  const num = String(index + 1).padStart(2, '0');
  return {
    id: nextUid('zone'),
    number: num,
    title: `STAGE ${num}`,
    subtitle: 'Phase Group',
    x: Math.max(24, Math.round(x / 16) * 16),
    width: 320,
  };
}

/** A free text label (the Text tool): a note card with no border, background or items. The words are the title. */
export function createTextCard(x: number, y: number): DiagramNotesCard {
  return {
    id: nextUid('text'),
    title: 'Text',
    code: '',
    x: Math.max(24, Math.round(x)),
    y: Math.max(24, Math.round(y)),
    items: [],
    variant: 'text',
  };
}

export function createNotesCard(x: number, y: number): DiagramNotesCard {
  return {
    id: nextUid('notes'),
    title: 'ARCHITECTURE NOTES',
    code: 'SPEC-01',
    x: Math.max(24, Math.round(x / 16) * 16),
    y: Math.max(24, Math.round(y / 16) * 16),
    items: [
      { title: 'Rule 01', text: 'Document key architectural constraints or SLAs here.', icon: 'check' },
      { title: 'Rule 02', text: 'Select this card in Design Mode to customize items.', icon: 'bullet' },
    ],
  };
}
