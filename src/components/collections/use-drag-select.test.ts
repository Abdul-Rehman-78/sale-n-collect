import { describe, expect, it } from "vitest";
import { dragUpdates, edgeScrollSpeed, rowIndexAtY } from "./use-drag-select";

const ids = ["a", "b", "c", "d", "e"];

describe("dragUpdates", () => {
  it("paints every row between the start and the current row when dragging down", () => {
    const result = dragUpdates({
      orderedIds: ids,
      startIndex: 1,
      currentIndex: 3,
      paintValue: true,
      baseline: new Set(),
      previousRange: [],
    });
    expect(result.range).toEqual(["b", "c", "d"]);
    expect(result.updates).toEqual([
      ["b", true],
      ["c", true],
      ["d", true],
    ]);
  });

  it("paints the same rows when dragging up", () => {
    const result = dragUpdates({
      orderedIds: ids,
      startIndex: 3,
      currentIndex: 1,
      paintValue: true,
      baseline: new Set(),
      previousRange: [],
    });
    expect(result.range).toEqual(["b", "c", "d"]);
  });

  it("reverts rows that left the range back to their baseline value", () => {
    // Drag from b down to d, then back up to c: d must return to its baseline (not selected).
    const first = dragUpdates({
      orderedIds: ids,
      startIndex: 1,
      currentIndex: 3,
      paintValue: true,
      baseline: new Set(),
      previousRange: [],
    });
    const second = dragUpdates({
      orderedIds: ids,
      startIndex: 1,
      currentIndex: 2,
      paintValue: true,
      baseline: new Set(),
      previousRange: first.range,
    });
    expect(second.updates).toEqual([
      ["d", false],
      ["b", true],
      ["c", true],
    ]);
  });

  it("keeps rows that were selected before the drag when they leave the range", () => {
    const baseline = new Set(["d"]);
    const first = dragUpdates({
      orderedIds: ids,
      startIndex: 1,
      currentIndex: 3,
      paintValue: false,
      baseline,
      previousRange: [],
    });
    const second = dragUpdates({
      orderedIds: ids,
      startIndex: 1,
      currentIndex: 1,
      paintValue: false,
      baseline,
      previousRange: first.range,
    });
    // d was selected at drag start, so it goes back to selected instead of unselected.
    expect(second.updates).toContainEqual(["d", true]);
  });

  it("returns no updates for an unknown row", () => {
    const result = dragUpdates({
      orderedIds: ids,
      startIndex: -1,
      currentIndex: 2,
      paintValue: true,
      baseline: new Set(),
      previousRange: [],
    });
    expect(result).toEqual({ updates: [], range: [] });
  });
});

describe("edgeScrollSpeed", () => {
  it("does not scroll while the pointer is in the middle of the list", () => {
    expect(edgeScrollSpeed(400, 100, 700)).toBe(0);
  });

  it("scrolls down near the bottom edge and up near the top edge", () => {
    expect(edgeScrollSpeed(690, 100, 700)).toBeGreaterThan(0);
    expect(edgeScrollSpeed(110, 100, 700)).toBeLessThan(0);
  });

  it("gets faster the closer the pointer is to the edge, and is fastest past it", () => {
    const shallow = edgeScrollSpeed(630, 100, 700);
    const deep = edgeScrollSpeed(695, 100, 700);
    const past = edgeScrollSpeed(900, 100, 700);
    expect(deep).toBeGreaterThan(shallow);
    expect(past).toBeGreaterThanOrEqual(deep);
    expect(edgeScrollSpeed(2000, 100, 700)).toBe(past);
  });
});

describe("rowIndexAtY", () => {
  // Three 50px rows starting at y = 100.
  const rect = (index: number) => ({ top: 100 + index * 50, bottom: 150 + index * 50 });

  it("finds the row under the pointer", () => {
    expect(rowIndexAtY(120, 3, rect)).toBe(0);
    expect(rowIndexAtY(175, 3, rect)).toBe(1);
    expect(rowIndexAtY(249, 3, rect)).toBe(2);
  });

  it("clamps to the first and last row when the pointer is outside the table", () => {
    expect(rowIndexAtY(-40, 3, rect)).toBe(0);
    expect(rowIndexAtY(900, 3, rect)).toBe(2);
  });

  it("returns -1 when there are no rows", () => {
    expect(rowIndexAtY(120, 0, rect)).toBe(-1);
  });
});
