import type { DiagramDocument, DiagramKind, DiagramNode, LevelContent, SelectionTarget, StreamTone } from '../types';
import { clampTextWidth, notesCardWidth, textFontSize } from '../core/notesSize';
import { STACK_BASE_Z, stackZIndices } from '../core/stack';
import { CALLOUT_EST_HEIGHT, CALLOUT_ICONS, calloutTailAt, calloutTailSide, calloutTone, calloutWidth } from '../core/callouts';
import { breadcrumb, viewOfLevel } from '../core/levels';
import { pageList, viewOfPage } from '../core/pages';
import { queueCardText, streamLanes } from '../core/queues';
import { describeDiagram } from '../core/describe';
import { getNotesItemIconMeta } from '../types';
import { getAdjacencyLists, getEffectiveSimulations, relatedNodeIds, routeDiagramEdges } from '../core/layout';
import { renderFlowchartMarkerMarkup, renderHumanOutlineMarkup, renderIconMarkup } from '../ui/icons';
import { FLOWCHART_MARKER_BY_ID } from '../core/diagramKind';
import { normalizeBrand } from '../core/brand';
import {
  nodeShapeContentPadding,
  renderCylinderPlate,
  renderNodeShapePlate,
  sanitizeIconImage,
  storeDrawsBucket,
  storeDrawsCylinder,
  queueDrawsPipe,
  renderPipePlate,
  balancerDrawsTrapezoid,
  drawnShape,
} from '../core/nodeStyle';
import { TONE_CSS, TONE_META } from '../shared/tones';
import { normalizeLinks, toneName } from '../core/meta';
import {
  WIRE_BADGE_LINE_HEIGHT,
  WIRE_BADGE_PAD_Y,
  WIRE_BADGE_SINGLE_HEIGHT,
  WIRE_PROTOCOL_NAMES,
  effectiveWireSync,
  flowScale,
} from '../core/wire';
import sharedCss from '../styles/shared.css?raw';
import viewerCss from '../styles/viewer.css?inline';
import diagramStylesCss from '../styles/studio/diagramStyles.css?raw';
import { ROUGH_FILTER } from './diagramSvg';
import { docLabel, titleBlockFor } from './titleBlock';
import framesCss from '../styles/frames.css?raw';
import colorSchemeBoot from '../shared/colorSchemeBoot.js?raw';

