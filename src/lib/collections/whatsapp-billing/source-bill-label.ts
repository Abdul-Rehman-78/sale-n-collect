import "server-only";

import { db } from "@/lib/db";
import { STANDARD_INVOICE_TEMPLATE_ID } from "@/lib/invoice-templates/registry";
import { BACKUP_BILL_TEMPLATE_ID, RENTAL_BILL_TEMPLATE_ID } from "@/lib/invoice-templates/utility-bill/config";
import { documentPayableAmount } from "@/lib/invoice-templates/utility-bill/payable-total";
import { applyPrintedBillTotals } from "@/lib/invoice-templates/utility-bill/server";
import { billingLabelForSourceTemplate, billingStructureForSourceTemplate } from "./render";

/**
 * Sales bill structure ("sales_standard", "sales_backup", "sales_rental", ...) of the sale a receivable came from,
 * or null when the receivable has no sale or the sale's template is not a Sales bill.
 */
export async function sourceBillStructureFor(tenantId: string, receivableId: string): Promise<string | null> {
  const receivable = await db.receivable.findFirst({ where: { tenantId, id: receivableId }, select: "id,sourceDocumentId" });
  if (!receivable?.sourceDocumentId) return null;
  const doc = await db.document.findFirst({ where: { tenantId, id: receivable.sourceDocumentId }, select: "id,invoiceTemplateId" });
  return billingStructureForSourceTemplate(doc?.invoiceTemplateId || STANDARD_INVOICE_TEMPLATE_ID);
}

/**
 * The Backup generation bill or Monthly rental bill sale a receivable came from (one per month). Those are sent as
 * the sales invoice itself, not as a collection invoice. Null for every other receivable.
 */
export async function sourceBillSalesDocumentFor(
  tenantId: string,
  receivableId: string,
): Promise<{ id: string; number: string; type: string; invoiceTemplateId: string } | null> {
  const receivable = await db.receivable.findFirst({ where: { tenantId, id: receivableId }, select: "id,sourceDocumentId" });
  if (!receivable?.sourceDocumentId) return null;
  const doc = await db.document.findFirst({
    where: { tenantId, id: receivable.sourceDocumentId },
    select: "id,number,type,invoiceTemplateId",
  });
  const template = doc?.invoiceTemplateId ?? "";
  if (!doc || (template !== BACKUP_BILL_TEMPLATE_ID && template !== RENTAL_BILL_TEMPLATE_ID)) return null;
  return { id: doc.id, number: doc.number, type: doc.type, invoiceTemplateId: template };
}

/**
 * Live payable total (documentPayableAmount) for receivables whose sale is a Backup generation or Monthly rental bill.
 * The saved collection invoice total can be older than the bill, so sends and the send list use this instead.
 */
export async function liveBillPayableByReceivable(tenantId: string, receivableIds: string[]): Promise<Map<string, number>> {
  const amounts = new Map<string, number>();
  const ids = [...new Set(receivableIds.filter(Boolean))];
  if (!ids.length) return amounts;
  const receivables = await db.receivable.findMany({
    where: { tenantId, id: { in: ids } },
    select: "id,sourceDocumentId",
  });
  const docIds = [...new Set(receivables.map((row) => row.sourceDocumentId).filter((id): id is string => Boolean(id)))];
  if (!docIds.length) return amounts;
  const docs = await db.document.findMany({
    where: { tenantId, id: { in: docIds } },
    select: "id,invoiceTemplateId,totalPayable,grandTotal",
  });
  // The printed bill's own calculation (applied in memory only).
  await applyPrintedBillTotals(docs);
  const docById = new Map(docs.map((doc) => [doc.id, doc]));
  for (const row of receivables) {
    const doc = row.sourceDocumentId ? docById.get(row.sourceDocumentId) : undefined;
    const template = doc?.invoiceTemplateId ?? "";
    if (!doc || (template !== BACKUP_BILL_TEMPLATE_ID && template !== RENTAL_BILL_TEMPLATE_ID)) continue;
    amounts.set(row.id, documentPayableAmount(doc));
  }
  return amounts;
}

/**
 * Document name per receivable, read from the sale it came from (Sales invoice, Rental bill, Backup generation bill).
 * Receivables with no sale, or a sale whose template has no bill name, are left out of the map.
 */
export async function sourceBillLabels(tenantId: string, receivableIds: string[]): Promise<Map<string, string>> {
  const labels = new Map<string, string>();
  if (!receivableIds.length) return labels;
  const receivables = await db.receivable.findMany({
    where: { tenantId, id: { in: receivableIds } },
    select: "id,sourceDocumentId",
  });
  const docIds = [...new Set(receivables.map((row) => row.sourceDocumentId).filter((id): id is string => Boolean(id)))];
  if (!docIds.length) return labels;
  const docs = await db.document.findMany({
    where: { tenantId, id: { in: docIds } },
    select: "id,invoiceTemplateId",
  });
  // A sale with no stored template is a standard sales invoice (same fallback as ensure-invoice.ts).
  const templateByDoc = new Map(docs.map((doc) => [doc.id, doc.invoiceTemplateId || STANDARD_INVOICE_TEMPLATE_ID]));
  for (const row of receivables) {
    const label = row.sourceDocumentId ? billingLabelForSourceTemplate(templateByDoc.get(row.sourceDocumentId)) : null;
    if (label) labels.set(row.id, label);
  }
  return labels;
}
