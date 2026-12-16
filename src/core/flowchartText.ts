/** Pure flowchart title metrics, wrapping, and shape-safe size fitting. */
import type { NodeShape } from '../types';
import { flowchartShapePadding } from './nodeStyle';

export const FLOWCHART_TITLE_FONT_SIZE = 14;
export const FLOWCHART_TITLE_FONT_WEIGHT = 500;
export const FLOWCHART_TITLE_LINE_HEIGHT = 1.2;
export const FLOWCHART_TITLE_LINE_PX = FLOWCHART_TITLE_FONT_SIZE * FLOWCHART_TITLE_LINE_HEIGHT;
export const FLOWCHART_MIN_CLEARANCE = 6;

const SVG_BORDER_SHAPES = new Set<NodeShape>([
  'diamond',
  'hexagon',
  'trapezoid',
  'circle',
  'asymmetric',
  'parallelogram',
  'offpage',
  'document',
  'cylinder',
  'delay',
  'manual-input',
]);

/**
 * Conservative advance-width estimate (in diagram px) for 14px weight-500 condensed Instrument Sans,
 * including a small margin so system fallback fonts also clear shape borders.
 */
export function estimateFlowchartTextWidth(text: string): number {
  let width = 0;
  for (const ch of text) {
    if (ch === ' ') width += 3.5;
    else if ("iltfrjI1.,:;!'|".includes(ch)) width += 4.3;
    else if ('mwMW@%'.includes(ch)) width += 10.2;
    else if (ch >= 'A' && ch <= 'Z') width += 8.2;
    else width += 7.0;
  }
  return width * 1.06;
}

/** Word-wrap flowchart labels while preserving deliberate newline breaks and never truncating. */
export function wrapFlowchartTitle(text: string, maxWidthPx: number): string[] {
  const limit = Math.max(24, maxWidthPx);
  const paragraphs = text.split(/\r?\n/);
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      if (paragraphs.length > 1) lines.push('');
      continue;
    }
    let current = '';
    for (const word of words) {
      if (!current) {
        if (estimateFlowchartTextWidth(word) <= limit) {
          current = word;
          continue;
        }
        let chunk = '';
        for (const ch of word) {
          if (chunk && estimateFlowchartTextWidth(chunk + ch) > limit) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        current = chunk;
        continue;
      }
      const candidate = `${current} ${word}`;
      if (estimateFlowchartTextWidth(candidate) <= limit) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines.length > 0 ? lines : [''];
}

function lineClearsShape(shape: NodeShape | undefined, width: number, height: number, dx: number, dy: number, border: number): boolean {
  const minClear = FLOWCHART_MIN_CLEARANCE;
  if (shape === 'diamond') {
    const a = Math.max(1, width / 2 - border);
    const b = Math.max(1, height / 2 - border);
    const dist = (1 - dx / a - dy / b) / Math.hypot(1 / a, 1 / b);
    return dist >= minClear;
  }
  if (shape === 'pill') {
    const rIn = Math.max(1, height / 2 - border);
    if (rIn - dy < minClear) return false;
    const straight = Math.max(0, width / 2 - height / 2);
    if (dx <= straight) return true;
    return rIn - Math.hypot(dx - straight, dy) >= minClear;
  }
  if (shape === 'circle') {
    const rx = Math.max(1, width / 2 - border - minClear);
    const ry = Math.max(1, height / 2 - border - minClear);
    return (dx / rx) ** 2 + (dy / ry) ** 2 <= 1;
  }
  const innerInset = shape === 'card' ? 6.25 : border;
  return width / 2 - innerInset - dx >= minClear && height / 2 - innerInset - dy >= minClear;
}

/** True when every wrapped line fits inside the shape's safe interior with >= 6px outline clearance. */
export function fitsInFlowchartShape(shape: NodeShape | undefined, width: number, height: number, title: string): boolean {
  const pad = flowchartShapePadding(shape, width, height);
  const border = shape && SVG_BORDER_SHAPES.has(shape) ? 1.5 : 1.25;
  const contentW = Math.max(16, width - pad.left - pad.right - border * 2);
  const contentH = Math.max(16, height - pad.top - pad.bottom - border * 2);
  const lines = wrapFlowchartTitle(title, contentW);
  const totalH = lines.length * FLOWCHART_TITLE_LINE_PX;
  if (totalH > contentH + 0.5) return false;

  for (let i = 0; i < lines.length; i += 1) {
    const lineW = estimateFlowchartTextWidth(lines[i]);
    if (lineW > contentW + 0.5) return false;
    const dx = lineW / 2;
    const yTop = -totalH / 2 + i * FLOWCHART_TITLE_LINE_PX;
    const yBot = yTop + FLOWCHART_TITLE_LINE_PX;
    const dy = Math.max(Math.abs(yTop), Math.abs(yBot));
    if (!lineClearsShape(shape, width, height, dx, dy, border)) return false;
  }
  return true;
}

/**
 * Returns `base` when the title fits comfortably; otherwise returns the smallest enlarged box
 * that holds the complete label inside the shape with >= 6px clearance.
 */
export function fitFlowchartNodeSize(
  shape: NodeShape | undefined,
  base: { width: number; height: number },
  title?: string,
): { width: number; height: number } {
  const clean = title?.trim();
  if (!clean || fitsInFlowchartShape(shape, base.width, base.height, clean)) {
    return { width: base.width, height: base.height };
  }
  if (shape === 'diamond') {
    for (let w = base.width + 16, h = base.height + 8; w <= 388; w += 16, h += 8) {
      if (fitsInFlowchartShape(shape, w, h, clean)) return { width: w, height: h };
    }
    return { width: 388, height: 200 };
  }
  if (shape === 'circle') {
    for (let d = base.width + 8; d <= 220; d += 8) {
      if (fitsInFlowchartShape(shape, d, d, clean)) return { width: d, height: d };
    }
    return { width: 220, height: 220 };
  }
  const maxWidth = 280;
  for (let w = base.width + 8; w <= maxWidth; w += 8) {
    if (fitsInFlowchartShape(shape, w, base.height, clean)) return { width: w, height: base.height };
  }
  for (let h = base.height + 8; h <= 220; h += 8) {
    for (let w = base.width; w <= maxWidth; w += 8) {
      if (fitsInFlowchartShape(shape, w, h, clean)) return { width: w, height: h };
    }
  }
  return { width: maxWidth, height: 220 };
}
