"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

/** One selection change: row id and whether it should be selected. */
export type SelectionUpdate = [id: string, selected: boolean];

/**
 * Pure paint-select step. Given the drag start index, the row now under the pointer, the
 * value the drag paints, the selection at drag start, and the rows painted by the previous
 * step, returns the updates for this step.
 *
 * - Rows between the start row and the current row take the paint value.
 * - Rows painted last step but now outside that range go back to their value at drag start,
 *   so dragging back over rows undoes them.
 */
export function dragUpdates({
  orderedIds,
  startIndex,
  currentIndex,
  paintValue,
  baseline,
  previousRange,
}: {
  orderedIds: readonly string[];
  startIndex: number;
  currentIndex: number;
  paintValue: boolean;
  baseline: ReadonlySet<string>;
  previousRange: readonly string[];
}): { updates: SelectionUpdate[]; range: string[] } {
  if (startIndex < 0 || currentIndex < 0) return { updates: [], range: [] };
  const from = Math.min(startIndex, currentIndex);
  const to = Math.max(startIndex, currentIndex);
  const range = orderedIds.slice(from, to + 1);
  const inRange = new Set(range);
  const updates: SelectionUpdate[] = [];
  for (const id of previousRange) {
    if (!inRange.has(id)) updates.push([id, baseline.has(id)]);
  }
  for (const id of range) updates.push([id, paintValue]);
  return { updates, range };
}

/** Distance from the scroll area's top or bottom edge where auto-scroll starts, in px. */
const EDGE_ZONE = 88;
const MIN_SPEED = 140;
const MAX_SPEED = 1500;
/** Pointer travel before a press counts as a drag (so a plain click near an edge never scrolls). */
const DRAG_THRESHOLD = 4;

/**
 * Auto-scroll speed in px per second for a pointer at `y` inside a scroll area whose visible
 * span is `top`..`bottom`. Negative scrolls up, positive scrolls down, 0 is no scroll. Speed
 * eases in as the pointer goes deeper into the edge zone and is at full speed past the edge.
 */
export function edgeScrollSpeed(y: number, top: number, bottom: number, zone = EDGE_ZONE): number {
  const size = Math.min(zone, Math.max(0, (bottom - top) / 3));
  if (size <= 0) return 0;
  const depth = y < top + size ? (top + size - y) / size : y > bottom - size ? (y - (bottom - size)) / size : 0;
  if (depth <= 0) return 0;
  const eased = Math.min(1, depth) ** 2;
  const speed = MIN_SPEED + (MAX_SPEED - MIN_SPEED) * eased;
  return y < top + size ? -speed : speed;
}

/**
 * Index of the row at vertical position `y`, given each row's top/bottom in document order.
 * A position above the first row or below the last one clamps to that row, so the drag keeps
 * working when the pointer leaves the table.
 */
export function rowIndexAtY(y: number, count: number, rectOf: (index: number) => { top: number; bottom: number }): number {
  if (count <= 0) return -1;
  let low = 0;
  let high = count - 1;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (rectOf(mid).bottom > y) high = mid;
    else low = mid + 1;
  }
  return low;
}

