import "server-only";

import { createHash } from "node:crypto";

import { getDocumentByRoute } from "@/actions/documents";
import { activeInvoiceIdsForReceivable } from "@/lib/collections/active-invoice";
import { sourceBillSalesDocumentFor } from "@/lib/collections/whatsapp-billing/source-bill-label";
import { renderCollectionInvoiceHtml, type CollectionInvoicePrintData } from "@/lib/collections/invoice-html";
import {
  loadCollectionInvoicePrintData,
  loadReceivableCollectionPrintData,
} from "@/lib/collections/print-data";
import {
  readCachedCollectionPdfAtPath,
  renderOrReadCachedCollectionPdf,
  writeCachedCollectionPdfAtPath,
} from "@/lib/collections/whatsapp-billing/document-pdf";
import { db } from "@/lib/db";
import { loadDocumentPdfAttachment } from "@/lib/document-email/send-document-email";
import { buildPrintFileName } from "@/lib/document-print";
import { runUnscoped } from "@/lib/tenant-scope";

export type InboxAttachmentSource =
  | {
      kind: "collection_invoice";
      ref: {
        collectionInvoiceId?: string;
        receivableId?: string;
        invoiceTemplateId?: string;
        invoiceNo?: string;
        partyName?: string;
        /** `collection-pdf-cache` path of the exact PDF sent, so the inbox can replay it
         *  instead of re-rendering from the invoice's possibly-since-edited live state. */
        cachePath?: string;
      };
    }
  | {
      kind: "collection_tax_return";
      ref: { receivableId: string };
    }
  | {
      kind: "erp_document";
      ref: { documentType: string; documentId: string; partyName?: string };
    };

type ResolvedDynamicAttachment = {
  content: Buffer;
  filename: string;
  mime: "application/pdf";
};

const DYNAMIC_PDF_CACHE_TTL_MS = 2 * 60_000;
const DYNAMIC_PDF_CACHE_MAX = 15;
const dynamicPdfCache = new Map<string, { at: number; value: ResolvedDynamicAttachment }>();
const inFlightDynamicPdfs = new Map<string, Promise<ResolvedDynamicAttachment | null>>();

function readDynamicPdfCache(key: string): ResolvedDynamicAttachment | null {
  const entry = dynamicPdfCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > DYNAMIC_PDF_CACHE_TTL_MS) {
    dynamicPdfCache.delete(key);
    return null;
  }
  dynamicPdfCache.delete(key);
  dynamicPdfCache.set(key, entry);
  return entry.value;
}

function writeDynamicPdfCache(key: string, value: ResolvedDynamicAttachment): void {
  dynamicPdfCache.delete(key);
  dynamicPdfCache.set(key, { at: Date.now(), value });
  while (dynamicPdfCache.size > DYNAMIC_PDF_CACHE_MAX) {
    dynamicPdfCache.delete(dynamicPdfCache.keys().next().value!);
  }
}

async function cachedDynamicPdf(
  key: string,
  load: () => Promise<ResolvedDynamicAttachment | null>,
): Promise<ResolvedDynamicAttachment | null> {
  if (process.env.VITEST === "true") return load();
  const cached = readDynamicPdfCache(key);
  if (cached) return cached;
  const existing = inFlightDynamicPdfs.get(key);
  if (existing) return existing;
  const promise = load()
    .then((result) => {
      if (result) writeDynamicPdfCache(key, result);
      return result;
    })
    .finally(() => {
      if (inFlightDynamicPdfs.get(key) === promise) {
        inFlightDynamicPdfs.delete(key);
      }
    });
  inFlightDynamicPdfs.set(key, promise);
  return promise;
}

/** True when the attachment points to a pinned send-time PDF snapshot whose bytes are immutable. */
export function isPinnedDynamicAttachment(
  sourceKind: string | null | undefined,
  sourceRef: unknown,
): boolean {
  if (sourceKind?.trim() !== "collection_invoice") return false;
  const ref = asObject(sourceRef);
  return Boolean(asNonEmptyString(ref.cachePath));
}

