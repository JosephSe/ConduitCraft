/** Standalone SVG picture of a diagram. No studio CSS or external assets. */
import {
  NOTES_EXPORT_FIRST_LINE,
  NOTES_EXPORT_ITEM_GAP,
  NOTES_EXPORT_LINE,
  clampTextWidth,
  notesCardWidth,
  notesExportHeight,
  notesExportLines,
  textFontSize,
  wrapNotesText,
} from '../core/notesSize';
import { stackOrder, stackZIndices, type StackItem } from '../core/stack';
import { describeDiagram } from '../core/describe';
import type { DiagramDocument, DiagramNode, DiagramNotesCard, DiagramStyle, StreamTone, SelectionTarget } from '../types';
import { relatedNodeIds, routeDiagramEdges } from '../core/layout';
import { queueCardText, streamLanes } from '../core/queues';
import {
  WIRE_BADGE_LINE_HEIGHT,
  WIRE_BADGE_PAD_Y,
  WIRE_BADGE_SINGLE_HEIGHT,
  WIRE_PROTOCOL_NAMES,
  layoutWireBadge,
} from '../core/wire';
import { cylinderPlate, drawnShape, flowchartShapePadding, nodeShapePlate, pipePlate, queueDrawsPipe, sanitizeIconImage, storeDrawsBucket, storeDrawsCylinder } from '../core/nodeStyle';
import {
  FLOWCHART_TITLE_FONT_SIZE,
  FLOWCHART_TITLE_FONT_WEIGHT,
  FLOWCHART_TITLE_LINE_PX,
  wrapFlowchartTitle,
} from '../core/flowchartText';
import { titleBlockSvg, type TitleBlock } from './titleBlock';
import { FLOWCHART_MARKER_BY_ID } from '../core/diagramKind';
import { ICON_STROKE, flowchartMarkerShapes, nodeIconShapes } from '../ui/icons';

export type SvgScheme = 'light' | 'dark';

/** The studio's colours for each scheme, resolved to plain values because an exported file has no stylesheet. */
interface Palette {
  transparentPlates?: boolean;
  canvas: string;
  surface: string;
  bandA: string;
  bandB: string;
  elevated: string;
  ink: string;
  secondary: string;
  muted: string;
  border: string;
  subtle: string;
  tone: Record<StreamTone, string>;
}

const PALETTES: Record<SvgScheme | DiagramStyle, Palette> = {
  light: {
    canvas: '#ECEFEE',
    surface: '#FFFFFF',
    bandA: '#FAFBFA',
    bandB: '#F3F5F4',
    elevated: '#F2F3F2',
    ink: '#15181C',
    secondary: '#565C64',
    muted: '#5C626A',
    border: '#D0D1D2',
    subtle: '#E5E6E6',
    tone: { blue: '#1d4ed8', emerald: '#047857', rose: '#be123c', violet: '#5b21b6', amber: '#b45309', cyan: '#0b7c9e', fuchsia: '#b5179e' },
  },
  // Diagram styles (Y1, 8.8). Blueprint is one ink on a cyanotype sheet; Print is black on white with colour on wires.
  blueprint: {
    transparentPlates: true,
    canvas: '#0b3a6b', surface: '#0b3a6b', bandA: 'rgba(255,255,255,0.05)', bandB: 'rgba(255,255,255,0.09)', elevated: '#134a82', ink: '#f4f8ff', secondary: '#d3e2f6', muted: '#b3cbea', border: '#f4f8ff', subtle: '#2a5a92',
    tone: { blue: '#f4f8ff', emerald: '#f4f8ff', rose: '#f4f8ff', violet: '#f4f8ff', amber: '#f4f8ff', cyan: '#f4f8ff', fuchsia: '#f4f8ff' },
  },
  print: {
    transparentPlates: true,
    canvas: '#ffffff', surface: '#ffffff', bandA: '#ffffff', bandB: '#ffffff', elevated: '#f3f3f3', ink: '#000000', secondary: '#222222', muted: '#444444', border: '#555555', subtle: '#dddddd',
    tone: { blue: '#1d4ed8', emerald: '#047857', rose: '#be123c', violet: '#5b21b6', amber: '#b45309', cyan: '#0b7c9e', fuchsia: '#b5179e' },
  },
  sketch: {
    canvas: '#fbf8f1', surface: '#fffdf8', bandA: '#fffdf8', bandB: '#f4efe3', elevated: '#f3efe4', ink: '#2b2a28', secondary: '#4a4843', muted: '#625f58', border: '#3d3b37', subtle: '#d9d4c6',
    tone: { blue: '#2f5fb3', emerald: '#2c7a58', rose: '#b23a4a', violet: '#6a4aa8', amber: '#a8651a', cyan: '#237f96', fuchsia: '#a4338f' },
  },
  dark: {
    canvas: '#1D1F21',
    surface: '#2A2C2F',
    bandA: '#25282B',
    bandB: '#212326',
    elevated: '#393B3E',
    ink: '#F2F3F1',
    secondary: '#B7BBBF',
    muted: '#92979C',
    border: '#555659',
    subtle: '#3F4144',
    tone: { blue: '#60a5fa', emerald: '#34d399', rose: '#fb7185', violet: '#a78bfa', amber: '#fbbf24', cyan: '#22d3ee', fuchsia: '#f0abfc' },
  },
};

/** Sketch (Y2): a fixed-seed displacement filter wobbles every stroke the same way each time. */
export const ROUGH_FILTER = '<filter id="cc-rough" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="7"/><feDisplacementMap in="SourceGraphic" scale="3.5"/></filter>';

