/**
 * Accessibility announcements and live-region utilities.
 * Ensures non-visual and assistive-tech users receive prompt feedback for selections, modes, and tools.
 */
import type { DiagramDocument, SelectionTarget } from '../types';

let liveAnnouncerEl: HTMLElement | null = null;
let lastAnnouncedMessage = '';
let clearTimer: ReturnType<typeof setTimeout> | null = null;

export function getOrCreateLiveAnnouncer(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  if (!liveAnnouncerEl) {
    liveAnnouncerEl = document.getElementById('a11y-live-announcer');
    if (!liveAnnouncerEl) {
      liveAnnouncerEl = document.createElement('div');
      liveAnnouncerEl.id = 'a11y-live-announcer';
      liveAnnouncerEl.className = 'visually-hidden';
      liveAnnouncerEl.setAttribute('role', 'status');
      liveAnnouncerEl.setAttribute('aria-live', 'polite');
      liveAnnouncerEl.setAttribute('aria-atomic', 'true');
      document.body.appendChild(liveAnnouncerEl);
    }
  }
  return liveAnnouncerEl;
}

/** Announce a message to assistive technology via the polite or assertive live region. */
export function announce(message: string, priority: 'polite' | 'assertive' = 'polite'): void {
  const el = getOrCreateLiveAnnouncer();
  if (!el || !message) return;

  if (clearTimer !== null) {
    clearTimeout(clearTimer);
    clearTimer = null;
  }

  el.setAttribute('aria-live', priority);

  // If the same message is announced consecutively, momentarily empty text so the screen reader re-announces
  if (message === lastAnnouncedMessage) {
    el.textContent = '';
    setTimeout(() => {
      el.textContent = message;
    }, 50);
  } else {
    el.textContent = message;
    lastAnnouncedMessage = message;
  }

  // Clear live region text after 6 seconds
  clearTimer = setTimeout(() => {
    if (el) el.textContent = '';
    clearTimer = null;
  }, 6000);
}

/** Describe the current diagram selection in clear, assistive-friendly language. */
export function describeSelection(selection: SelectionTarget, doc: DiagramDocument): string {
  switch (selection.type) {
    case 'none':
      return 'Selection cleared';
    case 'node': {
      const node = doc.nodes.find((n) => n.id === selection.id);
      if (!node) return `Selected component ${selection.id}`;
      const statusDesc = node.status ? `, status ${node.status}` : '';
      return `Selected ${node.title || node.id} (${node.kind || 'component'})${statusDesc}, position ${node.x}, ${node.y}`;
    }
    case 'multi': {
      const noun = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
      const count = selection.ids.length;
      const frameCount = selection.frameIds?.length ?? 0;
      const zoneCount = selection.zoneIds?.length ?? 0;
      const noteCount = selection.notesIds?.length ?? 0;
      const edgeCount = selection.edgeIds?.length ?? 0;
      const parts: string[] = [];
      if (count > 0) parts.push(noun(count, 'component', 'components'));
      if (frameCount > 0) parts.push(noun(frameCount, 'frame', 'frames'));
      if (zoneCount > 0) parts.push(noun(zoneCount, 'swimlane', 'swimlanes'));
      if (noteCount > 0) parts.push(noun(noteCount, 'note', 'notes'));
      if (edgeCount > 0) parts.push(noun(edgeCount, 'wire', 'wires'));
      return parts.length > 0 ? `Selected ${parts.join(', ')}` : 'Selection cleared';
    }
    case 'edge': {
      const edge = doc.edges.find((e) => e.id === selection.id);
      if (!edge) return `Selected wire ${selection.id}`;
      const sourceNode = doc.nodes.find((n) => n.id === edge.from);
      const targetNode = doc.nodes.find((n) => n.id === edge.to);
      const sourceName = sourceNode?.title || edge.from;
      const targetName = targetNode?.title || edge.to;
      return `Selected wire from ${sourceName} to ${targetName}${edge.label ? ` (${edge.label})` : ''}`;
    }
    case 'zone': {
      const zone = doc.zones.find((z) => z.id === selection.id);
      return `Selected swimlane ${zone?.title || selection.id}`;
    }
    case 'frame': {
      const frame = doc.frames?.find((f) => f.id === selection.id);
      return `Selected frame ${frame?.title || selection.id}`;
    }
    case 'notes': {
      const note = doc.notesCards.find((n) => n.id === selection.id);
      return `Selected note ${note?.title || selection.id}`;
    }
    default:
      return 'Selection changed';
  }
}

/** Announce a selection change to screen readers. */
export function announceSelectionChange(selection: SelectionTarget, doc: DiagramDocument): void {
  const desc = describeSelection(selection, doc);
  announce(desc, 'polite');
}

/** Announce workspace mode switch (Design vs Data View). */
export function announceModeChange(mode: 'design' | 'data' | 'review'): void {
  const desc =
    mode === 'review' ? 'Switched to the Review lens' : mode === 'data' ? 'Switched to the Traffic lens' : 'Switched to the Design lens';
  announce(desc, 'polite');
}

/** Announce pointer tool switch (Select vs Connect). */
export function announceToolChange(tool: 'select' | 'connect' | 'hand' | 'text' | 'frame'): void {
  const desc =
    tool === 'connect'
      ? 'Connect wire tool active: click or drag between ports'
      : tool === 'hand'
        ? 'Hand tool active: drag to move around the canvas'
        : tool === 'text'
          ? 'Text tool active: click the canvas to add a text label'
          : tool === 'frame'
            ? 'Frame tool active: drag on the canvas to draw a frame'
            : 'Select pointer tool active';
  announce(desc, 'polite');
}
