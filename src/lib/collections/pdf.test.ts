import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  currentTenantId: vi.fn(),
  loadPrintData: vi.fn(),
  renderHtml: vi.fn(),
  renderCached: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/tenant-scope", () => ({ currentTenantId: m.currentTenantId }));
vi.mock("@/lib/collections/print-data", () => ({ loadCollectionInvoicePrintData: m.loadPrintData }));
vi.mock("@/lib/collections/invoice-html", () => ({ renderCollectionInvoiceHtml: m.renderHtml }));
vi.mock("@/lib/collections/whatsapp-billing/document-pdf", () => ({
  renderOrReadCachedCollectionPdf: m.renderCached,
}));

vi.mock("@/lib/db", () => ({ db: { collectionInvoice: { findFirst: async () => null } } }));
vi.mock("@/lib/collections/whatsapp-billing/source-bill-label", () => ({
  sourceBillSalesDocumentFor: async () => null,
}));
vi.mock("@/lib/document-email/send-document-email", () => ({ loadDocumentPdfAttachment: async () => null }));

import { loadCollectionInvoicePdf } from "./pdf";

const bigPdf = Buffer.alloc(5_000, 1);

describe("loadCollectionInvoicePdf (CPU audit #7, P3)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.currentTenantId.mockResolvedValue("tenant-a");
    m.renderHtml.mockReturnValue("<html>invoice</html>");
    m.renderCached.mockResolvedValue(bigPdf);
  });

  it("renders the print HTML through the shared PDF cache and names the file", async () => {
    const data = { invoiceNo: "COL-1" };
    const pdf = await loadCollectionInvoicePdf("inv-1", "COL-1", "Acme & Sons!", { printData: data as never });
    expect(m.loadPrintData).not.toHaveBeenCalled();
    expect(m.renderCached).toHaveBeenCalledWith("tenant-a", "<html>invoice</html>");
    expect(pdf?.filename).toBe("COL-1_Acme_Sons.pdf");
    expect(pdf?.contentType).toBe("application/pdf");
  });

  it("uses the tenant passed by the caller when there is no request session", async () => {
    m.loadPrintData.mockResolvedValue({ invoiceNo: "COL-2" });
    await loadCollectionInvoicePdf("inv-2", "COL-2", "Party", { tenantId: "tenant-b" });
    expect(m.currentTenantId).not.toHaveBeenCalled();
    expect(m.loadPrintData).toHaveBeenCalledWith("inv-2", "tenant-b");
    expect(m.renderCached).toHaveBeenCalledWith("tenant-b", "<html>invoice</html>");
  });

  it("returns null when the invoice is missing, the company is unknown, or the PDF is too small", async () => {
    m.loadPrintData.mockResolvedValueOnce(null);
    expect(await loadCollectionInvoicePdf("x", "n", "p")).toBeNull();

    m.currentTenantId.mockResolvedValueOnce(null);
    expect(await loadCollectionInvoicePdf("x", "n", "p")).toBeNull();

    m.loadPrintData.mockResolvedValueOnce({ invoiceNo: "n" });
    m.renderCached.mockResolvedValueOnce(Buffer.alloc(10));
    expect(await loadCollectionInvoicePdf("x", "n", "p")).toBeNull();
  });
});
