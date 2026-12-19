/** Time constant for the board's horizontal ease. About one column settles within 300ms. */
export const BOARD_SCROLL_TAU_MS = 52;

export type BoardScroller = {
  scrollLeft: number;
  scrollWidth: number;
  clientWidth: number;
};

export type BoardScrollClock = {
  now: () => number;
  request: (callback: (time: number) => void) => number;
  cancel: (id: number) => void;
};

export function boardScrollEdges(scrollLeft: number, clientWidth: number, scrollWidth: number) {
  return {
    left: scrollLeft > 2,
    right: scrollLeft + clientWidth < scrollWidth - 2,
  };
}

export function boardColumnStride(columnWidth: number, gap: number, clientWidth: number) {
  if (columnWidth <= 0) return Math.max(240, Math.round(clientWidth * 0.72));
  return columnWidth + Math.max(0, gap);
}

/**
 * Vertical wheel over the board becomes horizontal movement.
 * Returns null when the browser should keep the gesture (sideways wheel,
 * shift-wheel, or a column that still scrolls vertically).
 */
export function boardWheelScrollDelta(input: {
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  shiftKey: boolean;
  clientWidth: number;
  columnCanScrollY: boolean;
}) {
  const vertical = Math.abs(input.deltaY) > Math.abs(input.deltaX);
  if (!vertical || input.shiftKey || input.columnCanScrollY) return null;
  if (input.deltaMode === 1) return input.deltaY * 48;
  if (input.deltaMode === 2) return input.deltaY * input.clientWidth;
  return input.deltaY;
}

export function clampBoardScroll(left: number, scrollWidth: number, clientWidth: number) {
  return Math.min(Math.max(0, left), Math.max(0, scrollWidth - clientWidth));
}

/**
 * Minimal horizontal scroll position to frame an expanding column inside the viewport.
 * Returns null when the expanded column already fits cleanly, so toggling an in-view rail
 * never yanks the board sideways.
 */
export function boardRevealTargetLeft(input: {
  columnLeft: number;
  expandedWidth: number;
  scrollLeft: number;
  clientWidth: number;
  padding: number;
}): number | null {
  const viewLeft = input.scrollLeft + input.padding;
  const viewRight = input.scrollLeft + input.clientWidth - input.padding;
  const columnRight = input.columnLeft + input.expandedWidth;
  if (input.columnLeft >= viewLeft && columnRight <= viewRight) return null;
  if (input.columnLeft < viewLeft) return Math.max(0, input.columnLeft - input.padding);
  return Math.max(0, columnRight - input.clientWidth + input.padding);
}

export type ScrollbarHit = "thumb" | "track" | null;

/** Hit test for the horizontal scrollbar so thumb drags stay 1:1 and track clicks can ease. */
export function horizontalScrollbarHit(input: {
  clientX: number;
  clientY: number;
  rectLeft: number;
  rectBottom: number;
  scrollLeft: number;
  scrollWidth: number;
  clientWidth: number;
  offsetHeight: number;
  clientHeight: number;
}): ScrollbarHit {
  const bar = input.offsetHeight - input.clientHeight;
  if (bar < 4 || input.scrollWidth <= input.clientWidth + 1) return null;
  if (input.clientY < input.rectBottom - bar - 3 || input.clientY > input.rectBottom + 2) return null;
  const x = input.clientX - input.rectLeft;
  if (x < -2 || x > input.clientWidth + 2) return null;
  const max = input.scrollWidth - input.clientWidth;
  const thumb = Math.max(24, (input.clientWidth / input.scrollWidth) * input.clientWidth);
  const travel = Math.max(1, input.clientWidth - thumb);
  const thumbLeft = (Math.min(Math.max(0, input.scrollLeft), max) / max) * travel;
  if (x >= thumbLeft - 2 && x <= thumbLeft + thumb + 2) return "thumb";
  return "track";
}

/**
 * Interruptible horizontal ease. Extra steps extend the destination instead of
 * queueing another browser smooth-scroll, and a cancel leaves the live position.
 */
