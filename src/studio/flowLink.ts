/**
 * Opens the page or step a flowchart Subflow points at.
 */
import { indexOfPage } from '../core/pages';
import { announce } from './a11y';
import { app, currentPageId, fitSelection, fullDocument, goToLevel, goToPage, setSelection } from './state';
import { notify } from './toast';

export function followSubflow(nodeId: string): void {
  const node = app.doc.nodes.find((item) => item.id === nodeId);
  const target = node?.linkTarget;
  if (!node || !target || (!target.pageId && !target.nodeId)) {
    notify('This subflow has nowhere to open.');
    return;
  }
  if (target.pageId && target.pageId !== currentPageId()) {
    const index = indexOfPage(fullDocument(), target.pageId);
    if (index < 0) {
      notify('That page is no longer in this file.');
      return;
    }
    goToPage(index);
  }
  if (app.levelPath.length > 0) goToLevel([]);
  if (!target.nodeId) {
    announce(`Opened the page linked from ${node.title}.`);
    return;
  }
  const dest = app.doc.nodes.find((item) => item.id === target.nodeId);
  if (!dest) {
    notify('That step is no longer on the page.');
    return;
  }
  setSelection({ type: 'node', id: dest.id });
  fitSelection();
  announce(`Opened ${dest.title}.`);
}
