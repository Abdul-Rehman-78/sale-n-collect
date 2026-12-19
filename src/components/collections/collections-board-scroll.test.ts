import { describe, expect, it } from "vitest";
import {
  boardColumnStride,
  boardRevealTargetLeft,
  boardScrollEdges,
  boardWheelScrollDelta,
  createBoardScrollMotion,
  horizontalScrollbarHit,
  type BoardScrollClock,
  type BoardScroller,
} from "@/components/collections/collections-board-scroll";

function scroller(scrollLeft = 0): BoardScroller {
  return { scrollLeft, scrollWidth: 2200, clientWidth: 900 };
}

function clock() {
  let queued: ((time: number) => void) | null = null;
  let time = 0;
  const api: BoardScrollClock & { step: (dt: number) => void } = {
    now: () => time,
    request: (callback) => {
      queued = callback;
      return 1;
    },
    cancel: () => {
      queued = null;
    },
    step: (dt) => {
      const end = time + dt;
      while (queued && time < end) {
        time += Math.min(16, end - time);
        const callback = queued;
        queued = null;
        callback?.(time);
      }
    },
  };
  return api;
}

describe("collection board scroll", () => {
  it("eases toward the next column instead of jumping", () => {
    const element = scroller();
    const frames = clock();
    const motion = createBoardScrollMotion(frames);
    motion.scrollBy(element, 292, false);
    frames.step(16);
    expect(element.scrollLeft).toBeGreaterThan(20);
    expect(element.scrollLeft).toBeLessThan(292);
    frames.step(16);
    const mid = element.scrollLeft;
    frames.step(400);
    expect(element.scrollLeft).toBe(292);
    expect(mid).toBeGreaterThan(20);
    expect(mid).toBeLessThan(292);
  });

  it("extends the destination when another step starts mid-ease", () => {
    const element = scroller();
    const frames = clock();
    const motion = createBoardScrollMotion(frames);
    motion.scrollBy(element, 292, false);
    frames.step(16);
    const during = element.scrollLeft;
    motion.scrollBy(element, 292, false);
    expect(motion.destination(element)).toBe(584);
    frames.step(500);
    expect(element.scrollLeft).toBe(584);
    expect(during).toBeLessThan(292);
  });

  it("scrolls instantly when reduced motion is requested", () => {
    const element = scroller();
    const frames = clock();
    let settled = false;
    createBoardScrollMotion(frames).scrollBy(element, 292, true, () => {
      settled = true;
    });
    expect(element.scrollLeft).toBe(292);
    expect(settled).toBe(true);
    frames.step(32);
    expect(element.scrollLeft).toBe(292);
  });

  it("stops where it is when the user takes over", () => {
    const element = scroller();
    const frames = clock();
    const motion = createBoardScrollMotion(frames);
    motion.scrollBy(element, 292, false);
    frames.step(16);
    const frozen = element.scrollLeft;
    motion.cancel();
    frames.step(200);
    expect(element.scrollLeft).toBe(frozen);
    expect(motion.running).toBe(false);
  });

  it("reports scroll edges only past a two-pixel slop", () => {
    expect(boardScrollEdges(0, 900, 2200)).toEqual({ left: false, right: true });
    expect(boardScrollEdges(3, 900, 2200)).toEqual({ left: true, right: true });
    expect(boardScrollEdges(1300, 900, 2200)).toEqual({ left: true, right: false });
  });

  it("turns a vertical wheel into the same horizontal distance", () => {
    const shared = { deltaX: 0, deltaMode: 0, shiftKey: false, clientWidth: 900, columnCanScrollY: false };
    expect(boardWheelScrollDelta({ ...shared, deltaY: 120 })).toBe(120);
    expect(boardWheelScrollDelta({ ...shared, deltaY: -48 })).toBe(-48);
    expect(boardWheelScrollDelta({ ...shared, deltaY: 3, deltaMode: 1 })).toBe(144);
    expect(boardWheelScrollDelta({ ...shared, deltaY: 1, deltaMode: 2 })).toBe(900);
  });

  it("leaves sideways, shift, and column-body wheels to the browser", () => {
    const shared = { deltaX: 0, deltaY: 100, deltaMode: 0, shiftKey: false, clientWidth: 900, columnCanScrollY: false };
    expect(boardWheelScrollDelta({ ...shared, deltaX: 80, deltaY: 20 })).toBeNull();
    expect(boardWheelScrollDelta({ ...shared, shiftKey: true })).toBeNull();
    expect(boardWheelScrollDelta({ ...shared, columnCanScrollY: true })).toBeNull();
  });

  it("uses one column plus the gap as a button step", () => {
    expect(boardColumnStride(280, 12, 1100)).toBe(292);
    expect(boardColumnStride(0, 12, 1100)).toBe(792);
  });

  it("distinguishes the scrollbar thumb from the track", () => {
    const shared = {
      rectLeft: 0,
      rectBottom: 408,
      scrollLeft: 0,
      scrollWidth: 2200,
      clientWidth: 900,
      offsetHeight: 408,
      clientHeight: 400,
    };
    expect(horizontalScrollbarHit({ ...shared, clientX: 20, clientY: 404 })).toBe("thumb");
    expect(horizontalScrollbarHit({ ...shared, clientX: 800, clientY: 404 })).toBe("track");
    expect(horizontalScrollbarHit({ ...shared, clientX: 20, clientY: 200 })).toBe(null);
  });

  it("keeps the board stationary when an expanding column already fits in view", () => {
    expect(
      boardRevealTargetLeft({
        columnLeft: 300,
        expandedWidth: 274,
        scrollLeft: 0,
        clientWidth: 1000,
        padding: 20,
      }),
    ).toBeNull();
  });

  it("computes the minimal pan when an expanding column would clip on the right or left", () => {
    expect(
      boardRevealTargetLeft({
        columnLeft: 820,
        expandedWidth: 274,
        scrollLeft: 0,
        clientWidth: 1000,
        padding: 20,
      }),
    ).toBe(114);
    expect(
      boardRevealTargetLeft({
        columnLeft: 100,
        expandedWidth: 274,
        scrollLeft: 200,
        clientWidth: 1000,
        padding: 20,
      }),
    ).toBe(80);
  });

  it("follows a growing scrollWidth smoothly while a rightmost column expands", () => {
    const element: BoardScroller = { scrollLeft: 1000, scrollWidth: 1900, clientWidth: 900 };
    const frames = clock();
    let settled = false;
    const motion = createBoardScrollMotion(frames);

    motion.followTo(element, 1218, 360, false, () => {
      settled = true;
    });
    frames.step(64);
    expect(settled).toBe(false);
    expect(element.scrollLeft).toBe(1000);

    // Simulate the expanding column growing scrollWidth mid-transition
    element.scrollWidth = 2118;
    frames.step(120);
    expect(element.scrollLeft).toBeGreaterThan(1050);
    expect(element.scrollLeft).toBeLessThan(1218);
    expect(settled).toBe(false);

    frames.step(500);
    expect(element.scrollLeft).toBe(1218);
    expect(settled).toBe(true);
  });
});
