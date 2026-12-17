import { MIN_LANE_HEIGHT } from '../core/swimlane';
/** Design-mode property editor and Data View telemetry inspector. */
import { helpButton } from './helpPopover';
import {
  SVG_NS,
  btnPropDuplicate,
  btnPropLock,
  btnPropGroup,
  docTitleHeadingEl,
  inspBadge,
  inspCode,
  inspId,
  inspLineage,
  inspMetrics,
  inspSummary,
  inspTitle,
  matrixDialog,
  panelSimulations,
  propFormContainer,
  simEditorHint,
  simEditorList,
  propPanelHeading,
  propSelectionActions,
} from './dom';
import {
  app,
  beginHistoryGesture,
  currentPageId,
  endHistoryGesture,
  fullDocument,
  pushHistory,
  mutateWithHistory,
  setSelection,
} from './state';
import {
  applySelection,
  renderAll,
  renderStageSize,
  renderMatrixTable,
  renderNotesCards,
  renderWiresOnly,
  renderZones,
  updateVisualSelectionHighlights,
} from './render';
import {
  renderSimButtons,
  runSimulation,
  retargetEdgeEnd,
} from './interactions';
import { isSelectionLocked, canGroupSelection } from './zOrderLockGroup';
import {
  excludeAllEdgesInSelection,
  getActiveEdgeIdsInSelection,
  includeAllEdgesInSelection,
  toggleEdgeInSelection,
  toggleFrameInSelection,
  toggleNodeInSelection,
  toggleNotesInSelection,
  toggleZoneInSelection,
} from './selection';
import type {
  CalloutTone,
  ComponentStatus,
  DiagramEdge,
  DiagramNode,
  DiagramNotesCard,
  EdgeFlowMode,
  EdgeRouteMode,
  NodeIconName,
  NodeKind,
  NodeShape,
  PortSide,
  SimulationScenario,
  SimulationStep,
  StreamTone,
  SelectionTarget,
  NotesItemIcon,
  WireProtocol,
  WireSync,
} from '../types';
import { WIRE_PROTOCOLS, WIRE_PROTOCOL_NAMES } from '../core/wire';
import { NOTES_ITEM_ICONS, normalizeNotesItemIcon } from '../types';
import {
  NOTES_CARD_WIDTH,
  NOTES_MAX_WIDTH,
  NOTES_MIN_WIDTH,
  TEXT_FONT_SIZE,
  TEXT_MAX_FONT_SIZE,
  TEXT_MIN_FONT_SIZE,
  TEXT_MIN_WIDTH,
  clampNotesWidth,
  clampTextFontSize,
  clampTextWidth,
} from '../core/notesSize';
import {
  kindStencils,
  STREAM_TONE_OPTIONS,
  nextUid,
} from '../templates/presets';
import {
  expandStageToFit,
  getAdjacencyLists,
  getEffectiveSimulations,
  getNodeDimensions,
  routeDiagramEdges,
} from '../core/layout';
import { normalizeBrandAccent } from '../core/brand';
import { normalizeBudgetMs } from '../core/insights';
import { fitFlowchartNode, setShape } from '../core/appearance';
import { branchPorts } from '../core/flowBranch';
import { FLOWCHART_MARKERS, FLOWCHART_SHAPE_LABELS, FLOWCHART_SHAPES, toggleFlowchartMarker } from '../core/diagramKind';
import { contentOfPage, pageList } from '../core/pages';
import { NODE_SHAPE_LABELS, NODE_SHAPES, nodeShapeFrame, sanitizeIconImage } from '../core/nodeStyle';
import { TONE_CSS, TONE_META } from '../shared/tones';
import { findStencil } from '../templates/presets';
import { renderCutoutMarkup } from '../ui/cutout';
import {
  LINK_KINDS,
  LINK_KIND_NAMES,
  MAX_LEGEND_LABEL,
  MAX_LINKS,
  normalizeLinks,
  parseTagInput,
  safeLinkUrl,
  STATUS_TONE,
  toneName,
} from '../core/meta';
import { normalizeResilience, replicaCount } from '../core/reachability';
import { BALANCER_STRATEGIES, BALANCER_STRATEGY_LABELS, normalizeBalancer } from '../core/balancers';
import {
  DEFAULT_ADMIT,
  DEFAULT_HIT_RATE,
  DEFAULT_PER,
  MAX_PER,
  MAX_SCHEDULE_EVERY,
  backingStoreOf,
  limiterRate,
  normalizeCache,
  normalizeLimiter,
  normalizeSchedule,
} from '../core/components';
import { DEFAULT_PARTITIONS, MAX_PARTITIONS, MAX_QUEUE_DEPTH, MAX_QUEUE_RETENTION, QUEUE_ORDERINGS, normalizeQueue } from '../core/queues';

import { ICON_LIST, createFlowchartMarkerSvg, createNodeIconSvg, createUiIconSvg } from '../ui/icons';
import { notify } from './toast';
import { CALLOUT_ICONS } from '../core/callouts';

import { withInspectorTransition } from './inspectorTransition';

// ---------------------------------------------------------------------------
// Design Mode: Right Contextual Property Editor
// ---------------------------------------------------------------------------
function makeOption(value: string, text: string): HTMLOptionElement {
  const option = document.createElement('option');
  option.value = value;
  option.textContent = text;
  return option;
}

export type FieldLayout = 'row' | 'block' | 'switch';

export interface FieldOptions {
  /** Defaults from the control: a textarea is a block, a checkbox a switch, the rest a row. */
  layout?: FieldLayout;
  /** A unit shown after the control ("%", "ms"). */
  unit?: string;
  /** Something shown before the control, such as a colour dot. */
  lead?: HTMLElement;
}

function makeStepper(input: HTMLInputElement, name: string): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'stepper';
  input.classList.remove('field');
  const button = (label: string, icon: 'minus' | 'plus', delta: 1 | -1) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-label', label);
    b.appendChild(createUiIconSvg(icon));
    b.addEventListener('click', () => {
      if (input.value.trim() === '') input.value = input.placeholder || input.min || '0';
      if (delta === 1) input.stepUp();
      else input.stepDown();
      // Stepper fields commit on change; one click is one undo step.
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    return b;
  };
  wrap.append(button(`Decrease ${name}`, 'minus', -1), input, button(`Increase ${name}`, 'plus', 1));
  return wrap;
}

/** Wrap a select in the chevron frame the card uses. */
export function wrapSelect(select: HTMLSelectElement): HTMLElement {
  const w = document.createElement('span');
  w.className = 'select-wrap';
  w.appendChild(select);
  return w;
}

/**
 * A labelled field. Pass the control itself, never a wrapper: the id and the label's `for`
 * go on `control`, and makeField adds the select frame, stepper, unit or lead around it.
 */
export function makeField(
  id: string,
  labelText: string,
  control: HTMLElement,
  options: FieldOptions = {},
): HTMLElement {
  const isCheckbox = control instanceof HTMLInputElement && control.type === 'checkbox';
  const kind: FieldLayout =
    options.layout ?? (control instanceof HTMLTextAreaElement ? 'block' : isCheckbox ? 'switch' : 'row');

  const wrap = document.createElement('div');
  wrap.className = `prop-field prop-field--${kind}`;
  const lbl = document.createElement('label');
  lbl.htmlFor = id;
  lbl.textContent = labelText;
  control.id = id;

  let shown: HTMLElement = control;
  if (control instanceof HTMLSelectElement) {
    shown = wrapSelect(control);
  } else if (isCheckbox) {
    control.classList.add('switch');
    control.setAttribute('role', 'switch');
  } else if (control instanceof HTMLInputElement && control.type === 'number' && control.dataset.stepper === 'true') {
    shown = makeStepper(control, labelText);
  }
  if (options.lead) {
    const lead = document.createElement('div');
    lead.className = 'with-swatch';
    lead.append(options.lead, shown);
    shown = lead;
  }
  if (options.unit) {
    const u = document.createElement('div');
    u.className = 'with-unit';
    const span = document.createElement('span');
    span.className = 'prop-unit';
    span.textContent = options.unit;
    u.append(shown, span);
    shown = u;
  }
  wrap.append(lbl, shown);
  return wrap;
}

export function makeTextInput(
  value: string,
  onInput: (nextVal: string) => void,
  opts?: { identifier?: boolean },
): HTMLInputElement {
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'field';
  input.value = value;
  if (opts?.identifier) {
    input.setAttribute('autocorrect', 'off');
    input.setAttribute('autocapitalize', 'off');
    input.spellcheck = false;
  }
  input.addEventListener('focus', () => {
    beginHistoryGesture();
  });
  input.addEventListener('blur', () => {
    endHistoryGesture();
  });
  input.addEventListener('input', () => {
    pushHistory();
    onInput(input.value);
  });
  return input;
}

export function makeTextarea(
  value: string,
  onInput: (nextVal: string) => void,
  isCode = false,
): HTMLTextAreaElement {
  const ta = document.createElement('textarea');
  ta.className = isCode ? 'field field-code' : 'field';
  ta.value = value;
  if (isCode) {
    ta.spellcheck = false;
    ta.setAttribute('autocorrect', 'off');
    ta.setAttribute('autocapitalize', 'off');
  }
  ta.addEventListener('focus', () => {
    beginHistoryGesture();
  });
  ta.addEventListener('blur', () => {
    endHistoryGesture();
  });
  ta.addEventListener('input', () => {
    pushHistory();
    onInput(ta.value);
  });
  return ta;
}

/** Comma-separated tags (F-26). Empty input clears the field. */
function makeTagsField(id: string, tags: string[] | undefined, onChange: (next: string[] | undefined) => void): HTMLElement {
  const input = makeTextInput((tags ?? []).join(', '), (value) => {
    const next = parseTagInput(value);
    onChange(next.length ? next : undefined);
  });
  input.placeholder = 'pii, payments, third party';
  return makeField(id, 'Tags', input);
}

/** How a component copes with failing (F-01): replicas, a fallback and a circuit breaker. */
function makeResilienceFields(node: DiagramNode): HTMLElement[] {
  const commit = (next: { replicas?: number; fallbackId?: string; circuitBreaker?: boolean }): void => {
    pushHistory();
    node.resilience = normalizeResilience({ ...node.resilience, ...next });
    if (!node.resilience) delete node.resilience;
    renderAll(false);
  };

  const replicas = document.createElement('input');
  replicas.type = 'number';
  replicas.min = '1';
  replicas.max = '99';
  replicas.step = '1';
  replicas.className = 'field';
  replicas.dataset.stepper = 'true';
  replicas.value = String(replicaCount(node));
  replicas.addEventListener('change', () => {
    const n = Math.max(1, Math.min(99, Math.floor(Number(replicas.value)) || 1));
    replicas.value = String(n);
    commit({ replicas: n });
  });

  const fallback = document.createElement('select');
  fallback.className = 'field';
  fallback.appendChild(makeOption('', 'None'));
  for (const other of app.doc.nodes) {
    if (other.id !== node.id) fallback.appendChild(makeOption(other.id, other.title || other.id));
  }
  fallback.value = node.resilience?.fallbackId ?? '';
  fallback.addEventListener('change', () => commit({ fallbackId: fallback.value || undefined }));

  const breaker = document.createElement('input');
  breaker.type = 'checkbox';
  breaker.checked = Boolean(node.resilience?.circuitBreaker);
  breaker.addEventListener('change', () => commit({ circuitBreaker: breaker.checked }));
  const breakerField = makeField('prop-node-breaker', 'Circuit breaker', breaker);

  return [
    makeField('prop-node-replicas', 'Replicas', replicas),
    makeField('prop-node-fallback', 'Fallback', fallback),
    breakerField,
  ];
}

/** How a queue holds messages (K1): ordering, a size limit, where overflow goes and how long messages are kept. */
function makeQueueFields(node: DiagramNode): HTMLElement[] {
  const commit = (next: Record<string, unknown>): void => {
    pushHistory();
    node.queue = normalizeQueue({ ...node.queue, ...next });
    if (!node.queue) delete node.queue;
    renderAll(false);
  };

  const ordering = document.createElement('select');
  ordering.className = 'field';
  for (const o of QUEUE_ORDERINGS) ordering.appendChild(makeOption(o, o === 'fifo' ? 'FIFO' : o[0].toUpperCase() + o.slice(1)));
  ordering.value = node.queue?.ordering ?? 'standard';
  ordering.addEventListener('change', () => commit({ ordering: ordering.value }));

  const delivery = document.createElement('select');
  delivery.className = 'field';
  delivery.appendChild(makeOption('competing', 'One reader gets each message'));
  delivery.appendChild(makeOption('fanout', 'Every reader gets every message (stream)'));
  delivery.value = node.queue?.delivery ?? 'competing';
  delivery.addEventListener('change', () => commit({ delivery: delivery.value }));

  const partitions = wholeNumberInput(node.queue?.partitions, 1, MAX_PARTITIONS, String(DEFAULT_PARTITIONS));
  partitions.dataset.stepper = 'true';
  partitions.addEventListener('change', () => {
    const n = Math.round(Number(partitions.value));
    const next = partitions.value.trim() === '' || !Number.isFinite(n) ? DEFAULT_PARTITIONS : Math.max(1, Math.min(MAX_PARTITIONS, n));
    partitions.value = next === DEFAULT_PARTITIONS ? '' : String(next);
    commit({ partitions: next });
  });

  const depth = document.createElement('input');
  depth.type = 'number';
  depth.min = '1';
  depth.max = String(MAX_QUEUE_DEPTH);
  depth.step = '1';
  depth.className = 'field';
  depth.placeholder = 'Unbounded';
  depth.value = node.queue?.maxDepth ? String(node.queue.maxDepth) : '';
  depth.addEventListener('change', () => {
    const n = Math.floor(Number(depth.value));
    const next = depth.value.trim() === '' || !Number.isFinite(n) ? undefined : Math.max(1, Math.min(MAX_QUEUE_DEPTH, n));
    depth.value = next ? String(next) : '';
    commit({ maxDepth: next });
  });

  const dead = document.createElement('select');
  dead.className = 'field';
  dead.appendChild(makeOption('', 'None'));
  const others = app.doc.nodes.filter((n) => n.id !== node.id);
  // Queues first: a dead-letter target is nearly always another queue.
  for (const other of [...others.filter((n) => n.kind === 'queue'), ...others.filter((n) => n.kind !== 'queue')]) {
    dead.appendChild(makeOption(other.id, other.title || other.id));
  }
  dead.value = node.queue?.deadLetterId ?? '';
  dead.addEventListener('change', () => commit({ deadLetterId: dead.value || undefined }));

  const retention = makeTextInput(node.queue?.retention ?? '', (value) => {
    node.queue = normalizeQueue({ ...node.queue, retention: value });
    if (!node.queue) delete node.queue;
    renderAll(false);
  });
  retention.maxLength = MAX_QUEUE_RETENTION;
  retention.placeholder = '4 days';

  return [
    fieldGroup('Queue'),
    makeField('prop-node-queue-ordering', 'Ordering', ordering),
    makeField('prop-node-queue-delivery', 'Delivery', delivery),
    ...(node.queue?.delivery === 'fanout' ? [makeField('prop-node-queue-partitions', 'Partitions', partitions)] : []),
    makeField('prop-node-queue-depth', 'Max depth', depth),
    makeField('prop-node-queue-dlq', 'Dead letters', dead),
    makeField('prop-node-queue-retention', 'Retention', retention),
  ];
}

/** How a load balancer spreads traffic (K2). The strategy is recorded for the reader; playback does not use it. */
function makeBalancerFields(node: DiagramNode): HTMLElement[] {
  const strategy = document.createElement('select');
  strategy.className = 'field';
  for (const s of BALANCER_STRATEGIES) strategy.appendChild(makeOption(s, BALANCER_STRATEGY_LABELS[s]));
  strategy.value = node.balancer?.strategy ?? 'round-robin';
  strategy.addEventListener('change', () => {
    pushHistory();
    node.balancer = normalizeBalancer({ ...node.balancer, strategy: strategy.value });
    if (!node.balancer) delete node.balancer;
    renderAll(false);
  });

  return [fieldGroup('Load balancer'), makeField('prop-node-balancer-strategy', 'Strategy', strategy)];
}

/** "Run by someone else" (K7): the component is drawn dashed and counts as outside the team's control. */
function makeExternalField(node: DiagramNode): HTMLElement {
  const box = document.createElement('input');
  box.type = 'checkbox';
  box.checked = Boolean(node.external);
  box.addEventListener('change', () => {
    pushHistory();
    if (box.checked) node.external = true;
    else delete node.external;
    renderAll(false);
  });
  return makeField('prop-node-external', 'Run by someone else', box);
}

function fieldGroup(title: string): HTMLElement {
  const group = document.createElement('div');
  group.className = 'prop-group';
  group.textContent = title;
  return group;
}

function wholeNumberInput(value: number | undefined, min: number, max: number, placeholder: string): HTMLInputElement {
  const input = document.createElement('input');
  input.type = 'number';
  input.min = String(min);
  input.max = String(max);
  input.step = '1';
  input.className = 'field';
  input.placeholder = placeholder;
  input.value = value === undefined ? '' : String(value);
  return input;
}

