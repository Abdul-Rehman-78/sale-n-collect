import { describe, expect, it } from "vitest";
import {
  computeCommercialTaxes,
  extraTaxPercentFor,
  incomeTaxOnGross,
  roundHalfUp,
} from "@/lib/invoice-templates/utility-bill/commercial-tax";

describe("commercial taxes", () => {
  it("A: unregistered, N = 30,007", () => {
    const r = computeCommercialTaxes({ nonTaxCharges: 30_007, unregistered: true });
    expect(r).toMatchObject({ gst: 5_401, extraTax: 3_601, furtherTax: 1_200, gross: 40_209, incomeTax: 4_375, currentBill: 44_584 });
    expect(r.extraTaxPercent).toBe(12);
  });

  it("B: registered / ATL, N = 30,007", () => {
    const r = computeCommercialTaxes({ nonTaxCharges: 30_007, unregistered: false });
    expect(r).toMatchObject({ gst: 5_401, extraTax: 0, furtherTax: 0, gross: 35_408, incomeTax: 3_799, currentBill: 39_207 });
  });

  it("C: extra tax slab boundaries (whole base, upper bound inclusive)", () => {
    const cases: [number, number][] = [
      [10_000, 5], [10_001, 7], [20_000, 7], [20_001, 10], [30_000, 10],
      [30_001, 12], [40_000, 12], [40_001, 15], [50_000, 15], [50_001, 17],
    ];
    for (const [n, percent] of cases) expect(extraTaxPercentFor(n)).toBe(percent);
    expect(extraTaxPercentFor(10_000.01)).toBe(7);
  });

  it("D: income tax boundaries on gross", () => {
    expect(incomeTaxOnGross(500)).toBe(0);
    expect(incomeTaxOnGross(501)).toBeCloseTo(0.1, 10);
    expect(incomeTaxOnGross(20_000)).toBeCloseTo(1_950, 10);
    expect(incomeTaxOnGross(20_001)).toBeCloseTo(1_950.12, 10);
    expect(roundHalfUp(incomeTaxOnGross(20_001))).toBe(1_950);
    expect(incomeTaxOnGross(21_000)).toBeCloseTo(2_070, 10);
  });

  it("E: zero charges give zero taxes, nothing negative", () => {
    for (const unregistered of [true, false]) {
      const r = computeCommercialTaxes({ nonTaxCharges: 0, unregistered });
      expect(r).toMatchObject({ gst: 0, extraTax: 0, furtherTax: 0, incomeTax: 0, currentBill: 0 });
    }
    expect(computeCommercialTaxes({ nonTaxCharges: -50, unregistered: true }).currentBill).toBe(0);
  });

  it("F: printed lines sum exactly to the current bill", () => {
    let seed = 12345;
    const next = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (let i = 0; i < 500; i++) {
      const n = Math.round(next() * 200_000);
      for (const unregistered of [true, false]) {
        const r = computeCommercialTaxes({ nonTaxCharges: n, unregistered });
        expect(r.nonTaxCharges + r.gst + r.extraTax + r.furtherTax + r.incomeTax).toBe(r.currentBill);
        for (const v of [r.gst, r.extraTax, r.furtherTax, r.incomeTax]) {
          expect(Number.isInteger(v)).toBe(true);
          expect(v).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });

  it("typed amounts replace the computed ones and income tax follows the new gross", () => {
    const r = computeCommercialTaxes({ nonTaxCharges: 30_007, unregistered: true, overrides: { extraTax: 0, furtherTax: 0 } });
    expect(r).toMatchObject({ extraTax: 0, furtherTax: 0, gross: 35_408, incomeTax: 3_799 });
    expect(computeCommercialTaxes({ nonTaxCharges: 1_000, unregistered: false, overrides: { incomeTax: 7 } }).currentBill).toBe(1_000 + 180 + 7);
  });
});

import { resolveUtilityBill, type UtilityBillPartyData } from "@/lib/invoice-templates/utility-bill/resolve";
import { UTILITY_BILL_DEFAULT_CONFIG } from "@/lib/invoice-templates/utility-bill/config";

function commercialBill(registrationType: string, category = "Commercial", extra: Record<string, string | number> = {}) {
  const party: UtilityBillPartyData = {
    name: "Shop", cnic: "", ntn: "", address: "", houseNo: "", tariffCategory: category, registrationType,
    meter: { number: "M1", type: "", previousReading: null },
  };
  return resolveUtilityBill({
    values: { "lines.valueExSt": 30_007, "meter.previousReading": 0, "meter.currentReading": 100, ...extra },
    openedKeys: new Set(),
    creationDate: "2026-12-01",
    party,
    config: UTILITY_BILL_DEFAULT_CONFIG,
  });
}

describe("commercial bill resolution", () => {
  it("unregistered commercial bill uses the slab taxes", () => {
    const c = commercialBill("Unregistered").calc;
    expect([c.gstAmount, c.extraTax, c.furtherTax, c.incomeTax, c.currentBill]).toEqual([5_401, 3_601, 1_200, 4_375, 44_584]);
  });

  it("registered commercial bill pays no extra or further tax", () => {
    const c = commercialBill("Registered").calc;
    expect([c.gstAmount, c.extraTax, c.furtherTax, c.incomeTax, c.currentBill]).toEqual([5_401, 0, 0, 3_799, 39_207]);
  });

  it("a typed extra tax replaces the computed one", () => {
    const c = commercialBill("Unregistered", "Commercial", { "totals.extraTax": 100 }).calc;
    expect(c.extraTax).toBe(100);
    expect(c.currentBill).toBe(30_007 + 5_401 + 100 + 1_200 + c.incomeTax);
  });

  it("other categories keep the old rules (no income tax)", () => {
    expect(commercialBill("Registered", "Residential").calc.incomeTax).toBe(0);
  });
});
