import "server-only";
import type { ExtractedPurchaseDocument, ExtractedPurchaseLine } from "@/types/database";
import type { DocumentImportType } from "@/lib/purchase-import/constants";
import {
  PURCHASE_IMPORT_EXTRACT_WALL_MS,
  PURCHASE_IMPORT_PDF_MIME,
  PURCHASE_IMPORT_VISION_MAX_PAGES,
  isPurchaseImportImageMime,
} from "@/lib/purchase-import/constants";
import { classifyPurchasePdf } from "@/lib/purchase-import/classify-pdf";
import {
  countUsableLines,
  hasUsableExtraction,
  toExtractionResult,
  type ExtractionResult,
  type PurchaseImportReadMode,
} from "@/lib/purchase-import/extraction-result";
import {
  buildPurchaseImportSourceUrl,
  redactForLogs,
  runPurchaseImportProviderChain,
} from "@/lib/purchase-import/invoke";
import { resolvePurchaseImportChain } from "@/lib/llm/config/resolve-purchase-import-chain";

export type PurchaseImportExtractContext = {
  importId: string;
  tenantId: string;
};

function normalizeLine(line: Partial<ExtractedPurchaseLine>): ExtractedPurchaseLine {
  const qty = Number(line.qty) || 0;
  const rate = Number(line.rate) || 0;
  const amount = Number(line.amount) || qty * rate;
  return {
    description: String(line.description || "").trim(),
    itemCode: String(line.itemCode || "").trim(),
    hsCode: String(line.hsCode || "").trim(),
    uomCode: String(line.uomCode || "pcs").trim() || "pcs",
    qty,
    rate,
    taxRate: Number(line.taxRate) || 0,
    amount,
  };
}

export function normalizeExtracted(data: Partial<ExtractedPurchaseDocument>): ExtractedPurchaseDocument {
  const rawLines = Array.isArray(data.lines) ? data.lines : [];
  const lines = rawLines.map((line) => normalizeLine(line)).filter((line) => line.description.length > 0);
  const alias = data as Partial<ExtractedPurchaseDocument> & {
    customerName?: string;
    customerNtn?: string;
    customerStrn?: string;
    customerAddress?: string;
  };
  return {
    vendorName: String(data.vendorName || alias.customerName || "").trim(),
    vendorNtn: String(data.vendorNtn || alias.customerNtn || "").trim(),
    vendorStrn: String(data.vendorStrn || alias.customerStrn || "").trim(),
    vendorAddress: String(data.vendorAddress || alias.customerAddress || "").trim(),
    documentNumber: String(data.documentNumber || "").trim(),
    documentDate: String(data.documentDate || "").trim(),
    dueDate: String(data.dueDate || "").trim(),
    poNumber: String(data.poNumber || "").trim(),
    deliveryChallan: String(data.deliveryChallan || "").trim(),
    notes: String(data.notes || "").trim(),
    subtotal: Number(data.subtotal) || 0,
    taxAmount: Number(data.taxAmount) || 0,
    discount: Number(data.discount) || 0,
    grandTotal: Number(data.grandTotal) || 0,
    lines,
    extractionSource: data.extractionSource,
    firecrawlMarkdown: data.firecrawlMarkdown,
  };
}

function pagesSkippedFor(pageCount: number) {
  return pageCount > PURCHASE_IMPORT_VISION_MAX_PAGES ? pageCount - PURCHASE_IMPORT_VISION_MAX_PAGES : 0;
}

function withWallClock<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("extract_wall_timeout")), ms);
    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

async function runChainForMode(
  tenantId: string,
  readMode: PurchaseImportReadMode,
  fileBytes: Buffer,
  documentType: DocumentImportType,
  layoutText: string,
  pageCount: number,
  context: PurchaseImportExtractContext,
  sourceMimeType: string,
) {
  const capability = readMode === "text" ? "purchase_import_text" : "purchase_import_vision";
  const chain = await resolvePurchaseImportChain(tenantId, capability);
  if (!chain.length) {
    throw new Error("No AI providers are configured for purchase import.");
  }

  const sourceUrl = buildPurchaseImportSourceUrl(context);
  const { provider, result } = await runPurchaseImportProviderChain(chain, {
    readMode,
    documentType,
    fileBytes,
    sourceMimeType,
    layoutText,
    pageCount,
    sourceUrl,
  });

  const normalized = normalizeExtracted(result.partial);
  return { normalized, provider, readMode };
}

export async function extractPurchaseDocument(
  fileBytes: Buffer,
  documentType: DocumentImportType,
  context: PurchaseImportExtractContext,
  sourceMimeType: string = PURCHASE_IMPORT_PDF_MIME,
): Promise<ExtractionResult> {
  const work = async () => {
    if (isPurchaseImportImageMime(sourceMimeType)) {
      const attempt = await runChainForMode(
        context.tenantId,
        "vision",
        fileBytes,
        documentType,
        "",
        1,
        context,
        sourceMimeType,
      );
      if (!hasUsableExtraction(attempt.normalized)) {
        throw new Error("usable_extraction_missing");
      }
      return toExtractionResult(attempt.normalized, {
        readMode: "vision",
        provider: attempt.provider,
        pagesSkipped: 0,
      });
    }

    const classification = await classifyPurchasePdf(fileBytes);
    const pageCount = classification.pageCount;
    const pagesSkipped = pagesSkippedFor(pageCount);
    let readMode = classification.initialMode;

    let attempt = await runChainForMode(
      context.tenantId,
      readMode,
      fileBytes,
      documentType,
      classification.layoutText,
      pageCount,
      context,
      sourceMimeType,
    );

    if (readMode === "text" && countUsableLines(attempt.normalized) < 2) {
      readMode = "vision";
      attempt = await runChainForMode(
        context.tenantId,
        "vision",
        fileBytes,
        documentType,
        classification.layoutText,
        pageCount,
        context,
        sourceMimeType,
      );
    }

    if (!hasUsableExtraction(attempt.normalized)) {
      throw new Error("usable_extraction_missing");
    }

    return toExtractionResult(attempt.normalized, {
      readMode: attempt.readMode,
      provider: attempt.provider,
      pagesSkipped,
    });
  };

  try {
    return await withWallClock(work(), PURCHASE_IMPORT_EXTRACT_WALL_MS);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Extraction failed";
    console.error("[purchase-import] extract failed", redactForLogs(message));
    throw new Error("Could not extract this file. Try again or upload a clearer scan or photo.");
  }
}