/** Blueprint (Y1) has one ink, so wires are told apart by dash pattern, the same patterns the canvas uses. */
const BLUEPRINT_DASH: Partial<Record<StreamTone, string>> = {
  emerald: '10 5', rose: '2 5', violet: '12 4 2 4', amber: '18 6', cyan: '6 3 1 3 1 3', fuchsia: '3 3',
};

const SANS = 'ui-sans-serif, system-ui, sans-serif';
const FLOWCHART_FONT = "'Instrument Sans', ui-sans-serif, system-ui, sans-serif";
const MAP_FONT = "'Bricolage Grotesque', 'Instrument Sans', ui-sans-serif, system-ui, sans-serif";
const MONO = 'ui-monospace, SFMono-Regular, Menlo, monospace';

/** `amount` (0 to 1) of colour `a` over colour `b`, both as #rrggbb. */
function mix(a: string, b: string, amount: number): string {
  const parse = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [ar, ag, ab] = parse(a);
  const [br, bg, bb] = parse(b);
  const channel = (x: number, y: number) => Math.round(x * amount + y * (1 - amount)).toString(16).padStart(2, '0');
  return `#${channel(ar, br)}${channel(ag, bg)}${channel(ab, bb)}`;
}

function escapeXml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** The outline of a node. Something someone else runs gets a dashed stroke and a small EXTERNAL label (K7). */
function nodeOutline(node: DiagramNode, pal: Palette, isSelected = false, direction: 'LR' | 'TD' = 'LR'): string {
  const outline = nodeOutlineBase(node, pal, isSelected, direction);
  if (!node.external) return outline;
  const dashed = outline.replace(/ stroke-width="/g, ' stroke-dasharray="6 4" stroke-width="');
  const label = `<text x="${node.x + node.width - 14}" y="${node.y - 6}" text-anchor="end" font-family="${SANS}" font-size="11" font-weight="600" fill="${pal.muted}">External</text>`;
  return dashed + label;
}

function statusBadgeSvg(node: DiagramNode, pal: Palette): string {
  if (!node.status) return '';
  const label = node.status === 'at-risk' ? 'At Risk' : node.status.charAt(0).toUpperCase() + node.status.slice(1);
  const dotColor =
    node.status === 'live'
      ? pal.tone.emerald
      : node.status === 'planned'
        ? pal.tone.blue
        : node.status === 'at-risk'
          ? pal.tone.amber
          : pal.muted;
  const w = Math.round(label.length * 6.5 + 22);
  const bx = node.external ? node.x + 12 : node.x + node.width - w - 12;
  const by = node.y - 9;
  return `<g><rect x="${bx}" y="${by}" width="${w}" height="18" rx="9" fill="${pal.surface}" stroke="${pal.border}" stroke-width="1"/><circle cx="${bx + 9}" cy="${by + 9}" r="3" fill="${dotColor}"/><text x="${bx + 16}" y="${by + 12.5}" font-family="${SANS}" font-size="10" font-weight="600" fill="${pal.ink}">${escapeXml(label)}</text></g>`;
}

function nodeOutlineBase(node: DiagramNode, pal: Palette, isSelected = false, direction: 'LR' | 'TD' = 'LR'): string {
  const { x, y, width, height } = node;
  const shape = drawnShape(node.kind, node.shape) || 'card';
  const accent = pal.tone[node.accent] || pal.tone.blue;
  const strokeColor = isSelected ? accent : pal.border;
  const strokeWidth = isSelected ? '2.75' : '1.75';
  const tinted = node.kind === 'core' || node.kind === 'gate' || node.kind === 'store';
  const fill = pal.transparentPlates ? 'none' : tinted ? mix(accent, pal.surface, 0.09) : pal.surface;
  if (storeDrawsCylinder(node.kind, node.shape)) {
    const c = cylinderPlate(width, height, storeDrawsBucket(node.kind, node.shape));
    const body = pal.transparentPlates ? 'none' : mix(accent, pal.surface, 0.16);
    const lid = pal.transparentPlates ? 'none' : mix(accent, pal.surface, 0.07);
    return (
      `<g transform="translate(${x} ${y})"><path d="${c.body}" fill="${body}" stroke="${strokeColor}" stroke-width="${strokeWidth}" stroke-linejoin="round"/>` +
      `<ellipse cx="${c.cx}" cy="${c.cy}" rx="${c.rx}" ry="${c.ry}" fill="${lid}" stroke="${strokeColor}" stroke-width="${strokeWidth}"/></g>`
    );
  }
  if (queueDrawsPipe(node.kind, node.shape)) {
    const p = pipePlate(width, height, streamLanes(node));
    const body = pal.transparentPlates ? 'none' : mix(accent, pal.surface, 0.1);
    const cap = pal.transparentPlates ? 'none' : mix(accent, pal.surface, 0.2);
    return (
      `<g transform="translate(${x} ${y})"><path d="${p.body}" fill="${body}" stroke="${strokeColor}" stroke-width="${strokeWidth}" stroke-linejoin="round"/>` +
      (p.lanes ? `<path d="${p.lanes}" fill="none" stroke="${strokeColor}" stroke-width="1" opacity="0.4"/>` : '') +
      `<ellipse cx="${p.cx}" cy="${p.cy}" rx="${p.rx}" ry="${p.ry}" fill="${cap}" stroke="${strokeColor}" stroke-width="${strokeWidth}"/></g>`
    );
  }
  const common = `fill="${fill}" stroke="${strokeColor}" stroke-width="${strokeWidth}"`;
  let outline = '';
  if (shape === 'diamond') {
    const points = `${x + width / 2},${y} ${x + width},${y + height / 2} ${x + width / 2},${y + height} ${x},${y + height / 2}`;
    outline = `<polygon points="${points}" ${common}/>`;
    if (isSelected) {
      const pad = 4;
      const ringPoints = `${x + width / 2},${y - pad} ${x + width + pad},${y + height / 2} ${x + width / 2},${y + height + pad} ${x - pad},${y + height / 2}`;
      outline += `<polygon points="${ringPoints}" fill="none" stroke="${strokeColor}" stroke-width="2" stroke-opacity="0.45"/>`;
    }
    return outline;
  }
  if (shape === 'hexagon') {
    const points = [
      [x + width * 0.22, y],
      [x + width * 0.78, y],
      [x + width, y + height / 2],
      [x + width * 0.78, y + height],
      [x + width * 0.22, y + height],
      [x, y + height / 2],
    ]
      .map(([px, py]) => `${px},${py}`)
      .join(' ');
    outline = `<polygon points="${points}" ${common}/>`;
    if (isSelected) {
      const pad = 4;
      const ringPoints = [
        [x + width * 0.22, y - pad],
        [x + width * 0.78, y - pad],
        [x + width + pad, y + height / 2],
        [x + width * 0.78, y + height + pad],
        [x + width * 0.22, y + height + pad],
        [x - pad, y + height / 2],
      ]
        .map(([px, py]) => `${px},${py}`)
        .join(' ');
      outline += `<polygon points="${ringPoints}" fill="none" stroke="${strokeColor}" stroke-width="2" stroke-opacity="0.45"/>`;
    }
    return outline;
  }
  if (shape === 'circle') {
    const cx = x + width / 2;
    const cy = y + height / 2;
    const rx = Math.max(1, width / 2 - 1.25);
    const ry = Math.max(1, height / 2 - 1.25);
    outline = `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" ${common}/>`;
    if (isSelected) {
      outline += `<ellipse cx="${cx}" cy="${cy}" rx="${rx + 4}" ry="${ry + 4}" fill="none" stroke="${strokeColor}" stroke-width="2" stroke-opacity="0.45"/>`;
    }
    return outline;
  }
  const plate = nodeShapePlate(shape, width, height, direction);
  if (plate) {
    const geom =
      plate.kind === 'path'
        ? `<path d="${plate.d}" ${common} stroke-linejoin="round"/>`
        : plate.kind === 'polygon'
          ? `<polygon points="${plate.points}" ${common} stroke-linejoin="round"/>`
          : '';
    const halo = isSelected
      ? plate.kind === 'path'
        ? `<path d="${plate.d}" fill="none" stroke="${strokeColor}" stroke-width="6" stroke-opacity="0.25" stroke-linejoin="round"/>`
        : plate.kind === 'polygon'
          ? `<polygon points="${plate.points}" fill="none" stroke="${strokeColor}" stroke-width="6" stroke-opacity="0.25" stroke-linejoin="round"/>`
          : ''
      : '';
    return `<g transform="translate(${x} ${y})">${geom}${halo}</g>`;
  }
  const rx =
    shape === 'pill' ? Math.min(width, height) / 2 : shape === 'rounded' ? 28 : 18;
  outline = `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${rx}" ${common}/>`;
  if (isSelected) {
    outline += `<rect x="${x - 4}" y="${y - 4}" width="${width + 8}" height="${height + 8}" rx="${rx + 4}" fill="none" stroke="${strokeColor}" stroke-width="2" stroke-opacity="0.45"/>`;
  }
  return outline;
}

/** Width of `text` set in a monospace face at `size`, close enough to size a chip around it. */
function monoWidth(text: string, size: number): number {
  return Math.ceil(text.length * size * 0.6);
}

function chipMarkup(text: string, right: number, midY: number, pal: Palette): string {
  const w = monoWidth(text, 11) + 14;
  return `<rect x="${right - w}" y="${midY - 10}" width="${w}" height="20" rx="6" fill="${pal.elevated}" stroke="${pal.subtle}"/><text x="${right - w / 2}" y="${midY + 4}" text-anchor="middle" font-family="${SANS}" font-size="11" fill="${pal.secondary}">${escapeXml(text)}</text>`;
}

/** Icon in a tinted square, or the node's own picture. `size` is the square's side. */
function iconMarkup(node: DiagramNode, x: number, y: number, size: number, pal: Palette): string {
  const image = sanitizeIconImage(node.iconImage);
  if (image) {
    return `<image x="${x}" y="${y}" width="${size}" height="${size}" href="${escapeXml(image)}" xlink:href="${escapeXml(image)}"/>`;
  }
  const color = pal.tone[node.accent] || pal.tone.blue;
  const glyph = Math.round(size * 0.6);
  const offset = (size - glyph) / 2;
  return `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="8" fill="${mix(color, pal.surface, 0.14)}"/><g transform="translate(${x + offset} ${y + offset}) scale(${glyph / 24})" fill="none" stroke="${color}" stroke-width="${ICON_STROKE}" stroke-linecap="round" stroke-linejoin="round">${nodeIconShapes(node.icon)}</g>`;
}

const CENTERED = new Set([
  'circle',
  'diamond',
  'hexagon',
  'trapezoid',
  'asymmetric',
  'parallelogram',
  'offpage',
  'document',
  'delay',
  'manual-input',
]);

/** Text of a node drawn inside a circle, diamond or hexagon: centred, stacked, no icon box. */
function centeredText(node: DiagramNode, pal: Palette): string {
  const cx = node.x + node.width / 2;
  const lines: Array<{ text: string; size: number; weight: number; color: string; mono?: boolean; gap: number }> = [];
  if (node.eyebrow) lines.push({ text: node.eyebrow, size: 11, weight: 600, color: pal.muted, mono: true, gap: 14 });
  lines.push({ text: node.title, size: 16, weight: 700, color: pal.ink, gap: 22 });
  if (node.subtitle) lines.push({ text: node.subtitle, size: 12, weight: 400, color: pal.secondary, gap: 18 });
  const foot = [node.footerLeft, queueCardText(node).chip].filter(Boolean).join('  ·  ');
  if (foot) lines.push({ text: foot, size: 11, weight: 400, color: pal.muted, mono: true, gap: 16 });
  const total = lines.reduce((sum, line) => sum + line.gap, 0);
  let y = node.y + node.height / 2 - total / 2;
  return lines
    .map((line) => {
      y += line.gap;
      return `<text x="${cx}" y="${y - 5}" text-anchor="middle" font-family="${line.mono ? MONO : SANS}" font-size="${line.size}" font-weight="${line.weight}" fill="${line.color}">${escapeXml(line.text)}</text>`;
    })
    .join('');
}

function actorMarkup(node: DiagramNode, pal: Palette): string {
  const color = pal.tone[node.accent] || pal.tone.blue;
  const cx = node.x + node.width / 2;
  const figureH = Math.min(78, node.height - 40);
  const scale = figureH / 82;
  const fx = cx - 35 * scale;
  const fy = node.y + 4;
  const captionY = fy + figureH + 22;
  const caption = escapeXml(node.title);
  const w = Math.max(60, caption.length * 7 + 20);
  const role = node.subtitle ? `<text x="${cx}" y="${captionY + 14}" text-anchor="middle" font-family="${SANS}" font-size="11" fill="${pal.secondary}">${escapeXml(node.subtitle)}</text>` : '';
  const image = sanitizeIconImage(node.iconImage);
  const figure = image
    ? `<image x="${cx - 38}" y="${fy}" width="76" height="${figureH}" href="${escapeXml(image)}" xlink:href="${escapeXml(image)}" preserveAspectRatio="xMidYMid meet"/>`
    : `<g transform="translate(${fx} ${fy}) scale(${scale})" fill="${pal === PALETTES.blueprint ? 'none' : pal.canvas}" stroke="${color}" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="35" cy="18" r="12.5"/><path d="M 14 74 C 14 53 22.5 38 35 38 C 47.5 38 56 53 56 74 C 56 77.5 53 79.5 49 79.5 H 21 C 17 79.5 14 77.5 14 74 Z"/></g>`;
  return `${figure}<rect x="${cx - w / 2}" y="${captionY - 16}" width="${w}" height="${node.subtitle ? 36 : 24}" rx="10" fill="${pal.surface}" stroke="${pal.border}"/><text x="${cx}" y="${captionY}" text-anchor="middle" font-family="${SANS}" font-size="15" font-weight="700" fill="${pal.ink}">${caption}</text>${role}`;
}

function flowchartMarkersSvg(node: DiagramNode, pal: Palette, isPrint: boolean): string {
  const markers = node.markers;
  if (!markers?.length) return '';
  const size = 22;
  const gap = 3;
  const topOffset = node.shape === 'diamond' ? 4 : node.shape === 'manual-input' ? -6 : -11;
  const rightOffset =
    node.shape === 'pill' || node.shape === 'diamond' || node.shape === 'delay'
      ? 14
      : node.shape === 'circle'
        ? 4
        : node.shape === 'offpage'
          ? 6
          : node.shape === 'parallelogram'
            ? 16
            : node.shape === 'hexagon'
              ? 18
              : node.shape === 'trapezoid'
                ? 12
                : node.shape === 'manual-input'
                  ? 10
                  : 8;
  const totalW = markers.length * size + (markers.length - 1) * gap;
  const startX = node.x + node.width - rightOffset - totalW;
  const by = node.y + topOffset;
  const bg = isPrint ? '#ffffff' : pal.surface;
  return markers
    .map((marker, idx) => {
      const meta = FLOWCHART_MARKER_BY_ID[marker];
      if (!meta) return '';
      const tone = isPrint ? pal.ink : pal.tone[meta.tone] || pal.ink;
      const stroke = isPrint ? pal.border : mix(tone, pal.border, 0.55);
      const bx = startX + idx * (size + gap);
      return `<g><circle cx="${bx + 11}" cy="${by + 11}" r="11" fill="${bg}" stroke="${stroke}" stroke-width="1.5"/><g transform="translate(${bx + 5} ${by + 5}) scale(0.5)" fill="none" stroke="${tone}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">${flowchartMarkerShapes(marker)}</g></g>`;
    })
    .join('');
}

function flowchartPlate(
  node: DiagramNode,
  pal: Palette,
  isSelected: boolean,
  direction: 'LR' | 'TD',
  isPrint: boolean,
  opacityAttr: string,
): string {
  const cx = node.x + node.width / 2;
  const pad = flowchartShapePadding(node.shape, node.width, node.height);
  const maxW = Math.max(24, node.width - pad.left - pad.right - 3);
  const lines = wrapFlowchartTitle(node.title, maxW);
  const lineStep = FLOWCHART_TITLE_LINE_PX;
  const showSub = Boolean(node.subtitle) && node.height >= 68;
  const centerY = node.y + node.height / 2 - (showSub ? 8 : 0);
  const firstY = Math.round((centerY - ((lines.length - 1) * lineStep) / 2 + 5) * 10) / 10;
  const titleBody =
    lines.length === 1
      ? escapeXml(lines[0])
      : lines
          .map((line, idx) => `<tspan x="${cx}" y="${Math.round((firstY + idx * lineStep) * 10) / 10}">${escapeXml(line)}</tspan>`)
          .join('');
  const titleEl = `<text x="${cx}" y="${firstY}" text-anchor="middle" font-family="${FLOWCHART_FONT}" font-size="${FLOWCHART_TITLE_FONT_SIZE}" font-weight="${FLOWCHART_TITLE_FONT_WEIGHT}" fill="${pal.ink}">${titleBody}</text>`;
  const subY = Math.round((firstY + (lines.length - 1) * lineStep + 16) * 10) / 10;
  const sub = showSub
    ? `<text x="${cx}" y="${subY}" text-anchor="middle" font-family="${FLOWCHART_FONT}" font-size="12" fill="${pal.secondary}">${escapeXml(node.subtitle)}</text>`
    : '';
  const mark =
    node.shape === 'diamond' && !node.title.trim().endsWith('?')
      ? `<text x="${cx}" y="${node.y + 18}" text-anchor="middle" font-family="${MAP_FONT}" font-size="11" fill="${pal.muted}">?</text>`
      : '';
  const rule =
    node.shape === 'card'
      ? `<rect x="${node.x + 5}" y="${node.y + 5}" width="${node.width - 10}" height="${node.height - 10}" rx="8" fill="none" stroke="${pal.border}" stroke-width="1"/>`
      : '';
  return `<g${opacityAttr}>${nodeOutline(node, pal, isSelected, direction)}${rule}${mark}${titleEl}${sub}${flowchartMarkersSvg(node, pal, isPrint)}</g>`;
}

function nodeMarkup(
  node: DiagramNode,
  pal: Palette,
  selection?: SelectionTarget,
  related?: Set<string>,
  spotlight = false,
  direction: 'LR' | 'TD' = 'LR',
  isPrint = false,
  flowchart = false,
): string {
  const isSelected = selection?.type === 'multi' && selection.ids.includes(node.id);
  const isRelated = Boolean(related?.has(node.id));
  const isDimmed = spotlight && !isSelected && !isRelated;
  const opacityAttr = isDimmed ? ' opacity="0.28"' : '';
  const statusBadge = statusBadgeSvg(node, pal);

  if (flowchart) {
    return flowchartPlate(node, pal, isSelected, direction, isPrint, opacityAttr);
  }

  if (node.kind === 'actor') {
    return `<g${opacityAttr}>${actorMarkup(node, pal)}${statusBadge}</g>`;
  }
  const cylinder = storeDrawsCylinder(node.kind, node.shape);
  if (cylinder || CENTERED.has(drawnShape(node.kind, node.shape) ?? '')) {
    // The canvas hides a drum's eyebrow and icon, so its text is just the title, subtitle and footer.
    const text = cylinder ? { ...node, eyebrow: '', y: node.y + 10, height: node.height - 10 } : node;
    return `<g${opacityAttr}>${nodeOutline(node, pal, isSelected, direction)}${centeredText(text, pal)}${statusBadge}</g>`;
  }

  // A pipe keeps its text clear of the rounded ends and the outlet cap.
  const outlineNode = node;
  if (queueDrawsPipe(node.kind, node.shape)) {
    const rx = pipePlate(node.width, node.height).rx;
    // The studio hides the subtitle inside a pipe, so the export does too.
    node = { ...node, x: node.x + rx, width: node.width - 3 * rx, subtitle: '' };
  }
  // The 112-high cache and scheduler cards drop the subtitle so the footer chip fits, as the studio does.
  if (node.kind === 'cache' || node.kind === 'scheduler') node = { ...node, subtitle: '' };
  const { x, y, width, height } = node;
  const isClient = node.kind === 'client';
  const right = x + width - 16;
  const titleSize = isClient ? 15 : node.kind === 'core' || node.kind === 'gate' || node.kind === 'store' ? 20 : 18;
  const iconSize = isClient ? 28 : 32;
  const topMid = y + 14 + iconSize / 2;
  // The corner holds the eyebrow, or on a client the chip.
  const corner = isClient
    ? node.chip
      ? chipMarkup(node.chip, right, topMid, pal)
      : ''
    : node.eyebrow
      ? `<text x="${right}" y="${topMid + 4}" text-anchor="end" font-family="${SANS}" font-size="11" font-weight="600" fill="${pal.muted}">${escapeXml(node.eyebrow)}</text>`
      : '';
  const titleY = y + 14 + iconSize + 26;
  const card = queueCardText(node);
  const hasFooter = !isClient && (card.footer || card.chip) && height >= titleY - y + (node.subtitle ? 22 : 0) + 38;
  const footerMid = y + height - 22;
  const footer = hasFooter
    ? `<line x1="${x + 16}" y1="${y + height - 40}" x2="${right}" y2="${y + height - 40}" stroke="${pal.subtle}"/>` +
      (card.footer
        ? `<text x="${x + 16}" y="${footerMid + 4}" font-family="${MONO}" font-size="11" fill="${pal.muted}">${escapeXml(card.footer)}</text>`
        : '') +
      (card.chip ? chipMarkup(card.chip, right, footerMid, pal) : '')
    : '';
  const sub = node.subtitle
    ? `<text x="${x + 16}" y="${titleY + 22}" font-family="${SANS}" font-size="12.5" fill="${pal.secondary}">${escapeXml(node.subtitle)}</text>`
    : '';

  return [
    `<g${opacityAttr}>`,
    nodeOutline(outlineNode, pal, isSelected, direction),
    iconMarkup(node, x + 14, y + 14, iconSize, pal),
    corner,
    `<text x="${x + 16}" y="${titleY}" font-family="${SANS}" font-size="${titleSize}" font-weight="700" fill="${pal.ink}">${escapeXml(node.title)}</text>`,
    sub,
    footer,
    statusBadge,
    `</g>`,
  ].join('');
}

/** The document's colour legend as a small card in the bottom-left corner (F-26). Empty without a legend. */
function legendMarkup(doc: DiagramDocument, height: number, pal: Palette): string {
  const entries = doc.legend ?? [];
  if (!entries.length) return '';
  const rowHeight = 22;
  const boxHeight = 34 + entries.length * rowHeight;
  const y = Math.max(8, height - boxHeight - 16);
  const rows = entries
    .map((entry, i) => {
      const cy = y + 40 + i * rowHeight;
      const text = entry.description ? `${entry.label} — ${entry.description}` : entry.label;
      return `<circle cx="34" cy="${cy - 4}" r="5" fill="${pal.tone[entry.tone]}"/><text x="48" y="${cy}" font-family="${SANS}" font-size="12" fill="${pal.secondary}">${escapeXml(text)}</text>`;
    })
    .join('');
  return `<g><rect x="16" y="${y}" width="280" height="${boxHeight}" rx="12" fill="${pal.surface}" stroke="${pal.border}"/><text x="28" y="${y + 20}" font-family="${SANS}" font-size="11" font-weight="700" fill="${pal.tone.blue}">Legend</text>${rows}</g>`;
}

export function renderDiagramSvg(
  doc: DiagramDocument,
  frame?: { dashOffset: number },
  selection?: SelectionTarget,
  scheme: SvgScheme = 'light',
  block?: TitleBlock | null,
): string {
  const pal = PALETTES[doc.style ?? scheme];
  const width = Math.max(1, doc.stageWidth);
  const height = Math.max(1, doc.stageHeight);
  const routed = routeDiagramEdges(doc);

  const isMulti = selection?.type === 'multi';
  const selectedNodes = new Set(isMulti ? selection.ids : []);
  const multiEdges = new Set(isMulti ? (selection.edgeIds ?? []) : []);
  const excludedEdges = new Set(isMulti ? (selection.excludedEdgeIds ?? []) : []);
  const selectedZones = new Set(isMulti ? (selection.zoneIds ?? []) : []);
  const selectedNotes = new Set(isMulti ? (selection.notesIds ?? []) : []);

  const hasEdges = multiEdges.size > 0;
  const spotlight =
    isMulti &&
    (selectedNodes.size > 0 || hasEdges) &&
    (selectedNodes.size > 1 || hasEdges || excludedEdges.size > 0);
  const related = spotlight ? relatedNodeIds(doc, selection.ids) : new Set<string>();

  const markers = (Object.keys(pal.tone) as StreamTone[])
    .map(
      (tone) =>
        `<marker id="arrow-${tone}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="${pal.tone[tone]}"/></marker>`,
    )
    .join('');

  const frames = [...(doc.frames ?? [])]
    .sort((a, b) => b.width * b.height - a.width * a.height)
    .map((f) => {
      const color = pal.tone[f.tone];
      // A 1 px outline, a light tint, and the title on a tab that breaks the top-left corner (8.1).
      const tabWidth = Math.min(f.width - 24, Math.round(f.title.length * 7 + 20));
      return `<g><rect x="${f.x}" y="${f.y}" width="${f.width}" height="${f.height}" rx="10" fill="${color}" fill-opacity="0.06" stroke="${color}" stroke-width="1"/><rect x="${f.x + 12}" y="${f.y - 12}" width="${tabWidth}" height="24" rx="8" fill="${pal.surface}" stroke="${color}" stroke-width="1"/><text x="${f.x + 22}" y="${f.y + 4}" font-family="${SANS}" font-size="12" font-weight="700" fill="${color}">${escapeXml(f.title)}</text></g>`;
    })
    .join('');

  const zones = doc.zones
    .map((zone, i) => {
      const isSel = isMulti && selectedZones.has(zone.id);
      const strokeAttr = isSel
        ? ` stroke="${pal.tone.blue}" stroke-width="2.5"`
        : doc.style === 'print'
          ? ` stroke="${pal.subtle}" stroke-width="1"`
          : '';
      const sub = zone.subtitle
        ? `<text x="${zone.x + zone.width - 20}" y="34" text-anchor="end" font-family="${SANS}" font-size="12" fill="${pal.muted}">${escapeXml(zone.subtitle)}</text>`
        : '';
      return `<g><rect x="${zone.x + 4}" y="0" width="${Math.max(0, zone.width - 8)}" height="${zone.height ?? height}" rx="28" fill="${i % 2 === 0 ? pal.bandA : pal.bandB}"${strokeAttr}/><text x="${zone.x + 20}" y="34" font-family="${MAP_FONT}" font-size="17" font-weight="700" fill="${pal.ink}"><tspan font-weight="300" fill="${pal.muted}">${escapeXml(zone.number)}</tspan> ${escapeXml(zone.title)}</text>${sub}</g>`;
    })
    .join('');

  const noteMarkup = (card: DiagramNotesCard): string => {
    // Callouts are drawn by the picture exports, which copy the canvas; the plain vector file leaves them out.
    if (card.variant === 'callout') return '';
    const isSel = isMulti && selectedNotes.has(card.id);
    if (card.variant === 'text') {
      // The canvas draws the words 4px down and 8px in, on a 1.3 line, wrapped inside the width when it has one.
      const size = textFontSize(card);
      const fill = card.color ? pal.tone[card.color] : pal.ink;
      const width = clampTextWidth(card.width);
      const lines = width === undefined ? [card.title] : wrapNotesText(card.title, (width - 16) / (size * 0.56));
      const lineH = Math.round(size * 1.3);
      const first = card.y + 4 + Math.round(size * 1.05);
      const tspans = lines
        .map((line, i) => `<tspan x="${card.x + 8}" y="${first + i * lineH}">${escapeXml(line)}</tspan>`)
        .join('');
      return `<text font-family="${SANS}" font-size="${size}" font-weight="600" fill="${fill}">${tspans}</text>`;
    }
    const stroke = isSel ? ` stroke="${pal.tone.blue}" stroke-width="2.5"` : ` stroke="${pal.border}"`;
    // The card keeps its width and grows or shrinks with its wrapped items.
    const boxHeight = notesExportHeight(card);
    const w = notesCardWidth(card);
    let lineY = card.y + NOTES_EXPORT_FIRST_LINE;
    const items = notesExportLines(card)
      .map((lines) => {
        const tspans = lines
          .map((line, i) => `<tspan x="${card.x + 18}" y="${lineY + i * NOTES_EXPORT_LINE}">${escapeXml(line)}</tspan>`)
          .join('');
        lineY += lines.length * NOTES_EXPORT_LINE + NOTES_EXPORT_ITEM_GAP;
        return `<text font-family="${SANS}" font-size="12" fill="${pal.secondary}">${tspans}</text>`;
      })
      .join('');
    // A sheet with a folded top-right corner (8.1), sans throughout.
    const { x, y } = card;
    const outline = `M${x} ${y}H${x + w - 18}L${x + w} ${y + 18}V${y + boxHeight}H${x}Z`;
    const fold = `<path d="M${x + w - 18} ${y}V${y + 18}H${x + w}" fill="${pal.border}" fill-opacity="0.35" stroke="${pal.border}"/>`;
    return `<g><path d="${outline}" fill="${pal.surface}"${stroke}/>${fold}<text x="${x + 18}" y="${y + 28}" font-family="${SANS}" font-size="13" font-weight="600" fill="${pal.ink}">${escapeXml(card.title)}</text>${items}</g>`;
  };

  const isPrint = doc.style === 'print';
  const casingStroke = doc.style === 'blueprint' || isPrint ? pal.canvas : pal.bandA;
  const edgeLabels: string[] = [];
  const wires = routed
    .map((edge) => {
      // Parallel wires between the same pair are drawn apart by their lane offset; the label is already placed.
      const lane =
        edge.laneOffset && (edge.laneOffset[0] || edge.laneOffset[1])
          ? ` transform="translate(${edge.laneOffset[0]}, ${edge.laneOffset[1]})"`
          : '';
      const color = pal.tone[edge.tone] || pal.tone.blue;
      const touches = selectedNodes.has(edge.from) || selectedNodes.has(edge.to);
      const isExplicit = multiEdges.has(edge.id);
      const isExcluded = excludedEdges.has(edge.id);
      const active = isMulti ? (touches || isExplicit) && !isExcluded : true;
      const isSel = isMulti && isExplicit && !isExcluded;
      const wireOpacity = isMulti && spotlight && !active ? ' opacity="0.16"' : '';
      const strokeWidth = isSel ? '3.5' : isPrint ? '2.5' : active && isMulti ? '3.25' : '3';
      const roundCaps = ' stroke-linecap="round" stroke-linejoin="round"';
      const casing = `<path${lane} d="${edge.pathD}" fill="none" stroke="${casingStroke}" stroke-width="${Number(strokeWidth) + 5}"${roundCaps}/>`;
      const glow = isSel
        ? `<path${lane} d="${edge.pathD}" fill="none" stroke="${color}" stroke-width="12" stroke-opacity="0.32"${roundCaps}/>`
        : '';

      if (edge.label && edge.badgePos) {
        const [bx, by] = edge.badgePos;
        const lines = edge.badgeLines && edge.badgeLines.length > 0 ? edge.badgeLines : [edge.label];
        const fallback = layoutWireBadge(edge.label);
        const w = Math.round(edge.badgeWidth ?? fallback.width);
        const h = Math.round(
          edge.badgeHeight ??
            (lines.length <= 1 ? WIRE_BADGE_SINGLE_HEIGHT : lines.length * WIRE_BADGE_LINE_HEIGHT + WIRE_BADGE_PAD_Y * 2),
        );
        const formatLine = (line: string, isFirst: boolean): string => {
          if (isFirst && edge.protocol) {
            const protoName = WIRE_PROTOCOL_NAMES[edge.protocol];
            if (line === protoName || line.startsWith(`${protoName} · `)) {
              const rest = line.slice(protoName.length);
              return `<tspan font-family="${MONO}" font-weight="500" fill="${color}">${escapeXml(protoName)}</tspan>${escapeXml(rest)}`;
            }
          }
          return escapeXml(line);
        };
        const textEl =
          lines.length <= 1
            ? `<text x="${bx}" y="${by + 4}" text-anchor="middle" font-family="${SANS}" font-size="11" font-weight="500" fill="${pal.ink}">${formatLine(lines[0], true)}</text>`
            : (() => {
                const firstY = by - ((lines.length - 1) * WIRE_BADGE_LINE_HEIGHT) / 2 + 4;
                const spans = lines
                  .map(
                    (line, idx) =>
                      `<tspan x="${bx}" y="${Math.round((firstY + idx * WIRE_BADGE_LINE_HEIGHT) * 10) / 10}">${formatLine(line, idx === 0)}</tspan>`,
                  )
                  .join('');
                return `<text text-anchor="middle" font-family="${SANS}" font-size="11" font-weight="500" fill="${pal.ink}">${spans}</text>`;
              })();
        edgeLabels.push(
          `<g${wireOpacity}><rect x="${bx - w / 2}" y="${by - h / 2}" width="${w}" height="${h}" rx="7" fill="${pal.surface}" stroke="${pal.border}" stroke-width="1"/>${textEl}</g>`,
        );
      }
      const isBoth = edge.flow === 'both';
      if (isBoth) {
        const dash1 =
          frame && edge.animated !== false
            ? ` stroke-dasharray="6 16" stroke-dashoffset="${frame.dashOffset}"`
            : '';
        const dash2 =
          frame && edge.animated !== false
            ? ` stroke-dasharray="6 16" stroke-dashoffset="${-frame.dashOffset}"`
            : '';
        const stream2 =
          frame && edge.animated !== false
            ? `<path${lane} d="${edge.pathD}" fill="none" stroke="${color}" stroke-width="${strokeWidth}"${roundCaps}${dash2}/>`
            : '';
        return `<g${wireOpacity}>${casing}${glow}<path${lane} d="${edge.pathD}" fill="none" stroke="${color}" stroke-width="${strokeWidth}"${roundCaps}${dash1}/>${stream2}</g>`;
      }
      const dash =
        frame && edge.animated !== false
          ? ` stroke-dasharray="8 10" stroke-dashoffset="${frame.dashOffset}"`
          : doc.style === 'blueprint' && BLUEPRINT_DASH[edge.tone]
            ? ` stroke-dasharray="${BLUEPRINT_DASH[edge.tone]}"`
            : edge.sync === 'async'
              ? ' stroke-dasharray="6 6.9"'
              : '';
      const stop = `<circle${lane} cx="${edge.startPoint[0]}" cy="${edge.startPoint[1]}" r="3.6" fill="${pal.surface}" stroke="${color}" stroke-width="1.8"/>`;
      return `<g${wireOpacity}>${casing}${glow}<path${lane} d="${edge.pathD}" fill="none" stroke="${color}" stroke-width="${strokeWidth}"${roundCaps}${dash} marker-end="url(#arrow-${edge.tone})"/>${stop}</g>`;
    })
    .join('');

  // One front-to-back order for components, notes and text, as on the canvas: notes under every component sit
  // under the wires; from the lowest component up, everything is drawn in stack order above them.
  const zIndex = stackZIndices(doc);
  const drawn = (s: StackItem) =>
    s.kind === 'node' ? nodeMarkup(s.item, pal, selection, related, spotlight, doc.direction, isPrint, doc.diagramKind === 'flowchart') : noteMarkup(s.item);
  const stack = stackOrder(doc);
  const notes = stack.filter((s) => zIndex.get(s.item.id) === undefined).map(drawn).join('');
  const nodes = stack.filter((s) => zIndex.get(s.item.id) !== undefined).map(drawn).join('');
  const wireLabels = edgeLabels.length ? `<g id="wire-labels">${edgeLabels.join('')}</g>` : '';

  const legend = legendMarkup(doc, height, pal);

  const rough = (body: string): string => (doc.style === 'sketch' ? `<g filter="url(#cc-rough)">${body}</g>` : body);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-stretch="88%" role="img" aria-labelledby="diagram-title diagram-desc">
  <title id="diagram-title">${escapeXml(doc.title.trim() || 'Untitled diagram')}</title>
  <desc id="diagram-desc">${escapeXml(describeDiagram(doc))}</desc>
  <defs>${markers}${doc.style === 'sketch' ? ROUGH_FILTER : ''}</defs>
  <rect width="100%" height="100%" fill="${pal.canvas}"/>
  ${rough(`${frames}
  ${zones}
  ${notes}
  ${wires}
  ${nodes}`)}
  ${wireLabels}
  ${legend}
  ${block ? titleBlockSvg(block, width, height, doc.style === 'blueprint' ? 'dark' : isPrint || doc.style === 'sketch' ? 'light' : scheme) : ''}
</svg>`;
}

export interface PngExportEstimate {
  scale: number;
  width: number;
  height: number;
  bytes: number;
  formattedSize: string;
  summary: string;
}

/**
 * Calculates PNG export dimensions and estimated compressed file size for a given scale factor.
 * In typical 2D technical diagrams with solid color fills, vector lines, and text,
 * PNG DEFLATE achieves ~0.20 bytes per pixel.
 */
export function estimatePngExport(
  stageWidth: number,
  stageHeight: number,
  scale: number = 1,
): PngExportEstimate {
  const s = Math.max(1, Number(scale) || 1);
  const width = Math.max(1, Math.round(stageWidth * s));
  const height = Math.max(1, Math.round(stageHeight * s));
  const totalPixels = width * height;
  const bytes = Math.round(totalPixels * 0.2);

  let formattedSize: string;
  if (bytes < 1024 * 1024) {
    const kb = Math.max(1, Math.round(bytes / 1024));
    formattedSize = `~${kb} KB`;
  } else {
    const mb = (bytes / (1024 * 1024)).toFixed(1);
    formattedSize = `~${mb} MB`;
  }

  const summary = `${formattedSize} (${width} × ${height} px)`;
  return {
    scale: s,
    width,
    height,
    bytes,
    formattedSize,
    summary,
  };
}
