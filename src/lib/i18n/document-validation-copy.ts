import type { FbrValidationIssue } from "@/lib/fbr-validation";
import { MAX_DOCUMENT_AMOUNT_LABEL, MAX_DOCUMENT_INPUT_INTEGER_DIGITS } from "@/lib/document-number-limits";
import type { MessageKey } from "@/lib/i18n/message-keys";
import type { TFunction } from "@/lib/i18n/types";

const PURCHASE_ACCOUNT_LABELS: Record<string, MessageKey> = {
  "1200": "docValidation.inventoryAccount",
  "2100": "docValidation.salesTaxAccount",
  "2000": "docValidation.payablesAccount",
};

export function documentValidationMessage(
  issue: FbrValidationIssue,
  t: TFunction,
  partyKind?: "customer" | "vendor" | null,
): string {
  const line = issue.lineIndex != null ? issue.lineIndex + 1 : null;

  if (issue.code === "purchase_account_missing" && issue.field === "accountMappings") {
    const accounts = issue.message
      .split(",")
      .map((code) => t(PURCHASE_ACCOUNT_LABELS[code] ?? "docValidation.unknownAccount"))
      .join(", ");
    return t("docValidation.missingPurchaseAccounts", { accounts });
  }

  switch (issue.code) {
    case "line_qty_limit":
      return t("docValidation.lineQtyLimit", { line: line ?? 1, digits: MAX_DOCUMENT_INPUT_INTEGER_DIGITS });
    case "line_rate_limit":
      return t("docValidation.lineRateLimit", { line: line ?? 1, digits: MAX_DOCUMENT_INPUT_INTEGER_DIGITS });
    case "line_amount_limit":
      return t("docValidation.lineAmountLimit", { line: line ?? 1, limit: MAX_DOCUMENT_AMOUNT_LABEL });
    case "line_discount_limit":
      return t("docValidation.lineDiscountLimit", { line: line ?? 1, limit: MAX_DOCUMENT_AMOUNT_LABEL });
    case "document_subtotal_limit":
      return t("docValidation.subtotalLimit", { limit: MAX_DOCUMENT_AMOUNT_LABEL });
    case "document_tax_limit":
      return t("docValidation.taxLimit", { limit: MAX_DOCUMENT_AMOUNT_LABEL });
    case "document_discount_limit":
      return t("docValidation.discountLimit", { limit: MAX_DOCUMENT_AMOUNT_LABEL });
    case "document_grand_total_limit":
      return t("docValidation.grandTotalLimit", { limit: MAX_DOCUMENT_AMOUNT_LABEL });
  }

  if (issue.code === "po_draft_vendor") return t("docValidation.poDraftVendor");
  if (issue.code === "po_draft_lines") return t("docValidation.poDraftLines");
  if (issue.code === "po_draft_description" && line != null) return t("docValidation.poDraftLineDescription", { line });
  if (issue.code === "po_draft_qty" && line != null) return t("docValidation.lineQty", { line });
  if (issue.code === "po_draft_rate" && line != null) return t("docValidation.lineRate", { line });
  if (issue.code === "po_draft_tax" && line != null) return t("docValidation.lineTax", { line });
  if (issue.code === "po_draft_discount") return t("docValidation.poDraftDiscount");
  if (issue.code === "po_draft_total") return t("docValidation.poDraftTotal");

  if (issue.field === "partyId") {
    return partyKind === "vendor" ? t("docValidation.selectVendor") : t("docValidation.selectCustomer");
  }
  if (issue.field === "date") {
    return t("docValidation.chooseDate");
  }
  if (issue.field === "lines") {
    return t("docValidation.addLineItem");
  }
  if (issue.field === "productDescription" && line != null) {
    return t("docValidation.lineDescription", { line });
  }
  if (issue.field === "qty" && line != null) {
    return t("docValidation.lineQty", { line });
  }
  if (issue.field === "rate" && line != null) {
    return t("docValidation.lineRate", { line });
  }
  if (issue.field === "taxRate" && line != null) {
    return t("docValidation.lineTax", { line });
  }

  return issue.message;
}
