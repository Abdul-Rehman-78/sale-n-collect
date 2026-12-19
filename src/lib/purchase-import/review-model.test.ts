import { describe, expect, it } from "vitest";
import { matchCatalogItem, reviewIssues, reviewTotals, validateReviewForSave } from "./review-model";
import type { Item, PurchaseImportReviewedData } from "@/types/database";

const review = (): PurchaseImportReviewedData => ({
  partyId: "vendor", locationId: null, date: "2026-10-07", notes: "", discount: 10,
  poNo: "", deliveryChallanNo: "", linkToDocumentId: null, updatedAt: "",
  lines: [{ itemId: "", description: "PDF bolt", itemCode: "", hsCode: "", uomCode: "pcs", qty: 2, rate: 100, taxRate: 18, sourceLineIndex: 1 }],
});

describe("purchase import review", () => {
  it("matches a catalog item without replacing the reviewed financial values", () => {
    const line = review().lines[0];
    const matched = matchCatalogItem(line, { id: "item", name: "Bolt", sku: "B-1", purchaseRate: 900, saleRate: 1000, taxRate: 0, hsCode: "7318" } as Item);
    expect(matched).toMatchObject({ itemId: "item", itemCode: "B-1", qty: 2, rate: 100, taxRate: 18, sourceLineIndex: 1, hsCode: "7318" });
    expect(line.itemId).toBe("");
  });

  it("reconciles PDF grand total with tax and discount included", () => {
    const data = review();
    expect(reviewTotals(data, "purchase_invoice")).toEqual({ subtotal: 200, taxAmount: 36, discount: 10, grandTotal: 226 });
    expect(reviewIssues(data, { grandTotal: 226, lines: [] }, "purchase_invoice").some((i) => i.id === "grand-total")).toBe(false);
    expect(reviewIssues(data, { grandTotal: 228, lines: [] }, "purchase_invoice").some((i) => i.id === "grand-total")).toBe(true);
  });

  it("compares the PDF discount separately with the existing one-rupee tolerance", () => {
    const data = review();
    expect(reviewIssues(data, { discount: 12, lines: [] }, "purchase_invoice")).toContainEqual(expect.objectContaining({ id: "discount-total", blocking: false }));
    expect(reviewIssues(data, { discount: 11, lines: [] }, "purchase_invoice")).not.toContainEqual(expect.objectContaining({ id: "discount-total" }));
  });

  it("keeps zero prices and zero tax valid", () => {
    const data = review(); data.discount = 0; data.lines[0].rate = 0; data.lines[0].taxRate = 0;
    expect(reviewTotals(data, "purchase_invoice").grandTotal).toBe(0);
    expect(reviewIssues(data, null, "purchase_invoice").filter((i) => i.blocking)).toEqual([]);
  });

  it("blocks a zero total only when creating a Purchase Order draft", () => {
    const data = review(); data.discount = 0; data.lines[0].rate = 0; data.lines[0].taxRate = 0;
    expect(reviewIssues(data, null, "purchase_order")).toContainEqual(expect.objectContaining({ id: "po-draft-total", target: "import-totals", blocking: true }));
    expect(reviewIssues(data, null, "purchase_invoice")).not.toContainEqual(expect.objectContaining({ id: "po-draft-total" }));
  });

  it("allows incomplete progress saves while blocking incomplete draft creation", () => {
    const data = review(); data.partyId = null; data.date = ""; data.lines = [];
    expect(() => validateReviewForSave(data)).not.toThrow();
    expect(reviewIssues(data, null, "purchase_invoice").filter((i) => i.blocking).map((i) => i.id)).toEqual(["vendor", "date", "lines"]);
    expect(reviewIssues(data, null, "purchase_invoice").find((i) => i.id === "vendor")?.message).toBe("Select a vendor");
    expect(reviewIssues(data, null, "sale_invoice").find((i) => i.id === "vendor")?.message).toBe("Select a customer");
  });

  it("checks real calendar dates and positive quantities", () => {
    const data = review(); data.date = "2026-02-30"; data.lines[0].qty = 0;
    expect(reviewIssues(data, null, "purchase_invoice").filter((i) => i.blocking).map((i) => i.id)).toEqual(["date", "line-0"]);
  });

  it("keeps source warnings attached after another line is deleted, and resolves corrected math", () => {
    const data = review();
    const source = { lines: [{ description: "Deleted", qty: 1, rate: 8, amount: 8 }, { description: "PDF bolt", qty: 2, rate: 100, amount: 240 }] };
    expect(reviewIssues(data, source, "purchase_invoice").find((i) => i.id === "source-line-0")?.target).toBe("import-line-0");
    data.lines[0].rate = 120;
    expect(reviewIssues(data, source, "purchase_invoice").some((i) => i.id === "source-line-0")).toBe(false);
  });

  it("rejects a description that is far beyond a catalog name", () => {
    const data = review();
    data.lines[0].description = "x".repeat(100_000);
    expect(() => validateReviewForSave(data)).toThrow(/invalid fields/i);
  });

  it("allows linking an existing draft without requiring replacement document details", () => {
    const data = review(); data.partyId = null; data.lines = []; data.date = ""; data.linkToDocumentId = "existing";
    expect(reviewIssues(data, null, "purchase_invoice").filter((i) => i.blocking)).toEqual([]);
  });
});
