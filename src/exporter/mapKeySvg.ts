/**
 * Inline MAP KEY SVG strip for SVG, PNG, and GIF exports.
 * Renders custom-added text legends only, centered along the bottom edge (above the title block if present).
 */
import { collectMapKeyRows } from '../core/mapKey';
import type { DiagramDocument, DiagramStyle, StreamTone } from '../types';
import { TITLE_BLOCK_HEIGHT } from './titleBlock';

interface MapKeyPalette {
  canvas: string;
  secondary: string;
  muted: string;
  tone: Record<StreamTone, string>;
}

const KEY_PALETTES: Record<'light' | 'dark' | DiagramStyle, MapKeyPalette> = {
  light: {
    canvas: '#ECEFEE',
    secondary: '#565C64',
    muted: '#5C626A',
    tone: { blue: '#1d4ed8', emerald: '#047857', rose: '#be123c', violet: '#5b21b6', amber: '#b45309', cyan: '#0b7c9e', fuchsia: '#b5179e' },
  },
  blueprint: {
    canvas: '#0b3a6b',
    secondary: '#d3e2f6',
    muted: '#b3cbea',
    tone: { blue: '#f4f8ff', emerald: '#f4f8ff', rose: '#f4f8ff', violet: '#f4f8ff', amber: '#f4f8ff', cyan: '#f4f8ff', fuchsia: '#f4f8ff' },
  },
  print: {
    canvas: '#ffffff',
    secondary: '#222222',
    muted: '#444444',
    tone: { blue: '#1d4ed8', emerald: '#047857', rose: '#be123c', violet: '#5b21b6', amber: '#b45309', cyan: '#0b7c9e', fuchsia: '#b5179e' },
  },
  sketch: {
    canvas: '#fbf8f1',
    secondary: '#4a4843',
    muted: '#625f58',
    tone: { blue: '#2f5fb3', emerald: '#2c7a58', rose: '#b23a4a', violet: '#6a4aa8', amber: '#a8651a', cyan: '#237f96', fuchsia: '#a4338f' },
  },
  dark: {
    canvas: '#1D1F21',
    secondary: '#B7BBBF',
    muted: '#92979C',
    tone: { blue: '#60a5fa', emerald: '#34d399', rose: '#fb7185', violet: '#a78bfa', amber: '#fbbf24', cyan: '#22d3ee', fuchsia: '#f0abfc' },
  },
};

const SANS = 'Instrument Sans, ui-sans-serif, system-ui, sans-serif';
const MONO = 'Geist Mono, ui-monospace, SFMono-Regular, Menlo, monospace';

function esc(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * Render the inline `MAP KEY` strip centered near the bottom of an exported SVG.
 * Returns `''` when the document has no custom-added legends.
 */
export function mapKeySvg(
  doc: Pick<DiagramDocument, 'nodes' | 'edges' | 'legend' | 'direction' | 'style'>,
  width: number,
  height: number,
  scheme: 'light' | 'dark',
  hasTitleBlock: boolean,
  scale = 1,
): string {
  if (scale > 0 && scale !== 1) {
    return `<g transform="scale(${scale})">${mapKeySvg(doc, width / scale, height / scale, scheme, hasTitleBlock)}</g>`;
  }

  const rows = collectMapKeyRows(doc, 'tone');
  if (!rows.length) return '';

  const pal = KEY_PALETTES[doc.style ?? scheme];
  const titleWidth = 54;
  const titleGap = 16;
  const swatchWidth = 18;
  const swatchGap = 7;
  const itemGap = 18;

  const itemWidths = rows.map((row) => swatchWidth + swatchGap + Math.max(20, row.label.length * 6.4));
  const totalWidth = titleWidth + titleGap + itemWidths.reduce((sum, w) => sum + w, 0) + itemGap * Math.max(0, rows.length - 1);
  const maxAvailable = Math.max(120, width - 32);
  const fitScale = totalWidth > maxAvailable ? maxAvailable / totalWidth : 1;

  const baselineY = Math.max(16, height - (hasTitleBlock ? TITLE_BLOCK_HEIGHT : 0) - 18);
  const startX = (width - totalWidth * fitScale) / 2;
  const parts: string[] = [
    `<g data-map-key="true" transform="translate(${startX.toFixed(1)}, ${baselineY.toFixed(1)})${fitScale < 1 ? ` scale(${fitScale.toFixed(3)})` : ''}">`,
    `<text x="0" y="0" font-family="${MONO}" font-size="10.5" font-weight="500" letter-spacing="0.8" fill="${pal.muted}" paint-order="stroke" stroke="${pal.canvas}" stroke-width="4" stroke-linejoin="round">MAP KEY</text>`,
  ];

  let cursor = titleWidth + titleGap;
  rows.forEach((row, index) => {
    const color = pal.tone[row.tone];
    const dashAttr = row.dashed ? ' stroke-dasharray="5 3"' : '';
    parts.push(
      `<line x1="${cursor}" y1="-3.5" x2="${cursor + swatchWidth}" y2="-3.5" stroke="${color}" stroke-width="2.4" stroke-linecap="round"${dashAttr}/>`,
      `<text x="${cursor + swatchWidth + swatchGap}" y="0" font-family="${SANS}" font-size="12" fill="${pal.secondary}" paint-order="stroke" stroke="${pal.canvas}" stroke-width="4" stroke-linejoin="round">${esc(row.label)}</text>`,
    );
    cursor += itemWidths[index] + itemGap;
  });

  parts.push('</g>');
  return parts.join('');
}