/** A text label's Width, Font size and Colour fields. An empty Width means as wide as its words. */
/** A component's Notes tab: a button to add a callout. */
function makeCalloutsField(node: DiagramNode): HTMLElement {
  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'prop-quiet-btn';
  add.append(createUiIconSvg('plus', 14), 'Add callout');
  add.addEventListener('click', () => void import('./addCallout').then((m) => m.addCalloutTo(node.id)));
  return makeField('prop-node-add-callout', 'Callouts', add);
}


/** A callout's tone, and the component it points at (a button that selects it). */
function makeCalloutFields(card: DiagramNotesCard): HTMLElement[] {
  const tone = document.createElement('select');
  tone.className = 'field';
  // Info, Warning, Time: the tone names, capitalised.
  for (const v of Object.keys(CALLOUT_ICONS)) tone.appendChild(makeOption(v, v[0].toUpperCase() + v.slice(1)));
  tone.value = card.tone ?? 'info';
  tone.addEventListener('change', () => {
    pushHistory();
    // Info is the default, stored as absent.
    if (tone.value === 'info') delete card.tone;
    else card.tone = tone.value as CalloutTone;
    renderNotesCards();
  });
  const node = app.doc.nodes.find((n) => n.id === card.anchorId);
  const anchor = document.createElement('button');
  anchor.type = 'button';
  anchor.className = 'prop-quiet-btn';
  // A callout whose component is gone is removed before it is drawn, so `node` is there.
  anchor.textContent = node?.title ?? '';
  anchor.addEventListener('click', () => {
    if (node) applySelection({ type: 'node', id: node.id });
  });
  return [makeField('prop-callout-tone', 'Tone', tone), makeField('prop-callout-anchor', 'Attached to', anchor)];
}

function makeTextLabelFields(card: DiagramNotesCard): HTMLElement[] {
  const commit = (change: () => void) => {
    pushHistory();
    change();
    expandStageToFit(app.doc);
    renderNotesCards();
  };

  const widthInput = wholeNumberInput(card.width, TEXT_MIN_WIDTH, NOTES_MAX_WIDTH, 'Auto');
  widthInput.addEventListener('change', () => {
    const next = clampTextWidth(widthInput.value);
    commit(() => {
      if (next === undefined) delete card.width;
      else card.width = next;
    });
    widthInput.value = card.width === undefined ? '' : String(card.width);
  });

  const sizeInput = wholeNumberInput(card.fontSize, TEXT_MIN_FONT_SIZE, TEXT_MAX_FONT_SIZE, String(TEXT_FONT_SIZE));
  sizeInput.dataset.stepper = 'true';
  sizeInput.addEventListener('change', () => {
    const next = clampTextFontSize(sizeInput.value);
    commit(() => {
      // The default size is stored as absent.
      if (next === undefined || next === TEXT_FONT_SIZE) delete card.fontSize;
      else card.fontSize = next;
    });
    sizeInput.value = card.fontSize === undefined ? '' : String(card.fontSize);
  });

  return [
    makeField('prop-text-width', 'Width', widthInput, { unit: 'px' }),
    makeField('prop-text-size', 'Font size', sizeInput, { unit: 'px' }),
    makeTextColourField(card.color, (tone) => {
      if (tone) card.color = tone;
      else delete card.color;
      renderNotesCards();
    }),
  ];
}

/** A cache (K3): its hit rate and the store behind it. An inferred store is shown greyed out. */
function makeCacheFields(node: DiagramNode): HTMLElement[] {
  const commit = (next: Record<string, unknown>): void => {
    pushHistory();
    node.cache = normalizeCache({ ...node.cache, ...next });
    if (!node.cache) delete node.cache;
    renderAll(false);
  };
  const rate = wholeNumberInput(node.cache?.hitRate, 0, 100, String(DEFAULT_HIT_RATE));
  rate.dataset.stepper = 'true';
  rate.addEventListener('change', () => {
    const n = Number(rate.value);
    const next = rate.value.trim() === '' || !Number.isFinite(n) ? undefined : Math.max(0, Math.min(100, Math.round(n)));
    rate.value = next === undefined ? '' : String(next);
    // The default is stored as absent, so asking for it clears the field.
    commit({ hitRate: next ?? DEFAULT_HIT_RATE });
  });

  const backing = document.createElement('select');
  backing.className = 'field';
  const inferred = node.cache?.backingId ? null : backingStoreOf(app.doc, node.id);
  const inferredTitle = inferred ? app.doc.nodes.find((n) => n.id === inferred)?.title || inferred : '';
  backing.appendChild(makeOption('', inferred ? `${inferredTitle} (inferred)` : 'None'));
  for (const other of app.doc.nodes) {
    if (other.id !== node.id) backing.appendChild(makeOption(other.id, other.title || other.id));
  }
  backing.value = node.cache?.backingId ?? '';
  if (inferred) backing.classList.add('is-inferred');
  backing.addEventListener('change', () => commit({ backingId: backing.value || undefined }));

  return [
    fieldGroup('Cache'),
    makeField('prop-node-cache-hitrate', 'Hit rate', rate, { unit: '%' }),
    makeField('prop-node-cache-backing', 'Backing store', backing),
  ];
}

/** A rate limiter (K4): admit this many of every so many packets, and whether it fails open. */
function makeLimiterFields(node: DiagramNode): HTMLElement[] {
  const commit = (next: Record<string, unknown>): void => {
    pushHistory();
    node.limiter = normalizeLimiter({ ...node.limiter, ...next });
    if (!node.limiter) delete node.limiter;
    renderAll(false);
  };
  const now = limiterRate(node.limiter);
  const admit = wholeNumberInput(now.admit, 1, MAX_PER, String(DEFAULT_ADMIT));
  const per = wholeNumberInput(now.per, 1, MAX_PER, String(DEFAULT_PER));
  admit.dataset.stepper = 'true';
  per.dataset.stepper = 'true';
  const read = (input: HTMLInputElement, fallback: number): number => {
    const n = Math.round(Number(input.value));
    return Number.isFinite(n) && n >= 1 ? Math.min(MAX_PER, n) : fallback;
  };
  // Both numbers are written together, so "admit more than per" is settled in one place.
  const write = () => commit({ admit: read(admit, DEFAULT_ADMIT), per: read(per, DEFAULT_PER) });
  admit.addEventListener('change', write);
  per.addEventListener('change', write);

  const open = document.createElement('input');
  open.type = 'checkbox';
  open.checked = Boolean(node.limiter?.failOpen);
  open.addEventListener('change', () => commit({ failOpen: open.checked }));
  const openField = makeField('prop-node-limiter-failopen', 'Fails open', open);

  return [
    fieldGroup('Rate limiter'),
    makeField('prop-node-limiter-admit', 'Admit', admit),
    makeField('prop-node-limiter-per', 'Of every', per),
    openField,
  ];
}

/** A scheduler (K5): when it runs, as free text. */
function makeSchedulerFields(node: DiagramNode): HTMLElement[] {
  const every = makeTextInput(node.schedule?.every ?? '', (value) => {
    pushHistory();
    node.schedule = normalizeSchedule({ every: value });
    if (!node.schedule) delete node.schedule;
    renderAll(false);
  });
  every.maxLength = MAX_SCHEDULE_EVERY;
  every.placeholder = '5m or 0 3 * * *';
  return [fieldGroup('Scheduler'), makeField('prop-node-schedule-every', 'Runs', every)];
}

/** Ownership and links for a component (F-27): owner text, clickable link icons, and a row editor. */
function makeLinksEditor(node: DiagramNode): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'prop-links';
  const rows = (node.links ?? []).map((link) => ({ ...link }));

  const openers = document.createElement('div');
  openers.className = 'prop-link-openers';
  const list = document.createElement('div');
  list.className = 'prop-link-rows';
  const hint = document.createElement('p');
  hint.className = 'prop-hint';
  hint.hidden = true;
  hint.textContent = 'Only http, https and mailto links are kept.';

  const commit = (): void => {
    const kept = normalizeLinks(rows);
    node.links = kept.length ? kept : undefined;
    hint.hidden = rows.every((row) => !row.url.trim() || safeLinkUrl(row.url));
    drawOpeners();
  };
  const drawOpeners = (): void => {
    openers.replaceChildren();
    for (const link of node.links ?? []) {
      const a = document.createElement('a');
      a.className = 'prop-link-open';
      a.href = link.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = link.label;
      if (link.kind) a.dataset.kind = link.kind;
      openers.appendChild(a);
    }
  };
  const drawRows = (): void => {
    list.replaceChildren();
    rows.forEach((row, index) => {
      const line = document.createElement('div');
      line.className = 'prop-link-row';
      const kind = document.createElement('select');
      kind.className = 'field';
      kind.setAttribute('aria-label', 'Link type');
      kind.appendChild(makeOption('', 'Link'));
      for (const k of LINK_KINDS) kind.appendChild(makeOption(k, LINK_KIND_NAMES[k]));
      kind.value = row.kind ?? '';
      kind.addEventListener('change', () => {
        pushHistory();
        if (kind.value) row.kind = kind.value as NonNullable<typeof row.kind>;
        else delete row.kind;
        commit();
        renderAll(false);
      });
      const label = makeTextInput(row.label, (value) => {
        row.label = value;
        commit();
      });
      label.placeholder = 'Label';
      label.setAttribute('aria-label', 'Link label');
      const url = makeTextInput(row.url, (value) => {
        row.url = value;
        commit();
      });
      url.placeholder = 'https://';
      url.setAttribute('aria-label', 'Link address');
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'prop-quiet-btn';
      remove.textContent = 'Remove';
      remove.setAttribute('aria-label', `Remove link ${index + 1}`);
      remove.addEventListener('click', () => {
        pushHistory();
        rows.splice(index, 1);
        commit();
        drawRows();
        renderAll(false);
      });
      line.append(wrapSelect(kind), label, url, remove);
      list.appendChild(line);
    });
  };
  const add = document.createElement('button');
  add.type = 'button';
  add.id = 'prop-node-link-add';
  add.className = 'prop-quiet-btn';
  add.textContent = 'Add link';
  add.addEventListener('click', () => {
    if (rows.length >= MAX_LINKS) return;
    pushHistory();
    rows.push({ label: '', url: '' });
    drawRows();
  });

  drawOpeners();
  drawRows();
  wrap.append(openers, list, hint, add);
  return wrap;
}

interface SwatchChoice {
  value: string;
  name: string;
  css: string;
}

/** A row of colour dots as radio buttons. Picking one records an undo step and calls `onPick`. */
function makeSwatchPicker(
  groupName: string,
  choices: SwatchChoice[],
  current: string,
  onPick: (value: string) => void,
): HTMLFieldSetElement {
  const fs = document.createElement('fieldset');
  fs.className = 'swatch-picker';
  const legend = document.createElement('legend');
  legend.className = 'visually-hidden';
  legend.textContent = 'Colour';
  fs.appendChild(legend);

  for (const choice of choices) {
    const lbl = document.createElement('label');
    lbl.className = 'swatch-option';
    lbl.setAttribute('data-tip', choice.name);
    lbl.setAttribute('aria-label', choice.name);

    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = groupName;
    radio.value = choice.value;
    radio.checked = choice.value === current;
    radio.className = 'visually-hidden';

    const dot = document.createElement('span');
    dot.className = 'pill-swatch';
    dot.style.background = choice.css;

    radio.addEventListener('change', () => {
      if (radio.checked) {
        pushHistory();
        onPick(choice.value);
      }
    });

    lbl.append(radio, dot);
    fs.appendChild(lbl);
  }
  return fs;
}

function toneChoices(): SwatchChoice[] {
  return STREAM_TONE_OPTIONS.map((opt) => ({
    value: opt.id,
    name: toneName(app.doc.legend, opt.id, opt.id.charAt(0).toUpperCase() + opt.id.slice(1)),
    css: opt.cssVar,
  }));
}

export function makeTonePicker(
  groupName: string,
  current: StreamTone,
  onChange: (tone: StreamTone) => void,
): HTMLFieldSetElement {
  return makeSwatchPicker(groupName, toneChoices(), current, (value) => onChange(value as StreamTone));
}

/** A text label's "Colour" row: the ink colour (the default) and then the seven tones. */
function makeTextColourField(current: StreamTone | undefined, onChange: (tone: StreamTone | undefined) => void): HTMLElement {
  const row = document.createElement('div');
  row.className = 'prop-field prop-field--row';
  const title = document.createElement('span');
  title.className = 'field-label';
  title.textContent = 'Colour';
  const choices = [{ value: '', name: 'Ink (default)', css: 'var(--cc-ink)' }, ...toneChoices()];
  const picker = makeSwatchPicker('prop-text-colour', choices, current ?? '', (value) =>
    onChange((value || undefined) as StreamTone | undefined),
  );
  picker.classList.add('swatch-picker--text');
  row.append(title, picker);
  return row;
}

/** A "Colour" row: the label on the left, the colour dots on the right. */
export function makeToneField(
  groupName: string,
  current: StreamTone,
  onChange: (tone: StreamTone) => void,
): HTMLElement {
  const row = document.createElement('div');
  row.className = 'prop-field prop-field--row';
  const title = document.createElement('span');
  title.className = 'field-label';
  title.textContent = 'Colour';
  row.append(title, makeTonePicker(groupName, current, onChange));
  return row;
}

function closeIconMenus(): void {
  for (const menu of document.querySelectorAll<HTMLElement>('body > .icon-picker-menu')) {
    menu.remove();
  }
}

let iconMenuDismissBound = false;
function bindIconMenuDismiss(): void {
  if (iconMenuDismissBound) return;
  iconMenuDismissBound = true;
  document.addEventListener('pointerdown', (event) => {
    const target = event.target;
    if (!(target instanceof Node)) return;
    for (const menu of document.querySelectorAll<HTMLElement>('body > .icon-picker-menu')) {
      const triggerId = menu.dataset.triggerId || '';
      const trigger = triggerId ? document.getElementById(triggerId) : null;
      if (menu.contains(target) || trigger?.contains(target)) continue;
      menu.remove();
      trigger?.setAttribute('aria-expanded', 'false');
    }
  });
}

function makeIconPicker(selected: NodeIconName, onChange: (next: NodeIconName) => void): HTMLElement {
  bindIconMenuDismiss();
  const root = document.createElement('div');
  root.className = 'icon-picker';

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'field icon-picker-trigger';
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');

  const menu = document.createElement('div');
  menu.className = 'icon-picker-menu';
  menu.setAttribute('role', 'listbox');
  menu.dataset.triggerId = 'prop-node-icon';

  const paintTrigger = (id: NodeIconName) => {
    const item = ICON_LIST.find((icon) => icon.id === id) || ICON_LIST[0];
    trigger.replaceChildren(createNodeIconSvg(item.id, 16));
    trigger.append(item.label);
  };
  paintTrigger(selected);

  const options: HTMLButtonElement[] = [];
  for (const icon of ICON_LIST) {
    const option = document.createElement('button');
    option.type = 'button';
    option.className = 'icon-picker-option';
    option.setAttribute('role', 'option');
    option.dataset.icon = icon.id;
    option.setAttribute('aria-selected', String(icon.id === selected));
    option.append(createNodeIconSvg(icon.id, 16), icon.label);
    option.addEventListener('click', () => {
      for (const other of options) other.setAttribute('aria-selected', String(other === option));
      paintTrigger(icon.id);
      menu.remove();
      trigger.setAttribute('aria-expanded', 'false');
      onChange(icon.id);
    });
    options.push(option);
    menu.appendChild(option);
  }

  const placeMenu = () => {
    const rect = trigger.getBoundingClientRect();
    const roomBelow = window.innerHeight - rect.bottom - 12;
    const roomAbove = rect.top - 12;
    const openUp = roomBelow < 180 && roomAbove > roomBelow;
    menu.style.left = `${rect.left}px`;
    menu.style.width = `${rect.width}px`;
    menu.style.maxHeight = `${Math.max(120, openUp ? roomAbove : roomBelow)}px`;
    if (openUp) {
      menu.style.top = 'auto';
      menu.style.bottom = `${window.innerHeight - rect.top + 4}px`;
    } else {
      menu.style.bottom = 'auto';
      menu.style.top = `${rect.bottom + 4}px`;
    }
  };

  const openMenu = () => {
    closeIconMenus();
    placeMenu();
    document.body.appendChild(menu);
    trigger.setAttribute('aria-expanded', 'true');
    menu.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
  };

  const menuIsOpen = () => menu.parentElement === document.body;

  trigger.addEventListener('click', () => {
    if (menuIsOpen()) {
      menu.remove();
      trigger.setAttribute('aria-expanded', 'false');
      return;
    }
    openMenu();
  });

  root.addEventListener('keydown', (event) => {
    const open = menuIsOpen();
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      menu.remove();
      trigger.setAttribute('aria-expanded', 'false');
      trigger.focus();
      return;
    }
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && event.target === trigger && !open) {
      event.preventDefault();
      openMenu();
      return;
    }
    if (!open || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
    event.preventDefault();
    const current = options.findIndex((option) => option === document.activeElement);
    const delta = event.key === 'ArrowDown' ? 1 : -1;
    const next = options[(current + delta + options.length) % options.length];
    next?.focus();
  });

  root.append(trigger, menu);
  return root;
}

