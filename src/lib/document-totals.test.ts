import { describe, expect, it } from "vitest";
import {
  headerDiscountExceedsSubtotal,
  ledgerAmounts,
  lineDocumentTotal,
  lineTotals,
  lineValueExcludingSt,
} from "./document-totals";

describe("document totals", () => {
  it("nets a line discount once and taxes the net amount", () => {
    const line = { amount: 1000, taxRate: 18, discount: 100 };
    expect(lineValueExcludingSt(line)).toBe(900);
    expect(lineDocumentTotal(line, true)).toBe(900 + 162);
    expect(lineTotals([line], true).grandTotal).toBe(1062);
  });

  it("adds further tax, extra tax, and FED once", () => {
    const totals = lineTotals(
      [{ qty: 1, rate: 1000, taxRate: 18, furtherTax: 40, extraTax: 10, fedPayable: 5 }],
      true,
    );
    expect(totals).toMatchObject({ subtotal: 1000, salesTax: 180, taxAmount: 235, grandTotal: 1235 });
  });

  it("subtracts the header discount once and leaves the journal balanced", () => {
    const totals = lineTotals([{ qty: 2, rate: 500, taxRate: 18 }], true, 100);
    expect(totals).toMatchObject({ subtotal: 1000, taxAmount: 180, grandTotal: 1080 });
    const ledger = ledgerAmounts({ subtotal: totals.subtotal, taxAmount: totals.taxAmount, discount: 100 });
    expect(ledger.net + ledger.tax).toBe(totals.grandTotal);
  });

  it("drops sales tax on exempt and zero-rated lines", () => {
    expect(lineTotals([{ qty: 1, rate: 100, taxRate: 18, saleType: "Exempt Goods" }], true).taxAmount).toBe(0);
    expect(lineTotals([{ qty: 1, rate: 100, taxRate: 18, saleType: "Goods at zero-rate" }], true).grandTotal).toBe(100);
  });

  it("charges no tax when the document is non-tax", () => {
    const totals = lineTotals([{ qty: 1, rate: 100, taxRate: 18, furtherTax: 40 }], false, 10);
    expect(totals).toMatchObject({ subtotal: 100, taxAmount: 0, grandTotal: 90 });
  });

  it("rejects a header discount above the ex-tax subtotal", () => {
    const totals = lineTotals([{ qty: 1, rate: 100, taxRate: 18, discount: 20 }], true);
    expect(headerDiscountExceedsSubtotal(totals.subtotal, 80)).toBe(false);
    expect(headerDiscountExceedsSubtotal(totals.subtotal, 81)).toBe(true);
  });
});
