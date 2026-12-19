import { DOCUMENT_META } from "@/lib/nav";

export const PURCHASE_WORKSPACE_TYPES = [
  "purchase_order",
  "goods_receipt",
  "purchase_invoice",
  "purchase_invoice_nontax",
  "purchase_return",
  "purchase_return_nontax",
  "import_purchase",
] as const;

export type PurchaseWorkspaceType = (typeof PURCHASE_WORKSPACE_TYPES)[number];

/** Purchase types that bill a vendor invoice (PO / GRN are excluded). */
export const PURCHASE_INVOICE_TYPES = [
  "purchase_invoice",
  "purchase_invoice_nontax",
  "import_purchase",
] as const;

export function isPurchaseWorkspaceType(type: string): type is PurchaseWorkspaceType {
  return (PURCHASE_WORKSPACE_TYPES as readonly string[]).includes(type);
}

export function isPurchaseInvoiceType(type: string): boolean {
  return (PURCHASE_INVOICE_TYPES as readonly string[]).includes(type);
}

/** Sales tax applies unless the type's meta sets `taxDefault: false` (e.g. non-tax purchase invoice). */
export function purchaseTaxOn(type: string): boolean {
  return DOCUMENT_META[type]?.taxDefault !== false;
}

/** Non-tax purchase types stay at 0% even if a client sends tax on. */
export function effectiveDocumentTaxOn(type: string, requested: boolean | undefined): boolean {
  if (isPurchaseWorkspaceType(type) && !purchaseTaxOn(type)) return false;
  return requested ?? DOCUMENT_META[type]?.taxDefault !== false;
}

type TaxableLine = {
  taxRate: number;
  rateDesc?: string;
  furtherTax?: number;
  extraTax?: number;
  fedPayable?: number;
};

/** Persist a zero tax line for non-tax purchase invoices and returns. */
export function lockPurchaseLineTax<T extends TaxableLine>(type: string | undefined, line: T): T {
  if (!type || !isPurchaseWorkspaceType(type) || purchaseTaxOn(type)) return line;
  return { ...line, taxRate: 0, rateDesc: "0%", furtherTax: 0, extraTax: 0, fedPayable: 0 };
}

/** Insert a deep copy directly under the source row, with a new client id. */
export function duplicateLineBelow<T extends { clientId: string }>(
  lines: T[],
  clientId: string,
  nextClientId: string,
): T[] | null {
  const index = lines.findIndex((line) => line.clientId === clientId);
  if (index < 0) return null;
  const copy = { ...lines[index], clientId: nextClientId };
  const next = lines.slice();
  next.splice(index + 1, 0, copy);
  return next;
}