// Optional-chained: the unit tests load this module against a document stub where the element is null.
const morePopover = document.getElementById('prop-more-popover') as HTMLElement | null;
morePopover?.addEventListener('toggle', () => {
  const trigger = document.getElementById('btn-prop-more');
  const open = morePopover.matches(':popover-open');
  trigger?.setAttribute('aria-expanded', String(open));
  if (!open || !trigger) return;
  const r = trigger.getBoundingClientRect();
  morePopover.style.top = `${r.bottom + 4}px`;
  morePopover.style.left = `${Math.max(8, r.right - morePopover.offsetWidth)}px`;
});
morePopover?.addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest('button')) morePopover.hidePopover();
});

function updateSelectionActionButtons(sel: SelectionTarget): void {
  if (sel.type === 'none') {
    propSelectionActions.hidden = true;
    return;
  }
  propSelectionActions.hidden = false;
  if (btnPropLock) {
    const locked = isSelectionLocked(app.doc, sel);
    btnPropLock.textContent = locked ? 'Unlock' : 'Lock';
    btnPropLock.hidden = sel.type === 'edge' || sel.type === 'frame';
  }
  if (btnPropGroup) {
    if (sel.type === 'node') {
      const node = app.doc.nodes.find((n) => n.id === sel.id);
      btnPropGroup.hidden = !node?.groupId;
      btnPropGroup.textContent = 'Ungroup';
    } else if (sel.type === 'multi') {
      const hasGroup =
        sel.ids.some((id) => app.doc.nodes.find((n) => n.id === id)?.groupId) ||
        (sel.notesIds ?? []).some((id) => app.doc.notesCards.find((c) => c.id === id)?.groupId);
      if (hasGroup) {
        btnPropGroup.hidden = false;
        btnPropGroup.textContent = 'Ungroup';
      } else if (canGroupSelection(sel)) {
        btnPropGroup.hidden = false;
        btnPropGroup.textContent = 'Group';
      } else {
        btnPropGroup.hidden = true;
      }
    } else {
      btnPropGroup.hidden = true;
    }
  }
}

let inspectorTab = 'look';

interface CardHeader {
  /** SVG markup for the 44×36 tile. */
  art: string;
  /** CSS colour for the tile, e.g. TONE_CSS[tone][0]. Omit for a neutral tile. */
  tone?: string;
  /** The name control: an <input> that already has its handlers, or a text node for multi-select. */
  name: HTMLElement;
  /** The line under the name: a <select> (component kind) or plain text. */
  under: HTMLSelectElement | string;
}

/** The card's header, the same for every selection: a tile, the name, the kind, and the More and Close buttons (section 6). */
function makeCardHeader(h: CardHeader): HTMLElement {
  const head = document.createElement('div');
  head.className = 'prop-head';
  if (h.tone) head.style.setProperty('--t', h.tone);

  const art = document.createElement('span');
  art.className = 'prop-head-art';
  art.setAttribute('aria-hidden', 'true');
  art.innerHTML = h.art;

  const text = document.createElement('div');
  text.className = 'prop-head-text';
  h.name.classList.add('prop-head-name');
  text.appendChild(h.name);
  const kind = document.createElement('span');
  if (typeof h.under === 'string') {
    kind.className = 'prop-head-kind';
    kind.textContent = h.under;
  } else {
    const select = h.under;
    kind.className = 'prop-head-kind prop-head-kind--pick';
    const kindText = document.createElement('span');
    kindText.className = 'prop-head-kind-text';
    kindText.textContent = select.selectedOptions[0]?.textContent ?? '';
    select.addEventListener('change', () => {
      kindText.textContent = select.selectedOptions[0]?.textContent ?? '';
    });
    kind.append(kindText, select);
  }
  text.appendChild(kind);

  const buttons = document.createElement('div');
  buttons.className = 'prop-head-buttons';
  const more = document.createElement('button');
  more.type = 'button';
  more.className = 'prop-icon-btn';
  more.id = 'btn-prop-more';
  more.setAttribute('popovertarget', 'prop-more-popover');
  more.setAttribute('aria-label', 'More actions');
  more.setAttribute('aria-expanded', 'false');
  more.setAttribute('data-tip', 'More');
  more.appendChild(createUiIconSvg('more'));
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'prop-icon-btn';
  close.id = 'btn-collapse-inspector';
  close.setAttribute('aria-label', 'Close properties (])');
  close.setAttribute('data-tip', 'Close (])');
  close.appendChild(createUiIconSvg('close'));
  buttons.append(more, close);

  head.append(art, text, buttons);
  return head;
}

/** A name input for the header: built like any text field, but with its own id and name, since it has no visible label. */
function headerName(id: string, ariaLabel: string, input: HTMLInputElement, placeholder?: string): HTMLInputElement {
  input.id = id;
  input.setAttribute('aria-label', ariaLabel);
  if (placeholder) input.placeholder = placeholder;
  return input;
}

const HEAD_ART = {
  zone: '<svg viewBox="0 0 38 30" fill="none" stroke-width="1.4"><path d="M8 3v24M30 3v24"/><path d="M12 8h10" /></svg>',
  frame: '<svg viewBox="0 0 38 30" fill="none" stroke-width="1.4" stroke-dasharray="4 3"><rect x="4" y="5" width="30" height="20" rx="4"/></svg>',
  notes: '<svg viewBox="0 0 38 30" fill="none" stroke-width="1.4" stroke-linejoin="round"><path d="M8 3h16l6 6v18H8z"/><path d="M24 3v6h6"/></svg>',
  multi: '<svg viewBox="0 0 38 30" fill="none" stroke-width="1.4"><rect x="5" y="4" width="20" height="14" rx="3"/><rect x="13" y="12" width="20" height="14" rx="3"/></svg>',
  doc: '<svg viewBox="0 0 38 30" fill="none" stroke-width="1.4"><rect x="5" y="3" width="28" height="24" rx="3"/><path d="M5 21h28M23 21v6"/></svg>',
};

const wireArt = (sync: WireSync): string => {
  const dash = sync === 'async' ? ' stroke-dasharray="6 5"' : sync === 'manual' ? ' stroke-dasharray="1.5 5"' : '';
  return `<svg viewBox="0 0 38 30" fill="none" stroke-width="1.75" stroke-linecap="round"><path d="M3 15H35"${dash}/></svg>`;
};

/** Look, Behaviour and Notes: a tablist in a well, and one panel each. Hidden panels keep their fields in the page. */
function makeInspectorTabs(tabs: Array<{ id: string; label: string; help: string; elements: HTMLElement[] }>): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'prop-tabs';
  if (!tabs.some((t) => t.id === inspectorTab)) inspectorTab = tabs[0].id;
  const list = document.createElement('div');
  list.className = 'prop-tablist';
  list.setAttribute('role', 'tablist');
  list.setAttribute('aria-label', 'Component properties');
  const buttons: HTMLButtonElement[] = [];
  const panels: HTMLElement[] = [];
  const show = (id: string, focus = false) => {
    inspectorTab = id;
    tabs.forEach((tab, i) => {
      const on = tab.id === id;
      buttons[i].setAttribute('aria-selected', String(on));
      buttons[i].tabIndex = on ? 0 : -1;
      panels[i].hidden = !on;
      if (on && focus) buttons[i].focus();
    });
  };
  tabs.forEach((tab, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'prop-tab';
    button.id = `prop-tab-${tab.id}`;
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-controls', `prop-panel-${tab.id}`);
    button.textContent = tab.label;
    button.addEventListener('click', () => show(tab.id));
    button.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (step) {
        e.preventDefault();
        show(tabs[(i + step + tabs.length) % tabs.length].id, true);
      } else if (e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        show(tabs[e.key === 'Home' ? 0 : tabs.length - 1].id, true);
      }
    });
    buttons.push(button);
    const panel = document.createElement('div');
    panel.className = 'prop-tabpanel prop-body';
    panel.id = `prop-panel-${tab.id}`;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', button.id);
    panel.append(...tab.elements, helpButton(tab.help));
    panels.push(panel);
    list.appendChild(button);
  });
  wrap.append(list, ...panels);
  show(inspectorTab);
  return wrap;
}

/** Which selection the card showed last, so a re-render of the same one keeps focus and scroll (6.4). */
let lastRenderedSelection = '';

function paintFlowchartNode(form: HTMLElement, node: DiagramNode): void {
  propPanelHeading.textContent = 'Flowchart';
  propSelectionActions.hidden = false;
  btnPropDuplicate.hidden = false;
  const nameInput = headerName(
    'prop-node-title',
    'Label',
    makeTextInput(node.title, (v) => {
      node.title = v;
      fitFlowchartNode(node);
      renderAll(false);
    }),
  );
  const shapeSelect = document.createElement('select');
  shapeSelect.className = 'field';
  for (const shape of FLOWCHART_SHAPES) {
    const opt = document.createElement('option');
    opt.value = shape;
    opt.textContent = FLOWCHART_SHAPE_LABELS[shape];
    opt.selected = (node.shape ?? 'rounded') === shape;
    shapeSelect.appendChild(opt);
  }
  shapeSelect.addEventListener('change', () => {
    const next = shapeSelect.value as NodeShape;
    if ((node.shape ?? 'rounded') === next) return;
    pushHistory();
    setShape([node], next, 'flowchart');
    renderAll(true);
  });
  const primitive = (node.shape && node.shape in FLOWCHART_SHAPE_LABELS
    ? FLOWCHART_SHAPE_LABELS[node.shape as keyof typeof FLOWCHART_SHAPE_LABELS]
    : 'Step');
  const body = document.createElement('div');
  body.className = 'prop-body';
  body.append(
    makeField('prop-node-shape', 'Primitive', shapeSelect),
    makeToneField('node-accent-tone', node.accent, (tone) => {
      node.accent = tone;
      renderAll(false);
    }),
    makeFlowchartMarkersField(node),
    makeField(
      'prop-node-subtitle',
      'Note',
      makeTextarea(node.subtitle, (v) => {
        node.subtitle = v;
        renderAll(false);
      }),
    ),
  );
  const currentShape = node.shape ?? 'rounded';
  if (currentShape === 'card' || currentShape === 'offpage') body.appendChild(subflowTargetField(node));
  form.append(
    makeCardHeader({
      art: renderCutoutMarkup({ kind: node.kind, shape: node.shape, width: node.width, height: node.height }),
      tone: TONE_CSS[node.accent]?.[0],
      name: nameInput,
      under: primitive,
    }),
    body,
  );
}

let flowMarkerStyles: Promise<unknown> | undefined;

/** Toggleable step marker icons shown at the top-right corner of a flowchart node. */
function makeFlowchartMarkersField(node: DiagramNode): HTMLElement {
  flowMarkerStyles ??= import('../styles/studio/flowMarkers.css');
  const wrap = document.createElement('div');
  wrap.className = 'prop-field prop-field--block';
  const label = document.createElement('span');
  label.className = 'field-label';
  label.textContent = 'Markers';
  const row = document.createElement('div');
  row.className = 'flow-marker-chips';
  for (const m of FLOWCHART_MARKERS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'flow-marker-chip';
    btn.dataset.marker = m.id;
    btn.style.setProperty('--t', TONE_CSS[m.tone][0]);
    btn.setAttribute('aria-pressed', String(Boolean(node.markers?.includes(m.id))));
    btn.dataset.tip = m.description;
    const text = document.createElement('span');
    text.textContent = m.label;
    btn.append(createFlowchartMarkerSvg(m.id, 14), text);
    btn.addEventListener('click', () => {
      pushHistory();
      const next = toggleFlowchartMarker(node.markers, m.id);
      if (next) node.markers = next;
      else delete node.markers;
      renderAll(true);
    });
    row.appendChild(btn);
  }
  wrap.append(label, row);
  return wrap;
}

/** Page and step a Subflow card opens. Stored only when the author picks somewhere. */
function subflowTargetField(node: DiagramNode): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'prop-field prop-field--block';
  const label = document.createElement('span');
  label.className = 'field-label';
  label.textContent = 'Opens';
  const pages = pageList(fullDocument());
  const pageSelect = document.createElement('select');
  pageSelect.className = 'field';
  pageSelect.id = 'prop-subflow-page';
  const none = document.createElement('option');
  none.value = '';
  none.textContent = 'None';
  pageSelect.appendChild(none);
  const linkedPage = node.linkTarget?.pageId || (node.linkTarget?.nodeId ? currentPageId() : '');
  const knownPage = pages.some((page) => page.id === linkedPage);
  none.selected = !knownPage;
  for (const page of pages) {
    const opt = document.createElement('option');
    opt.value = page.id;
    opt.textContent = page.title;
    opt.selected = knownPage && page.id === linkedPage;
    pageSelect.appendChild(opt);
  }
  const nodeSelect = document.createElement('select');
  nodeSelect.className = 'field';
  nodeSelect.id = 'prop-subflow-node';
  const fillNodes = (): void => {
    nodeSelect.replaceChildren();
    const empty = document.createElement('option');
    empty.value = '';
    empty.textContent = 'The page';
    nodeSelect.appendChild(empty);
    const pageId = pageSelect.value;
    if (!pageId) {
      nodeSelect.disabled = true;
      nodeSelect.value = '';
      return;
    }
    nodeSelect.disabled = Boolean(node.child);
    const page = pages.find((item) => item.id === pageId);
    const content = page ? contentOfPage(fullDocument(), page.index) : null;
    const chosen = node.linkTarget?.nodeId ?? '';
    for (const item of content?.nodes ?? []) {
      if (page?.index === app.pageIndex && item.id === node.id) continue;
      const opt = document.createElement('option');
      opt.value = item.id;
      opt.textContent = item.title || item.id;
      opt.selected = item.id === chosen;
      nodeSelect.appendChild(opt);
    }
  };
  const write = (): void => {
    if (node.child) return;
    const pageId = pageSelect.value;
    const nodeId = pageId ? nodeSelect.value : '';
    const next = {
      ...(pageId ? { pageId } : {}),
      ...(nodeId ? { nodeId } : {}),
    };
    const same =
      (node.linkTarget?.pageId ?? '') === (next.pageId ?? '') &&
      (node.linkTarget?.nodeId ?? '') === (next.nodeId ?? '');
    if (same) return;
    pushHistory();
    if (!next.pageId && !next.nodeId) delete node.linkTarget;
    else node.linkTarget = next;
    renderAll(true);
  };
  fillNodes();
  pageSelect.disabled = Boolean(node.child);
  pageSelect.addEventListener('change', () => {
    fillNodes();
    write();
  });
  nodeSelect.addEventListener('change', write);
  const row = document.createElement('div');
  row.className = 'prop-field prop-field--block';
  row.append(wrapSelect(pageSelect), wrapSelect(nodeSelect));
  wrap.append(label, row);
  return wrap;
}

function makeBranchChips(edge: DiagramEdge): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'prop-field prop-field--block';
  const label = document.createElement('span');
  label.className = 'field-label';
  label.textContent = 'Branch condition';
  const row = document.createElement('div');
  row.className = 'branch-chips';
  for (const chip of [
    { text: 'Yes', tone: 'emerald' as const },
    { text: 'No', tone: 'rose' as const },
  ]) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'branch-chip';
    btn.textContent = chip.text;
    btn.style.setProperty('--t', TONE_CSS[chip.tone][0]);
    btn.setAttribute('aria-pressed', String(edge.label === chip.text && edge.tone === chip.tone));
    btn.addEventListener('click', () => {
      pushHistory();
      edge.label = chip.text;
      edge.tone = chip.tone;
      const role = chip.text === 'Yes' ? 'yes' : 'no';
      const other = branchPorts(role === 'yes' ? 'no' : 'yes', app.doc.direction === 'TD' ? 'TD' : 'LR');
      const next = branchPorts(role, app.doc.direction === 'TD' ? 'TD' : 'LR');
      const untouched = edge.sourcePort === 'auto' && edge.targetPort === 'auto';
      const swapping = edge.sourcePort === other.sourcePort && edge.targetPort === other.targetPort;
      if (untouched || swapping) {
        edge.sourcePort = next.sourcePort;
        edge.targetPort = next.targetPort;
      }
      renderAll(true);
    });
    row.appendChild(btn);
  }
  wrap.append(label, row);
  return wrap;
}