export function createBoardScrollMotion(clock?: BoardScrollClock) {
  const now = clock?.now ?? (() => performance.now());
  const request = clock?.request ?? ((callback: (time: number) => void) => requestAnimationFrame(callback));
  const cancelFrame = clock?.cancel ?? ((id: number) => cancelAnimationFrame(id));

  let frame = 0;
  let target: number | null = null;
  let followGoal: number | null = null;
  let holdUntil = 0;
  let scroller: BoardScroller | null = null;
  let last = 0;
  let onSettle: (() => void) | null = null;

  function clearFrame() {
    if (frame) cancelFrame(frame);
    frame = 0;
  }

  function finishMotion() {
    const settle = onSettle;
    target = null;
    followGoal = null;
    holdUntil = 0;
    scroller = null;
    onSettle = null;
    settle?.();
  }

  function tick(time: number) {
    frame = 0;
    if (!scroller || (target == null && followGoal == null)) return;
    const dt = Math.min(48, Math.max(0, time - last));
    last = time;
    const liveTarget =
      followGoal != null
        ? clampBoardScroll(followGoal, scroller.scrollWidth, scroller.clientWidth)
        : target!;
    const delta = liveTarget - scroller.scrollLeft;
    const holding = followGoal != null && time < holdUntil;
    if (Math.abs(delta) < 0.5 && !holding) {
      scroller.scrollLeft = liveTarget;
      finishMotion();
      return;
    }
    if (dt > 0 && Math.abs(delta) >= 0.5) {
      const factor = 1 - Math.exp(-dt / BOARD_SCROLL_TAU_MS);
      scroller.scrollLeft += delta * factor;
    }
    frame = request(tick);
  }

  function scrollTo(element: BoardScroller, left: number, reduced: boolean, settle?: () => void) {
    const destination = clampBoardScroll(left, element.scrollWidth, element.clientWidth);
    followGoal = null;
    holdUntil = 0;
    if (reduced || Math.abs(destination - element.scrollLeft) < 0.5) {
      clearFrame();
      target = null;
      scroller = null;
      onSettle = null;
      element.scrollLeft = destination;
      settle?.();
      return;
    }
    scroller = element;
    target = destination;
    onSettle = settle ?? null;
    if (!frame) {
      last = now();
      frame = request(tick);
    }
  }

  /**
   * Tracks an unclamped scroll goal while a column expands and increases `scrollWidth` over
   * `minDurationMs`, clamping dynamically on each frame so a rightmost column glides into view
   * in lockstep instead of clamping early.
   */
  function followTo(
    element: BoardScroller,
    left: number,
    minDurationMs: number,
    reduced: boolean,
    settle?: () => void,
  ) {
    const goal = Math.max(0, left);
    if (reduced) {
      scrollTo(element, goal, true, settle);
      return;
    }
    target = null;
    followGoal = goal;
    scroller = element;
    onSettle = settle ?? null;
    const started = now();
    holdUntil = started + Math.max(0, minDurationMs);
    if (!frame) {
      last = started;
      frame = request(tick);
    }
  }

  return {
    get running() {
      return target != null || followGoal != null;
    },
    /** Where the ease is heading, or the live position when idle. */
    destination(element: BoardScroller) {
      if (scroller !== element) return element.scrollLeft;
      if (followGoal != null) return clampBoardScroll(followGoal, element.scrollWidth, element.clientWidth);
      return target != null ? target : element.scrollLeft;
    },
    cancel() {
      clearFrame();
      target = null;
      followGoal = null;
      holdUntil = 0;
      scroller = null;
      onSettle = null;
    },
    scrollTo,
    followTo,
    scrollBy(element: BoardScroller, delta: number, reduced: boolean, settle?: () => void) {
      const base = scroller === element && target != null ? target : element.scrollLeft;
      scrollTo(element, base + delta, reduced, settle);
    },
  };
}
