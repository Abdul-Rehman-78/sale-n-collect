/** Posted commercial documents that have print + manual email (see branded send plan). */
export const DOCUMENT_LIST_SEND_EMAIL_TYPES = [
  "sale_invoice",
  "sale_invoice_nontax",
  "sale_quotation",
  "sale_order",
  "delivery_challan",
  "purchase_order",
  "purchase_invoice",
] as const;

const SEND_EMAIL_TYPE_SET = new Set<string>(DOCUMENT_LIST_SEND_EMAIL_TYPES);

export function shouldShowDocumentListEmailButton(documentType: string, status: string): boolean {
  return status === "posted" && SEND_EMAIL_TYPE_SET.has(documentType);
}