export function renderPropertyEditor(): void {
  closeIconMenus();
  const keepFocusId = document.activeElement?.id;
  const keepScroll = propFormContainer.querySelector<HTMLElement>('.prop-body:not([hidden])')?.scrollTop ?? 0;
  propFormContainer.replaceChildren();
  const form = document.createElement('div');
  form.className = 'prop-form';
  const finish = (): void => {
    if (sel.type !== 'node') {
      if (header) form.append(header);
      form.append(body);
    }
    propFormContainer.appendChild(form);
    const selectionKey = `${sel.type}:${'id' in sel ? sel.id : ''}`;
    if (selectionKey === lastRenderedSelection) {
      if (keepFocusId) document.getElementById(keepFocusId)?.focus({ preventScroll: true });
      const bodyNow = propFormContainer.querySelector<HTMLElement>('.prop-body:not([hidden])');
      if (bodyNow) bodyNow.scrollTop = keepScroll;
    }
    lastRenderedSelection = selectionKey;
  };
  /** The scrolling body for every selection except a component, whose three tabs each are one. */
  const body = document.createElement('div');
  body.className = 'prop-body';
  let header: HTMLElement | undefined;
  const sel = app.selection;
  updateSelectionActionButtons(sel);

  if (sel.type === 'node') {
    const node = app.doc.nodes.find((n) => n.id === sel.id);
    if (!node) {
      setSelection({ type: 'none' });
      return;
    }

    if (app.doc.diagramKind === 'flowchart') {
      paintFlowchartNode(form, node);
      finish();
      return;
    }

    propPanelHeading.textContent = 'Component properties';
    propSelectionActions.hidden = false;
    btnPropDuplicate.hidden = false;

    // --- 1. Basics Section ---
    const basicsElements: HTMLElement[] = [];
    const nameInput = headerName(
      'prop-node-title',
      'Name',
      makeTextInput(node.title, (v) => {
        node.title = v;
        renderAll(false);
      }),
    );

    // Description (the long text) and Kind are added below, once their controls exist.

    basicsElements.push(
      makeToneField('node-accent-tone', node.accent, (tone) => {
        node.accent = tone;
        renderAll(false);
      }),
    );

    // --- 2. Appearance Section ---
    const appearanceElements: HTMLElement[] = [];

    const kindSelect = document.createElement('select');
    kindSelect.className = 'field';
    for (const st of kindStencils()) {
      const opt = document.createElement('option');
      opt.value = st.kind;
      opt.textContent = st.paletteTitle;
      opt.selected = st.kind === node.kind;
      kindSelect.appendChild(opt);
    }
    kindSelect.addEventListener('change', () => {
      pushHistory();
      node.kind = kindSelect.value as NodeKind;
      const frame = nodeShapeFrame(getNodeDimensions(node.kind), node.shape);
      node.width = frame.width;
      node.height = frame.height;
      renderAll(true);
    });

    if (node.kind !== 'actor') {
      const iconPicker = makeIconPicker(node.icon, (icon) => {
        pushHistory();
        node.icon = icon;
        renderAll(false);
      });
      const row = makeField('prop-node-icon', 'Icon', iconPicker);
      const trigger = iconPicker.querySelector('button');
      if (trigger) trigger.id = 'prop-node-icon';
      iconPicker.removeAttribute('id');
      appearanceElements.push(row);
    }

    const shapeSelect = document.createElement('select');
    shapeSelect.className = 'field';
    for (const shape of NODE_SHAPES) {
      // A load balancer's default outline already is the trapezoid, and a store's default outline is the cylinder.
      if (shape === 'trapezoid' && node.kind === 'balancer') continue;
      if (shape === 'cylinder' && node.kind === 'store') continue;
      // The bucket outline is a store's (K8).
      if (shape === 'bucket' && node.kind !== 'store') continue;
      const opt = document.createElement('option');
      opt.value = shape;
      opt.textContent =
        shape === 'card' && node.kind === 'store'
          ? 'Cylinder'
          : shape === 'card' && node.kind === 'queue'
            ? 'Pipe'
            : shape === 'card' && node.kind === 'balancer'
              ? 'Trapezoid'
              : NODE_SHAPE_LABELS[shape];
      const current =
        (node.kind === 'balancer' && node.shape === 'trapezoid') || (node.kind === 'store' && node.shape === 'cylinder')
          ? 'card'
          : node.shape || 'card';
      opt.selected = current === shape;
      shapeSelect.appendChild(opt);
    }
    shapeSelect.addEventListener('change', () => {
      pushHistory();
      const next = shapeSelect.value as NodeShape;
      if (next === 'card') delete node.shape;
      else node.shape = next;
      const frame = nodeShapeFrame(getNodeDimensions(node.kind), node.shape);
      node.width = frame.width;
      node.height = frame.height;
      renderAll(false);
    });
    appearanceElements.push(makeField('prop-node-shape', 'Shape', shapeSelect));

    // Custom Icon Upload Zone
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.className = 'visually-hidden';
    fileInput.setAttribute('aria-label', 'Custom icon image file');
    fileInput.tabIndex = -1;
    fileInput.accept = 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml';

    const iconHint = document.createElement('p');
    iconHint.className = 'prop-hint is-error';
    iconHint.setAttribute('role', 'alert');
    iconHint.hidden = true;

    const uploadZone = document.createElement('div');
    uploadZone.className = 'custom-icon-upload-zone';
    uploadZone.setAttribute('role', 'button');
    uploadZone.setAttribute('tabindex', '0');

    const handleIconFile = (picked: File) => {
      if (!picked.type.startsWith('image/') || picked.size > 280_000) {
        iconHint.hidden = false;
        iconHint.textContent = 'Use a PNG, JPEG, GIF, WebP, or SVG image under 280 KB.';
        return;
      }
      const reader = new FileReader();
      reader.addEventListener('load', () => {
        const url = sanitizeIconImage(String(reader.result || ''));
        const live = app.doc.nodes.find((candidate) => candidate.id === node.id);
        if (!url || !live) {
          iconHint.hidden = false;
          iconHint.textContent = 'That image could not be used. Choose a smaller PNG, JPEG, GIF, WebP, or SVG.';
          return;
        }
        pushHistory();
        live.iconImage = url;
        iconHint.hidden = true;
        renderPropertyEditor();
        renderAll(true);
      });
      reader.readAsDataURL(picked);
    };

    fileInput.addEventListener('change', () => {
      const picked = fileInput.files?.[0];
      fileInput.value = '';
      if (picked) handleIconFile(picked);
    });

    if (node.iconImage) {
      const img = document.createElement('img');
      img.src = node.iconImage;
      img.className = 'custom-icon-thumb';
      img.alt = 'Icon preview';

      const promptWrap = document.createElement('div');
      promptWrap.className = 'custom-icon-upload-prompt';
      const promptTitle = document.createElement('span');
      promptTitle.className = 'custom-icon-upload-title';
      promptTitle.textContent = 'Custom Icon Active';
      const promptSub = document.createElement('span');
      promptSub.className = 'custom-icon-upload-sub';
      promptSub.textContent = 'Drop file or click to replace';
      promptWrap.append(promptTitle, promptSub);

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'prop-quiet-btn';
      removeBtn.textContent = 'Remove';
      removeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const live = app.doc.nodes.find((candidate) => candidate.id === node.id);
        if (!live?.iconImage) return;
        pushHistory();
        delete live.iconImage;
        renderPropertyEditor();
        renderAll(true);
      });

      uploadZone.append(img, promptWrap, removeBtn);
    } else {
      const uploadIcon = createUiIconSvg('upload', 20);
      const promptWrap = document.createElement('div');
      promptWrap.className = 'custom-icon-upload-prompt';
      const promptTitle = document.createElement('span');
      promptTitle.className = 'custom-icon-upload-title';
      promptTitle.textContent = 'Custom Icon (Optional)';
      const promptSub = document.createElement('span');
      promptSub.className = 'custom-icon-upload-sub';
      promptSub.textContent = 'Drop PNG/SVG or click to browse (max 280KB)';
      promptWrap.append(promptTitle, promptSub);
      uploadZone.append(uploadIcon, promptWrap);
    }

    // The name keeps its first words and contains the visible text (WCAG 2.5.3).
    uploadZone.setAttribute('aria-label', `Upload custom icon image. ${uploadZone.querySelector('.custom-icon-upload-prompt')?.textContent ?? ''}`.trim());

    uploadZone.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).tagName !== 'BUTTON') {
        fileInput.click();
      }
    });

    uploadZone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fileInput.click();
      }
    });

    uploadZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      uploadZone.classList.add('is-dragover');
    });
    uploadZone.addEventListener('dragleave', () => {
      uploadZone.classList.remove('is-dragover');
    });
    uploadZone.addEventListener('drop', (e) => {
      e.preventDefault();
      uploadZone.classList.remove('is-dragover');
      const file = e.dataTransfer?.files?.[0];
      if (file) handleIconFile(file);
    });

    const iconField = makeField('prop-node-icon-file', 'Image', uploadZone);
    iconField.append(fileInput, iconHint);
    appearanceElements.push(iconField);

    // --- 3. Metadata & Matrix Section ---
    const metadataElements: HTMLElement[] = [];

    if (node.kind !== 'actor') {
      metadataElements.push(
        makeField(
          'prop-node-eyebrow',
          'Label above',
          makeTextInput(
            node.eyebrow,
            (v) => {
              node.eyebrow = v;
              renderAll(false);
            },
            { identifier: true },
          ),
        ),
        makeField(
          'prop-node-chip',
          'Badge',
          makeTextInput(
            node.chip,
            (v) => {
              node.chip = v;
              renderAll(false);
            },
            { identifier: true },
          ),
        ),
      );

      if (node.kind !== 'client') {
        metadataElements.push(
          makeField(
            'prop-node-footer',
            'Footer',
            makeTextInput(node.footerLeft, (v) => {
              node.footerLeft = v;
              renderAll(false);
            }),
          ),
        );
      }
    }

    metadataElements.push(
      makeField(
        'prop-node-interface',
        'Interface',
        makeTextInput(node.interfaceLabel, (v) => {
          node.interfaceLabel = v;
          if (matrixDialog?.open) renderMatrixTable();
        }),
      ),
    );

    kindSelect.id = 'prop-node-kind';
    kindSelect.setAttribute('aria-label', 'Kind');

    // Name and Kind live in the header; Description is the first field on the Notes tab.
    basicsElements.splice(
      1,
      0,
      makeField(
        'prop-node-summary',
        'Description',
        makeTextarea(node.summary, (v) => {
          node.summary = v;
        }),
      ),
    );

    metadataElements.unshift(
      makeField(
        'prop-node-subtitle',
        'Subtitle',
        makeTextInput(node.subtitle, (v) => {
          node.subtitle = v;
          renderAll(false);
        }),
      ),
    );

    // --- 4. Metrics & Contract Section ---
    const telemetryElements: HTMLElement[] = [];

    // Telemetry Metrics Editor
    const metricsDiv = document.createElement('div');
    metricsDiv.className = 'prop-divider';
    const mHeader = document.createElement('div');
    mHeader.className = 'prop-list-header';
    const mTitle = document.createElement('span');
    mTitle.className = 'section-heading';
    mTitle.textContent = 'Metrics';
    const btnAddMetric = document.createElement('button');
    btnAddMetric.type = 'button';
    btnAddMetric.className = 'prop-quiet-btn';
    btnAddMetric.style.flex = '0 0 auto';
    btnAddMetric.append(createUiIconSvg('plus', 14), 'Add');
    btnAddMetric.setAttribute('aria-label', 'Add metric');
    btnAddMetric.addEventListener('click', () => {
      pushHistory();
      node.metrics.push({ label: 'Metric', value: '100%' });
      renderPropertyEditor();
    });
    mHeader.append(mTitle, btnAddMetric);
    metricsDiv.appendChild(mHeader);

    node.metrics.forEach((m, idx) => {
      const row = document.createElement('div');
      row.className = 'kv-row';
      const kIn = makeTextInput(m.label, (v) => {
        m.label = v;
      });
      kIn.setAttribute('aria-label', `Metric ${idx + 1} label`);
      const vIn = makeTextInput(m.value, (v) => {
        m.value = v;
      });
      vIn.setAttribute('aria-label', `Metric ${idx + 1} value`);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'prop-quiet-btn';
      delBtn.appendChild(createUiIconSvg('close', 14));
      delBtn.setAttribute('aria-label', `Remove metric ${m.label}`);
      delBtn.addEventListener('click', () => {
        pushHistory();
        node.metrics.splice(idx, 1);
        renderPropertyEditor();
      });

      row.append(kIn, vIn, delBtn);
      metricsDiv.appendChild(row);
    });
    telemetryElements.push(metricsDiv);

    // Sample Payload Editor
    const payloadDiv = document.createElement('div');
    payloadDiv.className = 'prop-divider';
    payloadDiv.appendChild(
      makeField(
        'prop-node-code',
        'Sample payload',
        makeTextarea(
          node.code,
          (v) => {
            node.code = v;
          },
          true,
        ),
      ),
    );
    telemetryElements.push(payloadDiv);

    // --- 5. Review & Status Section ---
    const reviewElements: HTMLElement[] = [];
    const statusSelect = document.createElement('select');
    statusSelect.className = 'field';
    statusSelect.id = 'prop-node-status';
    const statusOptions: Array<{ value: string; label: string }> = [
      { value: '', label: 'Not set' },
      { value: 'live', label: 'Live' },
      { value: 'planned', label: 'Planned' },
      { value: 'at-risk', label: 'At risk' },
      { value: 'deprecated', label: 'Deprecated' },
    ];
    for (const opt of statusOptions) {
      const el = document.createElement('option');
      el.value = opt.value;
      el.textContent = opt.label;
      el.selected = (node.status || '') === opt.value;
      statusSelect.appendChild(el);
    }
    const statusField = makeField('prop-node-status', 'Status', statusSelect);
    const statusWrap = statusField.querySelector<HTMLElement>('.select-wrap');
    statusWrap?.classList.add('select-wrap--dot');
    // The same colour "colour by status" gives the component on the canvas.
    const paintStatusDot = () => {
      const tone = STATUS_TONE[statusSelect.value as ComponentStatus];
      statusWrap?.style.setProperty('--dot', tone ? TONE_META[tone].cssVar : 'var(--cc-hair-2)');
    };
    paintStatusDot();
    statusSelect.addEventListener('change', () => {
      paintStatusDot();
      pushHistory();
      node.status = (statusSelect.value as ComponentStatus) || undefined;
      renderAll(false);
    });
    reviewElements.push(statusField);

    reviewElements.push(
      makeField(
        'prop-node-comment',
        'Review comment',
        makeTextarea(node.comment || '', (v) => {
          node.comment = v.trim() || undefined;
          renderAll(false);
        }),
      ),
    );

    reviewElements.push(
      makeField(
        'prop-node-owner',
        'Owner',
        makeTextInput(node.owner || '', (v) => {
          node.owner = v.trim() || undefined;
        }),
      ),
    );
    reviewElements.push(
      makeTagsField('prop-node-tags', node.tags, (next) => {
        node.tags = next;
        renderAll(false);
      }),
    );
    const linksField = document.createElement('div');
    linksField.className = 'prop-field';
    const linksTitle = document.createElement('span');
    linksTitle.className = 'field-label';
    linksTitle.textContent = 'Links';
    linksField.append(linksTitle, makeLinksEditor(node));
    reviewElements.push(linksField);
    reviewElements.push(...makeResilienceFields(node));
    reviewElements.push(makeExternalField(node));
    const kindElements: HTMLElement[] = [];
    if (node.kind === 'queue') kindElements.push(...makeQueueFields(node));
    if (node.kind === 'balancer') kindElements.push(...makeBalancerFields(node));
    if (node.kind === 'cache') kindElements.push(...makeCacheFields(node));
    if (node.kind === 'limiter') kindElements.push(...makeLimiterFields(node));
    if (node.kind === 'scheduler') kindElements.push(...makeSchedulerFields(node));

    // Assemble the form (6.5): a header, then three tabs. Every field goes in exactly one tab.
    const onNotes = (el: HTMLElement) =>
      el === linksField || el.matches('#prop-node-comment, #prop-node-owner, #prop-node-tags') || el.querySelector('#prop-node-comment, #prop-node-owner, #prop-node-tags') !== null;
    const isSummary = (el: HTMLElement) => el.querySelector('#prop-node-summary') !== null;
    const isInterface = (el: HTMLElement) => el.querySelector('#prop-node-interface') !== null;
    const reviewBehaviour = reviewElements.filter((el) => !onNotes(el));
    const notesElements = [...basicsElements.filter(isSummary), ...reviewElements.filter(onNotes), makeCalloutsField(node)];
    const lookElements = [
      ...basicsElements.filter((el) => !isSummary(el)),
      ...appearanceElements,
      ...metadataElements.filter((el) => !isInterface(el)),
    ];
    const behaviourElements = [...reviewBehaviour, ...metadataElements.filter(isInterface), ...kindElements, ...telemetryElements];
    const stencil = findStencil(node.kind);
    form.append(
      makeCardHeader({
        art: renderCutoutMarkup({ kind: node.kind, icon: node.icon ?? stencil?.icon, shape: node.shape, queue: node.queue }),
        tone: TONE_CSS[node.accent ?? stencil?.accent ?? 'slate']?.[0],
        name: nameInput,
        under: kindSelect,
      }),
      makeInspectorTabs([
        { id: 'look', label: 'Look', help: 'components', elements: lookElements },
        { id: 'behaviour', label: 'Behaviour', help: 'traffic', elements: behaviourElements },
        { id: 'notes', label: 'Notes', help: 'links-owner', elements: notesElements },
      ]),
    );
  } else if (sel.type === 'edge') {
    const edge = app.doc.edges.find((e) => e.id === sel.id);
    if (!edge) {
      setSelection({ type: 'none' });
      return;
    }

    const flowchart = app.doc.diagramKind === 'flowchart';
    propPanelHeading.textContent = flowchart ? 'Flowchart' : 'Wire properties';
    propSelectionActions.hidden = false;
    btnPropDuplicate.hidden = true;

    header = makeCardHeader({
      art: wireArt(edge.sync ?? 'sync'),
      tone: TONE_CSS[edge.tone]?.[0],
      name: headerName(
        'prop-edge-label',
        'Wire label',
        makeTextInput(edge.label, (v) => {
          edge.label = v;
          renderWiresOnly();
        }),
        'Unlabelled wire',
      ),
      under: 'Wire',
    });

    // Protocol, call style and latency (F-17). Empty means "not set" and is left out of the saved file.
    const protocolSelect = document.createElement('select');
    protocolSelect.className = 'field';
    protocolSelect.append(makeOption('', 'Not set'));
    for (const p of WIRE_PROTOCOLS) protocolSelect.append(makeOption(p, WIRE_PROTOCOL_NAMES[p]));
    protocolSelect.value = edge.protocol ?? '';
    protocolSelect.addEventListener('change', () => {
      pushHistory();
      edge.protocol = protocolSelect.value ? (protocolSelect.value as WireProtocol) : undefined;
      if (!edge.protocol) delete edge.protocol;
      renderAll(false);
    });
    if (!flowchart) body.appendChild(makeField('prop-edge-protocol', 'Protocol', protocolSelect));

    const syncSelect = document.createElement('select');
    syncSelect.className = 'field';
    syncSelect.append(
      makeOption('sync', 'Waits for a reply (sync)'),
      makeOption('async', "Doesn't wait (async, dashed)"),
      makeOption('manual', 'Human / manual (dotted)'),
    );
    syncSelect.value = edge.sync ?? 'sync';
    syncSelect.addEventListener('change', () => {
      pushHistory();
      if (syncSelect.value === 'async' || syncSelect.value === 'manual') edge.sync = syncSelect.value;
      else delete edge.sync;
      renderAll(false);
    });
    body.appendChild(makeField('prop-edge-sync', 'Call style', syncSelect));

    const latencyInput = document.createElement('input');
    latencyInput.type = 'number';
    latencyInput.min = '0';
    latencyInput.step = '1';
    latencyInput.className = 'field';
    latencyInput.placeholder = 'Typical';
    latencyInput.value = edge.latencyMs === undefined ? '' : String(edge.latencyMs);
    latencyInput.addEventListener('focus', () => beginHistoryGesture());
    latencyInput.addEventListener('blur', () => endHistoryGesture());
    latencyInput.addEventListener('input', () => {
      pushHistory();
      const ms = Number(latencyInput.value);
      if (latencyInput.value !== '' && Number.isFinite(ms) && ms >= 0) edge.latencyMs = Math.round(ms);
      else delete edge.latencyMs;
      renderWiresOnly();
    });
    if (!flowchart) {
      body.appendChild(makeField('prop-edge-latency', 'Latency', latencyInput, { unit: 'ms' }));
      body.appendChild(
        makeTagsField('prop-edge-tags', edge.tags, (next) => {
          edge.tags = next;
          renderAll(false);
        }),
      );
    } else body.appendChild(makeBranchChips(edge));

    // Source / Target: the keyboard route to what dragging a wire end does on the canvas.
    const titleCounts = new Map<string, number>();
    for (const n of app.doc.nodes) titleCounts.set(n.title, (titleCounts.get(n.title) ?? 0) + 1);
    const makeEndSelect = (end: 'from' | 'to'): HTMLSelectElement => {
      const select = document.createElement('select');
      select.className = 'field';
      for (const n of app.doc.nodes) {
        const option = document.createElement('option');
        option.value = n.id;
        // Identical titles are told apart by id, so the right component can be chosen.
        option.textContent = (titleCounts.get(n.title) ?? 0) > 1 ? `${n.title} (${n.id})` : n.title;
        option.selected = n.id === edge[end];
        select.appendChild(option);
      }
      select.addEventListener('change', () => {
        // Rejected moves (a wire onto its own other end) put the selector back.
        if (!retargetEdgeEnd(edge.id, end, select.value, 'auto')) select.value = edge[end];
      });
      return select;
    };
    body.appendChild(makeField('prop-edge-from', 'From', makeEndSelect('from')));
    body.appendChild(makeField('prop-edge-to', 'To', makeEndSelect('to')));

    body.appendChild(
      makeToneField('edge-stream-tone', edge.tone, (tone) => {
        edge.tone = tone;
        renderWiresOnly();
        renderSimButtons();
      }),
    );

    // Routing Style (Visual Schematic Picker)
    const routeFieldset = document.createElement('fieldset');
    routeFieldset.className = 'route-style-fieldset';
    const routeLegend = document.createElement('legend');
    routeLegend.className = 'field-label';
    routeLegend.textContent = 'Route';
    routeLegend.appendChild(helpButton('routing'));
    routeFieldset.appendChild(routeLegend);

    const routeGrid = document.createElement('div');
    routeGrid.className = 'route-style-grid';

    const routeOptions: Array<{
      value: EdgeRouteMode;
      label: string;
      previewPath: string;
      fullSpan?: boolean;
    }> = [
      {
        value: 'auto',
        label: 'Smart',
        previewPath: 'M 2 9 L 10 9 C 15 9, 13 5, 19 5 L 25 5',
        fullSpan: true,
      },
      {
        value: 'straight',
        label: 'Straight',
        previewPath: 'M 2 13 L 25 4',
      },
      {
        value: 'bezier',
        label: 'S-curve',
        previewPath: 'M 2 9 C 10 1, 18 17, 25 9',
      },
      {
        value: 'arc',
        label: 'Arc',
        previewPath: 'M 2 13 Q 14 1 25 13',
      },
      {
        value: 'fanout',
        label: 'Vertical Fan-out',
        previewPath: 'M 14 2 C 14 9, 23 8, 23 15',
      },
      {
        value: 'orthogonal',
        label: 'Rounded Elbow',
        previewPath: 'M 2 13 L 10 13 Q 14 13 14 9 L 14 7 Q 14 4 18 4 L 25 4',
      },
      {
        value: 'step',
        label: 'Sharp Step',
        previewPath: 'M 2 13 L 14 13 L 14 4 L 25 4',
      },
      {
        value: 'under',
        label: 'Under U-Loop',
        previewPath: 'M 4 4 L 4 12 Q 4 15 7 15 L 21 15 Q 24 15 24 12 L 24 4',
      },
      {
        value: 'over',
        label: 'Over U-Loop',
        previewPath: 'M 4 14 L 4 6 Q 4 3 7 3 L 21 3 Q 24 3 24 6 L 24 14',
      },
    ];

    for (const ro of routeOptions) {
      const lbl = document.createElement('label');
      lbl.className = ro.fullSpan ? 'route-style-option is-full-span' : 'route-style-option';

      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'edge-route-mode';
      radio.value = ro.value;
      radio.checked = ro.value === edge.route;
      radio.className = 'visually-hidden';

      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('class', 'route-style-icon');
      svg.setAttribute('width', '28');
      svg.setAttribute('height', '18');
      svg.setAttribute('viewBox', '0 0 28 18');
      svg.setAttribute('fill', 'none');
      svg.setAttribute('aria-hidden', 'true');

      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', ro.previewPath);
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '2');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(path);

      const txt = document.createElement('span');
      txt.textContent = ro.label;

      radio.addEventListener('change', () => {
        if (!radio.checked) return;
        pushHistory();
        edge.route = ro.value;
        renderWiresOnly();
        updateVisualSelectionHighlights();
        renderPropertyEditor();
      });

      lbl.append(radio, svg, txt);
      routeGrid.appendChild(lbl);
    }

    routeFieldset.appendChild(routeGrid);
    body.appendChild(routeFieldset);

    const routedEdge = routeDiagramEdges(app.doc).find((re) => re.id === edge.id);
    if (routedEdge?.bendHandle) {
      const bh = routedEdge.bendHandle;
      const horiz = bh.axis === 'x';
      const loLbl = document.createElement('span');
      loLbl.className = 'bend-pos-end';
      loLbl.textContent = horiz ? 'Left' : 'Top';
      const hiLbl = document.createElement('span');
      hiLbl.className = 'bend-pos-end';
      hiLbl.textContent = horiz ? 'Right' : 'Bottom';
      const range = document.createElement('input');
      range.type = 'range';
      range.className = 'prop-range';
      range.min = String(bh.range[0]);
      range.max = String(bh.range[1]);
      range.step = '1';
      range.value = String(horiz ? bh.pos[0] : bh.pos[1]);
      const startDrag = () => beginHistoryGesture();
      const finishDrag = () => {
        endHistoryGesture();
        renderPropertyEditor();
      };
      range.addEventListener('pointerdown', startDrag);
      range.addEventListener('focus', startDrag);
      range.addEventListener('input', () => {
        pushHistory();
        const v = Number(range.value);
        edge.waypoint = horiz ? [v, Math.round(bh.pos[1])] : [Math.round(bh.pos[0]), v];
        renderWiresOnly();
      });
      range.addEventListener('change', finishDrag);
      const field = makeField('prop-edge-bend', 'Bend position', range, { layout: 'block' });
      const row = document.createElement('div');
      row.className = 'bend-pos-row';
      row.append(loLbl, range, hiLbl);
      field.appendChild(row);
      body.appendChild(field);
    }

    // Source & Target Port Overrides
    const makePortSelect = (current: PortSide, onChange: (p: PortSide) => void) => {
      const sel = document.createElement('select');
      sel.className = 'field';
      for (const side of ['auto', 'top', 'right', 'bottom', 'left'] as PortSide[]) {
        const opt = document.createElement('option');
        opt.value = side;
        opt.textContent = side.charAt(0).toUpperCase() + side.slice(1);
        opt.selected = side === current;
        sel.appendChild(opt);
      }
      sel.addEventListener('change', () => {
        pushHistory();
        onChange(sel.value as PortSide);
        renderWiresOnly();
      });
      return sel;
    };

    body.append(
      makeField(
        'prop-edge-src-port',
        'From port',
        makePortSelect(edge.sourcePort, (p) => {
          edge.sourcePort = p;
        }),
      ),
      makeField(
        'prop-edge-dst-port',
        'To port',
        makePortSelect(edge.targetPort, (p) => {
          edge.targetPort = p;
        }),
      ),
    );

    // Telemetry Flow Direction (One-way with arrow vs Both ways without arrow)
    const flowRow = document.createElement('div');
    flowRow.className = 'route-style-grid';
    flowRow.style.gridTemplateColumns = 'repeat(2, minmax(0, 1fr))';
    flowRow.setAttribute('role', 'radiogroup');
    flowRow.setAttribute('aria-label', 'Flow direction');

    const flowOptions: Array<{ value: EdgeFlowMode; label: string; tip: string; iconPath: string }> = [
      {
        value: 'forward',
        label: 'One-way (→)',
        tip: 'One-way wire with arrowhead',
        iconPath: 'M 3 9 h 18 M 15 4 l 6 5 l -6 5',
      },
      {
        value: 'both',
        label: 'Both ways (⇄)',
        tip: 'Bidirectional: flows both ways (no arrows at ends)',
        iconPath: 'M 3 6 h 18 M 6 3 l -3 3 l 3 3 M 21 12 h -18 M 18 9 l 3 3 l -3 3',
      },
    ];

    const currentFlow = edge.flow || 'forward';
    for (const fo of flowOptions) {
      const lbl = document.createElement('label');
      lbl.className = 'route-style-option';
      lbl.title = fo.tip;

      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'prop-edge-flow';
      radio.value = fo.value;
      radio.checked = currentFlow === fo.value;

      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('class', 'route-style-icon');
      svg.setAttribute('width', '24');
      svg.setAttribute('height', '18');
      svg.setAttribute('viewBox', '0 0 24 18');
      svg.setAttribute('fill', 'none');
      svg.setAttribute('aria-hidden', 'true');

      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', fo.iconPath);
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '2');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(path);

      const txt = document.createElement('span');
      txt.textContent = fo.label;

      radio.addEventListener('change', () => {
        if (!radio.checked) return;
        pushHistory();
        edge.flow = fo.value;
        btnReverse.disabled = edge.flow === 'both';
        renderWiresOnly();
        updateVisualSelectionHighlights();
      });

      lbl.append(radio, svg, txt);
      flowRow.appendChild(lbl);
    }

    const flowFieldset = document.createElement('fieldset');
    flowFieldset.className = 'prop-fieldset';
    const flowLegend = document.createElement('legend');
    flowLegend.textContent = 'Direction';
    flowFieldset.append(flowLegend, flowRow);
    body.appendChild(flowFieldset);

    // Animated Pulse Toggle
    const animChk = document.createElement('input');
    animChk.type = 'checkbox';
    animChk.checked = edge.animated;
    animChk.addEventListener('change', () => {
      pushHistory();
      edge.animated = animChk.checked;
      renderWiresOnly();
    });
    body.appendChild(makeField('prop-edge-animated', 'Animated dashed wire', animChk));

    // Reverse Direction Button
    const btnReverse = document.createElement('button');
    btnReverse.type = 'button';
    btnReverse.className = 'prop-quiet-btn';
    btnReverse.append(createUiIconSvg('swap', 14), 'Reverse direction');
    btnReverse.disabled = edge.flow === 'both';
    btnReverse.addEventListener('click', () => {
      pushHistory();
      const tmpNode = edge.from;
      edge.from = edge.to;
      edge.to = tmpNode;
      const tmpPort = edge.sourcePort;
      edge.sourcePort = edge.targetPort;
      edge.targetPort = tmpPort;
      renderAll(true);
    });
    body.appendChild(btnReverse);

    body.appendChild(
      makeField(
        'prop-edge-comment',
        'Review comment',
        makeTextarea(edge.comment || '', (v) => {
          edge.comment = v.trim() || undefined;
          renderWiresOnly();
        }),
      ),
    );

    if (edge.waypoint) {
      const btnResetWp = document.createElement('button');
      btnResetWp.type = 'button';
      btnResetWp.className = 'prop-quiet-btn';
      btnResetWp.textContent = 'Reset bend position';
      btnResetWp.title = `Waypoint at ${edge.waypoint[0]}, ${edge.waypoint[1]}`;
      btnResetWp.addEventListener('click', () => {
        pushHistory();
        delete edge.waypoint;
        renderWiresOnly();
        renderPropertyEditor();
      });
      body.appendChild(btnResetWp);
    }
    if (edge.labelOffset) {
      const btnResetLabel = document.createElement('button');
      btnResetLabel.type = 'button';
      btnResetLabel.className = 'prop-quiet-btn';
      btnResetLabel.textContent = 'Reset label position';
      btnResetLabel.title = 'Put the label back in its automatic spot on the wire';
      btnResetLabel.addEventListener('click', () => {
        pushHistory();
        delete edge.labelOffset;
        renderWiresOnly();
        renderPropertyEditor();
      });
      body.appendChild(btnResetLabel);
    }
    // Like each component tab, the wire panel ends with its "?".
    body.appendChild(helpButton('wire-fields'));
  } else if (sel.type === 'multi') {
    const selectedNodes = app.doc.nodes.filter((n) => sel.ids.includes(n.id));
    const zoneCount = sel.zoneIds?.length ?? 0;
    const notesCount = sel.notesIds?.length ?? 0;
    const frameCount = sel.frameIds?.length ?? 0;
    const edgeCount = sel.edgeIds?.length ?? 0;
    const excludedCount = sel.excludedEdgeIds?.length ?? 0;
    if (
      selectedNodes.length <= 1 &&
      zoneCount === 0 &&
      notesCount === 0 &&
      frameCount === 0 &&
      edgeCount === 0 &&
      excludedCount === 0
    ) {
      setSelection(selectedNodes.length === 1 ? { type: 'node', id: selectedNodes[0].id } : { type: 'none' });
      return;
    }

    const activeEdgeIds = getActiveEdgeIdsInSelection(sel, app.doc.edges);
    const activeEdges = app.doc.edges.filter((e) => activeEdgeIds.includes(e.id));
    const excludedEdges = app.doc.edges.filter((e) => sel.excludedEdgeIds?.includes(e.id));

    const counts = [
      selectedNodes.length > 0 ? `${selectedNodes.length} ${selectedNodes.length === 1 ? 'component' : 'components'}` : '',
      frameCount > 0 ? `${frameCount} ${frameCount === 1 ? 'frame' : 'frames'}` : '',
      activeEdges.length > 0 ? `${activeEdges.length} ${activeEdges.length === 1 ? 'wire' : 'wires'}` : '',
      zoneCount > 0 ? `${zoneCount} ${zoneCount === 1 ? 'swimlane' : 'swimlanes'}` : '',
      notesCount > 0 ? `${notesCount} ${notesCount === 1 ? 'note' : 'notes'}` : '',
    ].filter(Boolean);
    propPanelHeading.textContent = `Selection (${counts.join(', ')})`;
    const countsName = document.createElement('span');
    countsName.textContent = counts.join(', ');
    header = makeCardHeader({ art: HEAD_ART.multi, name: countsName, under: 'Selection' });
    propSelectionActions.hidden = false;
    btnPropDuplicate.hidden = false;

    // Selection Members (Components & Connectors) Section
    const membersSection = document.createElement('div');
    membersSection.className = 'prop-divider selection-members-section';

    membersSection.appendChild(fieldGroup('Selection members'));

    const helpTip = document.createElement('p');
    helpTip.className = 'prop-hint selection-help-tip';
    helpTip.textContent = 'Click a chip to drop it from the selection.';
    membersSection.appendChild(helpTip);

    const actionsBar = document.createElement('div');
    actionsBar.className = 'selection-actions-bar';

    const toggleModeBtn = document.createElement('button');
    toggleModeBtn.type = 'button';
    toggleModeBtn.className = `prop-quiet-btn selection-mode-toggle ${app.selectionUnselectMode ? 'is-active' : ''}`;
    toggleModeBtn.setAttribute('aria-pressed', String(app.selectionUnselectMode));
    toggleModeBtn.textContent = 'Click to unselect';
    toggleModeBtn.title = 'When active, regular clicking canvas items unselects them without Shift';
    toggleModeBtn.addEventListener('click', () => {
      app.selectionUnselectMode = !app.selectionUnselectMode;
      toggleModeBtn.classList.toggle('is-active', app.selectionUnselectMode);
      toggleModeBtn.setAttribute('aria-pressed', String(app.selectionUnselectMode));
    });
    actionsBar.appendChild(toggleModeBtn);

    if (activeEdges.length > 0) {
      const btnUnselectConnectors = document.createElement('button');
      btnUnselectConnectors.type = 'button';
      btnUnselectConnectors.className = 'prop-quiet-btn';
      btnUnselectConnectors.textContent = 'Unselect all wires';
      btnUnselectConnectors.title = 'Exclude all connectors from selection highlight';
      btnUnselectConnectors.addEventListener('click', () => {
        const nextSel = excludeAllEdgesInSelection(app.selection, app.doc.edges);
        applySelection(nextSel);
        renderWiresOnly();
      });
      actionsBar.appendChild(btnUnselectConnectors);
    }

    if (excludedEdges.length > 0) {
      const btnRestoreConnectors = document.createElement('button');
      btnRestoreConnectors.type = 'button';
      btnRestoreConnectors.className = 'prop-quiet-btn';
      btnRestoreConnectors.textContent = 'Restore wires';
      btnRestoreConnectors.title = 'Re-include excluded connectors in selection';
      btnRestoreConnectors.addEventListener('click', () => {
        const nextSel = includeAllEdgesInSelection(app.selection);
        applySelection(nextSel);
        renderWiresOnly();
      });
      actionsBar.appendChild(btnRestoreConnectors);
    }
    membersSection.appendChild(actionsBar);

    const appendChips = <T>(
      headingText: string,
      items: readonly T[],
      chipClass: string,
      describe: (item: T) => { label: string; title: string; ariaLabel: string; tone?: string },
      onRemove: (item: T) => void,
    ) => {
      if (items.length === 0) return;
      const heading = document.createElement('div');
      heading.className = 'field-label selection-subheading';
      heading.textContent = headingText;
      membersSection.appendChild(heading);

      const chipsWrap = document.createElement('div');
      chipsWrap.className = 'selection-member-chips';
      for (const item of items) {
        const meta = describe(item);
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = `selection-member-chip ${chipClass}`;
        if (meta.tone) chip.dataset.tone = meta.tone;
        chip.title = meta.title;
        chip.setAttribute('aria-label', meta.ariaLabel);

        const nameSpan = document.createElement('span');
        nameSpan.className = 'chip-title';
        nameSpan.textContent = meta.label;

        const removeIcon = document.createElement('span');
        removeIcon.className = 'chip-remove';
        removeIcon.appendChild(createUiIconSvg('close', 12));
        removeIcon.setAttribute('aria-hidden', 'true');

        chip.append(nameSpan, removeIcon);
        chip.addEventListener('click', (e) => {
          e.stopPropagation();
          onRemove(item);
        });
        chipsWrap.appendChild(chip);
      }
      membersSection.appendChild(chipsWrap);
    };

    appendChips(
      `Components (${selectedNodes.length})`,
      selectedNodes,
      'node-chip',
      (node) => ({
        label: node.title || node.id,
        title: `Click to unselect ${node.title || node.id}`,
        ariaLabel: `Unselect component ${node.title || node.id}`,
        tone: node.accent,
      }),
      (node) => applySelection(toggleNodeInSelection(app.selection, node.id)),
    );

    const selectedFrames = (app.doc.frames ?? []).filter((f) => (sel.frameIds ?? []).includes(f.id));
    appendChips(
      `Frames (${selectedFrames.length})`,
      selectedFrames,
      'frame-chip',
      (frame) => ({
        label: frame.title || frame.id,
        title: `Click to unselect frame ${frame.title || frame.id}`,
        ariaLabel: `Unselect frame ${frame.title || frame.id}`,
        tone: frame.tone,
      }),
      (frame) => applySelection(toggleFrameInSelection(app.selection, frame.id)),
    );

    const selectedZones = app.doc.zones.filter((z) => (sel.zoneIds ?? []).includes(z.id));
    appendChips(
      `Swimlane Stages (${selectedZones.length})`,
      selectedZones,
      'zone-chip',
      (zone) => {
        const label = `Stage ${zone.number}: ${zone.title || zone.id}`;
        return {
          label,
          title: `Click to unselect swimlane ${label}`,
          ariaLabel: `Unselect swimlane ${label}`,
        };
      },
      (zone) => applySelection(toggleZoneInSelection(app.selection, zone.id)),
    );

    const selectedNotes = app.doc.notesCards.filter((c) => (sel.notesIds ?? []).includes(c.id));
    appendChips(
      `Notes (${selectedNotes.length})`,
      selectedNotes,
      'notes-chip',
      (card) => {
        const label = card.title || card.code || card.id;
        return {
          label,
          title: `Click to unselect note ${label}`,
          ariaLabel: `Unselect note ${label}`,
        };
      },
      (card) => applySelection(toggleNotesInSelection(app.selection, card.id)),
    );

    if (activeEdges.length > 0) {
      const edgesHeading = document.createElement('div');
      edgesHeading.className = 'field-label selection-subheading';
      edgesHeading.textContent = `Connectors (${activeEdges.length})`;
      membersSection.appendChild(edgesHeading);

      const chipsWrap = document.createElement('div');
      chipsWrap.className = 'selection-member-chips';
      for (const edge of activeEdges) {
        const fromNode = app.doc.nodes.find((n) => n.id === edge.from);
        const toNode = app.doc.nodes.find((n) => n.id === edge.to);
        const fromLabel = fromNode?.title || edge.from;
        const toLabel = toNode?.title || edge.to;
        const edgeDesc = `${fromLabel} → ${toLabel}${edge.label ? ` (${edge.label})` : ''}`;

        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'selection-member-chip edge-chip';
        chip.dataset.tone = edge.tone;
        chip.title = `Click to unselect connector ${edgeDesc}`;
        chip.setAttribute('aria-label', `Unselect connector ${edgeDesc}`);

        const nameSpan = document.createElement('span');
        nameSpan.className = 'chip-title';
        nameSpan.textContent = edgeDesc;

        const removeIcon = document.createElement('span');
        removeIcon.className = 'chip-remove';
        removeIcon.appendChild(createUiIconSvg('close', 12));
        removeIcon.setAttribute('aria-hidden', 'true');

        chip.append(nameSpan, removeIcon);
        chip.addEventListener('click', (e) => {
          e.stopPropagation();
          const nextSel = toggleEdgeInSelection(app.selection, edge.id, app.doc.edges);
          applySelection(nextSel);
          renderWiresOnly();
        });
        chipsWrap.appendChild(chip);
      }
      membersSection.appendChild(chipsWrap);
    }

    if (excludedEdges.length > 0) {
      const excludedHeading = document.createElement('div');
      excludedHeading.className = 'field-label selection-subheading text-muted';
      excludedHeading.textContent = `Unselected / Excluded Connectors (${excludedEdges.length})`;
      membersSection.appendChild(excludedHeading);

      const chipsWrap = document.createElement('div');
      chipsWrap.className = 'selection-member-chips';
      for (const edge of excludedEdges) {
        const fromNode = app.doc.nodes.find((n) => n.id === edge.from);
        const toNode = app.doc.nodes.find((n) => n.id === edge.to);
        const fromLabel = fromNode?.title || edge.from;
        const toLabel = toNode?.title || edge.to;
        const edgeDesc = `${fromLabel} → ${toLabel}${edge.label ? ` (${edge.label})` : ''}`;

        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'selection-member-chip edge-chip is-excluded';
        chip.title = `Click to re-select connector ${edgeDesc}`;
        chip.setAttribute('aria-label', `Re-select connector ${edgeDesc}`);

        const nameSpan = document.createElement('span');
        nameSpan.className = 'chip-title';
        nameSpan.textContent = edgeDesc;

        const addIcon = document.createElement('span');
        addIcon.className = 'chip-add';
        addIcon.appendChild(createUiIconSvg('plus', 12));
        addIcon.setAttribute('aria-hidden', 'true');

        chip.append(nameSpan, addIcon);
        chip.addEventListener('click', (e) => {
          e.stopPropagation();
          const nextSel = toggleEdgeInSelection(app.selection, edge.id, app.doc.edges);
          applySelection(nextSel);
          renderWiresOnly();
        });
        chipsWrap.appendChild(chip);
      }
      membersSection.appendChild(chipsWrap);
    }

    body.appendChild(membersSection);

    const alignSection = document.createElement('div');
    alignSection.className = 'prop-divider';
    alignSection.appendChild(fieldGroup('Align & distribute'));

    const grid = document.createElement('div');
    grid.className = 'multi-action-grid';

    const makeAlignBtn = (label: string, fn: () => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'prop-quiet-btn';
      b.textContent = label;
      b.addEventListener('click', () => {
        // Already aligned (or too few components to distribute) changes nothing, so records no undo step.
        const changed = mutateWithHistory(fn);
        if (!changed) return;
        expandStageToFit(app.doc);
        renderAll(false);
      });
      return b;
    };

    grid.append(
      makeAlignBtn('Align Left', () => {
        const minX = Math.min(...selectedNodes.map((n) => n.x));
        for (const n of selectedNodes) n.x = minX;
      }),
      makeAlignBtn('Align Centre', () => {
        const avgCx =
          selectedNodes.reduce((acc, n) => acc + n.x + n.width / 2, 0) / selectedNodes.length;
        for (const n of selectedNodes) n.x = Math.round(avgCx - n.width / 2);
      }),
      makeAlignBtn('Align Top', () => {
        const minY = Math.min(...selectedNodes.map((n) => n.y));
        for (const n of selectedNodes) n.y = minY;
      }),
      makeAlignBtn('Align Middle', () => {
        const avgCy =
          selectedNodes.reduce((acc, n) => acc + n.y + n.height / 2, 0) / selectedNodes.length;
        for (const n of selectedNodes) n.y = Math.round(avgCy - n.height / 2);
      }),
      makeAlignBtn('Distribute horizontally', () => {
        if (selectedNodes.length < 3) return;
        const sorted = [...selectedNodes].sort((a, b) => a.x - b.x);
        const first = sorted[0].x;
        const last = sorted[sorted.length - 1].x;
        const step = (last - first) / (sorted.length - 1);
        sorted.forEach((n, idx) => {
          n.x = Math.round((first + step * idx) / 16) * 16;
        });
      }),
      makeAlignBtn('Distribute vertically', () => {
        if (selectedNodes.length < 3) return;
        const sorted = [...selectedNodes].sort((a, b) => a.y - b.y);
        const first = sorted[0].y;
        const last = sorted[sorted.length - 1].y;
        const step = (last - first) / (sorted.length - 1);
        sorted.forEach((n, idx) => {
          n.y = Math.round((first + step * idx) / 16) * 16;
        });
      }),
    );

    if (selectedNodes.length > 1) {
    alignSection.appendChild(grid);
    body.appendChild(alignSection);

    // Batch Accent Colour Picker
    body.appendChild(
      makeToneField('multi-node-accent', selectedNodes[0].accent, (tone) => {
        for (const n of selectedNodes) n.accent = tone;
        renderAll(false);
      }),
    );
    }

    // Shared fields (kind, shape, status, tags, wire colour and timing) load on demand (F-29).
    if (selectedNodes.length > 0 || activeEdges.length > 0) {
      const bulkHost = document.createElement('div');
      bulkHost.className = 'prop-divider bulk-fields';
      body.appendChild(bulkHost);
      const nodeIds = selectedNodes.map((n) => n.id);
      const edgeIds = activeEdges.map((e) => e.id);
      void import('./bulkFields').then((m) => {
        if (bulkHost.isConnected) m.mountBulkFields(bulkHost, nodeIds, edgeIds);
      });
    }
  } else if (sel.type === 'zone') {
    const zone = app.doc.zones.find((z) => z.id === sel.id);
    if (!zone) {
      setSelection({ type: 'none' });
      return;
    }

    propPanelHeading.textContent = 'Swimlane stage';
    propSelectionActions.hidden = false;
    btnPropDuplicate.hidden = false;

    const height = makeTextInput(String(zone.height ?? ''), (value) => {
      const px = Number(value);
      if (!value.trim()) delete zone.height;
      else if (Number.isInteger(px) && px >= MIN_LANE_HEIGHT) zone.height = px;
      else return;
      expandStageToFit(app.doc);
      renderStageSize();
      renderZones();
    }, { identifier: true });
    height.placeholder = 'Auto';
    height.title = `Minimum ${MIN_LANE_HEIGHT} px. Clear to fill the canvas.`;
    height.inputMode = 'numeric';
    height.disabled = !!zone.locked;
    height.addEventListener('blur', () => { height.value = String(zone.height ?? ''); });

    body.append(
      makeField(
        'prop-zone-num',
        'Number',
        makeTextInput(
          zone.number,
          (v) => {
            zone.number = v;
            renderZones();
          },
          { identifier: true },
        ),
      ),
      makeField(
        'prop-zone-width',
        'Width',
        makeTextInput(
          String(zone.width),
          (v) => {
            const parsed = Number.parseInt(v, 10);
            if (!Number.isNaN(parsed) && parsed >= 140) {
              zone.width = parsed;
              expandStageToFit(app.doc);
              renderZones();
            }
          },
          { identifier: true },
        ),
        { unit: 'px' },
      ),
      makeField('prop-zone-height', 'Height', height, { unit: 'px' }),
    );

    header = makeCardHeader({
      art: HEAD_ART.zone,
      name: headerName(
        'prop-zone-title',
        'Stage title',
        makeTextInput(zone.title, (v) => {
          zone.title = v;
          renderZones();
        }),
      ),
      under: 'Swimlane',
    });
    body.appendChild(
      makeField(
        'prop-zone-sub',
        'Subtitle',
        makeTextInput(zone.subtitle, (v) => {
          zone.subtitle = v;
          renderZones();
        }),
      ),
    );
  } else if (sel.type === 'frame') {
    const frame = app.doc.frames?.find((f) => f.id === sel.id);
    if (!frame) {
      setSelection({ type: 'none' });
      return;
    }
    propPanelHeading.textContent = 'Frame';
    propSelectionActions.hidden = false;
    btnPropDuplicate.hidden = true;
    // The frame's fields load on demand, so its header is added when they arrive.
    void import('./frameStage').then((m) => {
      if (!form.isConnected) return;
      const fields = m.frameFields(sel.id);
      if (!fields) return;
      form.prepend(
        makeCardHeader({
          art: HEAD_ART.frame,
          name: headerName('prop-frame-title', 'Frame name', fields.title),
          under: 'Frame',
        }),
      );
      body.append(...fields.fields);
    });
  } else if (sel.type === 'notes') {
    const card = app.doc.notesCards.find((c) => c.id === sel.id);
    if (!card) {
      setSelection({ type: 'none' });
      return;
    }

    const isText = card.variant === 'text';
    const isCallout = card.variant === 'callout';
    propPanelHeading.textContent = isText ? 'Text' : isCallout ? 'Callout' : 'Note';
    propSelectionActions.hidden = false;
    btnPropDuplicate.hidden = false;

    header = makeCardHeader({
      art: HEAD_ART.notes,
      name: headerName(
        'prop-notes-title',
        isText || isCallout ? 'Text' : 'Header title',
        makeTextInput(card.title, (v) => {
          card.title = v;
          renderNotesCards();
        }),
      ),
      under: isText ? 'Text' : isCallout ? 'Callout' : 'Note',
    });
    if (isCallout) {
      body.append(...makeCalloutFields(card));
    } else if (isText) {
      // A text label is only its words: no tag and no items, but a width, a font size and a colour.
      body.append(...makeTextLabelFields(card));
    } else {
      body.appendChild(
        makeField(
          'prop-notes-code',
          'Tag',
          makeTextInput(
            card.code,
            (v) => {
              card.code = v;
              renderNotesCards();
            },
            { identifier: true },
          ),
        ),
      );
      const widthInput = wholeNumberInput(card.width, NOTES_MIN_WIDTH, NOTES_MAX_WIDTH, String(NOTES_CARD_WIDTH));
      widthInput.addEventListener('change', () => {
        const next = clampNotesWidth(widthInput.value);
        pushHistory();
        // The default width is stored as absent, so an empty field or the default clears it.
        if (next === undefined || next === NOTES_CARD_WIDTH) delete card.width;
        else card.width = next;
        widthInput.value = card.width === undefined ? '' : String(card.width);
        expandStageToFit(app.doc);
        renderNotesCards();
      });
      body.appendChild(makeField('prop-notes-width', 'Width', widthInput, { unit: 'px' }));

      const itemsSection = document.createElement('div');
      itemsSection.className = 'prop-divider';
      const iHeader = document.createElement('div');
      iHeader.className = 'prop-list-header';
      const iTitle = document.createElement('span');
      iTitle.className = 'section-heading';
      iTitle.textContent = 'Items';
      const btnAddItem = document.createElement('button');
      btnAddItem.type = 'button';
      btnAddItem.className = 'prop-quiet-btn';
      btnAddItem.style.flex = '0 0 auto';
      btnAddItem.append(createUiIconSvg('plus', 14), 'Add');
      btnAddItem.setAttribute('aria-label', 'Add item');
      btnAddItem.addEventListener('click', () => {
        pushHistory();
        card.items.push({
          title: `Item 0${card.items.length + 1}`,
          text: 'Describe architectural note.',
          icon: 'check',
        });
        renderNotesCards();
        renderPropertyEditor();
      });
      iHeader.append(iTitle, btnAddItem);
      itemsSection.appendChild(iHeader);

      card.items.forEach((item, idx) => {
        const box = document.createElement('div');
        box.className = 'notes-item-editor';

        const topBar = document.createElement('div');
        topBar.className = 'notes-item-topbar';

        const iconSelect = document.createElement('select');
        iconSelect.className = 'field notes-item-icon-select';
        iconSelect.setAttribute('aria-label', `Item ${idx + 1} icon`);
        const currentIcon = normalizeNotesItemIcon(item.icon);
        for (const opt of NOTES_ITEM_ICONS) {
          const oEl = document.createElement('option');
          oEl.value = opt.value;
          oEl.textContent = opt.label;
          if (opt.value === currentIcon) oEl.selected = true;
          iconSelect.appendChild(oEl);
        }
        const iconWrap = wrapSelect(iconSelect);
        iconSelect.addEventListener('change', () => {
          pushHistory();
          item.icon = iconSelect.value as NotesItemIcon;
          renderNotesCards();
        });

        const tIn = makeTextInput(item.title, (v) => {
          item.title = v;
          renderNotesCards();
        });
        tIn.setAttribute('aria-label', `Note ${idx + 1} title`);
        tIn.placeholder = 'Item title';

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'prop-quiet-btn btn-sim-reorder';
        delBtn.appendChild(createUiIconSvg('close', 14));
        delBtn.title = 'Delete item';
        delBtn.setAttribute('aria-label', `Delete item ${idx + 1}`);
        delBtn.addEventListener('click', () => {
          pushHistory();
          card.items.splice(idx, 1);
          renderNotesCards();
          renderPropertyEditor();
        });

        topBar.append(iconWrap, tIn, delBtn);

        const bodyIn = makeTextInput(item.text, (v) => {
          item.text = v;
          renderNotesCards();
        });
        bodyIn.setAttribute('aria-label', `Note ${idx + 1} description`);
        bodyIn.placeholder = 'Item description...';

        box.append(topBar, bodyIn);
        itemsSection.appendChild(box);
      });
      body.appendChild(itemsSection);
    }
  } else {
    // Document Overview Properties
    propPanelHeading.textContent = 'Document properties';
    propSelectionActions.hidden = true;
    if (!app.doc.brand) app.doc.brand = { name: '', accent: '', logo: '' };

    header = makeCardHeader({
      art: HEAD_ART.doc,
      name: headerName(
        'prop-doc-title',
        'Architecture title',
        makeTextInput(app.doc.title, (v) => {
          app.doc.title = v;
          docTitleHeadingEl.textContent = v || 'Untitled Architecture';
        }),
      ),
      under: 'Document',
    });

    body.append(
      makeField(
        'prop-doc-systag',
        'System tag',
        makeTextInput(
          app.doc.systemTag,
          (v) => {
            app.doc.systemTag = v;
          },
          { identifier: true },
        ),
      ),
      makeField(
        'prop-doc-status',
        'Status badge',
        makeTextInput(
          app.doc.statusLabel,
          (v) => {
            app.doc.statusLabel = v;
          },
          { identifier: true },
        ),
      ),
    );

    const dirSelect = document.createElement('select');
    dirSelect.className = 'field';
    for (const d of [
      { value: 'LR', label: 'Left → Right (LR)' },
      { value: 'TD', label: 'Top → Down (TD)' },
    ]) {
      const opt = document.createElement('option');
      opt.value = d.value;
      opt.textContent = d.label;
      opt.selected = d.value === app.doc.direction;
      dirSelect.appendChild(opt);
    }
    dirSelect.addEventListener('change', () => {
      const nextDir = dirSelect.value as 'LR' | 'TD';
      void import('./smartArrange').then((m) => m.arrangeSmart({ direction: nextDir }, `Applied auto-layout (${nextDir})`));
    });
    body.appendChild(makeField('prop-doc-dir', 'Layout flows', dirSelect));

    body.appendChild(
      makeField(
        'prop-doc-summary',
        'Summary',
        makeTextarea(app.doc.overviewSummary, (v) => {
          app.doc.overviewSummary = v;
        }),
      ),
    );

    const legendHeading = fieldGroup('Colour legend');
    legendHeading.appendChild(helpButton('legend'));
    body.appendChild(legendHeading);
    for (const tone of Object.keys(TONE_META) as StreamTone[]) {
      const input = makeTextInput(app.doc.legend?.find((entry) => entry.tone === tone)?.label ?? '', (value) => {
        const label = value.trim().slice(0, MAX_LEGEND_LABEL);
        const rest = (app.doc.legend ?? []).filter((entry) => entry.tone !== tone);
        const next = label ? [...rest, { tone, label }] : rest;
        const order = Object.keys(TONE_META);
        next.sort((a, b) => order.indexOf(a.tone) - order.indexOf(b.tone));
        app.doc.legend = next.length ? next : undefined;
        renderAll(false);
      });
      input.placeholder = TONE_META[tone].shortLabel;
      const dot = document.createElement('span');
      dot.className = 'pill-swatch';
      dot.style.inlineSize = '18px';
      dot.style.blockSize = '18px';
      dot.style.background = TONE_META[tone].cssVar;
      body.appendChild(makeField(`prop-legend-${tone}`, TONE_META[tone].shortLabel, input, { lead: dot }));
    }
    const legendNote = document.createElement('p');
    legendNote.className = 'prop-hint';
    legendNote.textContent = 'Name what each colour means for your team. It replaces the default name in the pickers, the filter and the exported page.';
    body.appendChild(legendNote);

    body.appendChild(fieldGroup('Exported page'));
    body.appendChild(
      makeField(
        'prop-brand-name',
        'Brand name',
        makeTextInput(app.doc.brand?.name || '', (value) => {
          app.doc.brand.name = value.slice(0, 80);
          renderAll(false);
        }),
      ),
    );

    const accentInput = document.createElement('input');
    accentInput.type = 'color';
    accentInput.className = 'prop-color';
    accentInput.value = normalizeBrandAccent(app.doc.brand?.accent) || '#1d4ed8';
    accentInput.addEventListener('focus', () => beginHistoryGesture());
    accentInput.addEventListener('blur', () => endHistoryGesture());
    accentInput.addEventListener('input', () => {
      pushHistory();
      app.doc.brand.accent = normalizeBrandAccent(accentInput.value);
      renderAll(false);
    });
    const accentField = makeField('prop-brand-accent', 'Brand colour', accentInput);
    if (app.doc.brand?.accent) {
      const clearAccent = document.createElement('button');
      clearAccent.type = 'button';
      clearAccent.className = 'prop-quiet-btn';
      clearAccent.textContent = 'Use default colour';
      clearAccent.addEventListener('click', () => {
        pushHistory();
        app.doc.brand.accent = '';
        renderAll(true);
      });
      accentField.appendChild(clearAccent);
    }
    body.appendChild(accentField);

    const logoInput = document.createElement('input');
    logoInput.type = 'file';
    logoInput.className = 'prop-file';
    logoInput.accept = 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml';
    logoInput.hidden = true;
    const logoHint = document.createElement('p');
    logoHint.className = 'prop-hint is-error';
    logoHint.setAttribute('role', 'alert');
    logoHint.hidden = true;
    logoInput.addEventListener('change', () => {
      const picked = logoInput.files?.[0];
      logoInput.value = '';
      if (!picked) return;
      if (!picked.type.startsWith('image/') || picked.size > 280_000) {
        logoHint.hidden = false;
        logoHint.textContent = 'Use a PNG, JPEG, GIF, WebP, or SVG image under 280 KB.';
        return;
      }
      const reader = new FileReader();
      reader.addEventListener('load', () => {
        const url = sanitizeIconImage(String(reader.result || ''));
        if (!url) {
          logoHint.hidden = false;
          logoHint.textContent = 'That image could not be used. Choose a smaller PNG, JPEG, GIF, WebP, or SVG.';
          return;
        }
        pushHistory();
        app.doc.brand.logo = url;
        logoHint.hidden = true;
        renderAll(true);
      });
      reader.readAsDataURL(picked);
    });
    const logoField = makeField('prop-brand-logo', 'Logo', logoInput);
    const uploadLogo = document.createElement('button');
    uploadLogo.type = 'button';
    uploadLogo.className = 'prop-quiet-btn';
    uploadLogo.append(createUiIconSvg('upload', 14), 'Upload');
    uploadLogo.addEventListener('click', () => logoInput.click());
    logoField.appendChild(uploadLogo);
    logoField.appendChild(logoHint);
    if (app.doc.brand?.logo) {
      const clearLogo = document.createElement('button');
      clearLogo.type = 'button';
      clearLogo.className = 'prop-quiet-btn';
      clearLogo.textContent = 'Remove';
      clearLogo.addEventListener('click', () => {
        pushHistory();
        app.doc.brand.logo = '';
        renderAll(true);
      });
      logoField.appendChild(clearLogo);
    }
    body.appendChild(logoField);
    const brandNote = document.createElement('p');
    brandNote.className = 'prop-hint';
    brandNote.textContent = 'The name, colour and logo appear on the exported page header. The canvas preview uses them too.';
    body.appendChild(brandNote);

    const tipDiv = document.createElement('div');
    tipDiv.className = 'prop-divider';
    const tipText = document.createElement('p');
    tipText.style.fontSize = '0.78rem';
    tipText.style.color = 'var(--cc-ink-3)';
    tipText.style.lineHeight = '1.5';
    tipText.textContent =
      'Tip: Select any component, wire, swimlane, or note on the canvas to customise its metrics, wire colour, routing style, and JSON payload.';
    tipDiv.appendChild(tipText);
    body.appendChild(tipDiv);
  }

  finish();
}

