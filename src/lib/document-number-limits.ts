import { lineTotals } from "@/lib/document-totals";
import type { FbrValidationIssue } from "@/lib/fbr-validation";

/** The largest amount supported in document entry and amount-in-words output. */
export const MAX_DOCUMENT_AMOUNT = 999_999_999_999.99;
export const MAX_DOCUMENT_INPUT_INTEGER_DIGITS = 12;
export const MAX_DOCUMENT_INPUT_INTEGER = 999_999_999_999;
export const MAX_DOCUMENT_INPUT_VALUE = 999_999_999_999.99;

export const MAX_DOCUMENT_AMOUNT_LABEL = "999,999,999,999.99";

export function limitIntegerDigits(raw: string, maxDigits = MAX_DOCUMENT_INPUT_INTEGER_DIGITS) {
  return raw.replace(/\D/g, "").slice(0, maxDigits);
}

export function stepDocumentQuantity(value: number, step: -1 | 1) {
  const next = Math.max(0, value + step);
  if (value < 0 || value >= 1_000_000_000_000) return value + step;
  return Math.min(MAX_DOCUMENT_INPUT_VALUE, next);
}

type NumericDocumentLine = {
  qty: number;
  rate: number;
  taxRate: number;
  discount?: number;
  furtherTax?: number;
  extraTax?: number;
  fedPayable?: number;
  salesTaxWithheldAtSource?: number;
  fixedNotifiedValueOrRetailPrice?: number;
  saleType?: string;
};

type NumericDocumentInput = {
  lines: NumericDocumentLine[];
  discount?: number;
  taxOn?: boolean;
};

function exceedsDocumentAmount(value: number) {
  // NaN is not an amount over the limit; the rate and quantity checks report it with their own message.
  if (Number.isNaN(value)) return false;
  return !Number.isFinite(value) || Math.abs(value) > MAX_DOCUMENT_AMOUNT;
}

/**
 * Numeric limits shared by draft saves, document reviews, and final saves.
 * The UI may show legacy/imported values above these limits so users can fix them.
 */
export function documentAmountIssues(input: NumericDocumentInput): FbrValidationIssue[] {
  const issues: FbrValidationIssue[] = [];

  input.lines.forEach((line, lineIndex) => {
    if (Math.abs(line.qty) >= 1_000_000_000_000) {
      issues.push({ code: "line_qty_limit", field: "qty", lineIndex, message: `Line ${lineIndex + 1}: quantity cannot exceed 12 integer digits.` });
    }
    if (Math.abs(line.rate) >= 1_000_000_000_000) {
      issues.push({ code: "line_rate_limit", field: "rate", lineIndex, message: `Line ${lineIndex + 1}: rate cannot exceed 12 integer digits.` });
    }

    const lineAmount = line.qty * line.rate;
    if (exceedsDocumentAmount(lineAmount)) {
      issues.push({ code: "line_amount_limit", field: "rate", lineIndex, message: `Line ${lineIndex + 1}: amount cannot exceed PKR ${MAX_DOCUMENT_AMOUNT_LABEL}.` });
    }
    if (line.discount != null && exceedsDocumentAmount(line.discount)) {
      issues.push({ code: "line_discount_limit", field: "rate", lineIndex, message: `Line ${lineIndex + 1}: discount cannot exceed PKR ${MAX_DOCUMENT_AMOUNT_LABEL}.` });
    }
  });

  const discount = input.discount ?? 0;
  if (exceedsDocumentAmount(discount)) {
    issues.push({ code: "document_discount_limit", field: "discount", message: `Document discount cannot exceed PKR ${MAX_DOCUMENT_AMOUNT_LABEL}.` });
  }

  const totals = lineTotals(
    input.lines.map((line) => ({ ...line, amount: line.qty * line.rate })),
    input.taxOn !== false,
    discount,
  );
  if (exceedsDocumentAmount(totals.subtotal)) {
    issues.push({ code: "document_subtotal_limit", field: "grandTotal", message: `Document subtotal cannot exceed PKR ${MAX_DOCUMENT_AMOUNT_LABEL}.` });
  }
  if (exceedsDocumentAmount(totals.taxAmount)) {
    issues.push({ code: "document_tax_limit", field: "grandTotal", message: `Document tax cannot exceed PKR ${MAX_DOCUMENT_AMOUNT_LABEL}.` });
  }
  if (exceedsDocumentAmount(totals.grandTotal)) {
    issues.push({ code: "document_grand_total_limit", field: "grandTotal", message: `Grand total cannot exceed PKR ${MAX_DOCUMENT_AMOUNT_LABEL}.` });
  }

  return issues;
}
