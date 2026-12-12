/**
 * Keyboard and spur building on a flowchart page. One selected step grows a connected step;
 * a Decision's first branch is Yes and a perpendicular one is No.
 */
import { decisionBranch, type FlowDir } from '../core/flowBranch';
import { flowchartNodeSize } from '../core/diagramKind';
import { expandStageToFit } from '../core/layout';
import type { DiagramNode, StreamTone } from '../types';
import { createNodeFromStencil, createWireEdge } from '../templates/presets';
import { announce } from './a11y';
import { renameNodeInline } from './inlineRename';
import { renderAll } from './render';
import { app, pushHistory, setSelection } from './state';
import { notify } from './toast';

const PORTS: Record<FlowDir, { source: 'top' | 'right' | 'bottom' | 'left'; target: 'top' | 'right' | 'bottom' | 'left' }> = {
  right: { source: 'right', target: 'left' },
  left: { source: 'left', target: 'right' },
  down: { source: 'bottom', target: 'top' },
  up: { source: 'top', target: 'bottom' },
};

/** Add a connected step in `dir` and open its name for typing. */
export function growFlowStep(
  fromId: string,
  dir: FlowDir,
  preset?: { label: string; tone: StreamTone },
): void {
  if (app.workspaceMode !== 'design' || app.doc.diagramKind !== 'flowchart') return;
  const from = app.doc.nodes.find((node) => node.id === fromId);
  if (!from) return;
  if (from.locked) {
    notify(`"${from.title}" is locked. Unlock it to add a step.`);
    return;
  }
  const outgoing = app.doc.edges.filter((edge) => edge.from === from.id);
  const branch =
    preset ??
    (from.shape === 'diamond'
      ? decisionBranch(
          outgoing.map((edge) => ({ label: edge.label, sourcePort: edge.sourcePort })),
          dir,
        )
      : null);
  const size = flowchartNodeSize('rounded');
  const spot = clearSpot(from, dir, size);
  pushHistory();
  const node = createNodeFromStencil('flow-step', spot.x, spot.y, app.doc.nodes.length);
  const ports = PORTS[dir];
  const edge = createWireEdge(from.id, node.id, {
    tone: branch?.tone ?? 'blue',
    label: branch?.label ?? '',
    sourcePort: ports.source,
    targetPort: ports.target,
  });
  app.doc.nodes.push(node);
  app.doc.edges.push(edge);
  expandStageToFit(app.doc);
  setSelection({ type: 'node', id: node.id });
  renderAll(true);
  announce(branch ? `Added ${branch.label} from ${from.title}` : `Added a step from ${from.title}`);
  renameNodeInline(node.id);
}

/** Yes sits on the forward side, No on the perpendicular side, for the selected Decision. */
export function syncDecisionSpurs(): void {
  const want = wantedSpurs();
  const existing = Array.from(document.querySelectorAll<HTMLButtonElement>('.flow-spur'));
  const same =
    existing.length === want.length &&
    existing.every(
      (btn, index) =>
        btn.parentElement === want[index]?.wrapper &&
        btn.dataset.branch === want[index]?.role &&
        btn.dataset.side === want[index]?.side,
    );
  if (same) return;
  for (const el of existing) el.remove();
  for (const item of want) item.wrapper.append(spur(item.nodeId, item.role, item.dir));
}

function wantedSpurs(): Array<{
  nodeId: string;
  wrapper: HTMLElement;
  role: 'yes' | 'no';
  dir: FlowDir;
  side: 'bottom' | 'right';
}> {
  if (app.doc.diagramKind !== 'flowchart' || app.workspaceMode !== 'design') return [];
  const sel = app.selection;
  if (sel.type !== 'node') return [];
  const node = app.doc.nodes.find((item) => item.id === sel.id);
  if (!node || node.shape !== 'diamond' || node.locked) return [];
  const wrapper = document.getElementById(`node-${node.id}`);
  if (!wrapper) return [];
  const outgoing = app.doc.edges.filter((edge) => edge.from === node.id);
  const taken = (label: string) => outgoing.some((edge) => edge.label.trim().toLowerCase() === label.toLowerCase());
  const down = app.doc.direction === 'TD';
  const items: Array<{ nodeId: string; wrapper: HTMLElement; role: 'yes' | 'no'; dir: FlowDir; side: 'bottom' | 'right' }> = [];
  const add = (role: 'yes' | 'no', dir: FlowDir) => {
    items.push({ nodeId: node.id, wrapper, role, dir, side: dir === 'down' ? 'bottom' : 'right' });
  };
  if (!taken('Yes')) add('yes', down ? 'down' : 'right');
  if (!taken('No')) add('no', down ? 'right' : 'down');
  return items;
}

function spur(nodeId: string, role: 'yes' | 'no', dir: FlowDir): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'flow-spur';
  btn.dataset.branch = role;
  btn.dataset.side = dir === 'down' ? 'bottom' : 'right';
  btn.textContent = role === 'yes' ? '+ Yes' : '+ No';
  btn.setAttribute('aria-label', role === 'yes' ? 'Add a Yes branch' : 'Add a No branch');
  const grow = () => growFlowStep(nodeId, dir, { label: role === 'yes' ? 'Yes' : 'No', tone: role === 'yes' ? 'emerald' : 'rose' });
  btn.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    // Cancel the click that would otherwise land on the step underneath once this spur is gone.
    e.preventDefault();
    e.stopPropagation();
    btn.setPointerCapture(e.pointerId);
  });
  btn.addEventListener('pointerup', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    grow();
  });
  return btn;
}

function clearSpot(from: DiagramNode, dir: FlowDir, size: { width: number; height: number }): { x: number; y: number } {
  const gap = 48;
  const snap = (n: number) => Math.round(n / 16) * 16;
  let x = from.x;
  let y = from.y;
  if (dir === 'right') {
    x = from.x + from.width + gap;
    y = from.y + (from.height - size.height) / 2;
  } else if (dir === 'left') {
    x = from.x - size.width - gap;
    y = from.y + (from.height - size.height) / 2;
  } else if (dir === 'down') {
    y = from.y + from.height + gap;
    x = from.x + (from.width - size.width) / 2;
  } else {
    y = from.y - size.height - gap;
    x = from.x + (from.width - size.width) / 2;
  }
  const box = { x: Math.max(16, snap(x)), y: Math.max(24, snap(y)), width: size.width, height: size.height };
  const hits = () =>
    app.doc.nodes.some(
      (node) => node.x < box.x + box.width && box.x < node.x + node.width && node.y < box.y + box.height && box.y < node.y + node.height,
    );
  for (let step = 0; step < 40 && hits(); step++) {
    if (dir === 'right') box.x += 16;
    else if (dir === 'left') box.x = Math.max(16, box.x - 16);
    else if (dir === 'down') box.y += 16;
    else box.y = Math.max(24, box.y - 16);
  }
  return { x: box.x, y: box.y };
}