// ---------------------------------------------------------------------------
// Data View Mode: Telemetry Inspector & Live Simulation Runner
// ---------------------------------------------------------------------------
export function renderMetricsBoxes(items: Array<{ label: string; value: string }>): void {
  inspMetrics.replaceChildren();
  for (const m of items) {
    const box = document.createElement('div');
    box.className = 'metric-box';
    const lbl = document.createElement('span');
    lbl.className = 'metric-label';
    lbl.textContent = m.label;
    const val = document.createElement('span');
    val.className = 'metric-value';
    val.textContent = m.value;
    box.append(lbl, val);
    inspMetrics.appendChild(box);
  }
}

export function renderLineageRows(upstream: DiagramNode[], downstream: DiagramNode[]): void {
  inspLineage.replaceChildren();

  const buildGroup = (heading: string, list: DiagramNode[]) => {
    const wrap = document.createElement('div');
    const lbl = document.createElement('span');
    lbl.className = 'metric-label';
    lbl.style.marginBlockEnd = '0.25rem';
    lbl.textContent = heading;
    wrap.appendChild(lbl);

    const row = document.createElement('div');
    row.className = 'lineage-chips';
    if (list.length === 0) {
      const empty = document.createElement('span');
      empty.style.fontSize = '0.8rem';
      empty.style.color = 'var(--cc-ink-3)';
      empty.textContent = 'None';
      row.appendChild(empty);
    } else {
      for (const item of list) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'lineage-chip';
        chip.textContent = item.title;
        chip.addEventListener('click', () => {
          applySelection({ type: 'node', id: item.id }, { refreshIfUnchanged: true });
        });
        row.appendChild(chip);
      }
    }
    wrap.appendChild(row);
    return wrap;
  };

  inspLineage.append(
    buildGroup('Upstream Sources', upstream),
    buildGroup('Downstream Consumers', downstream),
  );
}

