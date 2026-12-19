import "server-only";

import { createHash } from "node:crypto";
import { after } from "next/server";
import { activeInvoiceIdsForReceivable } from "@/lib/collections/active-invoice";
import { renderCollectionInvoiceHtml, type CollectionInvoicePrintData } from "@/lib/collections/invoice-html";
import { collectionInvoiceTemplateSendable, loadCollectionInvoicePrintData } from "@/lib/collections/print-data";
import { cacheMeterHooks } from "@/lib/cpu-meter";
import { renderHtmlToPdf } from "@/lib/invoice-pdf-chromium";
import { getSupabaseServiceRole } from "@/lib/supabase/server";
import {
  COLLECTION_PDF_CACHE_BUCKET,
  scheduleOpportunisticPdfCachePrune,
} from "./pdf-cache-cleanup";
import { resolveBillingDocument } from "./resolve-document";
import { billingDocumentFileName } from "./document-filename";
import { billingBillLabel } from "./render";
import { sourceBillSalesDocumentFor, sourceBillStructureFor } from "./source-bill-label";
import { loadDocumentPdfAttachment } from "@/lib/document-email/send-document-email";
import { billingLabelForSourceTemplate } from "./render";

export type BillingPdfResult =
  | {
      ok: true;
      filename: string;
      content: Buffer;
      documentLabel: string;
      collectionInvoiceId?: string;
      /** Content-addressed `collection-pdf-cache` path for this exact rendered PDF, so a later
       *  WhatsApp inbox view can replay what was actually sent instead of re-rendering live data. */
      pdfCachePath?: string;
    }
  | { ok: false; error: string };

type BillingDocument = Awaited<ReturnType<typeof resolveBillingDocument>>;

const PDF_CACHE_BUCKET = COLLECTION_PDF_CACHE_BUCKET;
const PDF_MEM_CACHE_MAX = 25;
const PDF_MEM_CACHE_TTL_MS = 5 * 60_000;
const pdfMemoryCache = new Map<string, { at: number; content: Buffer }>();
const inFlightPdfReads = new Map<string, Promise<Buffer | null>>();
const inFlightPdfRenders = new Map<string, Promise<Buffer>>();

export function clearBillingPdfCache(): void {
  pdfMemoryCache.clear();
  inFlightPdfReads.clear();
  inFlightPdfRenders.clear();
}

/**
 * Bump when the render output changes for the same HTML (e.g. image handling), so PDFs cached before
 * the change, possibly with broken images, are rendered again instead of being served.
 */
const PDF_RENDER_REVISION = "2";

function pdfCacheKey(tenantId: string, html: string): { key: string; storagePath: string } {
  const hash = createHash("sha256").update(`render-${PDF_RENDER_REVISION}\n`).update(html).digest("hex");
  const storagePath = `${tenantId}/${hash}.pdf`;
  return {
    key: storagePath,
    storagePath,
  };
}

function readMemPdfCache(key: string): Buffer | null {
  const entry = pdfMemoryCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > PDF_MEM_CACHE_TTL_MS) {
    pdfMemoryCache.delete(key);
    return null;
  }
  // LRU bump
  pdfMemoryCache.delete(key);
  pdfMemoryCache.set(key, entry);
  return entry.content;
}

function writeMemPdfCache(key: string, content: Buffer): void {
  pdfMemoryCache.delete(key);
  pdfMemoryCache.set(key, { at: Date.now(), content });
  while (pdfMemoryCache.size > PDF_MEM_CACHE_MAX) {
    pdfMemoryCache.delete(pdfMemoryCache.keys().next().value!);
  }
}

/** The `collection-pdf-cache` storage path a given tenant+html would be cached under. Pure/deterministic. */
export function collectionPdfCacheStoragePath(tenantId: string, html: string): string {
  return pdfCacheKey(tenantId, html).storagePath;
}

