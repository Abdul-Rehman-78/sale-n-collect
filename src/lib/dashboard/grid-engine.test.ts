import { describe, expect, it } from "vitest";
import {
  clampGridItem,
  compactVertically,
  deriveSizeTier,
  findOpenSlot,
  moveGridItem,
  projectLayoutToColumns,
  rectsOverlap,
  resizeGridItem,
  swapItemsInReadingOrder,
} from "./grid-engine";
import type { DashboardGridItem } from "./types";

function assertNoOverlaps(items: readonly DashboardGridItem[], cols = 12) {
  for (let i = 0; i < items.length; i++) {
    const a = items[i];
    expect(a.x).toBeGreaterThanOrEqual(0);
    expect(a.y).toBeGreaterThanOrEqual(0);
    expect(a.x + a.w).toBeLessThanOrEqual(cols);
    for (let j = i + 1; j < items.length; j++) {
      expect(rectsOverlap(a, items[j])).toBe(false);
    }
  }
}

describe("dashboard grid-engine", () => {
  it("detects overlaps accurately including edge adjacency", () => {
    expect(rectsOverlap({ x: 0, y: 0, w: 4, h: 2 }, { x: 4, y: 0, w: 4, h: 2 })).toBe(false);
    expect(rectsOverlap({ x: 0, y: 0, w: 4, h: 2 }, { x: 0, y: 2, w: 4, h: 2 })).toBe(false);
    expect(rectsOverlap({ x: 0, y: 0, w: 4, h: 2 }, { x: 3, y: 1, w: 4, h: 2 })).toBe(true);
  });

  it("clamps width, height, and x within bounds and grid columns", () => {
    const clamped = clampGridItem(
      { id: "a", widgetId: "sales-revenue-kpi", x: 11, y: -3, w: 8, h: 1 },
      { minW: 3, maxW: 6, minH: 2, maxH: 3 },
      12
    );
    expect(clamped).toMatchObject({ x: 6, y: 0, w: 6, h: 2 });
  });

  it("pushes colliding widgets down and compacts cleanly on move", () => {
    const initial: DashboardGridItem[] = [
      { id: "a", widgetId: "sales-revenue-kpi", x: 0, y: 0, w: 4, h: 2 },
      { id: "b", widgetId: "sales-invoices-kpi", x: 4, y: 0, w: 4, h: 2 },
      { id: "c", widgetId: "sales-fbr-compliance", x: 8, y: 0, w: 4, h: 2 },
    ];
    const moved = moveGridItem(initial, "c", 0, 0, 12, true);
    assertNoOverlaps(moved, 12);
    expect(moved.find((i) => i.id === "c")).toMatchObject({ x: 0, y: 0 });
    expect(moved.find((i) => i.id === "a")?.y).toBe(2);
    expect(moved.find((i) => i.id === "b")?.y).toBe(0);
  });

  it("resizes widget within bounds and cascades collisions cleanly", () => {
    const initial: DashboardGridItem[] = [
      { id: "chart", widgetId: "sales-volume-chart", x: 0, y: 0, w: 6, h: 3 },
      { id: "side", widgetId: "sales-top-customers", x: 6, y: 0, w: 6, h: 3 },
    ];
    const resized = resizeGridItem(
      initial,
      "chart",
      9,
      4,
      { minW: 5, maxW: 12, minH: 3, maxH: 5 },
      12,
      true
    );
    assertNoOverlaps(resized, 12);
    expect(resized.find((i) => i.id === "chart")).toMatchObject({ x: 0, y: 0, w: 9, h: 4 });
    expect(resized.find((i) => i.id === "side")?.y).toBe(4);
  });

  it("compacts vertical gaps without disturbing column positions", () => {
    const sparse: DashboardGridItem[] = [
      { id: "a", widgetId: "sales-revenue-kpi", x: 0, y: 5, w: 4, h: 2 },
      { id: "b", widgetId: "sales-invoices-kpi", x: 4, y: 8, w: 4, h: 2 },
    ];
    const compacted = compactVertically(sparse, 12);
    expect(compacted.find((i) => i.id === "a")).toMatchObject({ x: 0, y: 0 });
    expect(compacted.find((i) => i.id === "b")).toMatchObject({ x: 4, y: 0 });
  });

  it("finds the highest open slot for a newly added widget", () => {
    const items: DashboardGridItem[] = [
      { id: "a", widgetId: "sales-revenue-kpi", x: 0, y: 0, w: 6, h: 2 },
    ];
    expect(findOpenSlot(items, 4, 2, 12)).toEqual({ x: 6, y: 0 });
    expect(findOpenSlot(items, 8, 2, 12)).toEqual({ x: 0, y: 2 });
  });

  it("projects 12-column layouts cleanly to 6-column tablet grids without overlaps", () => {
    const items: DashboardGridItem[] = [
      { id: "a", widgetId: "sales-revenue-kpi", x: 0, y: 0, w: 3, h: 2 },
      { id: "b", widgetId: "sales-invoices-kpi", x: 3, y: 0, w: 3, h: 2 },
      { id: "c", widgetId: "purchases-spend-kpi", x: 6, y: 0, w: 3, h: 2 },
      { id: "d", widgetId: "sales-fbr-compliance", x: 9, y: 0, w: 3, h: 2 },
      { id: "chart", widgetId: "sales-volume-chart", x: 0, y: 2, w: 8, h: 4 },
      { id: "recent", widgetId: "sales-recent-activity", x: 8, y: 2, w: 4, h: 4 },
    ];
    const projected = projectLayoutToColumns(items, 6);
    assertNoOverlaps(projected, 6);
    expect(projected.find((i) => i.id === "chart")?.w).toBe(6);
  });

  it("swaps reading order cleanly for mobile move up/down", () => {
    const items: DashboardGridItem[] = [
      { id: "a", widgetId: "sales-revenue-kpi", x: 0, y: 0, w: 6, h: 2 },
      { id: "b", widgetId: "sales-invoices-kpi", x: 6, y: 0, w: 6, h: 2 },
    ];
    const moved = swapItemsInReadingOrder(items, "b", "up", 12);
    assertNoOverlaps(moved, 12);
    expect(moved[0].id).toBe("b");
    expect(moved[0].x).toBe(0);
  });

  it("derives semantic size tiers predictably", () => {
    expect(deriveSizeTier(3, 2)).toBe("compact");
    expect(deriveSizeTier(4, 3)).toBe("medium");
    expect(deriveSizeTier(6, 2)).toBe("wide");
    expect(deriveSizeTier(8, 4)).toBe("large");
  });
});
