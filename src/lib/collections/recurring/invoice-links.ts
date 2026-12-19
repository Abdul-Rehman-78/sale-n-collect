import { documentHref, documentInvoicePdfApiHref } from "@/lib/document-routes";
import type { RecurringBillingRun } from "@/types/database";

export type RecurringInvoiceLinks = {
  /** Opens the invoice (sale invoice page, or collection invoice PDF inline). */
  viewHref: string;
  /** Downloads the invoice PDF. */
  downloadHref: string;
  kind: "sale_invoice" | "collection_invoice";
};

type RunLinkFields = Pick<
  RecurringBillingRun,
  "invoiceMode" | "status" | "documentId" | "documentNo" | "collectionInvoiceId"
>;

/** View / download URLs for the invoice a recurring run produced, or null when none exists. */
export function recurringRunInvoiceLinks(run: RunLinkFields | null | undefined): RecurringInvoiceLinks | null {
  if (!run || run.status !== "generated") return null;

  if (run.invoiceMode === "sale_invoice") {
    if (!run.documentId || !run.documentNo) return null;
    return {
      kind: "sale_invoice",
      viewHref: documentHref("sale_invoice", { id: run.documentId, number: run.documentNo }),
      downloadHref: documentInvoicePdfApiHref("sale_invoice", { id: run.documentId, number: run.documentNo }),
    };
  }

  if (!run.collectionInvoiceId) return null;
  const id = encodeURIComponent(run.collectionInvoiceId);
  return {
    kind: "collection_invoice",
    viewHref: `/api/collections/invoices/${id}/pdf?inline=1`,
    downloadHref: `/api/collections/invoices/${id}/pdf`,
  };
}