/** Reads one exact cached collection-invoice PDF by its `collectionPdfCacheStoragePath`, if still present. */
export async function readCachedCollectionPdfAtPath(storagePath: string): Promise<Buffer | null> {
  const useCache = process.env.VITEST !== "true";
  if (!useCache) {
    return readStoragePdfCache(storagePath);
  }
  const mem = readMemPdfCache(storagePath);
  if (mem) return mem;

  const existing = inFlightPdfReads.get(storagePath);
  if (existing) return existing;

  const promise = readStoragePdfCache(storagePath)
    .then((buf) => {
      if (buf?.length) writeMemPdfCache(storagePath, buf);
      return buf;
    })
    .finally(() => {
      if (inFlightPdfReads.get(storagePath) === promise) {
        inFlightPdfReads.delete(storagePath);
      }
    });
  inFlightPdfReads.set(storagePath, promise);
  return promise;
}

async function readStoragePdfCache(storagePath: string): Promise<Buffer | null> {
  try {
    const { data, error } = await getSupabaseServiceRole().storage.from(PDF_CACHE_BUCKET).download(storagePath);
    if (error || !data) return null;
    const buf = Buffer.from(await data.arrayBuffer());
    return buf.length > 0 ? buf : null;
  } catch {
    return null;
  }
}

function persistStoragePdfCacheAsync(storagePath: string, content: Buffer): void {
  const write = async () => {
    try {
      await getSupabaseServiceRole()
        .storage.from(PDF_CACHE_BUCKET)
        .upload(storagePath, content, { contentType: "application/pdf", upsert: true });
      scheduleOpportunisticPdfCachePrune();
    } catch {
      // Cache write is best-effort and must never fail invoice delivery.
    }
  };
  try {
    after(write);
  } catch {
    void write();
  }
}

/** Stores a rendered PDF at an exact `collection-pdf-cache` path (memory now, storage after the response). */
export function writeCachedCollectionPdfAtPath(storagePath: string, content: Buffer): void {
  if (process.env.VITEST === "true" || !content.length) return;
  writeMemPdfCache(storagePath, content);
  persistStoragePdfCacheAsync(storagePath, content);
}

// Where each collection PDF came from (memory, storage or a Chromium render), so a bulk send can be priced (CPU audit #6).
const memoryPdfMeter = cacheMeterHooks("collection-pdf-memory");
const storagePdfMeter = cacheMeterHooks("collection-pdf-storage");

/** Renders collection HTML to PDF, backed by memory + `collection-pdf-cache` Supabase Storage bucket. */
export async function renderOrReadCachedCollectionPdf(tenantId: string, html: string): Promise<Buffer> {
  const useCache = process.env.VITEST !== "true";
  if (!useCache) {
    return renderHtmlToPdf(html);
  }
  const { key, storagePath } = pdfCacheKey(tenantId, html);
  const mem = readMemPdfCache(key);
  if (mem) {
    memoryPdfMeter.onHit();
    return mem;
  }
  memoryPdfMeter.onMiss();

  const existing = inFlightPdfRenders.get(key);
  if (existing) return existing;

  const promise = (async () => {
    let content = await readStoragePdfCache(storagePath);
    if (content) {
      storagePdfMeter.onHit();
      writeMemPdfCache(key, content);
      return content;
    }
    storagePdfMeter.onMiss();
    content = await renderHtmlToPdf(html);
    if (content.length) {
      writeMemPdfCache(key, content);
      persistStoragePdfCacheAsync(storagePath, content);
    }
    return content;
  })().finally(() => {
    if (inFlightPdfRenders.get(key) === promise) {
      inFlightPdfRenders.delete(key);
    }
  });
  inFlightPdfRenders.set(key, promise);
  return promise;
}

/** Stored collection invoice when one covers this receivable, otherwise the company default structure. */
async function billingCollectionPrintData(args: {
  tenantId: string;
  receivableId: string;
  document: BillingDocument;
  invoiceTemplateId?: string;
}): Promise<{ data: CollectionInvoicePrintData; collectionInvoiceId: string } | null> {
  const override = args.invoiceTemplateId;
  if (args.document.invoiceId) {
    const data = await loadCollectionInvoicePrintData(args.document.invoiceId, args.tenantId, override);
    return data ? { data, collectionInvoiceId: args.document.invoiceId } : null;
  }

  const covered = await activeInvoiceIdsForReceivable(args.receivableId);
  for (const invoiceId of covered) {
    const data = await loadCollectionInvoicePrintData(invoiceId, args.tenantId, override);
    if (data) return { data, collectionInvoiceId: invoiceId };
  }

  return null;
}