function escapeHtml(value?: string | null): string {
  if (!value) return '';
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * The fonts are kept once on the window and added to each page from there: a drill-down level replaces the document
 * (`document.write`) but keeps the window, so every level gets them without a copy in each.
 */
function fontsTags(fontFaceCss: string | undefined): string {
  const keep = fontFaceCss ? `window.__ccFonts = window.__ccFonts || ${serializeScriptJson(fontFaceCss)};` : '';
  return `<script>${keep}if (window.__ccFonts) { var ccFonts = document.createElement('style'); ccFonts.textContent = window.__ccFonts; document.head.appendChild(ccFonts); }</script>`;
}

function serializeScriptJson(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

function nodeShapeAttr(node: DiagramNode, flowchart = false): string {
  const mark = flowchart && node.shape === 'diamond' && !node.title.trim().endsWith('?') ? ' data-flow-mark="?"' : '';
  if (storeDrawsCylinder(node.kind, node.shape)) return storeDrawsBucket(node.kind, node.shape) ? ' data-shape="cylinder" data-bucket="true"' : ' data-shape="cylinder"';
  if (queueDrawsPipe(node.kind, node.shape)) return ' data-shape="pipe"';
  if (balancerDrawsTrapezoid(node.kind, node.shape)) return ' data-shape="trapezoid"';
  if (flowchart && node.shape === 'card') return ' data-shape="card"';
  if (!node.shape || node.shape === 'card') return '';
  return ` data-shape="${escapeHtml(node.shape)}"${mark}`;
}

function nodePlateMarkup(node: DiagramNode, direction: 'LR' | 'TD'): string {
  if (storeDrawsCylinder(node.kind, node.shape)) return renderCylinderPlate(node.width, node.height, storeDrawsBucket(node.kind, node.shape));
  if (queueDrawsPipe(node.kind, node.shape)) return renderPipePlate(node.width, node.height, streamLanes(node));
  return renderNodeShapePlate(drawnShape(node.kind, node.shape), node.width, node.height, direction);
}

function exportedIconMarkup(node: DiagramNode, size: number, fallback: string): string {
  const image = sanitizeIconImage(node.iconImage);
  if (image) return `<img class="node-custom-icon" alt="" src="${escapeHtml(image)}">`;
  return fallback || renderIconMarkup(node.icon, size);
}

function nodeBoxStyle(node: DiagramNode, diagramKind?: DiagramKind): string {
  const padding = nodeShapeContentPadding(node.kind, node.shape, node.width, node.height, diagramKind);
  const pad = padding ? `; padding: ${padding}` : '';
  return `--nx: ${node.x}; --ny: ${node.y}; --nw: ${node.width}; --nh: ${node.height}${pad}`;
}

function renderNodeBadges(node: DiagramNode, options?: StandaloneHtmlOptions, flowchart = false): string {
  let html = '';
  const target = node.child ? options?.levels?.childKey(node.id) : undefined;
  if (target !== undefined) {
    html += `<button type="button" class="node-level-badge" data-ccgo="${escapeHtml(target)}" aria-label="Open ${escapeHtml(node.title)} as a level">⤵ ${node.child!.nodes.length}</button>`;
  } else if (node.linkTarget && (node.linkTarget.pageId || node.linkTarget.nodeId)) {
    const tab = node.linkTarget.pageId ? options?.pages?.tabs.find((item) => item.id === node.linkTarget?.pageId) : undefined;
    const go = tab ? ` data-ccgo="${escapeHtml(tab.key)}"` : '';
    const focus = node.linkTarget.nodeId ? ` data-ccnode="${escapeHtml(node.linkTarget.nodeId)}"` : '';
    if (go || focus) {
      html += `<button type="button" class="node-level-badge" data-has-child="true"${go}${focus} aria-label="Open the subflow linked from ${escapeHtml(node.title)}">↗</button>`;
    }
  }
  if (node.status) {
    const label = node.status === 'at-risk' ? 'At Risk' : node.status.charAt(0).toUpperCase() + node.status.slice(1);
    html += `<span class="node-status-badge" data-status="${escapeHtml(node.status)}"><span class="status-dot"></span><span class="status-text">${escapeHtml(label)}</span></span>`;
  }
  if (node.comment) {
    html += `<span class="node-comment-badge" title="${escapeHtml(node.comment)}"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg></span>`;
  }
  if (flowchart && node.markers?.length) {
    const badges = node.markers
      .map((marker) => {
        const meta = FLOWCHART_MARKER_BY_ID[marker];
        if (!meta) return '';
        const tip = `${meta.label} — ${meta.description}`;
        return `<span class="node-flow-marker" data-marker="${escapeHtml(marker)}" data-tone="${escapeHtml(meta.tone)}" role="img" aria-label="${escapeHtml(meta.label)}: ${escapeHtml(meta.description)}" title="${escapeHtml(tip)}">${renderFlowchartMarkerMarkup(marker, 12)}</span>`;
      })
      .join('');
    if (badges) html += `<span class="node-flow-markers">${badges}</span>`;
  }
  return html;
}

function renderExportedNode(
  node: DiagramNode,
  index: number,
  options?: StandaloneHtmlOptions,
  related?: Set<string>,
  direction: 'LR' | 'TD' = 'LR',
  zIndex?: number,
  flowchart = false,
): string {
  const multiSel = options?.initialSelection?.type === 'multi' ? options.initialSelection : null;
  const hasSelection = Boolean(options?.initialSelection && options.initialSelection.type !== 'none');
  const isSel = multiSel
    ? multiSel.ids.includes(node.id)
    : hasSelection
      ? false
      : index === 0;
  const pressed = isSel ? 'true' : 'false';
  const isRel = Boolean(multiSel && related?.has(node.id) && !isSel);
  const isDim = Boolean(multiSel && multiSel.ids.length > 0 && !isSel && !isRel);
  const stateCls = isRel ? ' is-related' : isDim ? ' is-dimmed' : '';
  const shape = nodeShapeAttr(node, flowchart) + (node.external ? ' data-external="true"' : '');
  const box = nodeBoxStyle(node, flowchart ? 'flowchart' : 'architecture') + (zIndex !== undefined ? `; z-index: ${zIndex}` : '');
  const plate = nodePlateMarkup(node, direction);
  const badges = renderNodeBadges(node, options, flowchart);
  if (node.kind === 'actor') {
    return `
      <button type="button" class="arch-node${stateCls}" data-node="${escapeHtml(node.id)}" data-kind="actor" data-accent="${escapeHtml(node.accent)}"${shape} aria-pressed="${pressed}" style="${box}">
        ${plate}
        ${badges}
        <span class="actor-figure">${exportedIconMarkup(node, 0, renderHumanOutlineMarkup())}</span>
        <span class="actor-caption">
          <span class="node-title">${escapeHtml(node.title)}</span>
          ${node.subtitle ? `<span class="actor-role">${escapeHtml(node.subtitle)}</span>` : ''}
        </span>
      </button>`;
  }

  if (node.kind === 'client') {
    return `
      <button type="button" class="arch-node${stateCls}" data-node="${escapeHtml(node.id)}" data-kind="client" data-accent="${escapeHtml(node.accent)}"${shape} aria-pressed="${pressed}" style="${box}">
        ${plate}
        ${badges}
        <div class="node-top">
          <span class="node-icon">${exportedIconMarkup(node, 16, '')}</span>
          <span class="micro-chip">${escapeHtml(node.chip)}</span>
        </div>
        <div>
          <span class="node-title">${escapeHtml(node.title)}</span>
          <span class="node-sub">${escapeHtml(node.subtitle)}</span>
        </div>
      </button>`;
  }

  return `
    <button type="button" class="arch-node${stateCls}" data-node="${escapeHtml(node.id)}" data-kind="${escapeHtml(node.kind)}" data-accent="${escapeHtml(node.accent)}"${shape} aria-pressed="${pressed}" style="${box}">
      ${plate}
      ${badges}
      <div class="node-top">
        <span class="node-icon">${exportedIconMarkup(node, 19, '')}</span>
        <span class="node-eyebrow">${node.external ? 'External' : escapeHtml(node.eyebrow)}</span>
      </div>
      <div>
        <span class="node-title">${escapeHtml(node.title)}</span>
        <span class="node-sub">${escapeHtml(node.subtitle)}</span>
      </div>
      <div class="node-footer">
        <span>${escapeHtml(queueCardText(node).footer)}</span>
        <span class="micro-chip">${escapeHtml(queueCardText(node).chip)}</span>
      </div>
    </button>`;
}

export interface StandaloneHtmlOptions {
  initialSelection?: SelectionTarget;
  /** Set when this page is one level of a drill-down export (F-03). */
  levels?: {
    /** Page key to open for one of this level's components. */
    childKey: (nodeId: string) => string;
    /** Levels from the root to this one: the title and the page key that opens it. */
    crumbs: Array<{ title: string; key: string }>;
  };
  /** Set when the file has several pages (D10): one tab per page, each naming the page key that opens it. */
  pages?: { tabs: Array<{ title: string; key: string; id?: string }>; current: number };
  /**
   * `@font-face` rules with the font files inline, so the page shows the studio's type without fetching anything.
   * The studio passes them; without them the page uses the reader's system fonts.
   */
  fontFaceCss?: string;
}

export function generateStandaloneHtml(doc: DiagramDocument, options?: StandaloneHtmlOptions): string {
  const routedEdges = routeDiagramEdges(doc);
  const simulations = getEffectiveSimulations(doc);

  const multiSel = options?.initialSelection?.type === 'multi' ? options.initialSelection : null;
  const isMulti = Boolean(multiSel);
  const selectedNodes = new Set(multiSel ? multiSel.ids : []);
  const multiEdges = new Set(multiSel ? (multiSel.edgeIds ?? []) : []);
  const excludedEdges = new Set(multiSel ? (multiSel.excludedEdgeIds ?? []) : []);
  const selectedZones = new Set(multiSel ? (multiSel.zoneIds ?? []) : []);
  const selectedNotes = new Set(multiSel ? (multiSel.notesIds ?? []) : []);

  const hasEdges = multiEdges.size > 0;
  const spotlight =
    isMulti &&
    (selectedNodes.size > 0 || hasEdges) &&
    (selectedNodes.size > 1 || hasEdges || excludedEdges.size > 0);
  const related = spotlight && multiSel ? relatedNodeIds(doc, multiSel.ids) : new Set<string>();

  const mapKeyRows = (doc.legend ?? []).filter((e) => e.label.trim());
  const mapKeyMarkup = mapKeyRows.length
    ? `<div class="map-key" id="export-map-key" aria-label="Map key"><span aria-hidden="true">Map key</span><ul>${mapKeyRows
        .map((r) => `<li><button type="button" data-tone="${escapeHtml(r.tone)}" aria-pressed="false"><i${doc.edges.some((e) => e.tone === r.tone) && doc.edges.every((e) => e.tone !== r.tone || e.sync === 'async') ? ' class="is-dashed"' : ''} style="--t:${TONE_META[r.tone].cssVar}"></i>${escapeHtml(r.label.trim())}</button></li>`)
        .join('')}</ul></div>`
    : '';

  const presentTones = Array.from(new Set(routedEdges.map((e) => e.tone)));
  const filterPillsMarkup =
    presentTones.length > 1
      ? `<fieldset class="segmented-group" aria-label="Filter stream channels" style="border: none;">
          <legend class="visually-hidden">Stream Channel Filter</legend>
          <label class="segmented-label">
            <input type="radio" name="flow-filter" value="all" class="visually-hidden" checked>
            <span>All</span>
          </label>
          ${presentTones
            .map(
              (tone) => `<label class="segmented-label">
            <input type="radio" name="flow-filter" value="${tone}" class="visually-hidden">
            <span class="pill-swatch" style="background: ${TONE_META[tone].cssVar};"></span>
            <span>${escapeHtml(toneName(doc.legend, tone, TONE_META[tone].shortLabel))}</span>
          </label>`,
            )
            .join('')}
        </fieldset>`
      : '';

  const framesMarkup = [...(doc.frames ?? [])]
    .sort((a, b) => b.width * b.height - a.width * a.height)
    .map(
      (f) => `
      <div class="frame-box" data-tone="${f.tone}" style="--fx: ${f.x}; --fy: ${f.y}; --fw: ${f.width}; --fh: ${f.height};" aria-hidden="true">
        <div class="frame-title-bar">${escapeHtml(f.title)}</div>
      </div>`,
    )
    .join('\n');

  const zonesMarkup = doc.zones
    .map((z) => {
      const isSel = isMulti && selectedZones.has(z.id);
      const selCls = isSel ? ' is-selected' : '';
      return `
      <div class="zone-banner${selCls}" data-zone-id="${escapeHtml(z.id)}" style="--zx: ${z.x}; --zw: ${z.width};${z.height ? ` --zh: ${z.height}px;` : ''}" aria-hidden="true">
        <span class="zone-title"><span class="zone-num">${escapeHtml(z.number)}</span> ${escapeHtml(z.title)}</span>
        <span class="zone-sub">${escapeHtml(z.subtitle)}</span>
      </div>`;
    })
    .join('\n');

  // Components, notes and text share one front-to-back order. Only when a note or a text label has been brought
  // above a component, or there is a callout, does anything need a z-index; otherwise the page's own order draws it.
  // Components start at 2, so a callout sent under them all can take 1: still over the wires, which have none.
  const stackIndices = stackZIndices(doc);
  const reordered = doc.notesCards.some((c) => c.variant === 'callout' || stackIndices.get(c.id) !== undefined);
  const stackZ = (id: string): number | undefined => {
    const z = reordered ? stackIndices.get(id) : undefined;
    return z === undefined ? undefined : z - STACK_BASE_Z + 2;
  };
  const notesMarkup = doc.notesCards
    .map((card) => {
      const isSel = isMulti && selectedNotes.has(card.id);
      const z = stackZ(card.id);
      const zStyle = z !== undefined ? ` z-index: ${z};` : '';
      if (card.variant === 'callout') {
        // Drawn as on the canvas, in the stack order, and never under the wires.
        const node = doc.nodes.find((n) => n.id === card.anchorId);
        if (!node) return '';
        const tone = calloutTone(card);
        const width = calloutWidth(card);
        const tail = calloutTailSide(card, node, width, CALLOUT_EST_HEIGHT);
        const along = calloutTailAt(card, node, tail, width, CALLOUT_EST_HEIGHT);
        return `
      <aside class="blueprint-spec is-callout${isSel ? ' is-selected' : ''}" data-notes-id="${escapeHtml(card.id)}" data-accent="${escapeHtml(node.accent)}" data-tone="${tone}" data-tail="${tail}" style="--bx: ${card.x}; --by: ${card.y}; --nw: ${width}; --ta: ${along}px; z-index: ${z ?? 1};" aria-label="${escapeHtml(card.title)}">
        <div class="blueprint-spec-header"><span class="callout-icon" aria-hidden="true">${CALLOUT_ICONS[tone]}</span><span class="notes-title">${escapeHtml(card.title)}</span></div>
      </aside>`;
      }
      if (card.variant === 'text') {
        const width = clampTextWidth(card.width);
        const textCls = ' is-text' + (width !== undefined ? ' has-width' : '');
        const textStyle =
          (width !== undefined ? ` --nw: ${width};` : '') +
          (card.fontSize !== undefined ? ` --tfs: ${textFontSize(card)};` : '') +
          (card.color ? ` --tc: var(--cc-${card.color});` : '');
        return `
      <aside class="blueprint-spec${isSel ? ' is-selected' : ''}${textCls}" data-notes-id="${escapeHtml(card.id)}" style="--bx: ${card.x}; --by: ${card.y};${textStyle}${zStyle}" aria-label="${escapeHtml(card.title)}">
        <div class="blueprint-spec-header"><span>${escapeHtml(card.title)}</span></div>
      </aside>`;
      }
      const widthVar = card.width !== undefined ? ` --nw: ${notesCardWidth(card)};` : '';
      return `
      <aside class="blueprint-spec${isSel ? ' is-selected' : ''}" data-notes-id="${escapeHtml(card.id)}" style="--bx: ${card.x}; --by: ${card.y};${widthVar}${zStyle}" aria-label="${escapeHtml(card.title)}">
        <div class="blueprint-spec-header">
          <span>${escapeHtml(card.title)}</span>
          <span>${escapeHtml(card.code)}</span>
        </div>
        <ul class="blueprint-spec-list">
          ${card.items
            .map((item) => {
              const iconMeta = getNotesItemIconMeta(item.icon);
              const iconMarkup =
                iconMeta.value !== 'none'
                  ? `<span class="spec-icon spec-check icon-${escapeHtml(iconMeta.value)}" aria-hidden="true">${escapeHtml(iconMeta.glyph)}</span>`
                  : '';
              const titleMarkup = item.title ? `<strong>${escapeHtml(item.title)}:</strong> ` : '';
              return `<li>
            ${iconMarkup}
            <span>${titleMarkup}${escapeHtml(item.text)}</span>
          </li>`;
            })
            .join('\n')}
        </ul>
      </aside>`;
    })
    .join('\n');

  const nodeById = new Map(doc.nodes.map((n) => [n.id, n]));
  const edgeLabels: string[] = [];
  const edgesMarkup = routedEdges
    .map((e) => {
      // Parallel wires between the same pair are drawn apart by their lane offset; the label is already placed.
      const lane =
        e.laneOffset && (e.laneOffset[0] || e.laneOffset[1])
          ? ` transform="translate(${e.laneOffset[0]}, ${e.laneOffset[1]})"`
          : '';
      const isBoth = e.flow === 'both';
      const markerAttr = isBoth ? '' : ` marker-end="url(#arrow-${e.tone})"`;
      const reverseStream = isBoth ? `<path class="conduit-stream-reverse"${lane} d="${e.pathD}"/>` : '';
      const portDot = isBoth ? '' : `<circle class="port-dot"${lane} cx="${e.startPoint[0]}" cy="${e.startPoint[1]}" r="3.6"/>`;

      const touches = selectedNodes.has(e.from) || selectedNodes.has(e.to);
      const isExplicit = multiEdges.has(e.id);
      const isExcluded = excludedEdges.has(e.id);
      const active = isMulti ? ((touches || isExplicit) && !isExcluded) : true;
      const isSelectedEdge = isMulti && isExplicit && !isExcluded;
      let edgeCls = 'conduit-group';
      if (isMulti && spotlight) {
        if (active) edgeCls += ' is-highlighted';
        else edgeCls += ' is-dimmed';
        if (isSelectedEdge) edgeCls += ' is-selected';
      }

      if (e.label && e.badgePos && e.badgeWidth) {
        const lines = e.badgeLines && e.badgeLines.length > 0 ? e.badgeLines : [e.label];
        const w = Math.round(e.badgeWidth);
        const h = Math.round(
          e.badgeHeight ??
            (lines.length <= 1 ? WIRE_BADGE_SINGLE_HEIGHT : lines.length * WIRE_BADGE_LINE_HEIGHT + WIRE_BADGE_PAD_Y * 2),
        );
        const formatLine = (line: string, isFirst: boolean): string => {
          if (isFirst && e.protocol) {
            const protoName = WIRE_PROTOCOL_NAMES[e.protocol];
            if (line === protoName || line.startsWith(`${protoName} · `)) {
              const rest = line.slice(protoName.length);
              return `<tspan class="route-pill-proto">${escapeHtml(protoName)}</tspan>${escapeHtml(rest)}`;
            }
          }
          return escapeHtml(line);
        };
        const textMarkup =
          lines.length <= 1
            ? `<text class="route-pill-text" text-anchor="middle" y="4">${formatLine(lines[0], true)}</text>`
            : (() => {
                const firstY = -((lines.length - 1) * WIRE_BADGE_LINE_HEIGHT) / 2 + 4;
                const spans = lines
                  .map(
                    (line, idx) =>
                      `<tspan x="0" y="${Math.round((firstY + idx * WIRE_BADGE_LINE_HEIGHT) * 10) / 10}">${formatLine(line, idx === 0)}</tspan>`,
                  )
                  .join('');
                return `<text class="route-pill-text" text-anchor="middle">${spans}</text>`;
              })();
        edgeLabels.push(`<g data-edge="${escapeHtml(e.id)}" data-tone="${escapeHtml(e.tone)}" transform="translate(${e.badgePos[0]}, ${e.badgePos[1]})"><rect class="route-pill-bg" x="${-Math.round(w / 2)}" y="${-Math.round(h / 2)}" width="${w}" height="${h}" rx="7"/>${textMarkup}</g>`);
      }

      return `
        <g class="${edgeCls}" data-edge="${escapeHtml(e.id)}" data-tone="${escapeHtml(e.tone)}" data-from="${escapeHtml(e.from)}" data-to="${escapeHtml(e.to)}" data-animated="${e.animated ? 'true' : 'false'}" data-sync="${effectiveWireSync(e, nodeById.get(e.from), nodeById.get(e.to), doc.diagramKind)}" data-flow="${escapeHtml(e.flow || 'forward')}" style="--flow-scale: ${flowScale(e.latencyMs)}">
          <path class="conduit-casing"${lane} d="${e.pathD}"/>
          <path class="conduit-glow"${lane} d="${e.pathD}"/>
          <path class="conduit-rail"${lane} d="${e.pathD}"/>
          <path class="conduit-stream"${lane} d="${e.pathD}"${markerAttr}/>
          ${reverseStream}
          ${portDot}
        </g>`;
    })
    .join('\n');
  const edgeLabelsMarkup = edgeLabels.join('\n');

  const crumbs = options?.levels?.crumbs ?? [];
  const levelCrumbsMarkup =
    crumbs.length > 1
      ? `<nav class="level-breadcrumb" aria-label="Levels">${crumbs
          .map((c, i) =>
            i === crumbs.length - 1
              ? `<span class="level-crumb" aria-current="page">${escapeHtml(c.title)}</span>`
              : `<button type="button" class="level-crumb" data-ccgo="${escapeHtml(c.key)}">${escapeHtml(c.title)}</button><span class="level-crumb-sep" aria-hidden="true">▸</span>`,
          )
          .join('')}</nav>`
      : '';
  const pageTabs = options?.pages;
  const pagesMarkup = pageTabs
    ? `<nav class="export-page-strip" aria-label="Pages"><div role="tablist" aria-label="Pages">${pageTabs.tabs
        .map(
          (t, i) =>
            `<button type="button" role="tab" class="export-page-tab" aria-selected="${i === pageTabs.current}" data-ccgo="${escapeHtml(t.key)}">${escapeHtml(t.title)}</button>`,
        )
        .join('')}</div></nav>`
    : '';
  const nodesMarkup = doc.nodes
    .map((n, idx) => renderExportedNode(n, idx, options, related, doc.direction, stackZ(n.id), doc.diagramKind === 'flowchart'))
    .join('\n');

  const simButtonsMarkup = simulations
    .map((sim) => {
      const cls =
        sim.tone === 'rose'
          ? 'btn btn-reject'
          : sim.tone === 'emerald'
            ? 'btn btn-approve'
            : 'btn';
      const dotColor = TONE_META[sim.tone]?.cssVar || 'var(--cc-blue)';
      return `<button type="button" class="${cls}" data-sim-id="${escapeHtml(sim.id)}">
        <span class="pill-swatch" style="background: ${dotColor};"></span>
        <span>${escapeHtml(sim.name)}</span>
      </button>`;
    })
    .join('\n');

  const matrixRowsMarkup = doc.nodes
    .map((n) => {
      const adj = getAdjacencyLists(doc, n.id);
      const upStr = adj.upstream.length > 0 ? adj.upstream.map((u) => u.title).join(', ') : 'Entry Point';
      const downStr = adj.downstream.length > 0 ? adj.downstream.map((d) => d.title).join(', ') : 'Terminal Sink';
      return `<tr>
        <td><strong>${escapeHtml(n.title)}</strong><br><span style="color: var(--cc-ink-3); font-size: 0.78rem;">${escapeHtml(n.subtitle)}</span></td>
        <td><code>${escapeHtml(n.kind.toUpperCase())}</code></td>
        <td>${escapeHtml(upStr)}</td>
        <td>${escapeHtml(downStr)}</td>
        <td>${escapeHtml(n.interfaceLabel)}</td>
      </tr>`;
    })
    .join('\n');

  const runtimeNodes: Record<
    string,
    {
      title: string;
      tierLabel: string;
      accent: StreamTone;
      summary: string;
      metrics: Array<{ label: string; value: string }>;
      upstream: string[];
      downstream: string[];
      code: string;
      center: [number, number];
      owner: string;
      tags: string[];
      links: Array<{ label: string; url: string; kind?: string }>;
      shape: string;
      ask: boolean;
    }
  > = {};

  for (const n of doc.nodes) {
    const adj = getAdjacencyLists(doc, n.id);
    runtimeNodes[n.id] = {
      title: `${n.title}${n.subtitle ? ` — ${n.subtitle}` : ''}`,
      tierLabel: `${n.eyebrow} · ${n.zoneLabel}`,
      accent: n.accent,
      summary: n.summary,
      metrics: n.metrics,
      upstream: adj.upstream.map((u) => u.id),
      downstream: adj.downstream.map((d) => d.id),
      code: n.code,
      center: [Math.round(n.x + n.width / 2), Math.round(n.y + n.height / 2)],
      owner: n.owner ?? '',
      tags: n.tags ?? [],
      // Checked again here so a link that slipped past import still cannot reach the page.
      links: normalizeLinks(n.links),
      shape: n.shape ?? 'card',
      ask: n.title.trim().endsWith('?'),
    };
  }

  const runtimePayload = {
    overviewSummary: doc.overviewSummary,
    nodes: runtimeNodes,
    nodeShortLabels: Object.fromEntries(doc.nodes.map((n) => [n.id, n.title])),
    wires: doc.edges.map((edge) => ({ id: edge.id, from: edge.from, to: edge.to, label: edge.label })),
    simulations,
    initialSelection: options?.initialSelection,
  };

  const exportedStyleTag = `<style>
@layer reset, tokens, layout, stage, components, dialogs, utilities;

${sharedCss}
${viewerCss}
${doc.frames?.length ? framesCss : ''}
${doc.style ? diagramStylesCss : ''}
</style>
${fontsTags(options?.fontFaceCss)}`;

  const brand = normalizeBrand(doc.brand);
  const brandAttrs = brand.accent ? ` data-brand style="--brand-accent: ${brand.accent}"` : '';
  const brandNameMarkup = brand.name
    ? `<span class="brand-name">${escapeHtml(brand.name)}</span><span aria-hidden="true">·</span>`
    : '';
  const brandMark = brand.logo
    ? `<div class="brand-mark" aria-hidden="true"><img class="brand-logo" alt="" src="${escapeHtml(brand.logo)}"></div>`
    : `<div class="brand-mark" aria-hidden="true">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="3"/><path d="M3 12h6m6 0h6M12 3v6m0 6v6"/>
        </svg>
      </div>`;

  return `<!DOCTYPE html>
<html lang="en"${doc.style ? ` data-style="${doc.style}"` : ''}${doc.showShadows === false ? ' data-shadows="off"' : ''}${doc.diagramKind === 'flowchart' ? ' data-diagram-kind="flowchart"' : ''}>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="light dark">
  <script>
${colorSchemeBoot}
  </script>
  <title>${escapeHtml(doc.title)}</title>
  ${exportedStyleTag}
</head>
<body>
  <div class="visually-hidden" id="diagram-description" role="note" aria-label="Diagram description" style="white-space: pre-line">${escapeHtml(describeDiagram(doc))}</div>
  <header class="topbar"${brandAttrs}>
    <div class="brand-cluster">
      ${brandMark}
      <div>
        <div class="eyebrow-row">
          ${brandNameMarkup}
          <span class="live-dot" aria-hidden="true"></span>
          ${[docLabel(doc.systemTag), docLabel(doc.statusLabel)]
            .filter((label): label is string => Boolean(label))
            .map((label) => `<span>${escapeHtml(label)}</span>`)
            .join('<span aria-hidden="true">·</span>')}
        </div>
        <h1>${escapeHtml(doc.title)}</h1>
        ${levelCrumbsMarkup}
      </div>
    </div>

    <div class="toolbar-actions" role="toolbar" aria-label="Architecture controls">
      ${filterPillsMarkup}
      ${simButtonsMarkup}
      <button type="button" class="btn" id="btn-toggle-motion" aria-pressed="false">Pause</button>
      <button type="button" class="btn" id="btn-enter-presentation" aria-label="Present, presentation mode (P)" data-tip="Present (P)">Present</button>
      <button type="button" class="btn" id="btn-open-matrix">Matrix</button>
      <button type="button" class="btn btn-icon-only" id="btn-open-settings" aria-label="Display settings">⚙</button>
    </div>
  </header>

  <main class="workspace" id="workspace" data-flow="all">
    <section class="canvas-shell" aria-label="Interactive architecture diagram">
      <div class="canvas-viewport" id="canvas-viewport" tabindex="0" role="region" aria-label="Interactive architecture canvas. Drag to pan, scroll to zoom.">
        <div class="stage-world" id="stage-world" style="--stage-w: ${doc.stageWidth}px; --stage-h: ${doc.stageHeight}px">
          <div id="frames-layer">${framesMarkup}</div>
          ${zonesMarkup}
          ${notesMarkup}
          <svg class="wires-layer" viewBox="0 0 ${doc.stageWidth} ${doc.stageHeight}" width="${doc.stageWidth}" height="${doc.stageHeight}" aria-hidden="true">
            <defs>${doc.style === 'sketch' ? ROUGH_FILTER : ''}
              ${(Object.keys(TONE_META) as StreamTone[])
                .map(
                  (tone) =>
                    `<marker id="arrow-${tone}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="${TONE_META[tone].cssVar}"/></marker>`,
                )
                .join('\n              ')}
            </defs>
            ${edgesMarkup}
          </svg>
          <div class="sim-packet" id="sim-packet" hidden aria-hidden="true">
            <span class="pill-swatch" id="sim-packet-dot" style="background: var(--cc-emerald);"></span>
            <span id="sim-packet-label">PACKET</span>
          </div>
          ${nodesMarkup}
          <svg class="wire-labels-layer" viewBox="0 0 ${doc.stageWidth} ${doc.stageHeight}" width="${doc.stageWidth}" height="${doc.stageHeight}" aria-hidden="true">${edgeLabelsMarkup}</svg>
        </div>
      </div>

      ${mapKeyMarkup}
      <div class="canvas-hud">
        <div class="hud-card"><span>Drag to pan · Wheel to zoom · Select any component to inspect</span></div>
        <div class="hud-card" role="group" aria-label="Zoom controls">
          <button type="button" class="btn btn-icon-only" id="btn-zoom-out" aria-label="Zoom out">−</button>
          <span class="zoom-readout" id="zoom-readout" aria-live="polite">100%</span>
          <button type="button" class="btn btn-icon-only" id="btn-zoom-in" aria-label="Zoom in">+</button>
          <button type="button" class="btn" id="btn-zoom-fit">Fit</button>
        </div>
      </div>
    </section>

    <aside class="inspector" aria-label="Component telemetry inspector">
      <div class="inspector-tabs">
        <div class="tablist" role="tablist" aria-label="Inspector views">
          <button type="button" class="tab-btn" role="tab" id="tab-inspector" aria-selected="true" aria-controls="panel-inspector">Inspector</button>
          <button type="button" class="tab-btn" role="tab" id="tab-trace" aria-selected="false" aria-controls="panel-trace">Live Trace</button>
        </div>
        <button type="button" class="btn" id="btn-reset-selection" style="padding: 0.25rem 0.55rem; min-block-size: 1.85rem; font-size: 0.75rem;">Overview</button>
      </div>

      <div class="inspector-scroll" id="inspector-scope">
        <div id="panel-inspector" role="tabpanel" aria-labelledby="tab-inspector">
          <div class="inspector-badge-row">
            <span class="tier-badge" id="insp-badge">OVERVIEW</span>
            <span id="insp-id" style="font-family: var(--cc-font-mono); font-size: 0.75rem; color: var(--cc-ink-3);">SYS</span>
          </div>
          <h2 class="inspector-title" id="insp-title">${escapeHtml(doc.title)}</h2>
          <p class="inspector-summary" id="insp-summary">${escapeHtml(doc.overviewSummary)}</p>
          <div class="inspector-section">
            <h3 class="section-heading">TELEMETRY &amp; METRICS</h3>
            <div class="metrics-grid" id="insp-metrics"></div>
          </div>
          <div class="inspector-section">
            <h3 class="section-heading">CONNECTED LINEAGE</h3>
            <div class="lineage-group" id="insp-lineage"></div>
          </div>
          ${
            doc.legend?.length
              ? `<div class="inspector-section">
            <h3 class="section-heading">COLOUR LEGEND</h3>
            <ul class="legend-list" id="insp-legend">${doc.legend
              .map(
                (entry) =>
                  `<li><span class="pill-swatch" style="background: ${TONE_META[entry.tone].cssVar};"></span> <strong>${escapeHtml(entry.label)}</strong>${entry.description ? ` — ${escapeHtml(entry.description)}` : ''}</li>`,
              )
              .join('')}</ul>
          </div>`
              : ''
          }
          <div class="inspector-section" id="insp-ownership" hidden>
            <h3 class="section-heading">OWNERSHIP &amp; LINKS</h3>
            <p class="inspector-summary" id="insp-owner"></p>
            <p class="inspector-summary" id="insp-tags"></p>
            <div class="lineage-group" id="insp-links"></div>
          </div>
          <div class="inspector-section">
            <h3 class="section-heading">INTERFACE PAYLOAD</h3>
            <pre class="code-card" tabindex="0"><code id="insp-code"></code></pre>
          </div>
        </div>

        <div id="panel-trace" role="tabpanel" aria-labelledby="tab-trace" hidden>
          <div class="inspector-badge-row">
            <span class="tier-badge">EXECUTION TRACE</span>
            <button type="button" class="btn" id="btn-clear-trace" style="padding: 0.2rem 0.5rem; min-block-size: 1.75rem; font-size: 0.75rem;">Clear</button>
          </div>
          <p class="inspector-summary">Trigger a simulation flow above to watch real-time packet hops across the architecture.</p>
          <ol class="trace-list" id="trace-list" aria-live="polite"></ol>
        </div>
      </div>
    </aside>
  </main>

  <div class="title-block" id="title-block" aria-hidden="true">${[titleBlockFor(doc, undefined, new Date(0))].map((b) => [b.title, b.systemTag, b.statusLabel].filter(Boolean).map((t) => `<span>${escapeHtml(String(t))}</span>`).join('')).join('')}</div>
  <div class="presentation-bar" id="presentation-bar" hidden>
    <button type="button" class="btn btn-icon-only" id="btn-pres-prev" aria-label="Previous step">←</button>
    <div class="presentation-pill-info" id="pres-pill-info">Overview</div>
    <button type="button" class="btn btn-icon-only" id="btn-pres-next" aria-label="Next step">→</button>
    <div class="presentation-bar-divider" aria-hidden="true"></div>
    <button type="button" class="btn btn-icon-only" id="btn-pres-play" aria-label="Auto-play tour">▶</button>
    <button type="button" class="btn btn-pres-exit" id="btn-pres-exit" aria-label="Exit presentation">Exit</button>
  </div>
  <aside class="presentation-caption" id="presentation-caption" aria-live="polite" hidden>
    <div class="presentation-caption-header">
      <div class="presentation-caption-badge-row">
        <span class="presentation-caption-badge" id="pres-caption-badge">OVERVIEW</span>
        <span class="presentation-caption-step" id="pres-caption-step">0 of 0</span>
      </div>
      <h2 class="presentation-caption-title" id="pres-caption-title"></h2>
      <div class="presentation-caption-subtitle" id="pres-caption-subtitle"></div>
    </div>
    <p class="presentation-caption-body" id="pres-caption-body"></p>
  </aside>

  <dialog id="matrix-dialog" closedby="any" aria-labelledby="matrix-dialog-title">
    <div class="dialog-shell">
      <div class="dialog-header">
        <h2 id="matrix-dialog-title">Architecture Specification Matrix</h2>
        <form method="dialog"><button type="submit" class="btn" autofocus>Close</button></form>
      </div>
      <div class="dialog-body">
        <table class="matrix-table">
          <caption>Complete inventory of components, upstream sources, downstream targets, and interfaces.</caption>
          <thead>
            <tr><th scope="col">Component</th><th scope="col">Kind</th><th scope="col">Upstream</th><th scope="col">Downstream</th><th scope="col">Interface</th></tr>
          </thead>
          <tbody>${matrixRowsMarkup}</tbody>
        </table>
      </div>
    </div>
  </dialog>

  <dialog id="settings-dialog" closedby="any" aria-labelledby="settings-dialog-title">
    <div class="dialog-shell">
      <div class="dialog-header">
        <h2 id="settings-dialog-title">Display Preferences</h2>
        <form method="dialog"><button type="submit" class="btn" autofocus>Done</button></form>
      </div>
      <div class="dialog-body">
        <fieldset class="theme-fieldset">
          <legend style="font-weight: 700; padding-inline: 0.35rem; font-size: 0.85rem;">Color Scheme</legend>
          <label class="theme-option">
            <span><strong>System Default</strong><span class="theme-option-sub">Follow OS appearance</span></span>
            <input type="radio" name="theme-choice" value="system" checked>
          </label>
          <label class="theme-option">
            <span><strong>Dark Slate</strong><span class="theme-option-sub">High-contrast dark canvas</span></span>
            <input type="radio" name="theme-choice" value="dark">
          </label>
          <label class="theme-option">
            <span><strong>Light Blueprint</strong><span class="theme-option-sub">Daylight architectural drafting paper</span></span>
            <input type="radio" name="theme-choice" value="light">
          </label>
        </fieldset>
      </div>
    </div>
  </dialog>

  <script>
    (() => {
      const DATA = ${serializeScriptJson(runtimePayload)};
      const STAGE_W = ${doc.stageWidth};
      const STAGE_H = ${doc.stageHeight};

      const workspace = document.getElementById('workspace');
      const viewport = document.getElementById('canvas-viewport');
      const stageWorld = document.getElementById('stage-world');
      const zoomReadout = document.getElementById('zoom-readout');
      const nodeButtons = Array.from(document.querySelectorAll('.arch-node'));
      const conduitGroups = Array.from(document.querySelectorAll('.conduit-group'));
      const inspectorScope = document.getElementById('inspector-scope');

      const inspBadge = document.getElementById('insp-badge');
      const inspId = document.getElementById('insp-id');
      const inspTitle = document.getElementById('insp-title');
      const inspSummary = document.getElementById('insp-summary');
      const inspMetrics = document.getElementById('insp-metrics');
      const inspLineage = document.getElementById('insp-lineage');
      const inspCode = document.getElementById('insp-code');
      const traceList = document.getElementById('trace-list');
      const simPacket = document.getElementById('sim-packet');
      const simPacketDot = document.getElementById('sim-packet-dot');
      const simPacketLabel = document.getElementById('sim-packet-label');

      const supportsScopedVT = 'startViewTransition' in Element.prototype;
      function withInspectorTransition(fn) {
        if (!supportsScopedVT) { fn(); return; }
        const vt = inspectorScope.startViewTransition(() => fn());
        vt.ready.catch(() => {});
      }

      let scale = 1, panX = 0, panY = 0;
      function applyTransform() {
        var safe = scale || 1;
        stageWorld.style.zoom = safe;
        if (document.documentElement.dataset.style === 'blueprint') {
          stageWorld.style.setProperty('--cam-scale', String(safe));
          stageWorld.dataset.lod = safe < 0.55 ? 'low' : safe < 0.8 ? 'medium' : 'high';
        }
        stageWorld.style.transform = 'translate(' + (panX / safe) + 'px, ' + (panY / safe) + 'px)';
        stageWorld.style.setProperty('--k', String(Math.min(1.6, Math.max(1, 0.78 / safe))));
        zoomReadout.textContent = Math.round(safe * 100) + '%';
      }
      function fitToViewport() {
        const r = viewport.getBoundingClientRect();
        if (!r.width || !r.height) return;
        scale = Math.max(0.4, Math.min(1.15, Math.min((r.width - 36) / STAGE_W, (r.height - 64) / STAGE_H)));
        panX = Math.round((r.width - STAGE_W * scale) / 2);
        panY = Math.max(12, Math.round((r.height - STAGE_H * scale) / 2 - 10));
        applyTransform();
      }
      function zoomAround(next, cx, cy) {
        const clamped = Math.min(1.85, Math.max(0.38, next));
        const wx = (cx - panX) / scale, wy = (cy - panY) / scale;
        scale = clamped;
        panX = cx - wx * scale;
        panY = cy - wy * scale;
        applyTransform();
      }

      let dragStart = null;
      const contacts = new Map();
      let pinch = null;
      let blockClick = false;
      function localOf(e) {
        const r = viewport.getBoundingClientRect();
        return { x: e.clientX - r.left, y: e.clientY - r.top };
      }
      function pinchFrom(pts) {
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        const distance = Math.max(Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y), 1);
        return { scale: scale, panX: panX, panY: panY, distance: distance, midX: midX, midY: midY };
      }
      function applyPinch(pts) {
        if (!pinch) return;
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        const distance = Math.max(Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y), 1);
        const next = Math.min(1.85, Math.max(0.38, pinch.scale * (distance / pinch.distance)));
        const worldX = (pinch.midX - pinch.panX) / pinch.scale;
        const worldY = (pinch.midY - pinch.panY) / pinch.scale;
        scale = next;
        panX = midX - worldX * scale;
        panY = midY - worldY * scale;
        applyTransform();
      }
      viewport.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || e.target.closest('.arch-node, button')) return;
        dragStart = { x: e.clientX - panX, y: e.clientY - panY };
        viewport.classList.add('is-dragging');
        viewport.setPointerCapture(e.pointerId);
      });
      viewport.addEventListener('pointermove', (e) => {
        if (pinch || !dragStart || !viewport.hasPointerCapture(e.pointerId)) return;
        panX = e.clientX - dragStart.x;
        panY = e.clientY - dragStart.y;
        applyTransform();
      });
      const endDrag = () => {
        if (pinch) return;
        dragStart = null;
        viewport.classList.remove('is-dragging');
      };
      viewport.addEventListener('pointerup', endDrag);
      viewport.addEventListener('pointercancel', endDrag);
      viewport.addEventListener('lostpointercapture', endDrag);

      viewport.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || (e.pointerType !== 'touch' && e.pointerType !== 'pen')) return;
        const target = e.target;
        if (target.closest && target.closest('button, a, input, textarea, select') && !target.closest('.arch-node')) return;
        contacts.set(e.pointerId, localOf(e));
        if (contacts.size < 2) return;
        pinch = pinchFrom([...contacts.values()]);
        blockClick = true;
        dragStart = null;
        for (const id of contacts.keys()) {
          try { viewport.setPointerCapture(id); } catch (err) { /* pointer already ended */ }
        }
        e.preventDefault();
        e.stopPropagation();
      }, true);
      viewport.addEventListener('pointermove', (e) => {
        if (!contacts.has(e.pointerId)) return;
        contacts.set(e.pointerId, localOf(e));
        if (pinch && contacts.size >= 2) applyPinch([...contacts.values()]);
      }, true);
      function forgetContact(e) {
        if (!contacts.has(e.pointerId)) return;
        contacts.delete(e.pointerId);
        if (contacts.size >= 2) pinch = pinchFrom([...contacts.values()]);
        else pinch = null;
        if (contacts.size === 0) window.setTimeout(() => { blockClick = false; }, 0);
      }
      viewport.addEventListener('pointerup', forgetContact, true);
      viewport.addEventListener('pointercancel', forgetContact, true);
      document.addEventListener('click', (e) => {
        if (!blockClick) return;
        e.preventDefault();
        e.stopPropagation();
      }, true);

      viewport.addEventListener('wheel', (e) => {
        e.preventDefault();
        const r = viewport.getBoundingClientRect();
        zoomAround(scale * (e.deltaY < 0 ? 1.08 : 0.92), e.clientX - r.left, e.clientY - r.top);
      }, { passive: false });

      document.getElementById('btn-zoom-in').addEventListener('click', () => {
        const r = viewport.getBoundingClientRect(); zoomAround(scale * 1.15, r.width / 2, r.height / 2);
      });
      document.getElementById('btn-zoom-out').addEventListener('click', () => {
        const r = viewport.getBoundingClientRect(); zoomAround(scale / 1.15, r.width / 2, r.height / 2);
      });
      document.getElementById('btn-zoom-fit').addEventListener('click', fitToViewport);
      window.addEventListener('resize', fitToViewport);

      function renderMetrics(items) {
        inspMetrics.replaceChildren();
        for (const m of items) {
          const box = document.createElement('div'); box.className = 'metric-box';
          const l = document.createElement('span'); l.className = 'metric-label'; l.textContent = m.label;
          const v = document.createElement('span'); v.className = 'metric-value'; v.textContent = m.value;
          box.append(l, v); inspMetrics.appendChild(box);
        }
      }
      function renderLineage(up, down) {
        inspLineage.replaceChildren();
        const buildRow = (title, ids) => {
          const wrap = document.createElement('div');
          const lbl = document.createElement('span'); lbl.className = 'metric-label'; lbl.style.marginBlockEnd = '0.25rem'; lbl.textContent = title;
          wrap.appendChild(lbl);
          const row = document.createElement('div'); row.className = 'lineage-chips';
          if (!ids.length) {
            const none = document.createElement('span'); none.style.fontSize = '0.8rem'; none.style.color = 'var(--cc-ink-3)'; none.textContent = 'None';
            row.appendChild(none);
          } else {
            for (const id of ids) {
              const b = document.createElement('button'); b.type = 'button'; b.className = 'lineage-chip';
              b.textContent = DATA.nodeShortLabels[id] || id;
              b.addEventListener('click', () => selectNode(id));
              row.appendChild(b);
            }
          }
          wrap.appendChild(row);
          return wrap;
        };
        inspLineage.append(buildRow('Upstream Sources', up), buildRow('Downstream Consumers', down));
      }

      let kTone = null;
      const callouts = [...document.querySelectorAll('.is-callout')];
      function syncKey(t) {
        kTone = t || null;
        for (const b of document.querySelectorAll('#export-map-key [data-tone]')) b.setAttribute('aria-pressed', String(b.dataset.tone === kTone));
        for (const c of callouts) c.classList.toggle('is-dimmed', Boolean(kTone && c.dataset.accent !== kTone));
        if (kTone) for (const b of nodeButtons) if (b.dataset.accent !== kTone) { b.classList.add('is-dimmed'); b.classList.remove('is-related'); }
      }

      function selectNode(nodeId) {
        syncKey(null);
        const data = DATA.nodes[nodeId];
        if (!data) return;
        for (const btn of nodeButtons) {
          const id = btn.dataset.node;
          const connected = id === nodeId || data.upstream.includes(id) || data.downstream.includes(id);
          btn.setAttribute('aria-pressed', String(id === nodeId));
          btn.classList.toggle('is-dimmed', !connected);
        }
        for (const g of conduitGroups) {
          const touches = g.dataset.from === nodeId || g.dataset.to === nodeId;
          g.classList.toggle('is-highlighted', touches);
          g.classList.toggle('is-dimmed', !touches);
        }
        withInspectorTransition(() => {
          inspBadge.textContent = data.tierLabel;
          inspId.textContent = nodeId.toUpperCase();
          inspTitle.textContent = data.title;
          inspSummary.textContent = data.summary;
          renderMetrics(data.metrics);
          renderLineage(data.upstream, data.downstream);
          renderOwnership(data);
          inspCode.textContent = data.code;
        });
      }

      function renderOwnership(data) {
        const section = document.getElementById('insp-ownership');
        const links = (data && data.links) || [];
        const tags = (data && data.tags) || [];
        const owner = (data && data.owner) || '';
        section.hidden = !(owner || tags.length || links.length);
        document.getElementById('insp-owner').textContent = owner ? 'Owner: ' + owner : '';
        document.getElementById('insp-tags').textContent = tags.length ? 'Tags: ' + tags.join(', ') : '';
        const box = document.getElementById('insp-links');
        box.replaceChildren();
        for (const link of links) {
          if (!/^(https?:|mailto:)/i.test(link.url)) continue;
          const a = document.createElement('a');
          a.href = link.url;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.textContent = link.label;
          box.appendChild(a);
        }
      }

      function showOverview() {
        syncKey(null);
        for (const btn of nodeButtons) { btn.setAttribute('aria-pressed', 'false'); btn.classList.remove('is-dimmed'); }
        for (const g of conduitGroups) g.classList.remove('is-highlighted', 'is-dimmed');
        withInspectorTransition(() => {
          inspBadge.textContent = 'System overview';
          inspId.textContent = 'ALL';
          inspTitle.textContent = ${serializeScriptJson(doc.title)};
          inspSummary.textContent = DATA.overviewSummary;
          renderMetrics([
            { label: 'Components', value: String(Object.keys(DATA.nodes).length) },
            { label: 'Streams', value: String(conduitGroups.length) }
          ]);
          renderLineage([], Object.keys(DATA.nodes));
          renderOwnership(null);
          inspCode.textContent = JSON.stringify({ title: ${serializeScriptJson(doc.title)}, nodes: Object.keys(DATA.nodes).length, streams: conduitGroups.length }, null, 2);
        });
      }

      function applyMultiSelection(sel) {
        if (!sel || sel.type !== 'multi') return;
        const selectedNodes = new Set(sel.ids || []);
        const multiEdges = sel.edgeIds || [];
        const excludedEdges = new Set(sel.excludedEdgeIds || []);
        const selectedZones = new Set(sel.zoneIds || []);
        const selectedNotes = new Set(sel.notesIds || []);

        const relatedNodes = new Set();
        for (const sId of selectedNodes) {
          const data = DATA.nodes[sId];
          if (data) {
            for (const u of data.upstream) relatedNodes.add(u);
            for (const d of data.downstream) relatedNodes.add(d);
          }
        }
        for (const btn of nodeButtons) {
          const id = btn.dataset.node;
          const isSel = selectedNodes.has(id);
          const isRel = relatedNodes.has(id);
          btn.setAttribute('aria-pressed', String(isSel));
          btn.classList.toggle('is-related', isRel && !isSel);
          btn.classList.toggle('is-dimmed', !isSel && !isRel && selectedNodes.size > 0);
        }

        for (const g of conduitGroups) {
          const edgeId = g.dataset.edge;
          const touches = selectedNodes.has(g.dataset.from) || selectedNodes.has(g.dataset.to);
          const isExplicit = multiEdges.includes(edgeId);
          const isExcluded = excludedEdges.has(edgeId);
          const active = (touches || isExplicit) && !isExcluded;
          g.classList.toggle('is-highlighted', active);
          g.classList.toggle('is-dimmed', !active);
          g.classList.toggle('is-selected', isExplicit && !isExcluded);
        }

        for (const z of document.querySelectorAll('.zone-banner')) {
          const zId = z.dataset.zoneId;
          z.classList.toggle('is-selected', selectedZones.has(zId));
        }

        for (const n of document.querySelectorAll('.blueprint-spec')) {
          const nId = n.dataset.notesId;
          n.classList.toggle('is-selected', selectedNotes.has(nId));
        }

        withInspectorTransition(() => {
          inspBadge.textContent = 'Multi selection';
          inspId.textContent = selectedNodes.size + ' SELECTED';
          inspTitle.textContent = selectedNodes.size + ' Components Selected';
          const selTitles = Array.from(selectedNodes).map(id => DATA.nodeShortLabels[id] || id);
          inspSummary.textContent = selTitles.length ? 'Selected: ' + selTitles.join(', ') : 'Components and connectors highlighted.';
          renderMetrics([
            { label: 'Components', value: String(selectedNodes.size) },
            { label: 'Zones', value: String(selectedZones.size) },
            { label: 'Notes Cards', value: String(selectedNotes.size) },
            { label: 'Connectors', value: String(multiEdges.length) },
          ]);
          inspLineage.replaceChildren();
          inspCode.textContent = JSON.stringify(sel, null, 2);
        });
      }

      for (const btn of nodeButtons) btn.addEventListener('click', () => selectNode(btn.dataset.node));
      document.getElementById('btn-reset-selection').addEventListener('click', showOverview);

      document.getElementById('export-map-key')?.addEventListener('click', (e) => {
        const t = e.target.closest?.('[data-tone]')?.dataset.tone;
        if (!t) return;
        if (kTone === t) { showOverview(); return; }
        const ids = nodeButtons.filter((b) => b.dataset.accent === t).map((b) => b.dataset.node);
        const s = new Set(ids), edgeIds = [], excludedEdgeIds = [];
        for (const g of conduitGroups) {
          if (g.dataset.tone === t) edgeIds.push(g.dataset.edge);
          else if (s.has(g.dataset.from) || s.has(g.dataset.to)) excludedEdgeIds.push(g.dataset.edge);
        }
        applyMultiSelection({ type: 'multi', ids, edgeIds, excludedEdgeIds, notesIds: callouts.filter((c) => c.dataset.accent === t).map((c) => c.dataset.notesId) });
        syncKey(t);
      });

      for (const radio of document.querySelectorAll('input[name="flow-filter"]')) {
        radio.addEventListener('change', () => { if (radio.checked) workspace.dataset.flow = radio.value; });
      }

      const tabInsp = document.getElementById('tab-inspector');
      const tabTrace = document.getElementById('tab-trace');
      const panelInsp = document.getElementById('panel-inspector');
      const panelTrace = document.getElementById('panel-trace');
      function switchTab(mode) {
        const isInsp = mode === 'inspector';
        tabInsp.setAttribute('aria-selected', String(isInsp));
        tabTrace.setAttribute('aria-selected', String(!isInsp));
        withInspectorTransition(() => { panelInsp.hidden = !isInsp; panelTrace.hidden = isInsp; });
      }
      tabInsp.addEventListener('click', () => switchTab('inspector'));
      tabTrace.addEventListener('click', () => switchTab('trace'));

      function appendTrace(stepLabel, message, tone) {
        const li = document.createElement('li'); li.className = 'trace-item'; li.dataset.tone = tone;
        const meta = document.createElement('div'); meta.className = 'trace-meta';
        const s1 = document.createElement('span'); s1.textContent = stepLabel;
        const s2 = document.createElement('span'); s2.textContent = new Date().toLocaleTimeString([], { hour12: false });
        meta.append(s1, s2);
        const body = document.createElement('p'); body.className = 'trace-body'; body.textContent = message;
        li.append(meta, body);
        traceList.prepend(li);
      }

      const TONE_CSS = ${serializeScriptJson(TONE_CSS)};

      let simTimer = null;
      function clearSim() {
        if (simTimer) { clearTimeout(simTimer); simTimer = null; }
        simPacket.hidden = true;
        for (const btn of nodeButtons) delete btn.dataset.simActive;
      }

      function runSim(simId) {
        const scenario = DATA.simulations.find((s) => s.id === simId);
        if (!scenario || !scenario.steps.length) return;
        clearSim();
        switchTab('trace');
        workspace.dataset.flow = 'all';
        const allRadio = document.querySelector('input[name="flow-filter"][value="all"]');
        if (allRadio) allRadio.checked = true;

        let idx = 0;
        const stepNext = () => {
          if (idx >= scenario.steps.length) {
            simTimer = setTimeout(clearSim, 1100);
            return;
          }
          const st = scenario.steps[idx];
          const [accent, soft] = TONE_CSS[st.tone] || TONE_CSS.emerald;
          for (const btn of nodeButtons) {
            if (st.nodes.includes(btn.dataset.node)) {
              btn.dataset.simActive = 'true';
              btn.style.setProperty('--sim-accent', accent);
              btn.style.setProperty('--sim-accent-soft', soft);
            } else {
              delete btn.dataset.simActive;
            }
          }
          const anchor = DATA.nodes[st.nodes[0]];
          if (anchor) {
            simPacket.hidden = false;
            simPacket.dataset.tone = st.tone;
            simPacketDot.style.background = accent;
            simPacketLabel.textContent = st.label;
            simPacket.style.setProperty('--px', String(anchor.center[0]));
            simPacket.style.setProperty('--py', String(anchor.center[1] - 64));
          }
          appendTrace('STEP 0' + (idx + 1), st.trace, st.tone);
          idx++;
          simTimer = setTimeout(stepNext, 950);
        };
        stepNext();
      }

      for (const btn of document.querySelectorAll('[data-sim-id]')) {
        btn.addEventListener('click', () => runSim(btn.dataset.simId));
      }
      document.getElementById('btn-clear-trace').addEventListener('click', () => traceList.replaceChildren());

      const btnMotion = document.getElementById('btn-toggle-motion');
      btnMotion.addEventListener('click', () => {
        const paused = document.body.classList.toggle('motion-paused');
        btnMotion.setAttribute('aria-pressed', String(paused));
        btnMotion.textContent = paused ? 'Resume' : 'Pause';
      });

      const matrixDialog = document.getElementById('matrix-dialog');
      const settingsDialog = document.getElementById('settings-dialog');
      document.getElementById('btn-open-matrix').addEventListener('click', () => matrixDialog.showModal());
      document.getElementById('btn-open-settings').addEventListener('click', () => settingsDialog.showModal());

      if (!('closedBy' in HTMLDialogElement.prototype)) {
        const outside = (e, d) => {
          const r = d.getBoundingClientRect();
          return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
        };
        for (const d of [matrixDialog, settingsDialog]) {
          let downOut = false;
          d.addEventListener('pointerdown', (e) => { downOut = outside(e, d); });
          d.addEventListener('pointerup', (e) => { if (downOut && outside(e, d)) d.close(); });
        }
      }

      // Presentation Mode & Guided Tour
      const presBar = document.getElementById('presentation-bar');
      const presCaption = document.getElementById('presentation-caption');
      const presPill = document.getElementById('pres-pill-info');
      const presBadge = document.getElementById('pres-caption-badge');
      const presStep = document.getElementById('pres-caption-step');
      const presTitle = document.getElementById('pres-caption-title');
      const presSubtitle = document.getElementById('pres-caption-subtitle');
      const presBody = document.getElementById('pres-caption-body');
      const btnPresPlay = document.getElementById('btn-pres-play');

      const tourNodes = Object.entries(DATA.nodes);
      let presActive = false;
      let presIndex = 0;
      let presAutoPlayTimer = null;

      function updatePresUi() {
        if (!presActive) return;
        presBar.hidden = false;
        presCaption.hidden = false;
        if (presIndex === 0) {
          presPill.textContent = 'Overview (' + tourNodes.length + ' nodes)';
          presBadge.textContent = 'Architecture';
          presStep.textContent = 'System Overview';
          presTitle.textContent = ${serializeScriptJson(doc.title || 'Architecture Overview')};
          presSubtitle.textContent = 'System Architecture';
          presBody.textContent = ${serializeScriptJson(doc.overviewSummary || 'Comprehensive view of system components, boundaries, and real-time event telemetry.')};
          showOverview();
          fitToViewport();
        } else {
          const entry = tourNodes[presIndex - 1];
          const nId = entry[0];
          const n = entry[1];
          presPill.textContent = presIndex + ' of ' + tourNodes.length;
          presBadge.textContent = 'Component';
          presStep.textContent = 'Step ' + presIndex + ' of ' + tourNodes.length;
          presTitle.textContent = n.title || nId;
          presSubtitle.textContent = n.subtitle || ('Component 0' + presIndex);
          presBody.textContent = n.summary || ('Active component in system architecture transmitting ' + n.accent + ' telemetry.');
          selectNode(nId);
          const r = viewport.getBoundingClientRect();
          scale = 1.05;
          panX = Math.round((r.width / 2) - n.center[0] * scale);
          panY = Math.round((r.height / 2) - n.center[1] * scale - 40);
          applyTransform();
        }
      }

      let walk = null;
      let choiceHost = null;
      function isFlowPage() { return document.documentElement.dataset.diagramKind === 'flowchart'; }
      function wireOf(id) { return (DATA.wires || []).filter((w) => w.from === id); }
      function isAsk(id) {
        const n = DATA.nodes[id];
        return !!n && (n.shape === 'diamond' || n.ask);
      }
      function walkStart() {
        const ids = Object.keys(DATA.nodes);
        const short = DATA.nodeShortLabels || {};
        const named = ids.find((id) => /\\b(start|begin)\\b/i.test(short[id] || '') && (DATA.nodes[id].shape === 'pill' || DATA.nodes[id].shape === 'circle'));
        if (named) return named;
        const into = new Set((DATA.wires || []).map((w) => w.to));
        return ids.find((id) => !into.has(id)) || ids[0] || '';
      }
      function clearWalkMarks() {
        if (choiceHost) choiceHost.replaceChildren();
        for (const el of document.querySelectorAll('[data-walk]')) delete el.dataset.walk;
      }
      function paintWalk() {
        if (!walk) return;
        const litN = new Set(walk.path);
        const litE = new Set(walk.edges);
        const cur = walk.path[walk.path.length - 1];
        const open = wireOf(cur);
        const choosing = open.length > 0 && (isAsk(cur) || open.length > 1);
        const choiceE = new Set(choosing ? open.map((w) => w.id) : []);
        const choiceN = new Set(choosing ? open.map((w) => w.to) : []);
        for (const b of nodeButtons) {
          const id = b.dataset.node;
          b.dataset.walk = litN.has(id) ? 'lit' : choiceN.has(id) ? 'choice' : 'dim';
        }
        for (const g of document.querySelectorAll('[data-edge]')) {
          const id = g.dataset.edge;
          g.dataset.walk = litE.has(id) ? 'lit' : choiceE.has(id) ? 'choice' : 'dim';
        }
        if (!choiceHost) {
          choiceHost = document.createElement('div');
          choiceHost.id = 'walk-choices';
          document.getElementById('stage-world').appendChild(choiceHost);
        }
        choiceHost.replaceChildren();
        if (choosing) open.forEach((w, i) => {
          const n = DATA.nodes[w.to];
          if (!n || !n.center) return;
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'walk-choice';
          b.textContent = w.label || ('Branch ' + (i + 1));
          b.setAttribute('aria-keyshortcuts', String(i + 1));
          b.style.left = n.center[0] + 'px';
          b.style.top = (n.center[1] - 36) + 'px';
          b.addEventListener('click', () => takeWire(w));
          choiceHost.appendChild(b);
        });
        const n = DATA.nodes[cur];
        presBar.hidden = false;
        presCaption.hidden = false;
        presPill.textContent = DATA.nodeShortLabels[cur] || cur;
        presBadge.textContent = choosing ? 'Choose' : 'Walk';
        presStep.textContent = 'Step ' + walk.path.length;
        presTitle.textContent = DATA.nodeShortLabels[cur] || cur;
        presSubtitle.textContent = open.length === 0 ? 'End of this path' : (choosing ? 'Pick a branch, or press 1 or 2' : 'Next follows the line');
        presBody.textContent = (n && n.summary) || '';
        selectNode(cur);
        if (n && n.center) {
          const r = viewport.getBoundingClientRect();
          scale = 1.05;
          panX = Math.round((r.width / 2) - n.center[0] * scale);
          panY = Math.round((r.height / 2) - n.center[1] * scale - 40);
          applyTransform();
        }
      }
      function takeWire(w) {
        walk.path.push(w.to);
        walk.edges.push(w.id);
        paintWalk();
      }
      function enterWalk() {
        const id = walkStart();
        if (!id) return;
        walk = { path: [id], edges: [] };
        presActive = true;
        document.body.dataset.presenting = 'true';
        if (btnPresPlay) btnPresPlay.hidden = true;
        paintWalk();
      }

      function enterPresentation(idx) {
        if (isFlowPage()) { enterWalk(); return; }
        presActive = true;
        document.body.dataset.presenting = 'true';
        presIndex = idx || 0;
        updatePresUi();
      }

      function exitPresentation() {
        presActive = false;
        walk = null;
        clearWalkMarks();
        if (btnPresPlay) btnPresPlay.hidden = false;
        delete document.body.dataset.presenting;
        presBar.hidden = true;
        presCaption.hidden = true;
        if (presAutoPlayTimer) { clearInterval(presAutoPlayTimer); presAutoPlayTimer = null; }
        fitToViewport();
      }

      function presNext() {
        if (!presActive) return;
        if (walk) {
          const cur = walk.path[walk.path.length - 1];
          const open = wireOf(cur);
          if (!isAsk(cur) && open.length === 1) takeWire(open[0]);
          return;
        }
        presIndex = (tourNodes.length === 0) ? 0 : (presIndex + 1) % (tourNodes.length + 1);
        updatePresUi();
      }

      function presPrev() {
        if (!presActive) return;
        if (walk) {
          if (walk.path.length > 1) { walk.path.pop(); walk.edges.pop(); paintWalk(); }
          return;
        }
        presIndex = (tourNodes.length === 0) ? 0 : (presIndex - 1 + tourNodes.length + 1) % (tourNodes.length + 1);
        updatePresUi();
      }

      function togglePresAutoPlay() {
        if (presAutoPlayTimer) {
          clearInterval(presAutoPlayTimer);
          presAutoPlayTimer = null;
          btnPresPlay.textContent = '▶';
        } else {
          btnPresPlay.textContent = '⏸';
          presAutoPlayTimer = setInterval(presNext, 4500);
        }
      }

      document.getElementById('btn-enter-presentation')?.addEventListener('click', () => {
        if (presActive) exitPresentation(); else enterPresentation(0);
      });
      document.getElementById('btn-pres-exit')?.addEventListener('click', exitPresentation);
      document.getElementById('btn-pres-next')?.addEventListener('click', () => {
        if (presAutoPlayTimer) togglePresAutoPlay();
        presNext();
      });
      document.getElementById('btn-pres-prev')?.addEventListener('click', () => {
        if (presAutoPlayTimer) togglePresAutoPlay();
        presPrev();
      });
      btnPresPlay?.addEventListener('click', togglePresAutoPlay);

      window.addEventListener('keydown', (e) => {
        if (presActive) {
          if (e.key === 'Escape' || e.key.toLowerCase() === 'p') { e.preventDefault(); exitPresentation(); return; }
          if (walk && e.key >= '1' && e.key <= '9') {
            const open = wireOf(walk.path[walk.path.length - 1]);
            const picked = open[Number(e.key) - 1];
            if (picked) { e.preventDefault(); takeWire(picked); }
            return;
          }
          if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') { e.preventDefault(); presNext(); return; }
          if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); presPrev(); return; }
          if (e.key === 'Home') {
            e.preventDefault();
            if (walk) { walk.path = walk.path.slice(0, 1); walk.edges = []; paintWalk(); }
            else { presIndex = 0; updatePresUi(); }
            return;
          }
        } else if (e.key.toLowerCase() === 'p' && !e.metaKey && !e.ctrlKey) {
          const activeTag = (document.activeElement || {}).tagName;
          if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;
          e.preventDefault();
          enterPresentation(0);
        }
      });

      window.conduitBindColorScheme(document.querySelector('meta[name="color-scheme"]'));

      document.addEventListener('click', (e) => {
        const b = e.target.closest && e.target.closest('[data-ccnode]');
        if (!b || b.hasAttribute('data-ccgo')) return;
        const id = b.getAttribute('data-ccnode');
        const n = id && DATA.nodes[id];
        if (!n) return;
        e.preventDefault();
        e.stopPropagation();
        selectNode(id);
        if (n.center) {
          const r = viewport.getBoundingClientRect();
          scale = 1.05;
          panX = Math.round((r.width / 2) - n.center[0] * scale);
          panY = Math.round((r.height / 2) - n.center[1] * scale - 40);
          applyTransform();
        }
      }, true);
      if (window.__ccFocus && DATA.nodes[window.__ccFocus]) {
        selectNode(window.__ccFocus);
        delete window.__ccFocus;
      } else if (DATA.initialSelection && DATA.initialSelection.type === 'multi') {
        applyMultiSelection(DATA.initialSelection);
      } else {
        const firstId = Object.keys(DATA.nodes)[0];
        if (firstId) selectNode(firstId);
        else showOverview();
      }
      requestAnimationFrame(fitToViewport);
    })();
  </script>
  ${pagesMarkup}
  ${options?.levels ? LEVEL_NAV_SCRIPT : ''}
