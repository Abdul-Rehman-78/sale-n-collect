import type { KeyboardEvent as ReactKeyboardEvent } from "react";

/**
 * Arrow-key movement between the controls of a form. Attach `handleArrowFieldNavigation` to a
 * container's onKeyDown. Up/Down move to the previous/next control in document order; Left/Right do
 * the same, but only when a text caret is already at the start (Left) or end (Right), so editing
 * inside a field keeps working. Open menus (aria-expanded="true") and focus outside the container
 * (e.g. portaled popups) are left alone.
 */

const ARROW_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]);

const FOCUSABLE_SELECTOR = [
  "input:not([type='hidden']):not([disabled])",
  "textarea:not([disabled])",
  "select:not([disabled])",
  "button:not([disabled]):not([tabindex='-1'])",
  "[role='combobox']:not([aria-disabled='true'])",
  "[role='button']:not([aria-disabled='true']):not([tabindex='-1'])",
].join(",");

const TEXT_INPUT_TYPES = new Set(["", "text", "search", "tel", "email", "url", "password", "number"]);

function isTextInput(element: Element): element is HTMLInputElement | HTMLTextAreaElement {
  if (element instanceof HTMLTextAreaElement) return true;
  return element instanceof HTMLInputElement && TEXT_INPUT_TYPES.has(element.type);
}

function isVisible(element: HTMLElement): boolean {
  return element.getClientRects().length > 0;
}

export function handleArrowFieldNavigation(event: ReactKeyboardEvent<HTMLElement>) {
  if (!ARROW_KEYS.has(event.key)) return;
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

  const container = event.currentTarget;
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || active === container || !container.contains(active)) return;
  if (active.getAttribute("aria-expanded") === "true") return;

  const forward = event.key === "ArrowRight" || event.key === "ArrowDown";
  const horizontal = event.key === "ArrowLeft" || event.key === "ArrowRight";

  if (horizontal && isTextInput(active)) {
    const { selectionStart, selectionEnd, value } = active;
    if (selectionStart === null || selectionEnd === null) return;
    if (forward && !(selectionStart === value.length && selectionEnd === value.length)) return;
    if (!forward && !(selectionStart === 0 && selectionEnd === 0)) return;
  }

  if (event.key === "ArrowUp" || event.key === "ArrowDown") {
    // Textareas use Up/Down to move between their own lines.
    if (active instanceof HTMLTextAreaElement) return;
  }

  const items = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(isVisible);
  const index = items.indexOf(active);
  if (index === -1) return;
  const next = items[index + (forward ? 1 : -1)];
  if (!next) return;

  event.preventDefault();
  next.focus();
}