/** The source sale's Sales layout, when the company is granted it; otherwise undefined (the stored invoice's layout is used). */
async function sourceLayoutIfSendable(tenantId: string, receivableId: string): Promise<string | undefined> {
  const structure = await sourceBillStructureFor(tenantId, receivableId);
  if (!structure) return undefined;
  return (await collectionInvoiceTemplateSendable(tenantId, structure)) ? structure : undefined;
}

/** Collections invoice-template PDF. Same HTML as Invoice Templates / print. No session cookie. */
export async function loadBillingDocumentPdf(args: {
  tenantId: string;
  receivableId: string;
  partyName: string;
  documentNumber: string;
  documentDate: string;
  companyName: string;
  totalAmount: string;
  dueDate: string;
  balanceAmount: string;
  document?: BillingDocument;
  /** Collection invoice structure. Omitted sends keep the invoice's structure, or the company default. */
  invoiceTemplateId?: string;
  /** Skip re-verifying template grant when already verified once for the batch. */
  templateVerified?: boolean;
}): Promise<BillingPdfResult> {
  const document = args.document ?? await resolveBillingDocument(args.tenantId, args.receivableId, args.documentNumber, args.partyName);
  if (
    args.invoiceTemplateId &&
    !args.templateVerified &&
    !(await collectionInvoiceTemplateSendable(args.tenantId, args.invoiceTemplateId))
  ) {
    return { ok: false, error: "Choose an invoice template." };
  }
  try {
    // A Backup generation or Monthly rental bill sends its own sales invoice (one per month), not a collection invoice.
    const salesBill = await sourceBillSalesDocumentFor(args.tenantId, args.receivableId);
    if (salesBill) {
      const attachment = await loadDocumentPdfAttachment(salesBill.type, salesBill, args.partyName);
      if (!attachment) return { ok: false, error: "Could not generate the sales invoice PDF. Please retry." };
      return {
        ok: true,
        filename: attachment.filename,
        content: attachment.content,
        documentLabel: billingLabelForSourceTemplate(salesBill.invoiceTemplateId) ?? document.documentLabel,
      };
    }
    // Without an explicit layout, the sale the receivable came from picks it (Sales invoice, Backup generation bill, Monthly rental bill).
    const layout = args.invoiceTemplateId ?? await sourceLayoutIfSendable(args.tenantId, args.receivableId);
    const resolved = await billingCollectionPrintData({
      tenantId: args.tenantId,
      receivableId: args.receivableId,
      document,
      invoiceTemplateId: layout,
    });
    if (!resolved) return { ok: false, error: "Generate the collection invoice on Pending Cash List first." };
    const html = renderCollectionInvoiceHtml(resolved.data);
    const content = await renderOrReadCachedCollectionPdf(args.tenantId, html);
    if (!content.length) return { ok: false, error: "Could not generate the collection invoice PDF." };
    // A sales layout names the document; otherwise the source sale's name or "Collection invoice" stands.
    const layoutLabel = billingBillLabel(layout);
    const documentLabel = layoutLabel ?? document.documentLabel;
    return {
      ok: true,
      filename: layoutLabel ? billingDocumentFileName(layoutLabel, args.documentNumber, args.partyName) : document.filename,
      content,
      // The label follows the structure the PDF was printed with (a manual override can change it).
      documentLabel,
      collectionInvoiceId: resolved.collectionInvoiceId,
      pdfCachePath: collectionPdfCacheStoragePath(args.tenantId, html),
    };
  } catch (err) {
    // Full detail goes to the server log; the row keeps only a short reference (error type) for support.
    console.error("[whatsapp-billing] collection PDF failed", {
      tenantId: args.tenantId,
      receivableId: args.receivableId,
      err,
    });
    const kind = err instanceof Error && err.name ? err.name : "Error";
    return { ok: false, error: `Could not generate the collection invoice PDF. Please retry. (Ref: ${kind})` };
  }
}
