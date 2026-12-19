"use client";

import { useLayoutEffect, useRef } from "react";

const REFLOW_ID = "board-reflow";
const REFLOW_MS = 300;
const REFLOW_EASING = "cubic-bezier(0.2, 0.8, 0.2, 1)";

/** Current vertical offset of an element mid-animation, so a new slide continues from where the card visibly is. */
function currentTranslateY(element: HTMLElement) {
  const transform = getComputedStyle(element).transform;
  return transform && transform !== "none" ? new DOMMatrixReadOnly(transform).m42 : 0;
}

/**
 * Slides the cards of one column into their new places when the column's cards change: the cards below a
 * card that left rise to close the gap, and the cards below one that arrived (or the drop hint) step down.
 *
 * It is a FLIP on the layout position (`offsetTop`), so it ignores scrolling and in-flight transforms. Cards
 * that were not in the column last time (the one that just landed) are left to the flight animation.
 * Changing the filters re-sorts a column on every keystroke, so those renders snap instead of animating.
 */
export function useColumnReflow(bodyRef: { current: HTMLElement | null }, filterKey: string, deps: readonly unknown[]) {
  const tops = useRef(new Map<string, number>());
  const lastFilterKey = useRef(filterKey);

  // Runs when the column's cards, page size, drop hint or collapsed state change: those are what move cards. Other renders
  // (a drag over a different column, the toolbar) cannot, so they skip the per-card layout reads.
  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!body) { tops.current = new Map(); return; }
    const filtersChanged = lastFilterKey.current !== filterKey;
    lastFilterKey.current = filterKey;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const next = new Map<string, number>();
    const shifts: Array<[HTMLElement, number]> = [];
    for (const element of body.querySelectorAll<HTMLElement>("[data-board-card-id]")) {
      const id = element.dataset.boardCardId;
      if (!id) continue;
      const top = element.offsetTop;
      next.set(id, top);
      const before = tops.current.get(id);
      if (before !== undefined && Math.abs(before - top) > 1 && !filtersChanged && !reduced) shifts.push([element, before - top]);
    }
    tops.current = next;
    for (const [element, delta] of shifts) {
      const running = element.getAnimations().filter((animation) => animation.id === REFLOW_ID);
      const carried = running.length ? currentTranslateY(element) : 0;
      running.forEach((animation) => animation.cancel());
      try {
        element.animate(
          [{ transform: `translateY(${delta + carried}px)` }, { transform: "translateY(0)" }],
          { id: REFLOW_ID, duration: REFLOW_MS, easing: REFLOW_EASING },
        );
      } catch { /* the card simply snaps */ }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the caller lists exactly what can move cards; filterKey is read through lastFilterKey
  }, [filterKey, ...deps]);
}
