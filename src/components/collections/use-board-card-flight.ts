"use client";

import { useCallback, useLayoutEffect, useRef } from "react";

/** Same spring the ERP assistant panel uses. */
const FLIGHT_EASING = "cubic-bezier(0.175, 0.885, 0.32, 1.275)";
const FLIGHT_MS = 380;
/** A capture the card never lands from (the card is below the "Load more" fold, or the board unmounted) is dropped. */
const CAPTURE_TTL_MS = 4000;

type Capture = { rect: DOMRect | { left: number; top: number; width: number; height: number }; column: string | null; at: number };

const cardSelector = (id: string) => `[data-board-card-id="${CSS.escape(id)}"]`;

/**
 * Glides a card from where it was to where it lands when it changes column.
 *
 * Call `capture(id)` right before the state change that moves the card (optionally with the rect it
 * should fly from, such as the drag overlay). After the next render the hook finds the card in its
 * new column and flies a fixed-position clone across the board, so the move reads as one motion and
 * is not clipped by the column scroll areas. The real card stays hidden until the clone lands.
 */
export function useBoardCardFlight(boardRef: { current: HTMLElement | null }) {
  const captures = useRef(new Map<string, Capture>());

  const capture = useCallback((id: string, rect?: Capture["rect"] | null) => {
    const root = boardRef.current;
    const element = root?.querySelector<HTMLElement>(cardSelector(id));
    const column = element?.closest<HTMLElement>("[data-board-status]")?.dataset.boardStatus ?? null;
    const from = rect ?? element?.getBoundingClientRect();
    if (!from) return;
    captures.current.set(id, { rect: from, column, at: Date.now() });
  }, [boardRef]);

  // No dependency list: a card can land after any render, and with nothing captured this is one Map.size check.
  useLayoutEffect(() => {
    if (!captures.current.size) return;
    const root = boardRef.current;
    if (!root) { captures.current.clear(); return; }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const [id, saved] of captures.current) {
      const element = root.querySelector<HTMLElement>(cardSelector(id));
      if (!element) {
        if (Date.now() - saved.at > CAPTURE_TTL_MS) captures.current.delete(id);
        continue;
      }
      const column = element.closest<HTMLElement>("[data-board-status]")?.dataset.boardStatus ?? null;
      if (column === saved.column) {
        if (Date.now() - saved.at > CAPTURE_TTL_MS) captures.current.delete(id);
        continue;
      }
      captures.current.delete(id);
      if (reduced) continue;
      // Bring the landing spot into view first, so the card never flies to a place the user cannot see.
      const body = element.closest<HTMLElement>("[data-board-column-body]");
      if (body) {
        const bounds = body.getBoundingClientRect();
        const box = element.getBoundingClientRect();
        // The column fades out over its last 28px, so keep the card clear of that edge.
        if (box.top < bounds.top) body.scrollTop -= bounds.top - box.top + 8;
        else if (box.bottom > bounds.bottom - 36) body.scrollTop += box.bottom - (bounds.bottom - 36) + 8;
      }
      const to = element.getBoundingClientRect();
      const dx = saved.rect.left - to.left;
      const dy = saved.rect.top - to.top;
      if (Math.abs(dx) < 2 && Math.abs(dy) < 2) continue;
      const ghost = element.cloneNode(true) as HTMLElement;
      ghost.removeAttribute("data-board-card-id");
      ghost.setAttribute("aria-hidden", "true");
      ghost.setAttribute("inert", "");
      Object.assign(ghost.style, {
        position: "fixed", left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, height: `${to.height}px`,
        margin: "0", zIndex: "40", pointerEvents: "none", willChange: "transform",
      });
      document.body.appendChild(ghost);
      const hiddenBefore = element.style.visibility;
      element.style.visibility = "hidden";
      const finish = () => {
        ghost.remove();
        element.style.visibility = hiddenBefore;
      };
      try {
        const animation = ghost.animate(
          [
            { transform: `translate(${dx}px, ${dy}px) scale(1.02) rotate(1.2deg)`, boxShadow: "0 18px 40px -14px rgba(0,0,0,0.35)" },
            { transform: "translate(0, 0) scale(1) rotate(0deg)", boxShadow: "0 1px 2px rgba(0,0,0,0.05)" },
          ],
          { duration: FLIGHT_MS, easing: FLIGHT_EASING, fill: "both" },
        );
        animation.onfinish = finish;
        animation.oncancel = finish;
      } catch {
        finish();
      }
    }
  });

  return capture;
}
