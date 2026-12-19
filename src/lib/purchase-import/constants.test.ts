import { describe, expect, it } from "vitest";
import { documentImportHref, filterPurchaseSideImports, isDocumentImportType } from "@/lib/purchase-import/constants";

describe("document import sides", () => {
  it("keeps sale and purchase document types as import types", () => {
    for (const type of ["sale_quotation", "sale_order", "delivery_challan", "sale_invoice", "purchase_order", "goods_receipt", "purchase_invoice"]) {
      expect(isDocumentImportType(type)).toBe(true);
    }
    expect(isDocumentImportType("undetermined")).toBe(false);
  });

  it("resolves module-wise import tab URLs for sales and purchase document types", () => {
    expect(documentImportHref("sale_invoice")).toBe("/sales/import?tab=sale_invoice");
    expect(documentImportHref("sale_order")).toBe("/sales/import?tab=sale_order");
    expect(documentImportHref("delivery_challan")).toBe("/sales/import?tab=delivery_challan");
    expect(documentImportHref("sale_quotation")).toBe("/sales/import?tab=sale_quotation");
    expect(documentImportHref("purchase_invoice")).toBe("/purchases/import?tab=purchase_invoice");
    expect(documentImportHref("purchase_order")).toBe("/purchases/import?tab=purchase_order");
    expect(documentImportHref("goods_receipt")).toBe("/purchases/import?tab=goods_receipt");
    expect(documentImportHref("sale_return")).toBeNull();
    expect(documentImportHref("purchase_return")).toBeNull();
  });

  it("counts only purchase-side rows in the purchase import funnel", () => {
    const rows = filterPurchaseSideImports([
      { documentType: "sale_invoice" },
      { documentType: "sale_quotation" },
      { documentType: "purchase_order" },
      { documentType: "goods_receipt" },
      { documentType: "purchase_invoice" },
    ]);
    expect(rows.map((row) => row.documentType)).toEqual(["purchase_order", "goods_receipt", "purchase_invoice"]);
  });
});
