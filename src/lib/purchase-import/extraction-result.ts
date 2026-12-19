import type { ExtractedPurchaseDocument } from "@/types/database";

export type PurchaseImportReadMode = "text" | "vision";

export type ExtractionValidationFlag =
  | "line_math"
  | "missing_lines"
  | "date_unparsed"
  | "weak_vendor"
  | "pages_skipped";

export type ExtractionResult = ExtractedPurchaseDocument & {
  readMode: PurchaseImportReadMode;
  provider: string;
  pagesSkipped: number;
  validationFlags: ExtractionValidationFlag[];
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function hasUsableExtraction(doc: ExtractedPurchaseDocument): boolean {
  return doc.lines.some((line) => String(line.description ?? "").trim().length > 0);
}

export function countUsableLines(doc: ExtractedPurchaseDocument): number {
  return doc.lines.filter((line) => String(line.description ?? "").trim().length > 0).length;
}

export function computeValidationFlags(
  doc: ExtractedPurchaseDocument,
  pagesSkipped: number
): ExtractionValidationFlag[] {
  const flags: ExtractionValidationFlag[] = [];

  if (!hasUsableExtraction(doc)) {
    flags.push("missing_lines");
  }

  for (const line of doc.lines) {
    const desc = String(line.description ?? "").trim();
    if (!desc) continue;
    const qty = Number(line.qty) || 0;
    const rate = Number(line.rate) || 0;
    const amount = Number(line.amount);
    if (Number.isFinite(amount) && Math.abs(qty * rate - amount) > 1) {
      flags.push("line_math");
      break;
    }
  }

  const date = String(doc.documentDate ?? "").trim();
  if (date && !ISO_DATE.test(date)) {
    flags.push("date_unparsed");
  }

  if (!String(doc.vendorName ?? "").trim() && !String(doc.vendorNtn ?? "").trim()) {
    flags.push("weak_vendor");
  }

  if (pagesSkipped > 0) {
    flags.push("pages_skipped");
  }

  return flags;
}

export function toExtractionResult(
  doc: ExtractedPurchaseDocument,
  meta: {
    readMode: PurchaseImportReadMode;
    provider: string;
    pagesSkipped: number;
  }
): ExtractionResult {
  return {
    ...doc,
    readMode: meta.readMode,
    provider: meta.provider,
    pagesSkipped: meta.pagesSkipped,
    validationFlags: computeValidationFlags(doc, meta.pagesSkipped),
  };
}