function lineageOutsideSelection(selected: DiagramNode[]): {
  upstream: DiagramNode[];
  downstream: DiagramNode[];
} {
  const selectedIds = new Set(selected.map((node) => node.id));
  const upstream = new Map<string, DiagramNode>();
  const downstream = new Map<string, DiagramNode>();
  for (const node of selected) {
    const adj = getAdjacencyLists(app.doc, node.id);
    for (const source of adj.upstream) {
      if (!selectedIds.has(source.id)) upstream.set(source.id, source);
    }
    for (const consumer of adj.downstream) {
      if (!selectedIds.has(consumer.id)) downstream.set(consumer.id, consumer);
    }
  }
  return { upstream: [...upstream.values()], downstream: [...downstream.values()] };
}

export function syncDataViewInspector(): void {
  const sel = app.selection;
  if (sel.type === 'node') {
    const node = app.doc.nodes.find((n) => n.id === sel.id);
    if (node) {
      const adj = getAdjacencyLists(app.doc, node.id);
      withInspectorTransition(() => {
        inspBadge.textContent = `${node.eyebrow} · ${node.zoneLabel}`;
        inspId.textContent = node.id.toUpperCase();
        inspTitle.textContent = node.subtitle ? `${node.title} — ${node.subtitle}` : node.title;
        inspSummary.textContent = node.summary;
        renderMetricsBoxes(node.metrics);
        renderLineageRows(adj.upstream, adj.downstream);
        inspCode.textContent = node.code;
      });
      renderSimulationEditor();
      return;
    }
  }

  if (sel.type === 'multi') {
    const selected = sel.ids
      .map((id) => app.doc.nodes.find((node) => node.id === id))
      .filter((node): node is DiagramNode => node !== undefined);
    if (selected.length > 0) {
      const lineage = lineageOutsideSelection(selected);
      withInspectorTransition(() => {
        inspBadge.textContent = 'Multi-select';
        inspId.textContent = `${selected.length} SELECTED`;
        inspTitle.textContent = `${selected.length} components`;
        inspSummary.textContent = selected.map((node) => node.title).join(', ');
        renderMetricsBoxes([
          { label: 'Selected', value: `${selected.length}` },
          { label: 'Upstream', value: `${lineage.upstream.length}` },
          { label: 'Downstream', value: `${lineage.downstream.length}` },
        ]);
        renderLineageRows(lineage.upstream, lineage.downstream);
        inspCode.textContent = JSON.stringify(
          {
            selected: selected.map((node) => node.id),
            upstream: lineage.upstream.map((node) => node.id),
            downstream: lineage.downstream.map((node) => node.id),
          },
          null,
          2,
        );
      });
      renderSimulationEditor();
      return;
    }
  }

  withInspectorTransition(() => {
    inspBadge.textContent = 'System overview';
    inspId.textContent = 'ALL';
    inspTitle.textContent = app.doc.title;
    inspSummary.textContent = app.doc.overviewSummary;
    renderMetricsBoxes([
      { label: 'Components', value: `${app.doc.nodes.length} Active` },
      { label: 'Wires', value: `${app.doc.edges.length} Streams` },
      { label: 'Swimlane Stages', value: `${app.doc.zones.length}` },
      { label: 'Flow Layout', value: app.doc.direction },
    ]);
    renderLineageRows([], app.doc.nodes);
    inspCode.textContent = JSON.stringify(
      {
        title: app.doc.title,
        direction: app.doc.direction,
        components: app.doc.nodes.length,
        streams: app.doc.edges.length,
      },
      null,
      2,
    );
  });
  renderSimulationEditor();
}

