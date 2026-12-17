/**
 * Inline MAP KEY (DK4): lists custom-added colour legends in layout order, dims non-matching components and wires on
 * hover/focus/selection (`#stage-world[data-key="<tone>"]`), and selects all matching components and wires on click.
 */
import { collectMapKeyRows, selectToneTargets } from '../core/mapKey';
import { TONE_META } from '../shared/tones';
import type { StreamTone } from '../types';
import '../styles/mapKey.css';
import { stageWorld } from './dom';
import { applySelection } from './render';
import { selectionOfStage } from './selection';
import { app, onSelectionChange } from './state';

const SHOW_LEGEND_KEY = 'conduitcraft:show-legend';

let controlsBound = false;
let hoveredTone: StreamTone | null = null;
let focusedTone: StreamTone | null = null;
let selectedTone: StreamTone | null = null;
let applyingToneSelection = false;

function legendCardWanted(): boolean {
  try {
    return localStorage.getItem(SHOW_LEGEND_KEY) !== 'false';
  } catch {
    return true;
  }
}

function applyKeyFilter(): void {
  const card = document.getElementById('legend-card');
  const visible = Boolean(card && !card.hidden);
  const active = visible ? (selectedTone ?? hoveredTone ?? focusedTone) : null;
  if (active) stageWorld.dataset.key = active;
  else delete stageWorld.dataset.key;

  if (!card) return;
  for (const row of card.querySelectorAll<HTMLButtonElement>('button.map-key-row[data-tone]')) {
    const isSelected = visible && row.dataset.tone === selectedTone;
    row.classList.toggle('is-active', isSelected);
    row.setAttribute('aria-pressed', String(isSelected));
  }
}

function makeSwatch(tone: StreamTone, dashed: boolean): HTMLSpanElement {
  const swatch = document.createElement('span');
  swatch.className = dashed ? 'map-key-swatch is-dashed' : 'map-key-swatch';
  swatch.style.setProperty('--t', TONE_META[tone].cssVar);
  swatch.setAttribute('aria-hidden', 'true');
  return swatch;
}

/** Attach hover/focus/click handlers on the MAP KEY strip and listen for external selection changes once. */
export function initMapKeyControls(): void {
  if (controlsBound) return;
  const list = document.getElementById('legend-card-list');
  if (!list) return;
  controlsBound = true;

  list.addEventListener('pointerover', (e) => {
    const row = (e.target as Element | null)?.closest<HTMLElement>('.map-key-row[data-tone]');
    const tone = (row?.dataset.tone as StreamTone | undefined) ?? null;
    if (tone === hoveredTone) return;
    hoveredTone = tone;
    applyKeyFilter();
  });
  list.addEventListener('pointerleave', () => {
    if (!hoveredTone) return;
    hoveredTone = null;
    applyKeyFilter();
  });

  list.addEventListener('focusin', (e) => {
    const row = (e.target as Element | null)?.closest<HTMLElement>('.map-key-row[data-tone]');
    focusedTone = (row?.dataset.tone as StreamTone | undefined) ?? null;
    applyKeyFilter();
  });
  list.addEventListener('focusout', (e) => {
    const related = (e as FocusEvent).relatedTarget as Node | null;
    if (related && list.contains(related)) return;
    focusedTone = null;
    applyKeyFilter();
  });

  list.addEventListener('click', (e) => {
    const row = (e.target as Element | null)?.closest<HTMLButtonElement>('button.map-key-row[data-tone]');
    const tone = row?.dataset.tone as StreamTone | undefined;
    if (!row || !tone) return;

    if (selectedTone === tone) {
      selectedTone = null;
      applyingToneSelection = true;
      try {
        applySelection({ type: 'none' });
      } finally {
        applyingToneSelection = false;
      }
      applyKeyFilter();
      return;
    }

    selectedTone = tone;
    const { nodeIds, edgeIds, excludedEdgeIds, notesIds } = selectToneTargets(app.doc, tone, app.colourBy);
    applyingToneSelection = true;
    try {
      applySelection(
        selectionOfStage({
          nodes: nodeIds,
          zones: [],
          notes: notesIds,
          edges: edgeIds,
          excludedEdges: excludedEdgeIds,
        }),
      );
    } finally {
      applyingToneSelection = false;
    }
    applyKeyFilter();
  });

  onSelectionChange(() => {
    if (!applyingToneSelection && selectedTone !== null) {
      selectedTone = null;
      applyKeyFilter();
    }
  });
}

/** Sync inline MAP KEY visibility, layout-ordered custom rows, and active filter/selection state. */
export function syncMapKey(): void {
  initMapKeyControls();
  const card = document.getElementById('legend-card');
  const list = document.getElementById('legend-card-list');
  if (!card || !list) return;

  const wanted = legendCardWanted();
  const rows = wanted ? collectMapKeyRows(app.doc, app.colourBy) : [];
  if (!wanted || rows.length === 0) {
    card.hidden = true;
    list.replaceChildren();
    hoveredTone = null;
    focusedTone = null;
    selectedTone = null;
    applyKeyFilter();
    return;
  }

  card.hidden = false;
  list.replaceChildren();
  for (const row of rows) {
    const li = document.createElement('li');
    const label = document.createElement('span');
    label.className = 'map-key-label';
    label.textContent = row.label;
    if (row.filterable) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'map-key-row';
      btn.dataset.tone = row.tone;
      btn.title = row.description || 'Click to select & highlight';
      btn.setAttribute('aria-pressed', String(row.tone === selectedTone));
      btn.append(makeSwatch(row.tone, row.dashed), label);
      li.appendChild(btn);
    } else {
      const span = document.createElement('span');
      span.className = 'map-key-row is-static';
      span.append(makeSwatch(row.tone, row.dashed), label);
      li.appendChild(span);
    }
    list.appendChild(li);
  }

  const activeTones = new Set(rows.filter((r) => r.filterable).map((r) => r.tone));
  if (hoveredTone && !activeTones.has(hoveredTone)) hoveredTone = null;
  if (focusedTone && !activeTones.has(focusedTone)) focusedTone = null;
  if (selectedTone && !activeTones.has(selectedTone)) selectedTone = null;
  applyKeyFilter();
}

/** The "Show colour legend on the canvas" preference in Settings. */
export function bindLegendPreference(): void {
  initMapKeyControls();
  const box = document.getElementById('chk-show-legend') as HTMLInputElement | null;
  if (!box) return;
  box.checked = legendCardWanted();
  box.addEventListener('change', () => {
    try {
      localStorage.setItem(SHOW_LEGEND_KEY, String(box.checked));
    } catch {
      // Storage unavailable: the preference lasts until reload.
    }
    syncMapKey();
  });
}
