import { DOCUMENT_META } from "@/lib/nav";
import { documentPayableAmount } from "@/lib/invoice-templates/utility-bill/payable-total";
import type { Document } from "@/types/database";

/** Sale document types included in revenue / FBR analytics. */
export const SALE_COHORT_TYPES = [
  "sale_invoice",
  "sale_invoice_nontax",
  "sale_return",
] as const;

export const SALE_INVOICE_TYPES = ["sale_invoice", "sale_invoice_nontax"] as const;

export const PURCHASE_SPEND_TYPES = [
  "purchase_invoice",
  "purchase_invoice_nontax",
  "import_purchase",
] as const;

export const PURCHASE_RETURN_TYPES = ["purchase_return", "purchase_return_nontax"] as const;

export const PURCHASE_PO_TYPES = ["purchase_order"] as const;
export const PURCHASE_GRN_TYPES = ["goods_receipt"] as const;

export const PURCHASE_CHAIN_TYPES = [
  ...PURCHASE_PO_TYPES,
  ...PURCHASE_GRN_TYPES,
  ...PURCHASE_SPEND_TYPES,
  ...PURCHASE_RETURN_TYPES,
] as const;

const FBR_TERMINAL = new Set(["fiscalized", "cancelled"]);

export function isActiveDocument(doc: Pick<Document, "cancelled">) {
  return !doc.cancelled;
}

export function isPostedDocument(doc: Pick<Document, "status">) {
  return doc.status === "posted";
}

export function isSaleCohortType(type: string) {
  return (SALE_COHORT_TYPES as readonly string[]).includes(type);
}

export function isFbrEligibleType(type: string) {
  return Boolean(DOCUMENT_META[type]?.fiscalize);
}

export function isPurchaseSpendType(type: string) {
  return (PURCHASE_SPEND_TYPES as readonly string[]).includes(type);
}

export function isPurchaseReturnType(type: string) {
  return (PURCHASE_RETURN_TYPES as readonly string[]).includes(type);
}

export function isPurchasePoType(type: string) {
  return type === "purchase_order";
}

export function isPurchaseGrnType(type: string) {
  return type === "goods_receipt";
}

/**
 * Signed amount a document contributes to sales/spend totals. Uses the same amount the
 * document lists show (bills: total payable incl. income tax; everything else: grandTotal),
 * so the dashboard and Insights match the Sale Invoice list.
 */
export function documentGrossAmount(
  doc: Pick<Document, "type" | "grandTotal"> & {
    invoiceTemplateId?: string | null;
    totalPayable?: number | null;
  },
) {
  const amount = documentPayableAmount(doc);
  if (doc.type === "sale_return" || isPurchaseReturnType(doc.type)) {
    return -Math.abs(amount);
  }
  return amount;
}

export function isPostedSale(doc: Document) {
  return isActiveDocument(doc) && isSaleCohortType(doc.type) && isPostedDocument(doc);
}

export function isPostedSaleInvoice(doc: Document) {
  return (
    isActiveDocument(doc) &&
    (SALE_INVOICE_TYPES as readonly string[]).includes(doc.type) &&
    isPostedDocument(doc)
  );
}

export function isPostedFbrEligible(doc: Document) {
  return isActiveDocument(doc) && isFbrEligibleType(doc.type) && isPostedDocument(doc);
}

/** Posted sale invoices pending FBR (all-time queue semantics). */
export function isPostedFbrBacklog(doc: Document) {
  if (!isPostedFbrEligible(doc)) return false;
  return !FBR_TERMINAL.has(doc.fbrStatus);
}

export function grossPostedSalesTotal(docs: Document[]) {
  return docs.filter(isPostedSale).reduce((sum, doc) => sum + documentGrossAmount(doc), 0);
}

export function countPostedSaleInvoices(docs: Document[]) {
  return docs.filter(isPostedSaleInvoice).length;
}

export function fiscalizationRateOnPostedEligible(docs: Document[]) {
  const eligible = docs.filter(isPostedFbrEligible);
  if (!eligible.length) return { rate: 0, fiscalized: 0, eligible: 0 };
  const fiscalized = eligible.filter((d) => d.fbrStatus === "fiscalized").length;
  return {
    rate: Math.round((fiscalized / eligible.length) * 100),
    fiscalized,
    eligible: eligible.length,
  };
}

export function countPostedFbrBacklog(docs: Document[]) {
  return docs.filter(isPostedFbrBacklog).length;
}

export function countFailedFbr(docs: Document[]) {
  return docs.filter((d) => isActiveDocument(d) && isFbrEligibleType(d.type) && d.fbrStatus === "failed").length;
}

/** Net PI spend (posted spend types minus returns), matching purchase report netting. */
export function netPurchaseSpend(docs: Document[]) {
  return docs
    .filter((d) => isActiveDocument(d) && isPostedDocument(d))
    .reduce((sum, doc) => {
      if (isPurchaseSpendType(doc.type)) return sum + doc.grandTotal;
      if (isPurchaseReturnType(doc.type)) return sum - Math.abs(doc.grandTotal);
      return sum;
    }, 0);
}

export function poCommittedValue(docs: Document[]) {
  return docs
    .filter((d) => isActiveDocument(d) && isPurchasePoType(d.type) && isPostedDocument(d))
    .reduce((sum, d) => sum + d.grandTotal, 0);
}

export function fiscalizedOutputTax(docs: Document[]) {
  return docs
    .filter(
      (d) =>
        isActiveDocument(d) &&
        isPostedFbrEligible(d) &&
        d.fbrStatus === "fiscalized"
    )
    .reduce((sum, d) => sum + d.taxAmount, 0);
}