/** Copy generated flows onto the document the first time they are edited. */
function authoredSimulations(): SimulationScenario[] {
  if (app.doc.simulations.length === 0) {
    app.doc.simulations = structuredClone(getEffectiveSimulations(app.doc));
  }
  return app.doc.simulations;
}

function liveScenario(id: string): SimulationScenario | undefined {
  return authoredSimulations().find((scenario) => scenario.id === id);
}

function liveStep(simId: string, stepId: string): SimulationStep | undefined {
  return liveScenario(simId)?.steps.find((step) => step.id === stepId);
}

export function addSimulationScenario(): void {
  pushHistory();
  const list = authoredSimulations();
  const first = app.doc.nodes[0];
  list.push({
    id: nextUid('sim'),
    name: 'Custom Scenario',
    tone: 'blue',
    steps: first
      ? [
          {
            id: nextUid('step'),
            nodes: [first.id],
            tone: 'blue',
            label: first.title,
            trace: `${first.title} processed a packet.`,
          },
        ]
      : [],
  });
  renderSimButtons();
  renderSimulationEditor(true);
}

const collapsedScenarioIds = new Set<string>();

export function isScenarioCollapsed(id: string): boolean {
  if (collapsedScenarioIds.has(id)) return true;
  try {
    return localStorage.getItem(`conduitcraft-sim-collapsed-${id}`) === 'true';
  } catch {
    return false;
  }
}

