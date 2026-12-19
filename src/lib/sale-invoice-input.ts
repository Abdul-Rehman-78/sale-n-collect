import type { LineInput, SaveDocumentInput } from "@/actions/documents";
import type { DocumentWithRelations } from "@/types/database";
import { headerDiscountExceedsSubtotal, lineTotals } from "@/lib/document-totals";
import { DEFAULT_SALE_TYPE } from "@/lib/fbr-constants";
import { DEFAULT_LINE_UOM } from "@/lib/documents";
import { normalizeFbrHsCode } from "@/lib/fbr-scenario-line";
import type { FbrValidationIssue } from "@/lib/fbr-validation";
import { blankUrdu } from "@/lib/document-line-urdu";
import { documentAmountIssues } from "@/lib/document-number-limits";

export function basicInvoiceIssues(input: SaveDocumentInput): FbrValidationIssue[] {
  const issues: FbrValidationIssue[] = [];
  if (!input.partyId?.trim()) issues.push({ code: "required", field: "partyId", message: "Select a customer before posting." });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date ?? "")) issues.push({ code: "required", field: "date", message: "Choose an invoice date." });
  if (!input.lines.length) issues.push({ code: "required", field: "lines", message: "Add at least one item." });
  input.lines.forEach((line, lineIndex) => {
    if (!line.description.trim()) issues.push({ code: "required", field: "productDescription", lineIndex, message: `Line ${lineIndex + 1}: enter an item description.` });
    for (const [field, value] of [["qty", line.qty], ["rate", line.rate], ["taxRate", line.taxRate]] as const) {
      if (!Number.isFinite(value) || value < 0 || (field === "qty" && value === 0)) issues.push({ code: "invalid", field, lineIndex, message: `Line ${lineIndex + 1}: enter a valid ${field === "qty" ? "quantity greater than zero" : field === "taxRate" ? "tax percentage" : "rate"}.` });
    }
  });
  issues.push(...documentAmountIssues(input));
  const headerDiscount = input.discount ?? 0;
  if (!Number.isFinite(headerDiscount) || headerDiscount < 0) {
    issues.push({ code: "invalid", field: "discount", message: "Enter a valid discount." });
  } else if (headerDiscountExceedsSubtotal(lineTotals(input.lines, input.taxOn !== false).subtotal, headerDiscount)) {
    issues.push({ code: "invalid", field: "discount", message: "Discount cannot exceed the amount before tax." });
  }
  return issues;
}

export function savedLineInput(line: LineInput): LineInput {
  return {
    itemId: line.itemId, description: line.description, descriptionUr: blankUrdu(line.descriptionUr), qty: line.qty, rate: line.rate, taxRate: line.taxRate, hsCode: line.hsCode,
    itemCode: line.itemCode || "", showItemNumber: Boolean(line.showItemNumber), uomCode: line.uomCode || DEFAULT_LINE_UOM,
    saleType: line.saleType || DEFAULT_SALE_TYPE, sroScheduleNo: line.sroScheduleNo || "", sroItemSerialNo: line.sroItemSerialNo || "",
    furtherTax: line.furtherTax ?? 0, extraTax: line.extraTax ?? 0, fedPayable: line.fedPayable ?? 0,
    salesTaxWithheldAtSource: line.salesTaxWithheldAtSource ?? 0, fixedNotifiedValueOrRetailPrice: line.fixedNotifiedValueOrRetailPrice ?? 0,
    discount: line.discount ?? 0, rateId: line.rateId || "", rateDesc: line.rateDesc || `${line.taxRate}%`,
  };
}

export function normalizeInvoiceLine(line: LineInput, taxOn: boolean): LineInput {
  const input = savedLineInput(line);
  return taxOn ? input : { ...input, taxRate: 0, rateDesc: "0%" };
}

/** A validation-only document. It never allocates numbers, resolves catalog IDs, or writes data. */
export function invoiceForReview(input: SaveDocumentInput, scenarioId?: string): DocumentWithRelations {
  return {
    id: input.id || "", tenantId: "", type: input.type, number: "", date: input.date || "", partyId: input.partyId || null,
    locationId: input.locationId || null, posCounterId: null, jobId: null, fyId: null, status: "draft", fbrStatus: "draft", fbrIrn: null,
    fbrQrPayload: null, taxInclusive: input.taxOn !== false, notes: input.notes || "", subtotal: 0, taxAmount: 0, discount: input.discount ?? 0,
    grandTotal: 0, sourceId: null, poNo: input.poNo || "", deliveryChallanNo: input.deliveryChallanNo || "", scenarioId: scenarioId || "",
    invoiceRefNo: input.invoiceRefNo?.trim() || "", fbrInvoiceNumber: null, fbrEnvironment: "", cancelled: false, createdAt: "", updatedAt: "",
    lines: input.lines.map((raw, i) => {
      const line = savedLineInput(raw);
      return { ...line, id: String(i), documentId: input.id || "", amount: line.qty * line.rate, hsCode: normalizeFbrHsCode(line.hsCode),
        saleType: line.saleType!, sroScheduleNo: line.sroScheduleNo!, sroItemSerialNo: line.sroItemSerialNo!,
        furtherTax: line.furtherTax!, extraTax: line.extraTax!, fedPayable: line.fedPayable!, salesTaxWithheldAtSource: line.salesTaxWithheldAtSource!,
        fixedNotifiedValueOrRetailPrice: line.fixedNotifiedValueOrRetailPrice!, discount: line.discount!, rateId: line.rateId!, rateDesc: line.rateDesc! };
    }),
  };
}
