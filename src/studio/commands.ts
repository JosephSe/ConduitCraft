/** Central registry of application shortcuts, commands, and guide items. */

export interface ShortcutItem {
  keys: string[];
  description: string;
  category: 'Drafting & Selection' | 'Navigation & View' | 'Document & Simulation';
}

export function isMac(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
}

export function getModifierKey(): string {
  return isMac() ? '⌘' : 'Ctrl';
}

const GLYPH_NAMES: Record<string, string> = { '⌘': 'Ctrl', '⇧': 'Shift', '⌥': 'Alt' };

/**
 * Rewrite Mac modifier glyphs for other platforms, e.g. "⌘⇧S" becomes "Ctrl+Shift+S".
 * Text without modifier glyphs, and everything on a Mac, is returned unchanged.
 */
export function platformShortcut(text: string, mac: boolean = isMac()): string {
  if (mac) return text;
  return text.replace(/[⌘⇧⌥]+/g, (run) => Array.from(run, (glyph) => `${GLYPH_NAMES[glyph]}+`).join(''));
}

/** Localise the shortcut hints written into the static HTML (tooltips, placeholders). */
export function localizeStaticShortcuts(root: ParentNode = document, mac: boolean = isMac()): void {
  if (mac) return;
  for (const el of root.querySelectorAll<HTMLElement>('[data-tip], [placeholder]')) {
    for (const attr of ['data-tip', 'placeholder']) {
      const value = el.getAttribute(attr);
      if (value && /[⌘⇧⌥]/.test(value)) el.setAttribute(attr, platformShortcut(value, mac));
    }
  }
}

