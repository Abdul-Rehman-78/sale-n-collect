import { describe, expect, it } from "vitest";

import { BACKUP_BILL_TEMPLATE_ID, RENTAL_BILL_TEMPLATE_ID, UTILITY_BILL_TEMPLATE_ID } from "@/lib/invoice-templates/utility-bill/config";
import { documentPayableAmount } from "@/lib/invoice-templates/utility-bill/payable-total";

describe("documentPayableAmount", () => {
  it("uses the bill's total payable, which includes income tax, instead of the FBR grand total", () => {
    // Lake City bill: value 193,104 + GST 34,759 + extra 32,828 + further 7,724 = 268,415 (grand total),
    // plus income tax 31,760 = 300,175 payable within the due date.
    const doc = { invoiceTemplateId: UTILITY_BILL_TEMPLATE_ID, grandTotal: 268414.72, totalPayable: 300175 };
    expect(documentPayableAmount(doc)).toBe(300175);
  });

  it("applies to the rental and backup generation bills too", () => {
    expect(documentPayableAmount({ invoiceTemplateId: RENTAL_BILL_TEMPLATE_ID, grandTotal: 45000, totalPayable: 45000 })).toBe(45000);
    expect(documentPayableAmount({ invoiceTemplateId: BACKUP_BILL_TEMPLATE_ID, grandTotal: 1000, totalPayable: 1200 })).toBe(1200);
  });

  it("keeps the grand total for a standard sale invoice even if a total payable is stored", () => {
    expect(documentPayableAmount({ invoiceTemplateId: "standard", grandTotal: 118000, totalPayable: 0 })).toBe(118000);
    expect(documentPayableAmount({ invoiceTemplateId: null, grandTotal: 500, totalPayable: 999 })).toBe(500);
  });

  it("falls back to the grand total for a bill saved before its total payable was stored", () => {
    expect(documentPayableAmount({ invoiceTemplateId: UTILITY_BILL_TEMPLATE_ID, grandTotal: 268415, totalPayable: 0 })).toBe(268415);
    expect(documentPayableAmount({ invoiceTemplateId: UTILITY_BILL_TEMPLATE_ID, grandTotal: 268415, totalPayable: null })).toBe(268415);
  });
});
