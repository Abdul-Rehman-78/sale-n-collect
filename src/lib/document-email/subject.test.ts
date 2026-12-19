import { describe, expect, it } from "vitest";
import { buildSmartEmailSubject } from "@/lib/document-email/subject";

describe("buildSmartEmailSubject", () => {
  const ctx = {
    company_name: "Mia Arabia",
    invoice_number: "SI-0001",
    doc_number: "SI-0001",
    total_amount: "Rs 1,010,459",
    po_number: "",
    dc_number: "",
  };

  it("prioritizes PO in subject", () => {
    expect(
      buildSmartEmailSubject(ctx, { number: "SI-0001", poNo: "1256347899", deliveryChallanNo: "dc89" })
    ).toBe("Invoice SI-0001 against PO 1256347899 / DC dc89 – Rs 1,010,459");
  });

  it("falls back to company + sales invoice without PO", () => {
    expect(buildSmartEmailSubject(ctx, { number: "SI-0001" })).toBe(
      "Mia Arabia – Sales invoice SI-0001 (Rs 1,010,459)"
    );
  });
});
