import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadCollectionInvoicePrintData: vi.fn(),
  loadReceivableCollectionPrintData: vi.fn(),
  renderCollectionInvoiceHtml: vi.fn(() => "<html>invoice</html>"),
  renderOrReadCachedCollectionPdf: vi.fn(async (..._args: unknown[]) => Buffer.from("%PDF-collection")),
  readCachedCollectionPdfAtPath: vi.fn(async (..._args: unknown[]) => null as Buffer | null),
  writeCachedCollectionPdfAtPath: vi.fn(),
  activeInvoiceIdsForReceivable: vi.fn(async (..._args: unknown[]) => [] as string[]),
  getDocumentByRoute: vi.fn(),
  loadDocumentPdfAttachment: vi.fn(),
  taxReturnFindFirst: vi.fn(),
  collectionInvoiceFindFirst: vi.fn(),
  partyFindFirst: vi.fn(),
}));

vi.mock("@/lib/collections/print-data", () => ({
  loadCollectionInvoicePrintData: (...args: unknown[]) => mocks.loadCollectionInvoicePrintData(...args),
  loadReceivableCollectionPrintData: (...args: unknown[]) => mocks.loadReceivableCollectionPrintData(...args),
}));

vi.mock("@/lib/collections/invoice-html", () => ({
  renderCollectionInvoiceHtml: () => mocks.renderCollectionInvoiceHtml(),
}));

vi.mock("@/lib/collections/whatsapp-billing/document-pdf", () => ({
  renderOrReadCachedCollectionPdf: (...args: unknown[]) => mocks.renderOrReadCachedCollectionPdf(...args),
  readCachedCollectionPdfAtPath: (...args: unknown[]) => mocks.readCachedCollectionPdfAtPath(...args),
  writeCachedCollectionPdfAtPath: (...args: unknown[]) => mocks.writeCachedCollectionPdfAtPath(...args),
}));

vi.mock("@/lib/collections/whatsapp-billing/source-bill-label", () => ({
  sourceBillSalesDocumentFor: async () => null,
}));
vi.mock("@/lib/collections/active-invoice", () => ({
  activeInvoiceIdsForReceivable: (...args: unknown[]) => mocks.activeInvoiceIdsForReceivable(...args),
}));

vi.mock("@/actions/documents", () => ({
  getDocumentByRoute: (...args: unknown[]) => mocks.getDocumentByRoute(...args),
}));

vi.mock("@/lib/document-email/send-document-email", () => ({
  loadDocumentPdfAttachment: (...args: unknown[]) => mocks.loadDocumentPdfAttachment(...args),
}));

vi.mock("@/lib/tenant-scope", () => ({
  runUnscoped: async <T>(fn: () => Promise<T>) => fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    collectionTaxReturn: {
      findFirst: (...args: unknown[]) => mocks.taxReturnFindFirst(...args),
    },
    collectionInvoice: {
      findFirst: (...args: unknown[]) => mocks.collectionInvoiceFindFirst(...args),
    },
    party: {
      findFirst: (...args: unknown[]) => mocks.partyFindFirst(...args),
    },
  },
}));

import { resolveDynamicInboxAttachmentPdf } from "./dynamic-attachment";

