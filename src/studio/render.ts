/** Stage rendering for zones, notes, wires, and components. */
import { invalidateChaos } from './chaos';
import { paintDlqLinks } from './queueBacklog';
import { loadDiagramStyles } from './diagramStyles';
import { paintRedline } from './redline';
import { paintTitleBlockStrip } from './titleBlockStrip';
import { invalidateInsights } from './insights';
import { paintGroupOutlines } from './groupOutlines';
import {
  canvasStatsPill,
  docBrandCluster,
  docBrandGlyph,
  docBrandLogo,
  docTitleHeadingEl,
  emptyStageOverlay,
  framesLayer,
  matrixDialog,
  matrixTbody,
  propPanelHeading,
  restoreBannerText,
  restoreSessionBanner,
  stageWorld,
  wireHandlesSvg,
  wireLabelsSvg,
  wiresSvg,
} from './dom';
import { app, getPendingRestoreOffer, setSelection, updateDocumentTitle } from './state';
import type { SelectionTarget } from '../types';
import { renderPropertyEditor, syncDataViewInspector } from './inspectorChunk';
import { renderSimButtons } from './interactions';
import { normalizeBrandAccent } from '../core/brand';
import { sanitizeIconImage } from '../core/nodeStyle';
import {
  renderNodes,
  renderNotesCards,
  renderWiresOnly,
  renderZones,
  updateVisualSelectionHighlights,
} from './keyedStage';
import { reconcileKeyed } from './reconcile';
import { scheduleMinimapPaint } from './minimap';
import { paintLevels } from './levels';
import { paintPageTabs } from './pageTabs';
import { paintOutline } from './outlineTrigger';

export {
  renderNodes,
  renderNotesCards,
  renderWiresOnly,
  renderZones,
  updateVisualSelectionHighlights,
};

// ---------------------------------------------------------------------------
// Rendering Pipeline (Stage + Wires + Property Editor + Telemetry Inspector)
// ---------------------------------------------------------------------------
export function requestInspectorRefresh(): void {
  if (app.workspaceMode === 'design') renderPropertyEditor();
  else syncDataViewInspector();
}

/**
 * Change the selection through the controller.
 * An unchanged key skips the inspector rebuild unless the panel heading is stale
 * or the caller asks for a refresh.
 */
export function applySelection(
  next: SelectionTarget,
  options?: { refreshIfUnchanged?: boolean; expectedHeading?: string },
): void {
  const changed = setSelection(next);
  if (changed) return;
  const headingStale =
    options?.expectedHeading !== undefined &&
    propPanelHeading.textContent !== options.expectedHeading;
  if (options?.refreshIfUnchanged || headingStale) requestInspectorRefresh();
}

