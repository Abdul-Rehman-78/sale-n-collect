import "server-only";

import { renderCollectionInvoiceHtml, type CollectionInvoicePrintData } from "@/lib/collections/invoice-html";
import { loadCollectionInvoicePrintData } from "@/lib/collections/print-data";
import { renderOrReadCachedCollectionPdf } from "@/lib/collections/whatsapp-billing/document-pdf";
import { sourceBillSalesDocumentFor } from "@/lib/collections/whatsapp-billing/source-bill-label";
import { loadDocumentPdfAttachment } from "@/lib/document-email/send-document-email";
import { db } from "@/lib/db";
import { currentTenantId } from "@/lib/tenant-scope";

const MIN_PDF_BYTES = 2_000;

export function collectionInvoicePrintPath(invoiceId: string): string {
  return `/api/collections/invoices/${encodeURIComponent(invoiceId)}/print`;
}

function safeFileSegment(value: string): string {
  return value.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "_").slice(0, 40) || "party";
}

/**
 * Chromium PDF of a collections invoice.
 *
 * Renders the same HTML the print route serves (`renderCollectionInvoiceHtml`) through the shared PDF cache
 * (memory, then the `collection-pdf-cache` bucket, keyed by the HTML hash), as WhatsApp billing does. A
 * repeat view or send of an unchanged invoice skips Chromium, and no print-page request or session cookie
 * is needed. CPU audit #7 (P3): every render of this route was a cold launch of about 2.9 s CPU.
 *
 * Pass `printData` when the caller already loaded it, and `tenantId` when there is no request session.
 */
export async function loadCollectionInvoicePdf(
  invoiceId: string,
  invoiceNo: string,
  partyName: string,
  options?: { tenantId?: string; printData?: CollectionInvoicePrintData },
): Promise<{ filename: string; content: Buffer; contentType: string } | null> {
  try {
    const tenantId = options?.tenantId ?? (await currentTenantId());
    if (!tenantId) {
      console.error("[collections] PDF skipped: no company");
      return null;
    }
    // A Backup generation or Monthly rental bill sends its own sales invoice (one per month), not a collection invoice.
    const linked = await db.collectionInvoice.findFirst({ where: { id: invoiceId }, select: "receivableId" });
    const salesBill = linked?.receivableId ? await sourceBillSalesDocumentFor(tenantId, linked.receivableId) : null;
    if (salesBill) {
      const attachment = await loadDocumentPdfAttachment(salesBill.type, salesBill, partyName);
      return attachment ? { filename: attachment.filename, content: attachment.content, contentType: attachment.contentType } : null;
    }
    const data = options?.printData ?? (await loadCollectionInvoicePrintData(invoiceId, tenantId));
    if (!data) return null;

    const pdf = await renderOrReadCachedCollectionPdf(tenantId, renderCollectionInvoiceHtml(data));
    if (!pdf?.length || pdf.length < MIN_PDF_BYTES) {
      console.error("[collections] PDF render too small", pdf?.length ?? 0);
      return null;
    }
    return {
      filename: `${invoiceNo}_${safeFileSegment(partyName)}.pdf`,
      content: pdf,
      contentType: "application/pdf",
    };
  } catch (err) {
    console.error("[collections] PDF render failed", err);
    return null;
  }
}
