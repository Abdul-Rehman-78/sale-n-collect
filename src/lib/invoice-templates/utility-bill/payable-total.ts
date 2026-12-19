/**
 * The amount a customer pays on a document, shared by the list, print preview, sends and receivables.
 *
 * An electricity or rental bill pays its total payable: the "Payable within due date" figure on the
 * printed bill (current bill plus arrears and adjustment, income tax included). The document's
 * grandTotal is the FBR sales value (value + sales tax + further/extra tax) and leaves income tax out,
 * so it is not the figure the bill asks for. Every other document keeps its grandTotal.
 *
 * Pure: no DB or React imports, so client and server code can both use it.
 */

import { isBillTemplateId } from "@/lib/invoice-templates/utility-bill/config";

export type DocumentPayableSource = {
  invoiceTemplateId?: string | null;
  /** Stored bill total (0 on documents saved before the column was filled). */
  totalPayable?: number | null;
  grandTotal?: number | null;
};

export function documentPayableAmount(doc: DocumentPayableSource): number {
  const grandTotal = Number(doc.grandTotal) || 0;
  if (isBillTemplateId(doc.invoiceTemplateId ?? null)) {
    const totalPayable = Number(doc.totalPayable);
    // A saved bill always has a positive total. Zero means the document predates the column, so keep grandTotal.
    if (Number.isFinite(totalPayable) && totalPayable > 0) return totalPayable;
  }
  return grandTotal;
}
