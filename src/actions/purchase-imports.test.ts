import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PurchaseDocumentImport, PurchaseImportReviewedData } from "@/types/database";

const m = vi.hoisted(() => ({
  row: null as PurchaseDocumentImport | null,
  requirePermission: vi.fn(), extract: vi.fn(), saveDocument: vi.fn(),
  update: vi.fn(), create: vi.fn(), findDocument: vi.fn(), findItems: vi.fn(), findImports: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/permissions/request-access", () => ({ requireRequestPermission: m.requirePermission, hasRequestPermission: async () => true }));
vi.mock("@/lib/tenant-scope", () => ({ requireTenantId: async () => "tenant" }));
vi.mock("@/actions/documents", () => ({ saveDocument: m.saveDocument }));
vi.mock("@/lib/purchase-import/extract", () => ({ extractPurchaseDocument: m.extract }));
vi.mock("@/lib/purchase-import/review-suggestions", () => ({ vendorSuggestionsFromExtraction: () => [] }));
vi.mock("@/lib/purchase-import/import-rate-guard", () => ({ assertImportRate: async () => {} }));
vi.mock("@/lib/db", () => ({ db: {
  purchaseDocumentImport: { findFirst: async () => m.row, findMany: m.findImports, create: m.create, update: m.update },
  document: { findFirst: m.findDocument, findMany: async () => [] },
  item: { findMany: m.findItems }, location: { findMany: async () => [] }, party: { findFirst: async () => ({ id: "vendor", kind: "vendor" }), findMany: async () => [] },
} }));

import { confirmImportDraft, resetPurchaseImportReview, retryPurchaseImport, savePurchaseImportReview, uploadPurchaseImport } from "./purchase-imports";

const review = (): PurchaseImportReviewedData => ({
  partyId: "vendor", locationId: null, date: "2026-10-07", notes: "", discount: 0, poNo: "", deliveryChallanNo: "", linkToDocumentId: null, updatedAt: "",
  lines: [{ itemId: "", description: "Bolt", itemCode: "B", hsCode: "", uomCode: "pcs", qty: 1, rate: 0, taxRate: 0 }],
});

beforeEach(() => {
  vi.clearAllMocks(); m.requirePermission.mockResolvedValue(undefined);
  m.row = { id: "import", tenantId: "tenant", documentType: "purchase_invoice", fileName: "invoice.pdf", fileSize: 3, mimeType: "application/pdf", storagePath: "", fileData: "cGRm", extractedData: { lines: [], provider: "test", readMode: "text", pagesSkipped: 0, validationFlags: [] }, reviewedData: review(), extractionStatus: "needs_review", extractionError: "", documentId: null, createdAt: "", updatedAt: "" };
  m.update.mockImplementation(async ({ data }) => { Object.assign(m.row!, data); return m.row; });
  m.create.mockImplementation(async ({ data }) => { m.row = data; return data; });
  m.findDocument.mockResolvedValue({ id: "doc", number: "PI-0001", type: "purchase_invoice" });
  m.saveDocument.mockResolvedValue({ ok: true, id: "doc", number: "PI-0001" });
  m.extract.mockResolvedValue(m.row.extractedData);
  m.findItems.mockResolvedValue([]); m.findImports.mockResolvedValue([]);
});

describe("purchase import actions", () => {
  it("saves an incomplete review and returns the saved timestamp", async () => {
    const data = review(); data.partyId = null; data.lines = []; data.date = "";
    const result = await savePurchaseImportReview("import", data);
    expect(result).toMatchObject({ ok: true, savedAt: expect.any(String) });
    expect(m.row?.reviewedData?.lines).toEqual([]);
  });
  it.each(["save", "reset", "retry"])("rejects %s on a linked import", async (action) => {
    m.row!.documentId = "doc"; m.row!.extractionStatus = "linked";
    const call = action === "save" ? savePurchaseImportReview("import", review()) : action === "reset" ? resetPurchaseImportReview("import") : retryPurchaseImport("import");
    await expect(call).rejects.toThrow(/linked|draft/i);
    expect(m.update).not.toHaveBeenCalled();
  });
  it("returns a persisted extraction failure with a resumable URL", async () => {
    m.extract.mockRejectedValue(new Error("Provider unavailable"));
    const data = new FormData(); data.set("documentType", "purchase_invoice"); data.set("file", new File(["pdf"], "invoice.pdf", { type: "application/pdf" }));
    expect(await uploadPurchaseImport(data)).toMatchObject({ ok: false, id: expect.any(String), href: expect.stringContaining("/purchases/import/"), error: "Provider unavailable" });
    const sale = new FormData(); sale.set("documentType", "sale_invoice"); sale.set("file", new File(["pdf"], "sale.pdf", { type: "application/pdf" }));
    expect(await uploadPurchaseImport(sale)).toMatchObject({ ok: false, href: expect.stringContaining("/sales/import/"), error: "Provider unavailable" });
    expect(m.row?.extractionStatus).toBe("failed");
  });
  it("rejects invalid dates and quantities before creating a draft", async () => {
    m.row!.reviewedData!.date = "2026-02-30";
    await expect(confirmImportDraft("import")).rejects.toThrow(/date/i);
    m.row!.reviewedData!.date = "2026-10-07"; m.row!.reviewedData!.lines[0].qty = 0;
    await expect(confirmImportDraft("import")).rejects.toThrow(/quantity/i);
    expect(m.saveDocument).not.toHaveBeenCalled();
  });
  it("rejects a catalog item outside this company before creating a draft", async () => {
    m.row!.reviewedData!.lines[0].itemId = "other-company-item";
    await expect(confirmImportDraft("import")).rejects.toThrow(/catalog|company/i);
    expect(m.saveDocument).not.toHaveBeenCalled();
  });
  it("passes a stable import creation identity to the draft pipeline", async () => {
    await confirmImportDraft("import");
    expect(m.saveDocument.mock.calls[0][0]).toMatchObject({ sourceImportId: "import" });
  });
  it("passes two lines with the same catalog itemId without collapsing", async () => {
    const sharedId = "catalog-item-1";
    m.findItems.mockResolvedValue([{ id: sharedId }]);
    m.row!.reviewedData!.lines = [
      { itemId: sharedId, description: "Bolt A", itemCode: "B", hsCode: "", uomCode: "pcs", qty: 1, rate: 100, taxRate: 18 },
      { itemId: sharedId, description: "Bolt B", itemCode: "B", hsCode: "", uomCode: "pcs", qty: 2, rate: 200, taxRate: 0 },
    ];
    await confirmImportDraft("import");
    expect(m.saveDocument.mock.calls[0][0].lines).toHaveLength(2);
    expect(m.saveDocument.mock.calls[0][0].lines).toEqual([
      expect.objectContaining({ itemId: sharedId, qty: 1, rate: 100, taxRate: 18 }),
      expect.objectContaining({ itemId: sharedId, qty: 2, rate: 200, taxRate: 0 }),
    ]);
  });
  it("keeps zero prices and tax when creating the draft", async () => {
    await confirmImportDraft("import");
    expect(m.saveDocument.mock.calls[0][0].lines[0]).toMatchObject({ rate: 0, taxRate: 0 });
  });
  it("returns the same linked draft on repeated confirmation", async () => {
    await confirmImportDraft("import");
    expect(await confirmImportDraft("import")).toMatchObject({ documentId: "doc", number: "PI-0001" });
    expect(m.saveDocument).toHaveBeenCalledTimes(1);
  });
  it("links the matched duplicate without requiring a replacement vendor or lines", async () => {
    m.findImports.mockResolvedValue([{ ...m.row, id: "prior", documentId: "doc", extractionStatus: "linked" }]);
    Object.assign(m.row!.reviewedData!, { linkToDocumentId: "doc", partyId: null, date: "", lines: [] });
    expect(await confirmImportDraft("import")).toMatchObject({ documentId: "doc" });
    expect(m.saveDocument).not.toHaveBeenCalled();
    expect(m.row?.extractionStatus).toBe("linked");
  });
  it("requires an explicit decision before creating a separate duplicate draft", async () => {
    m.findImports.mockResolvedValue([{ ...m.row, id: "prior", documentId: "doc", extractionStatus: "linked" }]);
    await expect(confirmImportDraft("import")).rejects.toThrow(/draft already exists/i);
    m.row!.reviewedData!.duplicateChoice = "create_new";
    expect(await confirmImportDraft("import")).toMatchObject({ documentId: "doc" });
    expect(m.saveDocument).toHaveBeenCalledTimes(1);
  });
  it("keeps failed retries accessible and refuses retry without a source file", async () => {
    m.row!.extractionStatus = "failed"; m.extract.mockRejectedValue(new Error("Provider unavailable"));
    expect(await retryPurchaseImport("import")).toMatchObject({ ok: false, id: "import", href: "/purchases/import/import", error: "Provider unavailable" });
    m.row!.fileData = "";
    await expect(retryPurchaseImport("import")).rejects.toThrow(/missing/i);
  });
  it("requires server permissions before saving", async () => {
    m.requirePermission.mockRejectedValue(new Error("Permission denied"));
    await expect(savePurchaseImportReview("import", review())).rejects.toThrow("Permission denied");
    expect(m.update).not.toHaveBeenCalled();
  });
});
