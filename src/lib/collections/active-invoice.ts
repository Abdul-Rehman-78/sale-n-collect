import { db } from "@/lib/db";
import { visibleInvoiceIdsByReceivable, type InvoiceVisibilityLink } from "@/lib/collections/merge-invoices";

/** Final invoices that still cover this receivable, including a statement that only lists it on a line. */
export async function activeInvoiceIdsForReceivable(receivableId: string): Promise<string[]> {
  const [direct, lines] = await Promise.all([
    db.collectionInvoice.findMany({ where: { receivableId } }),
    db.collectionInvoiceLine.findMany({ where: { receivableId } }),
  ]);
  const directIds = new Set(direct.map((invoice) => invoice.id));
  const extraIds = [...new Set(lines.map((line) => line.invoiceId).filter((id) => id && !directIds.has(id)))];
  const extra = extraIds.length ? await db.collectionInvoice.findMany({ where: { id: { in: extraIds } } }) : [];
  const invoices = [...direct, ...extra] as InvoiceVisibilityLink[];
  return visibleInvoiceIdsByReceivable(invoices, lines).get(receivableId) ?? [];
}
