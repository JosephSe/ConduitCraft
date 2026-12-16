/**
 * Inline rename: a wrapping text field laid over the element being renamed.
 *
 * The editor is a real <textarea> in a fixed-position layer rather than the element made editable in place, because
 * the canvas re-renders (and scales) its elements; an overlay survives that and keeps a readable size when zoomed out.
 */

export type InlineEditResult = { action: 'commit'; value: string } | { action: 'cancel' };

export interface InlineEditRules {
  /** Whether clearing the text is a valid result (a wire label can be empty; a component name cannot). */
  allowEmpty?: boolean;
  maxLength?: number;
}

/**
 * Decide what finishing an edit means: line breaks become spaces, the text is trimmed and capped, and an edit
 * that changes nothing (or would empty a name that must not be empty) is a cancel, so it records no undo step.
 */
export function resolveInlineEdit(original: string, typed: string, rules: InlineEditRules = {}): InlineEditResult {
  const { allowEmpty = false, maxLength = 120 } = rules;
  const cleaned = typed.replace(/\s*[\r\n]+\s*/g, ' ').trim().slice(0, maxLength).trim();
  if (cleaned === original.trim()) return { action: 'cancel' };
  if (cleaned === '' && !allowEmpty) return { action: 'cancel' };
  return { action: 'commit', value: cleaned };
}

export interface InlineEditAnchor {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface InlineEditTextStyle {
  fontSize: number;
  fontWeight: string;
  fontFamily: string;
  fontStretch: string;
  lineHeight: string;
  letterSpacing: string;
  textTransform: string;
}

export interface InlineEditOptions extends InlineEditRules {
  /** Screen rectangle of the text being replaced. */
  anchor: InlineEditAnchor;
  value: string;
  style?: Partial<InlineEditTextStyle>;
  /** Underlying label element to hide while editing so wrapped lines don't show behind a shorter draft. */
  hideTarget?: HTMLElement;
  ariaLabel: string;
  placeholder?: string;
  onCommit: (value: string) => void;
}

const MIN_FONT_PX = 12;
const MIN_WIDTH_PX = 160;
const MIN_HEIGHT_PX = 26;
const VIEWPORT_MARGIN_PX = 6;

/** Size and place the field: at least a readable width, centred on the text, kept inside the window. */
export function layoutInlineEdit(
  anchor: InlineEditAnchor,
  viewport: { width: number; height: number },
  contentHeight?: number,
): { left: number; top: number; width: number; height: number } {
  const width = Math.min(Math.max(anchor.width + 24, MIN_WIDTH_PX), viewport.width - 2 * VIEWPORT_MARGIN_PX);
  const maxHeight = Math.max(MIN_HEIGHT_PX, viewport.height - 2 * VIEWPORT_MARGIN_PX);
  const rawHeight = contentHeight !== undefined ? contentHeight : anchor.height + 8;
  const height = Math.min(Math.max(rawHeight, MIN_HEIGHT_PX), maxHeight);
  const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), Math.max(min, max));
  return {
    width,
    height,
    left: clamp(anchor.left + anchor.width / 2 - width / 2, VIEWPORT_MARGIN_PX, viewport.width - width - VIEWPORT_MARGIN_PX),
    top: clamp(anchor.top + anchor.height / 2 - height / 2, VIEWPORT_MARGIN_PX, viewport.height - height - VIEWPORT_MARGIN_PX),
  };
}

interface ActiveEdit {
  finish: (commit: boolean) => void;
}

let active: ActiveEdit | null = null;