</body>
</html>`;
}

/** Opens another level's page in place. The table of pages lives on `window`, which survives `document.open`. */
const LEVEL_NAV_SCRIPT = `<script>
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-ccgo]');
      var pages = window.__ccLevels;
      if (!b || !pages) return;
      e.stopPropagation();
      var focus = b.getAttribute('data-ccnode');
      if (focus) window.__ccFocus = focus;
      var html = pages[Number(b.getAttribute('data-ccgo'))];
      if (typeof html !== 'string') return;
      document.open();
      document.write(html);
      document.close();
    }, true);
  </script>`;

/**
 * The page for a diagram whose components may hold levels, and whose file may hold several pages (D10). Every level
 * of every page becomes its own HTML page, and the ⤵ badges, the breadcrumb and the page tabs swap between them, so
 * the export stays one file with the same drill-down and the same tabs as the studio.
 */
export function generateStandaloneHtmlWithLevels(doc: DiagramDocument, options?: StandaloneHtmlOptions): string {
  const entries: Array<{ page: number; path: string[]; pageDoc: DiagramDocument }> = [];
  const pages = pageList(doc);
  for (const p of pages) {
    const pageDoc = viewOfPage(doc, p.index);
    const walk = (path: string[], content: LevelContent) => {
      entries.push({ page: p.index, path, pageDoc });
      for (const node of content.nodes) if (node.child) walk([...path, node.id], node.child);
    };
    walk([], pageDoc);
  }
  if (entries.length === 1) return generateStandaloneHtml(doc, options);

  const slot = (page: number, path: string[]) => `${page}|${path.join('\u0000')}`;
  const indexOf = new Map(entries.map((e, i) => [slot(e.page, e.path), i]));
  const key = (page: number, path: string[]) => String(indexOf.get(slot(page, path)) ?? 0);
  const tabs = pages.map((p) => ({ title: p.title, key: key(p.index, []), id: p.id }));
  const html = entries.map((e, i) =>
    generateStandaloneHtml(viewOfLevel(e.pageDoc, e.path), {
      initialSelection: i === 0 ? options?.initialSelection : undefined,
      // Only the first page carries the fonts; the others take them from the window.
      ...(i === 0 && options?.fontFaceCss ? { fontFaceCss: options.fontFaceCss } : {}),
      levels: {
        childKey: (id) => key(e.page, [...e.path, id]),
        crumbs: breadcrumb(e.pageDoc, e.path).map((c) => ({ title: c.title, key: key(e.page, c.path) })),
      },
      ...(pages.length > 1 ? { pages: { tabs, current: e.page } } : {}),
    }),
  );
  const table = `<script>window.__ccLevels = window.__ccLevels || ${serializeScriptJson(html)};</script>`;
  const root = html[0];
  const at = root.lastIndexOf('</body>');
  return at < 0 ? root + table : root.slice(0, at) + table + root.slice(at);
}
