import { headerDiscountExceedsSubtotal, lineTotals } from "@/lib/document-totals";
import type { FbrValidationIssue } from "@/lib/fbr-validation";

type PurchaseOrderDraftLine = {
  description?: string | null;
  qty?: number;
  rate?: number;
  taxRate?: number;
  furtherTax?: number;
  extraTax?: number;
  fedPayable?: number;
  discount?: number;
};

export function validatePurchaseOrderDraft(input: {
  partyId?: string | null;
  lines: readonly PurchaseOrderDraftLine[];
  discount?: number;
  taxOn: boolean;
}): FbrValidationIssue[] {
  const issues: FbrValidationIssue[] = [];
  if (!input.partyId?.trim()) {
    issues.push({ code: "po_draft_vendor", field: "partyId", message: "Select a vendor before saving this Purchase Order draft." });
  }
  if (!input.lines.length) {
    issues.push({ code: "po_draft_lines", field: "lines", message: "Add at least one item before saving this Purchase Order draft." });
  }

  let hasInvalidLine = false;
  input.lines.forEach((line, lineIndex) => {
    if (!line.description?.trim()) {
      hasInvalidLine = true;
      issues.push({ code: "po_draft_description", field: "productDescription", lineIndex, message: `Line ${lineIndex + 1}: add an item description before saving this Purchase Order draft.` });
    }
    if (!Number.isFinite(line.qty) || (line.qty ?? 0) <= 0) {
      hasInvalidLine = true;
      issues.push({ code: "po_draft_qty", field: "qty", lineIndex, message: `Line ${lineIndex + 1}: enter a quantity greater than zero.` });
    }
    if (!Number.isFinite(line.rate) || (line.rate ?? -1) < 0) {
      hasInvalidLine = true;
      issues.push({ code: "po_draft_rate", field: "rate", lineIndex, message: `Line ${lineIndex + 1}: enter a valid nonnegative rate.` });
    }
    if (!Number.isFinite(line.taxRate) || (line.taxRate ?? -1) < 0 || (line.taxRate ?? 101) > 100) {
      hasInvalidLine = true;
      issues.push({ code: "po_draft_tax", field: "taxRate", lineIndex, message: `Line ${lineIndex + 1}: enter a valid tax percentage.` });
    }
  });

  const discount = input.discount ?? 0;
  const invalidDiscount = !Number.isFinite(discount) || discount < 0;
  if (invalidDiscount) {
    issues.push({ code: "po_draft_discount", field: "discount", message: "Enter a valid document discount." });
  } else if (input.lines.length && !hasInvalidLine) {
    const totals = lineTotals([...input.lines], input.taxOn, discount);
    if (!Number.isFinite(totals.grandTotal) || totals.grandTotal <= 0) {
      issues.push({ code: "po_draft_total", field: "grandTotal", message: "Purchase Order draft total must be greater than Rs 0." });
    } else if (headerDiscountExceedsSubtotal(totals.subtotal, discount)) {
      issues.push({ code: "po_draft_discount", field: "discount", message: "Document discount cannot exceed the subtotal." });
    }
  }

  return issues;
}