function asObject(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function asNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function decodeBase64Pdf(raw: string): Buffer {
  const comma = raw.indexOf(",");
  const payload = raw.startsWith("data:") && comma >= 0 ? raw.slice(comma + 1) : raw;
  return Buffer.from(payload, "base64");
}

async function resolveCollectionInvoicePrintDataForPointer(
  tenantId: string,
  ref: Record<string, unknown>,
): Promise<CollectionInvoicePrintData | null> {
  const collectionInvoiceId = asNonEmptyString(ref.collectionInvoiceId);
  const receivableId = asNonEmptyString(ref.receivableId);
  const invoiceTemplateId = asNonEmptyString(ref.invoiceTemplateId);
  const invoiceNo = asNonEmptyString(ref.invoiceNo);

  if (collectionInvoiceId) {
    const data = await loadCollectionInvoicePrintData(collectionInvoiceId, tenantId, invoiceTemplateId);
    if (data) return data;
  }

  if (invoiceNo) {
    const byNo = await runUnscoped(() =>
      db.collectionInvoice.findFirst({ where: { tenantId, invoiceNo } }),
    );
    if (byNo && byNo.tenantId === tenantId && byNo.status !== "void") {
      const data = await loadCollectionInvoicePrintData(byNo.id, tenantId, invoiceTemplateId);
      if (data) return data;
    }
  }

  if (receivableId) {
    const covered = await activeInvoiceIdsForReceivable(receivableId).catch(() => [] as string[]);
    for (const invoiceId of covered) {
      const data = await loadCollectionInvoicePrintData(invoiceId, tenantId, invoiceTemplateId);
      if (data) return data;
    }
    return loadReceivableCollectionPrintData(tenantId, receivableId, invoiceNo ?? "", invoiceTemplateId);
  }

  return null;
}

/** Sale or purchase document as it is stored on the document row, enough to key and render its PDF. */
export type ErpDocumentPdfSource = {
  id: string;
  number: string;
  updatedAt?: string | null;
  invoiceTemplateId?: string | null;
};

/**
 * PDF for an ERP document, shared by the WhatsApp inbox (`erp_document` attachments) and the approval
 * review preview so both show the same bytes. A rendered document is a Chromium launch (about 3 s CPU on
 * a cold instance), and the in-memory cache above does not reach other instances. So the bytes are kept in
 * the PDF cache bucket, keyed by what changes the output (the document's last edit and print template) plus
 * a 12-hour bucket, so company or print-format edits that do not touch the document show up within half a day.
 * Returns null when the document cannot be rendered.
 */
/** Storage path of the stored PDF for one version of a document (its last edit, template and a 12-hour bucket). */
export function erpDocumentPdfCachePath(tenantId: string, documentType: string, doc: ErpDocumentPdfSource): string {
  const stamp = [documentType, doc.id, doc.updatedAt ?? "", doc.invoiceTemplateId ?? "", Math.floor(Date.now() / (12 * 3_600_000))].join("|");
  return `${tenantId}/erp-doc-${createHash("sha256").update(stamp).digest("hex")}.pdf`;
}

export async function resolveErpDocumentPdf(args: {
  tenantId: string;
  documentType: string;
  doc: ErpDocumentPdfSource;
  partyName: string;
  filename: string;
}): Promise<ResolvedDynamicAttachment | null> {
  const cachePath = erpDocumentPdfCachePath(args.tenantId, args.documentType, args.doc);
  const stored = await readCachedCollectionPdfAtPath(cachePath);
  if (stored?.length) {
    return {
      content: stored,
      filename: args.filename.trim() || `${args.doc.number || "document"}.pdf`,
      mime: "application/pdf",
    };
  }
  return renderAndStoreErpDocumentPdf({ ...args, cachePath });
}

/**
 * Renders a document PDF and stores it under `cachePath`, for callers that already know the stored copy
 * is missing. A reviewer opening the PDF while the approval warm-up is still rendering shares that
 * render instead of starting a second Chromium job for the same bytes.
 */
export function renderAndStoreErpDocumentPdf(args: {
  tenantId: string;
  documentType: string;
  doc: ErpDocumentPdfSource;
  partyName: string;
  filename: string;
  cachePath: string;
}): Promise<ResolvedDynamicAttachment | null> {
  const { cachePath, doc } = args;
  const existing = inFlightErpDocPdfs.get(cachePath);
  if (existing) return existing;
  const render = (async (): Promise<ResolvedDynamicAttachment | null> => {
    const attachment = await loadDocumentPdfAttachment(args.documentType, doc, args.partyName);
    if (!attachment?.content.length) return null;
    writeCachedCollectionPdfAtPath(cachePath, attachment.content);
    return {
      content: attachment.content,
      filename: args.filename.trim() || attachment.filename,
      mime: "application/pdf",
    };
  })().finally(() => {
    inFlightErpDocPdfs.delete(cachePath);
  });
  inFlightErpDocPdfs.set(cachePath, render);
  return render;
}

const inFlightErpDocPdfs = new Map<string, Promise<ResolvedDynamicAttachment | null>>();

/**
 * Warms the stored PDF for a posted sale invoice when an approval is requested, so the reviewer's first
 * preview is a stored replay instead of a render. Runs after the response; failures only log.
 */
export async function warmErpDocumentPdf(args: {
  tenantId: string;
  documentType: string;
  documentId: string;
}): Promise<void> {
  const doc = await db.document.findFirst({ where: { id: args.documentId, tenantId: args.tenantId } });
  if (!doc) return;
  const party = doc.partyId ? await db.party.findFirst({ where: { id: doc.partyId } }) : null;
  const partyName = party?.name ?? "";
  await resolveErpDocumentPdf({
    tenantId: args.tenantId,
    documentType: args.documentType,
    doc,
    partyName,
    filename: `${buildPrintFileName(doc.number || "Invoice", partyName)}.pdf`,
  }).catch((error: unknown) => {
    console.error("[erp-document-pdf] warm-up failed", error instanceof Error ? error.message : error);
    return null;
  });
}

/**
 * Resolves a pointer-only `WhatsAppInboxAttachment` (`sourceKind` + `sourceRef`) into PDF bytes on demand,
 * avoiding storing duplicate PDF blobs in the `whatsapp-inbox` bucket.
 */
export async function resolveDynamicInboxAttachmentPdf(args: {
  tenantId: string;
  filename: string;
  sourceKind: string | null | undefined;
  sourceRef: unknown;
}): Promise<ResolvedDynamicAttachment | null> {
  const tenantId = args.tenantId.trim();
  const kind = args.sourceKind?.trim();
  if (!tenantId || !kind) return null;
  const ref = asObject(args.sourceRef);

  if (kind === "collection_invoice") {
    const cachePath = asNonEmptyString(ref.cachePath);
    const pinned =
      cachePath && cachePath.startsWith(`${tenantId}/`)
        ? await readCachedCollectionPdfAtPath(cachePath)
        : null;
    if (pinned?.length) {
      return {
        content: pinned,
        filename: args.filename.trim() || `${asNonEmptyString(ref.invoiceNo) || "invoice"}.pdf`,
        mime: "application/pdf",
      };
    }
    // Backup generation / Monthly rental bills are sent as their sales invoice: re-render that, not the collection invoice.
    const billReceivableId = asNonEmptyString(ref.receivableId);
    const salesBill = billReceivableId ? await sourceBillSalesDocumentFor(tenantId, billReceivableId) : null;
    if (salesBill) {
      const attachment = await loadDocumentPdfAttachment(salesBill.type, salesBill, asNonEmptyString(ref.partyName) ?? "");
      if (!attachment) return null;
      return {
        content: attachment.content,
        filename: args.filename.trim() || attachment.filename,
        mime: "application/pdf",
      };
    }
    // Cache entry pruned (TTL) or never recorded (sent before this pinning existed): fall back
    // to re-rendering from the invoice's current data, which may since have been edited.
    const printData = await resolveCollectionInvoicePrintDataForPointer(tenantId, ref);
    if (!printData) return null;
    const html = renderCollectionInvoiceHtml(printData);
    const content = await renderOrReadCachedCollectionPdf(tenantId, html);
    if (!content.length) return null;
    return {
      content,
      filename: args.filename.trim() || `${printData.invoiceNo || "invoice"}.pdf`,
      mime: "application/pdf",
    };
  }

  if (kind === "collection_tax_return") {
    const receivableId = asNonEmptyString(ref.receivableId);
    if (!receivableId || !db.collectionTaxReturn) return null;
    return cachedDynamicPdf(`tax_return:${tenantId}:${receivableId}`, async () => {
      const row = await runUnscoped(() =>
        db.collectionTaxReturn.findFirst({
          where: { tenantId, receivableId },
          select: "tenantId,fileData,fileName",
        }),
      );
      if (!row || row.tenantId !== tenantId || !row.fileData) return null;
      const content = decodeBase64Pdf(row.fileData);
      if (!content.length) return null;
      return {
        content,
        filename: args.filename.trim() || row.fileName?.trim() || "tax-return.pdf",
        mime: "application/pdf",
      };
    });
  }

  if (kind === "erp_document") {
    const documentType = asNonEmptyString(ref.documentType);
    const documentId = asNonEmptyString(ref.documentId);
    if (!documentType || !documentId) return null;
    return cachedDynamicPdf(`erp_doc:${tenantId}:${documentType}:${documentId}`, async () => {
      const doc = await getDocumentByRoute(documentType, documentId);
      if (!doc || doc.tenantId !== tenantId) return null;
      let partyName = asNonEmptyString(ref.partyName) ?? "";
      if (!partyName && doc.partyId) {
        const party = await db.party.findFirst({ where: { id: doc.partyId } });
        partyName = party?.name ?? "";
      }
      return resolveErpDocumentPdf({
        tenantId,
        documentType,
        doc,
        partyName,
        filename: args.filename,
      });
    });
  }

  return null;
}
