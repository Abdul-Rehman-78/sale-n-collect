import { describe, expect, it } from "vitest";
import {
  documentAmountIssues,
  limitIntegerDigits,
  MAX_DOCUMENT_AMOUNT,
  MAX_DOCUMENT_INPUT_INTEGER,
  MAX_DOCUMENT_INPUT_VALUE,
  stepDocumentQuantity,
} from "./document-number-limits";

const line = (overrides: Partial<{ qty: number; rate: number; taxRate: number; discount: number }> = {}) => ({
  qty: 1,
  rate: 0,
  taxRate: 0,
  ...overrides,
});

describe("document number limits", () => {
  it("limits integer input digits and quantity stepper changes", () => {
    expect(limitIntegerDigits("9999999999999")).toBe("999999999999");
    expect(stepDocumentQuantity(MAX_DOCUMENT_INPUT_INTEGER - 1, 1)).toBe(MAX_DOCUMENT_INPUT_INTEGER);
    expect(stepDocumentQuantity(MAX_DOCUMENT_INPUT_INTEGER, 1)).toBe(MAX_DOCUMENT_INPUT_VALUE);
    expect(stepDocumentQuantity(0, -1)).toBe(0);
    expect(stepDocumentQuantity(4, 1)).toBe(5);
    expect(stepDocumentQuantity(1_000_000_000_000, -1)).toBe(999_999_999_999);
  });

  it("accepts zero rates, fractional quantities, and amounts at the supported boundary", () => {
    expect(documentAmountIssues({ lines: [line({ qty: 100.25, rate: 0 })] })).toEqual([]);
    expect(
      documentAmountIssues({ lines: [line({ rate: MAX_DOCUMENT_AMOUNT })], taxOn: false }),
    ).toEqual([]);
  });

  it("rejects quantity and rate values with more than 12 integer digits", () => {
    const issues = documentAmountIssues({
      lines: [line({ qty: 1_000_000_000_000, rate: 1_000_000_000_000 })],
    });
    expect(issues.map((issue) => issue.code)).toEqual(expect.arrayContaining([
      "line_qty_limit",
      "line_rate_limit",
      "line_amount_limit",
    ]));
  });

  it("rejects oversized per-line amounts and discounts", () => {
    const issues = documentAmountIssues({
      lines: [line({ qty: 2, rate: 600_000_000_000, discount: 1_000_000_000_000 })],
      taxOn: false,
    });
    expect(issues.map((issue) => issue.code)).toContain("line_amount_limit");
    expect(issues.map((issue) => issue.code)).toContain("line_discount_limit");
  });

  it("checks accumulated subtotal, tax, discount, and grand total across lines", () => {
    const issues = documentAmountIssues({
      lines: [
        line({ rate: 600_000_000_000, taxRate: 100 }),
        line({ rate: 600_000_000_000, taxRate: 100 }),
      ],
      discount: 1_000_000_000_000,
    });
    expect(issues.map((issue) => issue.code)).toEqual([
      "document_discount_limit",
      "document_subtotal_limit",
      "document_tax_limit",
      "document_grand_total_limit",
    ]);
  });
});