export function setScenarioCollapsed(id: string, collapsed: boolean): void {
  if (collapsed) {
    collapsedScenarioIds.add(id);
  } else {
    collapsedScenarioIds.delete(id);
  }
  try {
    if (collapsed) {
      localStorage.setItem(`conduitcraft-sim-collapsed-${id}`, 'true');
    } else {
      localStorage.removeItem(`conduitcraft-sim-collapsed-${id}`);
    }
  } catch {
    // Ignore storage errors
  }
}

export function duplicateSimulationScenario(simId: string): SimulationScenario | undefined {
  pushHistory();
  const list = authoredSimulations();
  const index = list.findIndex((scenario) => scenario.id === simId);
  if (index < 0) return undefined;
  const original = list[index];

  const duplicate: SimulationScenario = {
    id: nextUid('sim'),
    name: `${original.name} (Copy)`,
    tone: original.tone,
    steps: original.steps.map((st) => ({
      id: nextUid('step'),
      nodes: [...st.nodes],
      tone: st.tone,
      label: st.label,
      trace: st.trace,
    })),
  };

  list.splice(index + 1, 0, duplicate);
  renderSimButtons();
  renderSimulationEditor(true);
  notify(`Duplicated scenario "${duplicate.name}"`);
  return duplicate;
}

let draggedScenarioId: string | null = null;

export function reorderSimulationScenario(
  sourceId: string,
  targetId: string,
  insertAbove = true,
): boolean {
  if (sourceId === targetId) return false;
  const list = authoredSimulations();
  const fromIndex = list.findIndex((s) => s.id === sourceId);
  const toIndex = list.findIndex((s) => s.id === targetId);
  if (fromIndex < 0 || toIndex < 0) return false;

  pushHistory();
  const [moved] = list.splice(fromIndex, 1);
  if (!moved) return false;

  const newTargetIndex = list.findIndex((s) => s.id === targetId);
  const finalIndex = insertAbove ? newTargetIndex : newTargetIndex + 1;
  list.splice(finalIndex, 0, moved);

  renderSimButtons();
  renderSimulationEditor(true);
  notify(`Reordered scenario "${moved.name}"`);
  return true;
}

export function moveSimulationScenario(simId: string, direction: -1 | 1): boolean {
  const list = authoredSimulations();
  const index = list.findIndex((scenario) => scenario.id === simId);
  const next = index + direction;
  if (index < 0 || next < 0 || next >= list.length) return false;
  pushHistory();
  const [scenario] = list.splice(index, 1);
  if (!scenario) return false;
  list.splice(next, 0, scenario);
  renderSimButtons();
  renderSimulationEditor(true);
  notify(`Moved scenario "${scenario.name}" ${direction === -1 ? 'up' : 'down'}`);
  return true;
}

export function renderSimulationEditor(force = false): void {
  const active = document.activeElement;
  if (
    !force &&
    active instanceof HTMLElement &&
    panelSimulations.contains(active) &&
    active.matches('input, textarea')
  ) {
    return;
  }

  const authored = app.doc.simulations.length > 0;
  const scenarios = authored ? app.doc.simulations : getEffectiveSimulations(app.doc);
  if (!authored && scenarios.length > 0) {
    simEditorHint.textContent =
      'Generated from the wires. The first edit saves a copy on this blueprint.';
  } else if (authored) {
    simEditorHint.textContent =
      'Saved on this blueprint. Remove every scenario to restore the generated flows.';
  } else {
    simEditorHint.textContent =
      'No flows yet. Add a scenario, then choose the components each hop visits.';
  }

  simEditorList.replaceChildren();
  scenarios.forEach((scenario, scenarioIndex) => {
    const card = document.createElement('section');
    card.className = 'sim-editor-card';
    card.dataset.simId = scenario.id;

    const isCollapsed = isScenarioCollapsed(scenario.id);
    card.dataset.collapsed = String(isCollapsed);
    card.draggable = isCollapsed;

    // Drag handle
    const dragHandle = document.createElement('span');
    dragHandle.className = 'sim-drag-handle';
    dragHandle.textContent = '⋮⋮';
    dragHandle.title = 'Drag to reorder scenario';
    dragHandle.setAttribute('aria-hidden', 'true');

    // Drag & drop event listeners on card for reordering when collapsed
    card.addEventListener('dragstart', (e) => {
      if (card.dataset.collapsed !== 'true') {
        e.preventDefault();
        return;
      }
      draggedScenarioId = scenario.id;
      card.classList.add('is-dragging-sim');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', scenario.id);
      }
    });

    card.addEventListener('dragend', () => {
      draggedScenarioId = null;
      card.classList.remove('is-dragging-sim');
      simEditorList.querySelectorAll('.sim-editor-card').forEach((el) => {
        el.classList.remove('is-drop-target-above', 'is-drop-target-below');
      });
    });

    card.addEventListener('dragover', (e) => {
      if (!draggedScenarioId || draggedScenarioId === scenario.id) return;
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'move';
      }
      const rect = typeof card.getBoundingClientRect === 'function' ? card.getBoundingClientRect() : { top: 0, height: 40 };
      const midY = rect.top + rect.height / 2;
      const isAbove = e.clientY < midY;
      card.classList.toggle('is-drop-target-above', isAbove);
      card.classList.toggle('is-drop-target-below', !isAbove);
    });

    card.addEventListener('dragleave', (e) => {
      const related = e.relatedTarget as Node | null;
      if (!card.contains(related)) {
        card.classList.remove('is-drop-target-above', 'is-drop-target-below');
      }
    });

    card.addEventListener('drop', (e) => {
      e.preventDefault();
      card.classList.remove('is-drop-target-above', 'is-drop-target-below');
      const sourceId = draggedScenarioId || e.dataTransfer?.getData('text/plain');
      if (!sourceId || sourceId === scenario.id) return;

      const rect = typeof card.getBoundingClientRect === 'function' ? card.getBoundingClientRect() : { top: 0, height: 40 };
      const midY = rect.top + rect.height / 2;
      const insertAbove = e.clientY < midY;

      reorderSimulationScenario(sourceId, scenario.id, insertAbove);
    });

    // Collapsible Header
    const header = document.createElement('div');
    header.className = 'sim-card-header';

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'sim-card-toggle';
    toggle.setAttribute('aria-expanded', String(!isCollapsed));
    toggle.setAttribute('aria-controls', `sim-body-${scenario.id}`);

    const chevron = document.createElement('span');
    chevron.className = 'sim-collapse-chevron';
    chevron.textContent = '▾';

    const dot = document.createElement('span');
    dot.className = 'pill-swatch';
    const [dotCss] = TONE_CSS[scenario.tone] || TONE_CSS.emerald;
    dot.style.background = dotCss;

    const title = document.createElement('span');
    title.className = 'sim-card-title';
    title.textContent = scenario.name;

    const hopCount = document.createElement('span');
    hopCount.className = 'micro-chip';
    const numHops = scenario.steps.length;
    hopCount.textContent = `${numHops} ${numHops === 1 ? 'hop' : 'hops'}`;

    toggle.append(chevron, dot, title, hopCount);

    toggle.addEventListener('click', () => {
      const currentlyCollapsed = card.dataset.collapsed === 'true';
      const nextCollapsed = !currentlyCollapsed;
      setScenarioCollapsed(scenario.id, nextCollapsed);
      card.dataset.collapsed = String(nextCollapsed);
      card.draggable = nextCollapsed;
      toggle.setAttribute('aria-expanded', String(!nextCollapsed));
    });

    const headerActions = document.createElement('div');
    headerActions.className = 'sim-card-header-actions';

    const quickPlay = document.createElement('button');
    quickPlay.type = 'button';
    quickPlay.className = 'btn btn-compact';
    quickPlay.textContent = 'Play';
    quickPlay.setAttribute('aria-label', `Play scenario ${scenario.name}`);
    quickPlay.addEventListener('click', (e) => {
      e.stopPropagation();
      runSimulation(scenario.id);
    });

    const quickDuplicate = document.createElement('button');
    quickDuplicate.type = 'button';
    quickDuplicate.className = 'btn btn-compact';
    quickDuplicate.textContent = 'Copy';
    quickDuplicate.title = 'Duplicate scenario';
    quickDuplicate.setAttribute('aria-label', `Duplicate scenario ${scenario.name}`);
    quickDuplicate.addEventListener('click', (e) => {
      e.stopPropagation();
      duplicateSimulationScenario(scenario.id);
    });

    headerActions.append(quickPlay, quickDuplicate);
    header.append(dragHandle, toggle, headerActions);

    const body = document.createElement('div');
    body.className = 'sim-card-body';
    body.id = `sim-body-${scenario.id}`;

    const form = document.createElement('div');
    form.className = 'prop-form';
    form.append(
      makeField(
        `sim-name-${scenarioIndex}`,
        'Scenario name',
        makeTextInput(scenario.name, (value) => {
          const live = liveScenario(scenario.id);
          if (live) live.name = value;
          title.textContent = value || 'Untitled Scenario';
          renderSimButtons();
        }),
      ),
      makeField(
        `sim-budget-${scenarioIndex}`,
        'Latency budget (ms)',
        makeTextInput(scenario.budgetMs === undefined ? '' : String(scenario.budgetMs), (value) => {
          const live = liveScenario(scenario.id);
          if (!live) return;
          const ms = normalizeBudgetMs(Number(value.trim() === '' ? NaN : value));
          if (ms === undefined) delete live.budgetMs;
          else live.budgetMs = ms;
        }),
      ),
      makeField(
        `sim-tone-${scenarioIndex}`,
        'Button tone',
        makeTonePicker(`sim-tone-${scenario.id}`, scenario.tone, (tone) => {
          const live = liveScenario(scenario.id);
          if (!live) return;
          live.tone = tone;
          const [newDotCss] = TONE_CSS[tone] || TONE_CSS.emerald;
          dot.style.background = newDotCss;
          renderSimButtons();
        }),
      ),
    );

    const actions = document.createElement('div');
    actions.className = 'sim-card-actions';
    const play = document.createElement('button');
    play.type = 'button';
    play.className = 'btn btn-compact';
    play.textContent = 'Play';
    play.addEventListener('click', () => runSimulation(scenario.id));
    const duplicateBtn = document.createElement('button');
    duplicateBtn.type = 'button';
    duplicateBtn.className = 'btn btn-compact';
    duplicateBtn.textContent = 'Duplicate';
    duplicateBtn.setAttribute('aria-label', `Duplicate scenario ${scenario.name}`);
    duplicateBtn.addEventListener('click', () => duplicateSimulationScenario(scenario.id));
    const moveUp = document.createElement('button');
    moveUp.type = 'button';
    moveUp.className = 'btn btn-compact';
    moveUp.textContent = 'Move up';
    moveUp.setAttribute('aria-label', `Move scenario ${scenario.name} up`);
    moveUp.disabled = scenarioIndex === 0;
    moveUp.addEventListener('click', () => moveSimulationScenario(scenario.id, -1));

    const moveDown = document.createElement('button');
    moveDown.type = 'button';
    moveDown.className = 'btn btn-compact';
    moveDown.textContent = 'Move down';
    moveDown.setAttribute('aria-label', `Move scenario ${scenario.name} down`);
    moveDown.disabled = scenarioIndex === scenarios.length - 1;
    moveDown.addEventListener('click', () => moveSimulationScenario(scenario.id, 1));
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'btn btn-compact btn-reject';
    remove.textContent = 'Remove';
    remove.addEventListener('click', () => {
      const saved = app.doc.simulations.length > 0;
      if (!saved && getEffectiveSimulations(app.doc).length <= 1) return;
      pushHistory();
      const list = authoredSimulations();
      const index = list.findIndex((item) => item.id === scenario.id);
      if (index >= 0) list.splice(index, 1);
      renderSimButtons();
      renderSimulationEditor(true);
    });
    actions.append(play, duplicateBtn, moveUp, moveDown, remove);

    const stepsHeading = document.createElement('h3');
    stepsHeading.className = 'section-heading';
    stepsHeading.textContent = 'Hops';

    const steps = document.createElement('div');
    scenario.steps.forEach((step, stepIndex) => {
      const box = document.createElement('div');
      box.className = 'sim-step';

      const label = makeTextInput(step.label, (value) => {
        const live = liveStep(scenario.id, step.id);
        if (live) live.label = value;
      });
      label.setAttribute('aria-label', `Hop ${stepIndex + 1} label`);
      const trace = makeTextarea(step.trace, (value) => {
        const live = liveStep(scenario.id, step.id);
        if (live) live.trace = value;
      });
      trace.rows = 2;
      trace.setAttribute('aria-label', `Hop ${stepIndex + 1} trace`);

      const tone = makeTonePicker(`step-tone-${scenario.id}-${step.id}`, step.tone, (next) => {
        const live = liveStep(scenario.id, step.id);
        if (live) live.tone = next;
      });

      const chips = document.createElement('div');
      chips.className = 'lineage-chips';
      if (app.doc.nodes.length === 0) {
        const empty = document.createElement('span');
        empty.className = 'prop-hint';
        empty.textContent = 'Add a component before assigning hops.';
        chips.appendChild(empty);
      }
      for (const node of app.doc.nodes) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'lineage-chip sim-node-chip';
        chip.textContent = node.title;
        chip.setAttribute('aria-pressed', String(step.nodes.includes(node.id)));
        chip.addEventListener('click', () => {
          pushHistory();
          const live = liveStep(scenario.id, step.id);
          if (!live) return;
          if (live.nodes.includes(node.id)) live.nodes = live.nodes.filter((id) => id !== node.id);
          else live.nodes.push(node.id);
          renderSimulationEditor(true);
        });
        chips.appendChild(chip);
      }

      const stepActions = document.createElement('div');
      stepActions.className = 'sim-step-actions';
      const up = document.createElement('button');
      up.type = 'button';
      up.className = 'btn btn-compact';
      up.textContent = 'Up';
      up.disabled = stepIndex === 0;
      up.addEventListener('click', () => moveSimulationStep(scenario.id, step.id, -1));
      const down = document.createElement('button');
      down.type = 'button';
      down.className = 'btn btn-compact';
      down.textContent = 'Down';
      down.disabled = stepIndex === scenario.steps.length - 1;
      down.addEventListener('click', () => moveSimulationStep(scenario.id, step.id, 1));
      const drop = document.createElement('button');
      drop.type = 'button';
      drop.className = 'btn btn-compact btn-reject';
      drop.textContent = 'Delete hop';
      drop.addEventListener('click', () => {
        pushHistory();
        const live = liveScenario(scenario.id);
        if (!live) return;
        live.steps = live.steps.filter((item) => item.id !== step.id);
        renderSimButtons();
        renderSimulationEditor(true);
      });
      stepActions.append(up, down, drop);

      box.append(
        makeField(`sim-step-label-${scenarioIndex}-${stepIndex}`, `Hop ${stepIndex + 1}`, label),
        makeField(`sim-step-tone-${scenarioIndex}-${stepIndex}`, 'Hop tone', tone),
        makeField(`sim-step-trace-${scenarioIndex}-${stepIndex}`, 'Trace', trace),
        chips,
        stepActions,
      );
      steps.appendChild(box);
    });

    const addStep = document.createElement('button');
    addStep.type = 'button';
    addStep.className = 'btn btn-compact';
    addStep.textContent = 'Add hop';
    addStep.addEventListener('click', () => {
      pushHistory();
      const live = liveScenario(scenario.id);
      if (!live) return;
      const node =
        app.doc.nodes.find((item) => !live.steps.some((st) => st.nodes.includes(item.id))) ||
        app.doc.nodes[0];
      live.steps.push({
        id: nextUid('step'),
        nodes: node ? [node.id] : [],
        tone: live.tone,
        label: node ? node.title : `Step ${live.steps.length + 1}`,
        trace: node ? `${node.title} processed a packet.` : 'Processed telemetry step.',
      });
      renderSimButtons();
      renderSimulationEditor(true);
    });

    body.append(form, actions, stepsHeading, steps, addStep);
    card.append(header, body);
    simEditorList.appendChild(card);
  });
}

function moveSimulationStep(simId: string, stepId: string, direction: -1 | 1): void {
  const current = app.doc.simulations.find((scenario) => scenario.id === simId);
  const fromGenerated = !current;
  const preview = current || getEffectiveSimulations(app.doc).find((scenario) => scenario.id === simId);
  if (!preview) return;
  const index = preview.steps.findIndex((step) => step.id === stepId);
  const next = index + direction;
  if (index < 0 || next < 0 || next >= preview.steps.length) return;
  pushHistory();
  const live = fromGenerated ? liveScenario(simId) : current;
  if (!live) return;
  const [step] = live.steps.splice(index, 1);
  if (!step) return;
  live.steps.splice(next, 0, step);
  renderSimButtons();
  renderSimulationEditor(true);
}