function scrollParentOf(node: HTMLElement): HTMLElement {
  for (let el = node.parentElement; el && el !== document.body; el = el.parentElement) {
    const overflowY = getComputedStyle(el).overflowY;
    if ((overflowY === "auto" || overflowY === "scroll") && el.scrollHeight > el.clientHeight + 1) return el;
  }
  return (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
}

type DragState = {
  startIndex: number;
  paintValue: boolean;
  baseline: Set<string>;
  previousRange: string[];
  lastIndex: number;
  moved: boolean;
  /** Row elements of the pressed table, in document order. */
  rows: HTMLElement[];
  scroller: HTMLElement;
  downX: number;
  downY: number;
  x: number;
  y: number;
  /** True once the pointer travelled past the drag threshold. */
  active: boolean;
  frame: number;
  lastTime: number;
  /** Sub-pixel scroll remainder carried to the next frame, so slow speeds stay smooth. */
  carry: number;
  userSelect: string;
};

type Props = {
  /** Every row id in display order. */
  orderedIds: readonly string[];
  isSelected: (id: string) => boolean;
  onApply: (updates: SelectionUpdate[]) => void;
  enabled: boolean;
  /** Rows that cannot be selected are skipped by the drag. Defaults to every row. */
  canSelect?: (id: string) => boolean;
};

type Store = {
  latest: Props;
  drag: DragState | null;
  suppressClick: boolean;
  move: (event: PointerEvent) => void;
  up: () => void;
  tick: (time: number) => void;
};

/**
 * Desktop paint-select for a table. Press a row's checkbox and drag up or down: every row the
 * pointer crosses takes the press value (select when the pressed row was unselected, otherwise
 * deselect). Holding the pointer near the top or bottom of the scroll area scrolls the list and
 * keeps painting. Touch and keyboard keep their normal behaviour.
 *
 * Usage: spread `bindCheckboxCell(id)` on the checkbox cell, put `data-row-id` on each row, and
 * call `consumeClick()` in the checkbox's change handler to ignore the click that follows a drag.
 */
export function useDragSelect({ orderedIds, isSelected, onApply, enabled, canSelect }: Props) {
  const [dragging, setDragging] = useState(false);

  // Mutable bookkeeping. Only read and written from event handlers and effects, never in render.
  const store = useRef<Store>({
    latest: { orderedIds, isSelected, onApply, enabled, canSelect },
    drag: null,
    suppressClick: false,
    move: () => {},
    up: () => {},
    tick: () => {},
  });

  useEffect(() => {
    store.current.latest = { orderedIds, isSelected, onApply, enabled, canSelect };
  });

  useEffect(() => {
    const s = store.current;

    // Pointer moves only record the position; all work happens once per animation frame.
    s.move = (event: PointerEvent) => {
      const state = s.drag;
      if (!state) return;
      state.x = event.clientX;
      state.y = event.clientY;
      if (!state.active && Math.hypot(state.x - state.downX, state.y - state.downY) > DRAG_THRESHOLD) state.active = true;
    };

    s.tick = (time: number) => {
      const state = s.drag;
      if (!state) return;
      state.frame = requestAnimationFrame(s.tick);
      const dt = Math.min(0.032, Math.max(0, (time - state.lastTime) / 1000));
      state.lastTime = time;
      if (!state.active) return;

      // 1. Auto-scroll when the pointer is held near the top or bottom of the scroll area.
      const scroller = state.scroller;
      const isRoot = scroller === document.scrollingElement || scroller === document.documentElement;
      const box = isRoot ? null : scroller.getBoundingClientRect();
      const top = Math.max(0, box?.top ?? 0);
      const bottom = Math.min(window.innerHeight, box?.bottom ?? window.innerHeight);
      const speed = edgeScrollSpeed(state.y, top, bottom);
      if (speed !== 0) {
        const max = scroller.scrollHeight - scroller.clientHeight;
        const canScroll = speed < 0 ? scroller.scrollTop > 0 : scroller.scrollTop < max - 0.5;
        if (canScroll) {
          state.carry += speed * dt;
          const whole = Math.trunc(state.carry);
          if (whole !== 0) {
            state.carry -= whole;
            // "instant" so a CSS smooth-scroll setting cannot queue animations and lag behind.
            scroller.scrollBy({ top: whole, behavior: "instant" });
          }
        } else state.carry = 0;
      } else state.carry = 0;

      // 2. Paint up to the row now under the pointer (rows move under a still pointer while scrolling).
      const { orderedIds: ids, onApply: apply, canSelect: allowed } = s.latest;
      const rows = state.rows;
      const hit = rowIndexAtY(state.y, rows.length, (index) => rows[index].getBoundingClientRect());
      const rowId = hit < 0 ? undefined : rows[hit].dataset.rowId;
      if (!rowId) return;
      const currentIndex = ids.indexOf(rowId);
      if (currentIndex < 0 || currentIndex === state.lastIndex) return;
      state.lastIndex = currentIndex;
      state.moved = true;
      const { updates, range } = dragUpdates({
        orderedIds: ids,
        startIndex: state.startIndex,
        currentIndex,
        paintValue: state.paintValue,
        baseline: state.baseline,
        previousRange: state.previousRange,
      });
      state.previousRange = range;
      const usable = allowed ? updates.filter(([id]) => allowed(id)) : updates;
      if (usable.length) apply(usable);
    };

    s.up = () => {
      const state = s.drag;
      if (state) {
        cancelAnimationFrame(state.frame);
        document.body.style.userSelect = state.userSelect;
        if (state.moved) {
          // The browser fires a click after pointerup; ignore it so the pressed row is not toggled again.
          s.suppressClick = true;
          window.setTimeout(() => {
            s.suppressClick = false;
          }, 0);
        }
      }
      s.drag = null;
      setDragging(false);
      document.removeEventListener("pointermove", s.move);
      document.removeEventListener("pointerup", s.up);
      document.removeEventListener("pointercancel", s.up);
      window.removeEventListener("blur", s.up);
    };

    return () => {
      if (s.drag) s.up();
    };
  }, []);

  const bindCheckboxCell = useCallback(
    (id: string) => ({
      onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
        const s = store.current;
        const { orderedIds: ids, isSelected: selectedNow, enabled: on, canSelect: allowed } = s.latest;
        if (!on || s.drag || event.button !== 0 || event.pointerType !== "mouse") return;
        if (allowed && !allowed(id)) return;
        const startIndex = ids.indexOf(id);
        if (startIndex < 0) return;
        const cell = event.currentTarget;
        const scope: ParentNode = cell.closest("table") ?? document;
        s.drag = {
          startIndex,
          paintValue: !selectedNow(id),
          baseline: new Set(ids.filter((rowId) => selectedNow(rowId))),
          previousRange: [],
          lastIndex: startIndex,
          moved: false,
          rows: Array.from(scope.querySelectorAll<HTMLElement>("[data-row-id]")),
          scroller: scrollParentOf(cell),
          downX: event.clientX,
          downY: event.clientY,
          x: event.clientX,
          y: event.clientY,
          active: false,
          frame: 0,
          lastTime: performance.now(),
          carry: 0,
          userSelect: document.body.style.userSelect,
        };
        // No text selection while painting, wherever the pointer goes.
        document.body.style.userSelect = "none";
        s.drag.frame = requestAnimationFrame(s.tick);
        setDragging(true);
        document.addEventListener("pointermove", s.move);
        document.addEventListener("pointerup", s.up);
        document.addEventListener("pointercancel", s.up);
        window.addEventListener("blur", s.up);
      },
    }),
    [],
  );

  /** True once, for the click that follows a completed drag; the caller should skip its toggle. */
  const consumeClick = useCallback(() => {
    const s = store.current;
    if (!s.suppressClick) return false;
    s.suppressClick = false;
    return true;
  }, []);

  return { dragging, bindCheckboxCell, consumeClick };
}
