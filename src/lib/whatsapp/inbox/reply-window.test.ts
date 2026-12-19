import { describe, expect, it } from "vitest";
import { freeFormAllowed } from "./types";
import { REPLY_WINDOW_MS, replyWindowColor, replyWindowConicGradient, replyWindowNextTickMs, replyWindowState } from "./reply-window";

const NOW = Date.parse("2026-11-06T12:00:00Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const H = 3_600_000;

describe("replyWindowState", () => {
  it("is safe and full right after an inbound message", () => {
    const s = replyWindowState(ago(0), NOW);
    expect(s.stage).toBe("safe");
    expect(s.fraction).toBe(1);
    expect(s.totalMinutes).toBe(24 * 60);
  });

  it("moves safe → warn → urgent → closed at the 6h and 1h marks", () => {
    expect(replyWindowState(ago(17 * H), NOW).stage).toBe("safe");
    expect(replyWindowState(ago(18 * H + 1), NOW).stage).toBe("warn");
    expect(replyWindowState(ago(23 * H + 1), NOW).stage).toBe("urgent");
    expect(replyWindowState(ago(REPLY_WINDOW_MS), NOW).stage).toBe("closed");
  });

  it("drains the ring linearly", () => {
    expect(replyWindowState(ago(12 * H), NOW).fraction).toBeCloseTo(0.5);
  });

  it("rounds minutes up so an open window never reads 0m", () => {
    const s = replyWindowState(ago(REPLY_WINDOW_MS - 10_000), NOW);
    expect(s.stage).toBe("urgent");
    expect(s.totalMinutes).toBe(1);
  });

  it("is closed without an inbound message, or one in the future", () => {
    expect(replyWindowState(null, NOW).stage).toBe("closed");
    expect(replyWindowState("not a date", NOW).stage).toBe("closed");
    expect(replyWindowState(new Date(NOW + H).toISOString(), NOW).stage).toBe("closed");
  });

  it("agrees with freeFormAllowed on whether the window is open", () => {
    for (const offset of [0, 12 * H, REPLY_WINDOW_MS - 1, REPLY_WINDOW_MS, REPLY_WINDOW_MS + H]) {
      expect(replyWindowState(ago(offset), NOW).stage !== "closed").toBe(freeFormAllowed(ago(offset), NOW));
    }
  });
});

describe("replyWindowNextTickMs", () => {
  it("ticks on the next minute boundary, then every second budget inside the last minute", () => {
    expect(replyWindowNextTickMs(5 * H + 90_000)).toBe(30_050);
    expect(replyWindowNextTickMs(5 * H + 120_000)).toBe(60_050);
    expect(replyWindowNextTickMs(45_000)).toBe(45_050);
    expect(replyWindowNextTickMs(0)).toBeNull();
  });
});

describe("thermometer colour", () => {
  it("is pure green after 13h and pure red at or under 1h", () => {
    expect(replyWindowColor(20 * H)).toBe("var(--rw-green)");
    expect(replyWindowColor(H)).toBe("var(--rw-red)");
    expect(replyWindowColor(10 * 60_000)).toBe("var(--rw-red)");
  });

  it("passes through orange and yellow between red and green", () => {
    expect(replyWindowColor(2.5 * H)).toBe("color-mix(in oklab, var(--rw-orange) 50%, var(--rw-red))");
    expect(replyWindowColor(6 * H)).toBe("color-mix(in oklab, var(--rw-yellow) 50%, var(--rw-orange))");
    expect(replyWindowColor(10.5 * H)).toBe("color-mix(in oklab, var(--rw-green) 50%, var(--rw-yellow))");
  });

  it("can use the darker text palette", () => {
    expect(replyWindowColor(20 * H, "--rwt")).toBe("var(--rwt-green)");
  });

  it("puts the same stops on the ring: 1h = 15deg, 4h = 60deg, 8h = 120deg, 13h = 195deg", () => {
    expect(replyWindowConicGradient()).toBe(
      "conic-gradient(in oklab from 0deg, var(--rw-red) 0deg 15deg, var(--rw-orange) 60deg, var(--rw-yellow) 120deg, var(--rw-green) 195deg 360deg)",
    );
  });
});
