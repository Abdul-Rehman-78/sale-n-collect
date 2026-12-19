import { describe, expect, it } from "vitest";
import { allocatePercents, buildSupplierSlices } from "./supplier-share";

describe("allocatePercents", () => {
  it("rounds so whole-number shares always add up to 100", () => {
    const shares = allocatePercents([1, 1, 1]);
    expect(shares.reduce((s, n) => s + n, 0)).toBe(100);
    expect(shares.sort((a, b) => b - a)).toEqual([34, 33, 33]);
  });

  it("returns zeros when there is no spend", () => {
    expect(allocatePercents([0, 0])).toEqual([0, 0]);
    expect(allocatePercents([])).toEqual([]);
  });
});

describe("buildSupplierSlices", () => {
  const suppliers = [
    { id: "a", name: "Alpha", amount: 4000 },
    { id: "b", name: "Beta", amount: 2000 },
    { id: "c", name: "Gamma", amount: 1000 },
    { id: "d", name: "Delta", amount: 500 },
    { id: "e", name: "Epsilon", amount: 300 },
    { id: "f", name: "Zeta", amount: 150 },
    { id: "g", name: "Eta", amount: 50 },
  ];
  const total = suppliers.reduce((s, r) => s + r.amount, 0);

  it("shows the top five suppliers and folds the rest into Others", () => {
    const slices = buildSupplierSlices(suppliers, total, suppliers.length);
    expect(slices.map((s) => s.name)).toEqual(["Alpha", "Beta", "Gamma", "Delta", "Epsilon", "Others (2)"]);
    const others = slices[slices.length - 1];
    expect(others.isOther).toBe(true);
    expect(others.id).toBeNull();
    expect(others.amount).toBe(200);
  });

  it("keeps shares that add up to exactly 100", () => {
    const slices = buildSupplierSlices(suppliers, total, suppliers.length);
    expect(slices.reduce((s, x) => s + x.share, 0)).toBe(100);
  });

  it("omits Others when every supplier is in the top five", () => {
    const few = suppliers.slice(0, 3);
    const slices = buildSupplierSlices(few, few.reduce((s, r) => s + r.amount, 0), 3);
    expect(slices.some((s) => s.isOther)).toBe(false);
    expect(slices.reduce((s, x) => s + x.share, 0)).toBe(100);
  });

  it("ignores suppliers with no net spend", () => {
    const slices = buildSupplierSlices([{ id: "x", name: "Refunded", amount: -50 }, ...suppliers.slice(0, 1)], 4000, 2);
    expect(slices.map((s) => s.name)).toEqual(["Alpha"]);
  });

  it("returns no slices when there is no spend", () => {
    expect(buildSupplierSlices([], 0, 0)).toEqual([]);
  });
});
