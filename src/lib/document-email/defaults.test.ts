import { describe, expect, it } from "vitest";
import { defaultTemplateFor } from "@/lib/document-email/defaults";

describe("defaultTemplateFor", () => {
  it("purchase_invoice default is not the sale-invoice subject", () => {
    const pi = defaultTemplateFor("purchase_invoice");
    expect(pi.subject).not.toContain("Invoice {{invoice_number}}");
    expect(pi.subject).toContain("Purchase Invoice {{doc_number}}");
  });
});
