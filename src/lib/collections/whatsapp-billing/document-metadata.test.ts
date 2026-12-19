import { describe, expect, it } from "vitest";
import { billingDocumentMetadata } from "./document-metadata";
import type { CollectionInvoice } from "@/types/database";

describe("billing attachment metadata", () => {
  const invoice = (id: string, invoiceNo: string, status = "final", mergedIntoId: string | null = null) =>
    ({ id, invoiceNo, status, mergedIntoId } as CollectionInvoice);

  it("chooses the latest usable collection invoice, ignoring merged and void invoices", () => {
    expect(billingDocumentMetadata("RCV-1", "Noor / Sons", [
      invoice("merged", "COL-3", "ready", "other"), invoice("void", "COL-2", "void"), invoice("valid", "COL-1"),
    ])).toEqual({ invoiceId: "valid", documentNumber: "COL-1", documentLabel: "Collection invoice", filename: "Collection_invoice_COL-1_Noor_Sons.pdf" });
  });

  it("names the document after the bill it was made with", () => {
    const bill = (type: string) => ({ ...invoice("bill", "COL-9"), type } as CollectionInvoice);
    expect(billingDocumentMetadata("RCV-1", "Noor", [bill("sales_electricity")]).documentLabel).toBe("Electricity bill");
    expect(billingDocumentMetadata("RCV-1", "Noor", [bill("sales_rental")]).documentLabel).toBe("Monthly rental bill");
    expect(billingDocumentMetadata("RCV-1", "Noor", [bill("sales_standard")]).documentLabel).toBe("Sales invoice");
    expect(billingDocumentMetadata("RCV-1", "Noor", [bill("standard")]).documentLabel).toBe("Collection invoice");
    expect(billingDocumentMetadata("RCV-1", "Noor", [bill("reminder")]).documentLabel).toBe("Collection invoice");
  });

  it("uses the same payment request name when there is no usable invoice", () => {
    expect(billingDocumentMetadata("RCV-1", "Noor", [invoice("merged", "COL-3", "ready", "other")]))
      .toEqual({ invoiceId: null, documentNumber: "RCV-1", documentLabel: "Payment request", filename: "Payment_request_RCV-1_Noor.pdf" });
  });

  it("PDF-013 strips markup and path characters from the PDF filename", () => {
    const meta = billingDocumentMetadata("../etc/passwd", "<script>alert(1)</script>", []);
    expect(meta.filename).toBe("Payment_request_etcpasswd_scriptalert1script.pdf");
    expect(meta.filename).not.toContain("<");
    expect(meta.filename).not.toContain("/");
  });
});
