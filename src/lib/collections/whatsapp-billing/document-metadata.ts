import type { CollectionInvoice } from "@/types/database";
import { isActiveCollectionInvoice } from "@/lib/collections/merge-invoices";
import { BILLING_STATEMENT_LABEL, billingInvoiceLabel } from "./render";
import { billingDocumentFileName } from "./document-filename";

/** `sourceLabel` is the bill name from the sale the receivable came from; it wins over the invoice's own structure. */
export function billingDocumentMetadata(referenceNo: string, partyName: string, newestFirst: readonly CollectionInvoice[], sourceLabel: string | null = null) {
  const invoice = newestFirst.find((row) => isActiveCollectionInvoice(row));
  const documentNumber = invoice?.invoiceNo || referenceNo;
  const documentLabel = invoice ? (sourceLabel ?? billingInvoiceLabel(invoice.type)) : BILLING_STATEMENT_LABEL;
  return {
    invoiceId: invoice?.id ?? null,
    documentNumber,
    documentLabel,
    filename: billingDocumentFileName(documentLabel, documentNumber, partyName),
  };
}
