import { z } from "zod";
import { lineTotals } from "@/lib/document-totals";
import { DOCUMENT_META } from "@/lib/nav";
import { isSaleImportType } from "@/lib/purchase-import/constants";
import { validatePurchaseOrderDraft } from "@/lib/purchase-order-draft-validation";
import type { ExtractedPurchaseDocument, Item, PurchaseImportReviewedData, PurchaseImportReviewLine } from "@/types/database";

export type ReviewIssue = { id: string; target: string; message: string; blocking: boolean };

const idText = z.string().max(80);
const progressSchema = z.object({
  partyId: idText.nullable(), locationId: idText.nullable(),
  date: z.string().max(32), notes: z.string().max(2000), poNo: z.string().max(2000), deliveryChallanNo: z.string().max(2000),
  discount: z.number().finite().nonnegative(), linkToDocumentId: idText.nullable(),
  duplicateChoice: z.enum(["link", "create_new"]).nullable().optional(), updatedAt: z.string().max(40),
  lines: z.array(z.object({
    itemId: idText, description: z.string().max(500), itemCode: z.string().max(128), hsCode: z.string().max(32), uomCode: z.string().max(32),
    qty: z.number().finite().nonnegative(), rate: z.number().finite().nonnegative(), taxRate: z.number().finite().min(0).max(100),
    sourceLineIndex: z.number().int().nonnegative().optional(),
  })).max(200),
});

export function validateReviewForSave(data: PurchaseImportReviewedData): PurchaseImportReviewedData {
  const result = progressSchema.safeParse(data);
  if (!result.success) throw new Error("Review contains invalid fields or amounts");
  return result.data;
}

export function matchCatalogItem(line: PurchaseImportReviewLine, item: Item): PurchaseImportReviewLine {
  return { ...line, itemId: item.id, itemCode: item.sku, description: item.name, hsCode: line.hsCode || item.hsCode || "" };
}

export function reviewTotals(data: PurchaseImportReviewedData, documentType: string) {
  const totals = lineTotals(
    data.lines.filter((line) => line.description.trim()),
    DOCUMENT_META[documentType]?.taxDefault !== false,
    data.discount,
  );
  return { subtotal: totals.subtotal, taxAmount: totals.taxAmount, discount: data.discount, grandTotal: totals.grandTotal };
}

function validDate(date: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
}

export function reviewIssues(data: PurchaseImportReviewedData, extracted: ExtractedPurchaseDocument | null | undefined, documentType: string): ReviewIssue[] {
  const issues: ReviewIssue[] = [];
  const add = (id: string, target: string, message: string, blocking = true) => issues.push({ id, target, message, blocking });
  if (!data.linkToDocumentId) {
    if (!data.partyId?.trim()) add("vendor", "import-vendor", isSaleImportType(documentType) ? "Select a customer" : "Select a vendor");
    if (!validDate(data.date)) add("date", "import-review-date", "Choose a valid document date");
    if (!data.lines.length) add("lines", "import-lines", "Add at least one line item");
    data.lines.forEach((line, index) => {
      if (!line.description.trim() || !Number.isFinite(line.qty) || line.qty <= 0 || !Number.isFinite(line.rate) || line.rate < 0 || !Number.isFinite(line.taxRate) || line.taxRate < 0 || line.taxRate > 100) {
        add(`line-${index}`, `import-line-${index}`, `Line ${index + 1}: add a description, positive quantity, and valid rate and tax`);
      }
    });
    if (!Number.isFinite(data.discount) || data.discount < 0) add("discount", "import-discount", "Enter a valid discount");
  }
  data.lines.forEach((line, index) => {
    const source = line.sourceLineIndex == null ? undefined : extracted?.lines[line.sourceLineIndex];
    if (source?.amount != null && Number.isFinite(source.amount) && Math.abs(line.qty * line.rate - source.amount) > 1) {
      add(`source-line-${index}`, `import-line-${index}`, `Line ${index + 1}: quantity × rate differs from the PDF amount`, false);
    }
  });
  const totals = reviewTotals(data, documentType);
  const comparisons = [["subtotal", totals.subtotal, "Subtotal"], ["taxAmount", totals.taxAmount, "Sales tax"], ["discount", totals.discount, "Discount"], ["grandTotal", totals.grandTotal, "Grand total"]] as const;
  for (const [key, value, label] of comparisons) {
    const source = extracted?.[key];
    if (source != null && Number.isFinite(source) && Math.abs(value - source) > 1) add(key === "grandTotal" ? "grand-total" : key === "discount" ? "discount-total" : key, "import-totals", `${label} differs from the PDF by Rs. ${Math.abs(value - source).toLocaleString("en-PK", { maximumFractionDigits: 2 })}`, false);
  }
  if (documentType === "purchase_order" && !data.linkToDocumentId) {
    const totalIssue = validatePurchaseOrderDraft({
      partyId: data.partyId,
      lines: data.lines,
      discount: data.discount,
      taxOn: DOCUMENT_META[documentType]?.taxDefault !== false,
    }).find((issue) => issue.code === "po_draft_total");
    if (totalIssue) add("po-draft-total", "import-totals", totalIssue.message);
  }
  return issues;
}

/** Old saved reviews did not retain source indexes. Associate only an unambiguous match. */
export function restoreSourceAssociations(data: PurchaseImportReviewedData, source: ExtractedPurchaseDocument | null): PurchaseImportReviewedData {
  return { ...data, lines: data.lines.map((line) => {
    if (line.sourceLineIndex != null || !source) return line;
    const matches = source.lines.map((original, index) => ({ original, index })).filter(({ original }) => original.description === line.description && (original.itemCode || "") === line.itemCode);
    return matches.length === 1 ? { ...line, sourceLineIndex: matches[0].index } : line;
  }) };
}
