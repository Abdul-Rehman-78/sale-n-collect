import "server-only";

import { db } from "@/lib/db";
import type { Document, DocumentLine } from "@/types/database";

const APPENDIX_MAX = 500;
const LINE_SAMPLE_MAX = 5000;

export async function loadDocumentLinesForInvoices(
  invoiceIds: string[]
): Promise<DocumentLine[]> {
  if (!invoiceIds.length) return [];
  const ids = invoiceIds.slice(0, LINE_SAMPLE_MAX);
  return db.documentLine.findMany({
    where: { documentId: { in: ids } },
    take: LINE_SAMPLE_MAX,
  });
}

export function buildSaleInvoiceAppendixRows(
  docs: Document[],
  partyNames: Map<string, string>,
  maskCustomerNames: boolean
) {
  return docs
    .filter((d) => d.status === "posted")
    .sort((a, b) => b.date.localeCompare(a.date) || b.number.localeCompare(a.number))
    .slice(0, APPENDIX_MAX)
    .map((doc, index) => ({
      number: doc.number,
      date: doc.date,
      customer: maskCustomerNames
        ? `Customer #${index + 1}`
        : partyNames.get(doc.partyId || "") || "Customer",
      status: doc.status,
      fbrStatus: doc.fbrStatus,
      irn: doc.fbrIrn || "",
      grandTotal: doc.grandTotal,
      taxAmount: doc.taxAmount,
      type: doc.type,
    }));
}

export function aggregateTopLineItems(
  lines: DocumentLine[],
  docsById: Map<string, Document>,
  limit = 10
) {
  const totals = new Map<string, { description: string; amount: number }>();
  for (const line of lines) {
    const doc = docsById.get(line.documentId);
    if (!doc || doc.status !== "posted" || doc.type === "sale_return") continue;
    const key = (line.description || line.itemId || "Line").trim() || "Line";
    const amount = line.amount ?? line.qty * line.rate;
    const row = totals.get(key) ?? { description: key, amount: 0 };
    row.amount += amount;
    totals.set(key, row);
  }
  return [...totals.values()]
    .sort((a, b) => b.amount - a.amount)
    .slice(0, limit);
}