describe("resolveDynamicInboxAttachmentPdf", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("resolves collection_invoice by collectionInvoiceId even when receivable is deleted", async () => {
    mocks.loadCollectionInvoicePrintData.mockResolvedValueOnce({
      invoiceNo: "COL-0168",
      partyName: "Ammar Mughal",
    });

    const res = await resolveDynamicInboxAttachmentPdf({
      tenantId: "tenant-a",
      filename: "COL-0168_ammar_mughal.pdf",
      sourceKind: "collection_invoice",
      sourceRef: {
        collectionInvoiceId: "ci-168",
        receivableId: "rcv-deleted",
        invoiceNo: "COL-0168",
      },
    });

    expect(res).toEqual({
      content: Buffer.from("%PDF-collection"),
      filename: "COL-0168_ammar_mughal.pdf",
      mime: "application/pdf",
    });
    expect(mocks.loadCollectionInvoicePrintData).toHaveBeenCalledWith("ci-168", "tenant-a", undefined);
  });

  it("replays the pinned send-time PDF from cachePath without re-rendering live invoice data", async () => {
    mocks.readCachedCollectionPdfAtPath.mockResolvedValueOnce(Buffer.from("%PDF-sent-snapshot"));

    const res = await resolveDynamicInboxAttachmentPdf({
      tenantId: "tenant-a",
      filename: "COL-0168_ammar_mughal.pdf",
      sourceKind: "collection_invoice",
      sourceRef: {
        collectionInvoiceId: "ci-168",
        invoiceNo: "COL-0168",
        cachePath: "tenant-a/deadbeef.pdf",
      },
    });

    expect(res).toEqual({
      content: Buffer.from("%PDF-sent-snapshot"),
      filename: "COL-0168_ammar_mughal.pdf",
      mime: "application/pdf",
    });
    expect(mocks.readCachedCollectionPdfAtPath).toHaveBeenCalledWith("tenant-a/deadbeef.pdf");
    expect(mocks.loadCollectionInvoicePrintData).not.toHaveBeenCalled();
    expect(mocks.renderOrReadCachedCollectionPdf).not.toHaveBeenCalled();
  });

  it("falls back to live regeneration when the pinned cachePath has been pruned", async () => {
    mocks.readCachedCollectionPdfAtPath.mockResolvedValueOnce(null);
    mocks.loadCollectionInvoicePrintData.mockResolvedValueOnce({
      invoiceNo: "COL-0168",
      partyName: "Ammar Mughal",
    });

    const res = await resolveDynamicInboxAttachmentPdf({
      tenantId: "tenant-a",
      filename: "COL-0168_ammar_mughal.pdf",
      sourceKind: "collection_invoice",
      sourceRef: {
        collectionInvoiceId: "ci-168",
        invoiceNo: "COL-0168",
        cachePath: "tenant-a/pruned.pdf",
      },
    });

    expect(res?.content.toString()).toBe("%PDF-collection");
    expect(mocks.loadCollectionInvoicePrintData).toHaveBeenCalledWith("ci-168", "tenant-a", undefined);
  });

  it("resolves collection_tax_return scoped by tenantId", async () => {
    mocks.taxReturnFindFirst.mockResolvedValueOnce({
      tenantId: "tenant-a",
      fileName: "return.pdf",
      fileData: Buffer.from("%PDF-tax-return").toString("base64"),
    });

    const res = await resolveDynamicInboxAttachmentPdf({
      tenantId: "tenant-a",
      filename: "",
      sourceKind: "collection_tax_return",
      sourceRef: { receivableId: "rcv-1" },
    });

    expect(res?.content.toString()).toBe("%PDF-tax-return");
    expect(res?.filename).toBe("return.pdf");

    mocks.taxReturnFindFirst.mockResolvedValueOnce({
      tenantId: "tenant-other",
      fileName: "secret.pdf",
      fileData: Buffer.from("%PDF-secret").toString("base64"),
    });

    const blocked = await resolveDynamicInboxAttachmentPdf({
      tenantId: "tenant-a",
      filename: "x.pdf",
      sourceKind: "collection_tax_return",
      sourceRef: { receivableId: "rcv-1" },
    });
    expect(blocked).toBeNull();
  });

  it("rejects cross-tenant erp_document lookups", async () => {
    mocks.getDocumentByRoute.mockResolvedValueOnce({
      id: "doc-1",
      tenantId: "tenant-b",
      number: "SI-001",
      partyId: "party-1",
    });

    const blocked = await resolveDynamicInboxAttachmentPdf({
      tenantId: "tenant-a",
      filename: "SI-001.pdf",
      sourceKind: "erp_document",
      sourceRef: { documentType: "sale_invoice", documentId: "doc-1" },
    });
    expect(blocked).toBeNull();
    expect(mocks.loadDocumentPdfAttachment).not.toHaveBeenCalled();

    mocks.getDocumentByRoute.mockResolvedValueOnce({
      id: "doc-2",
      tenantId: "tenant-a",
      number: "SI-002",
      partyId: "party-1",
    });
    mocks.loadDocumentPdfAttachment.mockResolvedValueOnce({
      filename: "SI-002_Noor.pdf",
      content: Buffer.from("%PDF-erp"),
    });

    const ok = await resolveDynamicInboxAttachmentPdf({
      tenantId: "tenant-a",
      filename: "SI-002_Noor.pdf",
      sourceKind: "erp_document",
      sourceRef: { documentType: "sale_invoice", documentId: "doc-2", partyName: "Noor" },
    });
    expect(ok?.content.toString()).toBe("%PDF-erp");
  });

  it("serves a stored erp_document PDF without rendering again, and stores a fresh render", async () => {
    const doc = { id: "doc-3", tenantId: "tenant-a", number: "SI-003", partyId: "", updatedAt: "2026-11-27T10:00:00Z" };
    mocks.getDocumentByRoute.mockResolvedValue(doc);
    mocks.readCachedCollectionPdfAtPath.mockResolvedValueOnce(Buffer.from("%PDF-stored"));
    const hit = await resolveDynamicInboxAttachmentPdf({
      tenantId: "tenant-a",
      filename: "SI-003.pdf",
      sourceKind: "erp_document",
      sourceRef: { documentType: "sale_invoice", documentId: "doc-3", partyName: "Noor" },
    });
    expect(hit?.content.toString()).toBe("%PDF-stored");
    expect(mocks.loadDocumentPdfAttachment).not.toHaveBeenCalled();

    mocks.loadDocumentPdfAttachment.mockResolvedValueOnce({ filename: "SI-003.pdf", content: Buffer.from("%PDF-fresh") });
    const miss = await resolveDynamicInboxAttachmentPdf({
      tenantId: "tenant-a",
      filename: "SI-003.pdf",
      sourceKind: "erp_document",
      sourceRef: { documentType: "sale_invoice", documentId: "doc-3", partyName: "Noor" },
    });
    expect(miss?.content.toString()).toBe("%PDF-fresh");
    const [path] = mocks.writeCachedCollectionPdfAtPath.mock.calls[0] as [string];
    expect(path.startsWith("tenant-a/erp-doc-")).toBe(true);
  });
});
