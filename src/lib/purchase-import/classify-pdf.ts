import { extractTextItems, getDocumentProxy, type StructuredTextItem } from "unpdf";
import type { PurchaseImportReadMode } from "@/lib/purchase-import/extraction-result";
import { PURCHASE_IMPORT_CLASSIFY_MS } from "@/lib/purchase-import/constants";

const TABLE_KEYWORDS = ["qty", "quantity", "rate", "amount", "total", "hs", "uom", "ntn"] as const;

export type PdfClassification = {
  initialMode: PurchaseImportReadMode;
  pageCount: number;
  layoutText: string;
};

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("classify_timeout")), ms);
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

export function countMeaningfulCharacters(text: string): number {
  const matches = text.match(/[\p{L}\p{N}]/gu);
  return matches?.length ?? 0;
}

export function controlReplacementRatio(text: string): number {
  if (!text.length) return 0;
  let bad = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (ch === "\uFFFD" || (code < 32 && ch !== "\n" && ch !== "\r" && ch !== "\t")) {
      bad += 1;
    }
  }
  return bad / text.length;
}

function pageTextFromItems(items: StructuredTextItem[]): string {
  const sorted = [...items].sort((a, b) => {
    if (b.y !== a.y) return b.y - a.y;
    return a.x - b.x;
  });
  let out = "";
  for (const item of sorted) {
    const piece = item.str ?? "";
    if (!piece) continue;
    if (out && !out.endsWith("\n") && !out.endsWith(" ")) out += " ";
    out += piece;
    if (item.hasEOL) out += "\n";
  }
  return out;
}

export function pageTableSignals(pageText: string) {
  const lower = pageText.toLowerCase();
  const keywordHits = TABLE_KEYWORDS.filter((word) => lower.includes(word)).length;
  const longNumbers = (pageText.match(/\d{3,}/g) ?? []).length;
  return { keywordHits, longNumbers };
}

export function shouldUseVisionFromPageTexts(pages: string[]): boolean {
  if (!pages.length) return true;

  const documentText = pages.join("\n");
  if (countMeaningfulCharacters(documentText) < 250) return true;

  let densestRatio = 0;
  for (const page of pages) {
    densestRatio = Math.max(densestRatio, controlReplacementRatio(page));
  }
  if (densestRatio > 0.12) return true;

  let bestKeywordHits = 0;
  let bestLongNumbers = 0;
  for (const page of pages) {
    const { keywordHits, longNumbers } = pageTableSignals(page);
    if (
      keywordHits > bestKeywordHits ||
      (keywordHits === bestKeywordHits && longNumbers > bestLongNumbers)
    ) {
      bestKeywordHits = keywordHits;
      bestLongNumbers = longNumbers;
    }
  }

  if (bestKeywordHits < 2 && bestLongNumbers < 6) return true;
  return false;
}

export function layoutSortedTextFromPages(pageItems: StructuredTextItem[][]): string {
  return pageItems.map((items) => pageTextFromItems(items)).join("\n\n");
}

async function classifyPdfInner(pdfBytes: Buffer): Promise<PdfClassification> {
  const pdf = await getDocumentProxy(new Uint8Array(pdfBytes));
  const { totalPages, items } = await extractTextItems(pdf);
  const pageTexts = items.map((page) => pageTextFromItems(page));
  const layoutText = layoutSortedTextFromPages(items);
  const initialMode = shouldUseVisionFromPageTexts(pageTexts) ? "vision" : "text";
  return { initialMode, pageCount: totalPages, layoutText };
}

export async function classifyPurchasePdf(pdfBytes: Buffer): Promise<PdfClassification> {
  try {
    return await withTimeout(classifyPdfInner(pdfBytes), PURCHASE_IMPORT_CLASSIFY_MS);
  } catch {
    return { initialMode: "vision", pageCount: 0, layoutText: "" };
  }
}
