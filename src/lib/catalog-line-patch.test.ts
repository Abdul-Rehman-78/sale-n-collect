import { describe, expect, it } from "vitest";
import { catalogCreateRates, catalogLinePatch, catalogRateModeForDocument, queuesCatalogSyncForDocument } from "./catalog-line-patch";

const item = { sku: "SKU-1", hsCode: "0101.2100", saleRate: 5000, purchaseRate: 0, taxRate: 0 };

describe("catalogLinePatch", () => {
  it("keeps a catalog tax of 0%", () => {
    expect(catalogLinePatch(item, { taxRate: 18 }, true, "sale")).toMatchObject({
      taxRate: 0,
      rateDesc: "0%",
      rate: 5000,
    });
  });

  it("uses a zero purchase rate and does not fall back to the sale price", () => {
    expect(catalogLinePatch(item, { taxRate: 18 }, true, "purchase").rate).toBe(0);
  });

  it("zeros tax when the document is non-tax", () => {
    expect(catalogLinePatch({ ...item, taxRate: 18 }, { taxRate: 18 }, false, "sale")).toMatchObject({
      taxRate: 0,
      rateDesc: "0%",
    });
  });

  it("keeps the line tax when the catalog tax is missing", () => {
    expect(catalogLinePatch({ ...item, taxRate: Number.NaN }, { taxRate: 5, hsCode: "9999.0000" }, true, "sale")).toMatchObject({
      taxRate: 5,
      rateDesc: "5%",
      hsCode: "0101.2100",
    });
  });

  it("writes a new purchase line's rate as cost and leaves the sale price at zero", () => {
    expect(catalogCreateRates(80, "purchase")).toEqual({ saleRate: 0, purchaseRate: 80 });
    expect(catalogCreateRates(80, "sale")).toEqual({ saleRate: 80, purchaseRate: 0 });
    expect(catalogRateModeForDocument("purchase_invoice")).toBe("purchase");
    expect(catalogRateModeForDocument("goods_receipt")).toBe("purchase");
    expect(catalogRateModeForDocument("sale_order")).toBe("sale");
  });

  it("queues catalog sync only for sale invoices", () => {
    expect(queuesCatalogSyncForDocument("sale_invoice", true)).toBe(true);
    expect(queuesCatalogSyncForDocument("purchase_invoice", true)).toBe(false);
    expect(queuesCatalogSyncForDocument("sale_invoice", false)).toBe(false);
  });
});