export function beginInlineEdit(options: InlineEditOptions): void {
  if (typeof document === 'undefined') return;
  // Starting a new edit while one is open (e.g. double-clicking another item) keeps what was typed.
  active?.finish(true);

  const returnFocusTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const textarea = document.createElement('textarea');
  textarea.rows = 1;
  textarea.className = 'inline-edit-input';
  textarea.value = options.value;
  textarea.setAttribute('aria-label', options.ariaLabel);
  textarea.setAttribute('autocomplete', 'off');
  textarea.spellcheck = false;
  if (options.placeholder) textarea.placeholder = options.placeholder;
  if (options.maxLength) textarea.maxLength = options.maxLength;

  const box = layoutInlineEdit(options.anchor, { width: window.innerWidth, height: window.innerHeight });
  textarea.style.left = `${box.left}px`;
  textarea.style.top = `${box.top}px`;
  textarea.style.width = `${box.width}px`;
  textarea.style.minHeight = `${MIN_HEIGHT_PX}px`;
  const style = options.style ?? {};
  textarea.style.fontSize = `${Math.max(MIN_FONT_PX, style.fontSize ?? MIN_FONT_PX)}px`;
  if (style.fontWeight) textarea.style.fontWeight = style.fontWeight;
  if (style.fontFamily) textarea.style.fontFamily = style.fontFamily;
  if (style.fontStretch) textarea.style.fontStretch = style.fontStretch;
  textarea.style.lineHeight = style.lineHeight || '1.25';
  if (style.letterSpacing) textarea.style.letterSpacing = style.letterSpacing;
  if (style.textTransform) textarea.style.textTransform = style.textTransform;
  textarea.style.overflow = 'hidden auto';
  textarea.style.overflowWrap = 'break-word';

  const hideTarget = options.hideTarget;
  const prevVisibility = hideTarget ? hideTarget.style.visibility : '';
  if (hideTarget) hideTarget.style.visibility = 'hidden';

  const supportsFieldSizing =
    typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('field-sizing', 'content');
  if (supportsFieldSizing) textarea.style.setProperty('field-sizing', 'content');

  const syncSize = (): void => {
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    const maxHeight = Math.max(MIN_HEIGHT_PX, viewport.height - 2 * VIEWPORT_MARGIN_PX);
    textarea.style.maxHeight = `${maxHeight}px`;
    if (supportsFieldSizing) {
      textarea.style.height = 'auto';
    } else {
      textarea.style.height = '0px';
      const borderY = textarea.offsetHeight - textarea.clientHeight;
      textarea.style.height = `${Math.min(Math.max(textarea.scrollHeight + borderY, MIN_HEIGHT_PX), maxHeight)}px`;
    }
    const measuredHeight = Math.max(textarea.offsetHeight, MIN_HEIGHT_PX);
    const placed = layoutInlineEdit(options.anchor, viewport, measuredHeight);
    textarea.style.top = `${placed.top}px`;
  };

  let finished = false;
  const finish = (commit: boolean): void => {
    if (finished) return;
    finished = true;
    active = null;
    window.removeEventListener('wheel', onWheel, true);
    window.removeEventListener('resize', onViewChange);
    const typed = textarea.value;
    textarea.remove();
    if (hideTarget) hideTarget.style.visibility = prevVisibility;
    if (returnFocusTo?.isConnected) returnFocusTo.focus({ preventScroll: true });
    if (!commit) return;
    const result = resolveInlineEdit(options.value, typed, options);
    if (result.action === 'commit') options.onCommit(result.value);
  };
  // Zooming, panning or resizing moves the element out from under the field, so settle the edit.
  const onViewChange = (): void => finish(true);
  const onWheel = (event: WheelEvent): void => {
    if (event.target === textarea && textarea.scrollHeight > textarea.clientHeight) return;
    finish(true);
  };

  textarea.addEventListener('input', syncSize);
  textarea.addEventListener('keydown', (event) => {
    // Keep typing away from the global shortcuts (Delete, arrows, Escape-to-deselect, ...).
    event.stopPropagation();
    if (event.key === 'Enter') {
      event.preventDefault();
      if (event.isComposing || event.keyCode === 229) return;
      finish(true);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      finish(false);
    }
  });
  textarea.addEventListener('blur', () => finish(true));
  for (const type of ['pointerdown', 'pointerup', 'click', 'dblclick', 'contextmenu']) {
    textarea.addEventListener(type, (event) => event.stopPropagation());
  }
  window.addEventListener('wheel', onWheel, { capture: true, passive: true });
  window.addEventListener('resize', onViewChange);

  active = { finish };
  document.body.appendChild(textarea);
  syncSize();
  textarea.focus();
  textarea.select();
}
