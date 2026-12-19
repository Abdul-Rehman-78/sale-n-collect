import { describe, expect, it } from "vitest";
import { validatePurchaseOrderDraft } from "./purchase-order-draft-validation";

const validLine = { description: "Steel bolt", qty: 2, rate: 100, taxRate: 18 };
const validDraft = { partyId: "vendor-a", lines: [validLine], discount: 0, taxOn: true };

describe("Purchase Order draft validation", () => {
  it("requires a vendor and reports blank line rows", () => {
    const issues = validatePurchaseOrderDraft({ ...validDraft, partyId: "", lines: [{ ...validLine, description: "" }] });
    expect(issues.map((issue) => issue.code)).toEqual(["po_draft_vendor", "po_draft_description"]);
  });

  it("requires positive quantities and finite nonnegative rates", () => {
    const issues = validatePurchaseOrderDraft({
      ...validDraft,
      lines: [{ ...validLine, qty: 0 }, { ...validLine, rate: Number.NaN }],
    });
    expect(issues).toContainEqual(expect.objectContaining({ code: "po_draft_qty", lineIndex: 0 }));
    expect(issues).toContainEqual(expect.objectContaining({ code: "po_draft_rate", lineIndex: 1 }));
  });

  it("requires a positive total after tax and discount", () => {
    expect(validatePurchaseOrderDraft({ ...validDraft, lines: [{ ...validLine, rate: 0, taxRate: 0 }] }))
      .toContainEqual(expect.objectContaining({ code: "po_draft_total", field: "grandTotal" }));
    expect(validatePurchaseOrderDraft({ ...validDraft, discount: 236 }))
      .toContainEqual(expect.objectContaining({ code: "po_draft_total", field: "grandTotal" }));
  });

  it("allows a zero-rate line when another line has value", () => {
    const issues = validatePurchaseOrderDraft({
      ...validDraft,
      lines: [{ ...validLine, rate: 0 }, validLine],
    });
    expect(issues).toEqual([]);
  });

  it("requires at least one line and a valid tax percentage", () => {
    expect(validatePurchaseOrderDraft({ ...validDraft, lines: [] }))
      .toContainEqual(expect.objectContaining({ code: "po_draft_lines" }));
    expect(validatePurchaseOrderDraft({ ...validDraft, lines: [{ ...validLine, taxRate: 101 }] }))
      .toContainEqual(expect.objectContaining({ code: "po_draft_tax" }));
  });
});
