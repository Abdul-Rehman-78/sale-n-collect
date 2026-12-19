import { describe, expect, it } from "vitest";
import { recurringRunInvoiceLinks } from "./invoice-links";

describe("recurringRunInvoiceLinks", () => {
  it("links a generated sale invoice to its page and PDF", () => {
    const links = recurringRunInvoiceLinks({
      invoiceMode: "sale_invoice",
      status: "generated",
      documentId: "doc-1",
      documentNo: "SI-0024",
      collectionInvoiceId: null,
    });
    expect(links).toEqual({
      kind: "sale_invoice",
      viewHref: "/docs/sale_invoice/SI-0024",
      downloadHref: "/api/docs/sale_invoice/SI-0024/invoice-pdf",
    });
  });

  it("links a collection invoice to the inline and download PDF routes", () => {
    const links = recurringRunInvoiceLinks({
      invoiceMode: "collection_receivable",
      status: "generated",
      documentId: null,
      documentNo: "COL-0007",
      collectionInvoiceId: "ci-9",
    });
    expect(links?.viewHref).toBe("/api/collections/invoices/ci-9/pdf?inline=1");
    expect(links?.downloadHref).toBe("/api/collections/invoices/ci-9/pdf");
  });

  it("returns null for failed runs or missing ids", () => {
    expect(
      recurringRunInvoiceLinks({
        invoiceMode: "sale_invoice",
        status: "failed",
        documentId: "d",
        documentNo: "SI-1",
        collectionInvoiceId: null,
      }),
    ).toBeNull();
    expect(
      recurringRunInvoiceLinks({
        invoiceMode: "collection_receivable",
        status: "generated",
        documentId: null,
        documentNo: "",
        collectionInvoiceId: null,
      }),
    ).toBeNull();
    expect(recurringRunInvoiceLinks(null)).toBeNull();
  });
});
