import { describe, expect, it } from "vitest";
import { nextSegmentIndex } from "./segment-keyboard";

describe("nextSegmentIndex", () => {
  it("moves right and left by one", () => {
    expect(nextSegmentIndex({ current: 1, key: "ArrowRight", count: 4 })).toBe(2);
    expect(nextSegmentIndex({ current: 2, key: "ArrowLeft", count: 4 })).toBe(1);
  });

  it("wraps at both ends", () => {
    expect(nextSegmentIndex({ current: 3, key: "ArrowRight", count: 4 })).toBe(0);
    expect(nextSegmentIndex({ current: 0, key: "ArrowLeft", count: 4 })).toBe(3);
  });

  it("treats ArrowDown and ArrowUp like forward and back", () => {
    expect(nextSegmentIndex({ current: 0, key: "ArrowDown", count: 3 })).toBe(1);
    expect(nextSegmentIndex({ current: 0, key: "ArrowUp", count: 3 })).toBe(2);
  });

  it("jumps to the first and last enabled option on Home and End", () => {
    expect(nextSegmentIndex({ current: 2, key: "Home", count: 4 })).toBe(0);
    expect(nextSegmentIndex({ current: 1, key: "End", count: 4 })).toBe(3);
  });

  it("skips disabled options", () => {
    const disabled = [false, true, true, false];
    expect(nextSegmentIndex({ current: 0, key: "ArrowRight", count: 4, disabled })).toBe(3);
    expect(nextSegmentIndex({ current: 3, key: "ArrowLeft", count: 4, disabled })).toBe(0);
    expect(nextSegmentIndex({ current: 0, key: "End", count: 4, disabled })).toBe(3);
  });

  it("swaps horizontal arrows in RTL", () => {
    expect(nextSegmentIndex({ current: 1, key: "ArrowRight", count: 3, dir: "rtl" })).toBe(0);
    expect(nextSegmentIndex({ current: 1, key: "ArrowLeft", count: 3, dir: "rtl" })).toBe(2);
  });

  it("returns null for keys it does not handle", () => {
    expect(nextSegmentIndex({ current: 1, key: "Enter", count: 3 })).toBeNull();
    expect(nextSegmentIndex({ current: 1, key: "a", count: 3 })).toBeNull();
  });

  it("returns null when there are no options or none are enabled", () => {
    expect(nextSegmentIndex({ current: 0, key: "ArrowRight", count: 0 })).toBeNull();
    expect(
      nextSegmentIndex({ current: 0, key: "ArrowRight", count: 2, disabled: [true, true] })
    ).toBeNull();
  });

  it("returns the only enabled option when everything else is disabled", () => {
    expect(
      nextSegmentIndex({ current: 0, key: "ArrowRight", count: 3, disabled: [false, true, true] })
    ).toBe(0);
  });
});
