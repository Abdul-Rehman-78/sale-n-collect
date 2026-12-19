import { describe, expect, it, vi } from "vitest";
import { computeSalePlanTotals } from "./validation";

vi.mock("server-only", () => ({}));

import { chunkArray, findAllPaged } from "./db-paged";

describe("recurring helpers", () => {
  it("rounds per-line base and tax consistently with PKR precision", () => {
    const totals = computeSalePlanTotals([
      { qty: 1.5, rate: 333.33, taxRate: 18 },
    ]);
    expect(totals.subtotal).toBe(500);
    expect(totals.taxAmount).toBe(90);
    expect(totals.monthlyAmount).toBe(590);
  });

  it("paginates across PostgREST windows and deduplicates by id", async () => {
    const allRows = Array.from({ length: 12 }, (_, idx) => ({ id: `row-${idx}` }));
    const result = await findAllPaged(async ({ from, to }) => {
      const slice = allRows.slice(from, to + 1);
      // Simulate boundary overlap row on page 2
      if (from === 5 && slice.length > 0) return [{ id: "row-4" }, ...slice];
      return slice;
    }, 5);
    expect(result.map((r) => r.id)).toEqual(allRows.map((r) => r.id));
  });

  it("chunks arrays safely for .in() filters", () => {
    expect(chunkArray([], 100)).toEqual([]);
    expect(chunkArray([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
});
