/**
 * Shows the flowchart check. Opened from `/check` and the app menu. Not a lens and not a badge.
 */
import { checkFlowchart, type FlowIssue } from '../core/flowCheck';
import { announce } from './a11y';
import { app, panToNodeIfNeeded, setSelection } from './state';
import { notify } from './toast';

let dialog: HTMLDialogElement | null = null;

function ensureStyle(): void {
  if (document.getElementById('flow-check-style')) return;
  const style = document.createElement('style');
  style.id = 'flow-check-style';
  style.textContent =
    '.flow-check-list{display:flex;flex-direction:column;gap:.35rem;margin:0;padding:0;list-style:none}' +
    '.flow-check-list button{justify-content:flex-start;text-align:start;white-space:normal}';
  document.head.appendChild(style);
}

function focusIssue(issue: FlowIssue): void {
  if (issue.target.type === 'node') {
    const node = app.doc.nodes.find((item) => item.id === issue.target.id);
    if (!node) return;
    setSelection({ type: 'node', id: node.id });
    panToNodeIfNeeded(node);
    return;
  }
  const edge = app.doc.edges.find((item) => item.id === issue.target.id);
  if (!edge) return;
  setSelection({ type: 'edge', id: edge.id });
  const from = app.doc.nodes.find((item) => item.id === edge.from);
  if (from) panToNodeIfNeeded(from);
}

function showIssues(issues: FlowIssue[]): void {
  ensureStyle();
  dialog?.remove();
  const el = document.createElement('dialog');
  el.className = 'flow-check-dialog';
  el.setAttribute('closedby', 'any');
  el.setAttribute('aria-labelledby', 'flow-check-title');
  el.innerHTML =
    '<div class="dialog-shell"><div class="dialog-header"><h2 id="flow-check-title">Flowchart check</h2>' +
    '<form method="dialog"><button type="submit" class="btn">Close</button></form></div>' +
    '<div class="dialog-body"><ul class="flow-check-list"></ul></div></div>';
  const list = el.querySelector('ul')!;
  for (const issue of issues) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn';
    button.textContent = issue.message;
    button.addEventListener('click', () => {
      focusIssue(issue);
      el.close();
    });
    item.appendChild(button);
    list.appendChild(item);
  }
  document.body.appendChild(el);
  dialog = el;
  el.showModal();
  const count = issues.length === 1 ? '1 thing to look at.' : `${issues.length} things to look at.`;
  announce(`Flowchart check found ${count}`);
}

/** Run the four flowchart rules on the open page. */
export function runFlowCheck(): void {
  if (app.doc.diagramKind !== 'flowchart') {
    notify('Check reads a flowchart. This page is an architecture map.');
    return;
  }
  const issues = checkFlowchart(app.doc);
  if (issues.length === 0) {
    notify('This flowchart checks out.');
    return;
  }
  showIssues(issues);
}
