/** Document types that belong to the Sales and Purchases modules (list + detail/editor routes under /docs). */
export const SALES_PURCHASES_DOC_TYPES = [
  "sale_quotation",
  "sale_order",
  "delivery_challan",
  "sale_invoice",
  "sale_invoice_nontax",
  "sale_return",
  "purchase_order",
  "goods_receipt",
  "purchase_invoice",
  "purchase_invoice_nontax",
  "purchase_return",
  "purchase_return_nontax",
  "import_purchase",
] as const;

/** True for `/docs/<sales-or-purchase-type>` list, detail, new and print routes. */
export function isSalesPurchasesDocPath(pathname: string): boolean {
  const match = pathname.match(/^\/docs\/([^/]+)(?:\/|$)/);
  return Boolean(match && (SALES_PURCHASES_DOC_TYPES as readonly string[]).includes(match[1]));
}