export const SHORTCUTS: ShortcutItem[] = [
  // Drafting & Selection
  { keys: ['⌘', 'Z'], description: 'Undo last action', category: 'Drafting & Selection' },
  { keys: ['⌘', '⇧', 'Z'], description: 'Redo last action', category: 'Drafting & Selection' },
  { keys: ['⌘', 'C'], description: 'Copy selected components, swimlanes, frames and notes', category: 'Drafting & Selection' },
  { keys: ['⌘', 'V'], description: 'Paste from clipboard', category: 'Drafting & Selection' },
  { keys: ['⌘', 'D'], description: 'Duplicate selection', category: 'Drafting & Selection' },
  { keys: ['F2'], description: 'Rename the selected component, swimlane, note or wire', category: 'Drafting & Selection' },
  { keys: ['⌘', 'G'], description: 'Group selected components', category: 'Drafting & Selection' },
  { keys: ['⌘', '⇧', 'G'], description: 'Ungroup components', category: 'Drafting & Selection' },
  { keys: ['⌘', 'L'], description: 'Lock or unlock selected components', category: 'Drafting & Selection' },
  { keys: [']'], description: 'Bring selection to front', category: 'Drafting & Selection' },
  { keys: ['['], description: 'Send selection to back', category: 'Drafting & Selection' },
  { keys: ['⌘', ']'], description: 'Bring selection forward', category: 'Drafting & Selection' },
  { keys: ['⌘', '['], description: 'Send selection backward', category: 'Drafting & Selection' },
  { keys: ['⌘', 'A'], description: 'Select all components', category: 'Drafting & Selection' },
  { keys: ['Del', 'Backspace'], description: 'Delete selection', category: 'Drafting & Selection' },
  { keys: ['Shift', 'Click'], description: 'Toggle node in multi-selection', category: 'Drafting & Selection' },
  { keys: ['Drag Canvas'], description: 'Box-select items (Shift+Drag to add to selection)', category: 'Drafting & Selection' },
  { keys: ['Arrow keys'], description: 'Move focus to the nearest component in that direction', category: 'Drafting & Selection' },
  { keys: ['Alt', 'Arrow'], description: 'Add the next flowchart step (Yes, then No from a decision), or nudge 16px (Shift for 4px)', category: 'Drafting & Selection' },
  { keys: ['Shift', 'F10'], description: 'Open the actions menu for the focused item (also the Menu key, or right-click)', category: 'Drafting & Selection' },
  { keys: ['V', 'W', 'Z', 'N', 'C'], description: 'Select tool, Wire tool, add swimlane, add note, open component list', category: 'Drafting & Selection' },
  { keys: ['Esc'], description: 'Clear selection or Connect mode', category: 'Drafting & Selection' },

  // Navigation & View
  { keys: ['['], description: 'Toggle component palette (or send to back)', category: 'Navigation & View' },
  { keys: [']'], description: 'Toggle properties inspector (or bring to front)', category: 'Navigation & View' },
  { keys: ['⌘', '\\'], description: 'Toggle component palette rail', category: 'Navigation & View' },
  { keys: ['{', '}'], description: 'Hide or show the left or right panel, in every tab', category: 'Navigation & View' },
  { keys: ['Space', 'Drag'], description: 'Pan the canvas from anywhere, even over a component', category: 'Navigation & View' },
  { keys: ['Scroll'], description: 'Zoom at the pointer; pinch zooms faster, and a sideways swipe pans', category: 'Navigation & View' },
  { keys: ['P'], description: 'Toggle presentation mode & guided tour', category: 'Navigation & View' },
  { keys: ['⌘', 'F'], description: 'Find & focus node on canvas', category: 'Navigation & View' },
  { keys: ['⌘', 'K'], description: 'Open command palette', category: 'Navigation & View' },
  { keys: ['⌘', '/'], description: 'Show or hide the code pane (the Blueprint file, live)', category: 'Navigation & View' },
  { keys: ['⌥', 'PageDown', 'PageUp'], description: 'Open the next or previous page (F2 on a page tab renames it)', category: 'Navigation & View' },
  { keys: ['Wheel / Trackpad'], description: 'Zoom into pointer position', category: 'Navigation & View' },
  { keys: ['H', 'Middle Drag'], description: 'Pan stage workspace (or hold Space + Drag)', category: 'Navigation & View' },
  { keys: ['+', '−'], description: 'Zoom in or out', category: 'Navigation & View' },
  { keys: ['Fit'], description: 'Fit whole architecture to viewport', category: 'Navigation & View' },
  { keys: ['Fit Selection'], description: 'Zoom and centre selected items', category: 'Navigation & View' },
  { keys: ['Click Minimap'], description: 'Centre canvas on clicked location', category: 'Navigation & View' },

  // Document & Simulation
  { keys: ['⌘', 'S'], description: 'Save diagram to disk (overwrite opened file)', category: 'Document & Simulation' },
  { keys: ['⌘', '⇧', 'S'], description: 'Save diagram as…', category: 'Document & Simulation' },
  { keys: ['⌘', 'O'], description: 'Open architecture file from disk', category: 'Document & Simulation' },
  { keys: ['?'], description: 'Open this keyboard shortcuts cheat-sheet', category: 'Document & Simulation' },
  { keys: ['Enter', 'Space'], description: 'Drop focused stencil or activate wire', category: 'Document & Simulation' },
  { keys: ['Tab'], description: 'Navigate focus through ports and wires', category: 'Document & Simulation' },
];

/** Render shortcuts into categorized HTML markup. */
export function renderShortcutsHtml(): string {
  const mac = isMac();
  const categories = ['Drafting & Selection', 'Navigation & View', 'Document & Simulation'] as const;

  return `
    <div class="shortcuts-grid">
      ${categories
        .map((cat) => {
          const items = SHORTCUTS.filter((s) => s.category === cat);
          return `
          <div class="shortcuts-category">
            <h3 class="shortcuts-category-title">${cat}</h3>
            ${items
              .map((item) => {
                const renderedKeys = item.keys
                  .map((k) => {
                    let label = k;
                    if (!mac) {
                      if (k === '⌘') label = 'Ctrl';
                      else if (k === '⇧') label = 'Shift';
                      else if (k === '⌥') label = 'Alt';
                    }
                    return `<kbd>${label}</kbd>`;
                  })
                  .join(' + ');
                return `
                <div class="shortcut-row">
                  <span class="shortcut-desc">${item.description}</span>
                  <span class="shortcut-keys">${renderedKeys}</span>
                </div>
              `;
              })
              .join('')}
          </div>
        `;
        })
        .join('')}
    </div>
  `;
}