/** Assigning textContent replaces the text node even when the value is unchanged, dirtying layout. */
function setText(el: Element, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

function paintDocumentBrand(): void {
  const accent = normalizeBrandAccent(app.doc.brand?.accent);
  const logo = sanitizeIconImage(app.doc.brand?.logo);
  if (accent) {
    docBrandCluster.dataset.brand = 'true';
    docBrandCluster.style.setProperty('--brand-accent', accent);
  } else {
    delete docBrandCluster.dataset.brand;
    docBrandCluster.style.removeProperty('--brand-accent');
  }
  if (logo) {
    docBrandLogo.hidden = false;
    // Re-assigning an identical src re-runs the image load algorithm.
    if (docBrandLogo.getAttribute('src') !== logo) docBrandLogo.src = logo;
    docBrandGlyph.style.display = 'none';
  } else {
    docBrandLogo.hidden = true;
    if (docBrandLogo.hasAttribute('src')) docBrandLogo.removeAttribute('src');
    docBrandGlyph.style.display = '';
  }
}

/** Frames are drawn by a lazy chunk, loaded only for a diagram that has frames (or still shows some to clear). */
function paintFrames(): void {
  const has = Boolean(app.doc.frames?.length);
  if (!has && framesLayer.childElementCount === 0) return;
  void import('./frameStage').then((m) => m.renderFrames());
}

function paintDiagramKind(): void {
  const kind = app.doc.diagramKind === 'flowchart' ? 'flowchart' : 'architecture';
  // Rewriting an unchanged attribute still notifies observers. The dock reads that as a page change and puts the
  // carried component back, so Shift-click would place only once.
  const root = document.documentElement;
  if (root.dataset.diagramKind !== kind) root.dataset.diagramKind = kind;
  const workspaceEl = document.getElementById('workspace');
  if (workspaceEl && workspaceEl.dataset.diagramKind !== kind) workspaceEl.dataset.diagramKind = kind;
  const mark = document.getElementById('doc-kind-mark');
  if (mark) mark.hidden = kind !== 'flowchart';
  if (kind !== 'flowchart' || (app.lens !== 'traffic' && app.lens !== 'review')) return;
  const design = document.querySelector<HTMLInputElement>('input[name="workspace-mode"][value="design"]');
  if (!design || design.checked) {
    app.lens = 'design';
    if (workspaceEl) {
      workspaceEl.dataset.mode = 'design';
      workspaceEl.dataset.lens = 'design';
    }
    return;
  }
  design.checked = true;
  design.dispatchEvent(new Event('change'));
}

export function renderAll(rebuildInspector = true): void {
  paintDiagramKind();
  const workspaceEl = document.getElementById('workspace');
  const rootDoc = app.levelRoot ?? app.doc;
  const style = rootDoc.style;
  const showShadows = rootDoc.showShadows !== false;
  if (workspaceEl) {
    if (style) {
      void loadDiagramStyles().catch(() => { /* Retry on the next render after reconnecting. */ });
      workspaceEl.dataset.style = style;
    } else delete workspaceEl.dataset.style;
    if (!showShadows) workspaceEl.dataset.shadows = 'off';
    else delete workspaceEl.dataset.shadows;
  }
  const styleSelect = document.getElementById('view-style') as HTMLSelectElement | null;
  if (styleSelect) styleSelect.value = style ?? '';
  const shadowsChk = document.getElementById('view-shadows') as HTMLInputElement | null;
  if (shadowsChk) shadowsChk.checked = showShadows;
  invalidateChaos();
  invalidateInsights();
  const isEmpty = app.doc.nodes.length === 0 && app.doc.zones.length === 0 && app.doc.notesCards.length === 0;
  emptyStageOverlay.hidden = !isEmpty;
  const pending = getPendingRestoreOffer();
  const hasPending = Boolean(
    pending &&
      (pending.nodes.length > 0 ||
        (pending.zones && pending.zones.length > 0) ||
        (pending.notesCards && pending.notesCards.length > 0))
  );

  if (hasPending && pending) {
    const count = pending.nodes.length;
    const countLabel = `${count} ${count === 1 ? 'component' : 'components'}`;
    if (restoreBannerText) {
      setText(restoreBannerText, `Previous session (${countLabel}) available from this browser`);
    }
    if (restoreSessionBanner) {
      restoreSessionBanner.hidden = false;
    }
  } else {
    if (restoreSessionBanner) {
      restoreSessionBanner.hidden = true;
    }
  }

  setText(docTitleHeadingEl, app.doc.title || 'Untitled Architecture');
  updateDocumentTitle();
  paintDocumentBrand();
  setText(
    canvasStatsPill,
    `${app.doc.nodes.length} ${app.doc.nodes.length === 1 ? 'component' : 'components'}, ${app.doc.edges.length} ${app.doc.edges.length === 1 ? 'wire' : 'wires'}`,
  );

  renderStageSize();

  paintFrames();
  renderZones();
  renderNotesCards(false);
  renderWiresOnly();
  renderNodes(true);
  paintDlqLinks();
  paintRedline();
  paintTitleBlockStrip();
  renderSimButtons();
  if (matrixDialog?.open) renderMatrixTable();
  updateVisualSelectionHighlights();
  paintGroupOutlines();
  paintLevels();
  paintPageTabs();
  paintOutline();

  if (rebuildInspector) {
    if (app.workspaceMode === 'design') {
      renderPropertyEditor();
    } else {
      syncDataViewInspector();
    }
  }
  scheduleMinimapPaint();
}

// ---------------------------------------------------------------------------
// Specification Matrix Table
// ---------------------------------------------------------------------------
export function renderMatrixTable(): void {
  if (app.doc.nodes.length === 0) {
    matrixTbody.replaceChildren();
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 5;
    td.style.color = 'var(--cc-ink-3)';
    td.textContent = 'No components placed on the canvas yet.';
    tr.appendChild(td);
    matrixTbody.appendChild(tr);
    return;
  }

  const titleById = new Map(app.doc.nodes.map((n) => [n.id, n.title]));
  const upstreamById = new Map<string, string[]>();
  const downstreamById = new Map<string, string[]>();
  for (const edge of app.doc.edges) {
    const fromTitle = titleById.get(edge.from);
    const toTitle = titleById.get(edge.to);
    if (fromTitle !== undefined && toTitle !== undefined) {
      let down = downstreamById.get(edge.from);
      if (!down) {
        down = [];
        downstreamById.set(edge.from, down);
      }
      down.push(toTitle);
      let up = upstreamById.get(edge.to);
      if (!up) {
        up = [];
        upstreamById.set(edge.to, up);
      }
      up.push(fromTitle);
    }
  }

  reconcileKeyed(
    matrixTbody,
    app.doc.nodes,
    (node) => node.id,
    (el) => (el as HTMLElement).dataset.nodeId,
    () => 'matrix-row',
    (node) => {
      const tr = document.createElement('tr');
      tr.dataset.nodeId = node.id;
      for (let i = 0; i < 5; i += 1) tr.appendChild(document.createElement('td'));
      return tr;
    },
    (el, node) => {
      const tr = el as HTMLTableRowElement;
      const upstream = upstreamById.get(node.id) ?? [];
      const downstream = downstreamById.get(node.id) ?? [];
      // Rows are only ever written here, so an unchanged signature means the cells are current.
      const signature = JSON.stringify([
        node.title,
        node.subtitle,
        node.kind,
        node.interfaceLabel,
        upstream,
        downstream,
      ]);
      if (tr.dataset.sig === signature) return;
      tr.dataset.sig = signature;
      const cells = tr.querySelectorAll('td');
      cells[0].replaceChildren();
      const strong = document.createElement('strong');
      strong.textContent = node.title;
      cells[0].appendChild(strong);
      if (node.subtitle) {
        cells[0].appendChild(document.createElement('br'));
        const sub = document.createElement('span');
        sub.style.fontSize = '0.78rem';
        sub.style.color = 'var(--cc-ink-3)';
        sub.textContent = node.subtitle;
        cells[0].appendChild(sub);
      }
      cells[1].replaceChildren();
      const code = document.createElement('code');
      code.textContent = node.kind.toUpperCase();
      cells[1].appendChild(code);
      cells[2].textContent = upstream.length > 0 ? upstream.join(', ') : 'Entry Point';
      cells[3].textContent = downstream.length > 0 ? downstream.join(', ') : 'Terminal Sink';
      cells[4].textContent = node.interfaceLabel;
    },
  );
}

export function renderStageSize(): void {
  stageWorld.style.width = `${app.doc.stageWidth}px`;
  stageWorld.style.height = `${app.doc.stageHeight}px`;
  stageWorld.style.setProperty('--stage-h', String(app.doc.stageHeight));
  wiresSvg.setAttribute('viewBox', `0 0 ${app.doc.stageWidth} ${app.doc.stageHeight}`);
  wiresSvg.setAttribute('width', String(app.doc.stageWidth));
  wiresSvg.setAttribute('height', String(app.doc.stageHeight));
  wireLabelsSvg?.setAttribute('viewBox', `0 0 ${app.doc.stageWidth} ${app.doc.stageHeight}`);
  wireLabelsSvg?.setAttribute('width', String(app.doc.stageWidth));
  wireLabelsSvg?.setAttribute('height', String(app.doc.stageHeight));
  wireHandlesSvg.setAttribute('viewBox', `0 0 ${app.doc.stageWidth} ${app.doc.stageHeight}`);
  wireHandlesSvg.setAttribute('width', String(app.doc.stageWidth));
  wireHandlesSvg.setAttribute('height', String(app.doc.stageHeight));
}
