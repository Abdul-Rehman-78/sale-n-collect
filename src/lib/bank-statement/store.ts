import "server-only";
import { db } from "@/lib/db";
import type { MatchCandidate } from "@/lib/bank-statement/core";
import { round2 } from "@/lib/bank-statement/core";
import { EMPTY_OVERVIEW_BANK_CREDITS, type OverviewBankCredits } from "@/lib/collections/overview";
import type { OverviewRange } from "@/lib/collections/overview-period";
import { billKindOfTemplate, type OpenBill } from "@/lib/bank-statement/bill-allocation";
import { BACKUP_BILL_TEMPLATE_ID, RENTAL_BILL_TEMPLATE_ID, UTILITY_BILL_TEMPLATE_ID } from "@/lib/invoice-templates/utility-bill/config";
import type { BankStatementBillAllocation, BankStatementTransaction, Receivable } from "@/types/database";

const PAGE = 1000;

/** PostgREST returns at most 1,000 rows per request, so read every page. */
export async function readAllPages<T>(fetchPage: (range: { from: number; to: number }) => Promise<T[]>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const page = await fetchPage({ from, to: from + PAGE - 1 });
    out.push(...page);
    if (page.length < PAGE) break;
  }
  return out;
}

export type OpenReceivableCandidate = MatchCandidate & { partyId: string | null; partyName: string; label: string };

/** Receivables that can still take a payment, with the amount outstanding. */
export async function loadOpenCandidates(): Promise<OpenReceivableCandidate[]> {
  const rows = await readAllPages((range) =>
    db.receivable.findMany({
      select: "id,referenceNo,sourceDocumentNo,partyId,partyName,amountTotal,amountPaid,status",
      where: { deletedAt: null },
      orderBy: { id: "asc" },
      range,
    }),
  );
  return (rows as Pick<Receivable, "id" | "referenceNo" | "sourceDocumentNo" | "partyId" | "partyName" | "amountTotal" | "amountPaid" | "status">[])
    .filter((row) => row.status !== "paid" && row.status !== "written_off")
    .map((row) => {
      const outstanding = round2(Math.max(0, Number(row.amountTotal) - Number(row.amountPaid)));
      return {
        id: row.id,
        referenceNo: row.referenceNo ?? "",
        sourceDocumentNo: row.sourceDocumentNo ?? "",
        partyId: row.partyId ?? null,
        partyName: row.partyName ?? "",
        outstanding,
        label: [row.referenceNo, row.partyName].filter(Boolean).join(" · "),
      };
    })
    .filter((row) => row.outstanding > 0.005);
}

/** Customers (not vendors) in the company's party master, for matching a client named in a description. */
export async function loadCustomerNames(): Promise<{ id: string; name: string }[]> {
  const rows = await readAllPages((range) =>
    db.party.findMany({ select: "id,name,kind", orderBy: { id: "asc" }, range }),
  );
  return (rows as { id: string; name: string; kind: string }[])
    .filter((row) => row.name && row.kind !== "vendor")
    .map((row) => ({ id: row.id, name: row.name }));
}

/** Dedupe keys already stored for this company, mapped to the statement that holds them. */
export async function existingDedupeKeys(
  tenantId: string,
  keys: string[],
): Promise<Map<string, { statementId: string; paymentId: string | null }>> {
  const found = new Map<string, { statementId: string; paymentId: string | null }>();
  const unique = [...new Set(keys)];
  const chunks: string[][] = [];
  for (let index = 0; index < unique.length; index += 100) chunks.push(unique.slice(index, index + 100));
  const pages = await Promise.all(
    chunks.map((chunk) =>
      db.bankStatementTransaction.findMany({
        select: "dedupeKey,statementId,paymentId",
        where: { tenantId, dedupeKey: { in: chunk } },
      }),
    ),
  );
  for (const rows of pages) {
    for (const row of rows as Pick<BankStatementTransaction, "dedupeKey" | "statementId" | "paymentId">[]) {
      if (!found.has(row.dedupeKey)) found.set(row.dedupeKey, { statementId: row.statementId, paymentId: row.paymentId });
    }
  }
  return found;
}

export async function loadStatementTransactions(statementId: string): Promise<BankStatementTransaction[]> {
  const rows = await readAllPages((range) =>
    db.bankStatementTransaction.findMany({
      where: { statementId },
      orderBy: { id: "asc" },
      range,
    }),
  );
  const allocations = await loadBillAllocations(statementId);
  const byTransaction = new Map<string, BankStatementBillAllocation[]>();
  for (const allocation of allocations) {
    const list = byTransaction.get(allocation.transactionId) ?? [];
    list.push(allocation);
    byTransaction.set(allocation.transactionId, list);
  }
  return (rows as BankStatementTransaction[])
    .map((row) => ({ ...row, billAllocations: byTransaction.get(row.id) ?? [] }))
    .sort((a, b) => a.rowIndex - b.rowIndex);
}

/**
 * Bill allocations of a statement. Until the allocation table exists in a database, this returns
 * nothing, so the review page still loads; saving a bill link then reports the missing table.
 */
export async function loadBillAllocations(statementId: string): Promise<BankStatementBillAllocation[]> {
  try {
    return await readAllPages((range) =>
      db.bankStatementAllocation.findMany({ where: { statementId }, orderBy: { id: "asc" }, range }),
    );
  } catch (error) {
    console.warn("bank statement bill allocations unavailable", error);
    return [];
  }
}

/** Open bills (receivables posted from the electricity or monthly rental bill templates), for every client. */
export async function loadOpenBills(): Promise<OpenBill[]> {
  const receivables = (await readAllPages((range) =>
    db.receivable.findMany({
      select: "id,referenceNo,partyId,sourceDocumentId,invoiceDate,amountTotal,amountPaid,status",
      where: { deletedAt: null },
      orderBy: { id: "asc" },
      range,
    }),
  )) as Pick<Receivable, "id" | "referenceNo" | "partyId" | "sourceDocumentId" | "invoiceDate" | "amountTotal" | "amountPaid" | "status">[];
  const open = receivables
    .filter((row) => row.sourceDocumentId && row.status !== "paid" && row.status !== "written_off")
    .map((row) => ({ ...row, outstanding: round2(Math.max(0, Number(row.amountTotal) - Number(row.amountPaid))) }))
    .filter((row) => row.outstanding > 0.005);
  return billsFromReceivables(open);
}

/**
 * The bills a statement's credits were paid on, paid or not, so the review can show what is still owed
 * after the payment. Unlike loadOpenBills, a bill that is now fully paid is kept (outstanding 0).
 */
export async function loadAllocatedBills(receivableIds: string[]): Promise<OpenBill[]> {
  const ids = [...new Set(receivableIds)];
  if (ids.length === 0) return [];
  const rows: Pick<Receivable, "id" | "referenceNo" | "partyId" | "sourceDocumentId" | "invoiceDate" | "amountTotal" | "amountPaid" | "status">[] = [];
  for (let index = 0; index < ids.length; index += 100) {
    const chunk = ids.slice(index, index + 100);
    rows.push(
      ...((await db.receivable.findMany({
        select: "id,referenceNo,partyId,sourceDocumentId,invoiceDate,amountTotal,amountPaid,status",
        where: { id: { in: chunk } },
      })) as typeof rows),
    );
  }
  return billsFromReceivables(
    rows
      .filter((row) => row.sourceDocumentId)
      .map((row) => ({ ...row, outstanding: round2(Math.max(0, Number(row.amountTotal) - Number(row.amountPaid))) })),
  );
}

async function billsFromReceivables(
  open: (Pick<Receivable, "id" | "referenceNo" | "partyId" | "sourceDocumentId" | "invoiceDate" | "amountTotal" | "amountPaid" | "status"> & { outstanding: number })[],
): Promise<OpenBill[]> {
  if (open.length === 0) return [];
  const documentIds = [...new Set(open.map((row) => row.sourceDocumentId as string))];
  const templateByDocument = new Map<string, { number: string; date: string | null; invoiceTemplateId?: string | null }>();
  for (let index = 0; index < documentIds.length; index += 100) {
    const chunk = documentIds.slice(index, index + 100);
    const documents = (await db.document.findMany({ select: "id,number,date,invoiceTemplateId", where: { id: { in: chunk } } })) as {
      id: string;
      number: string;
      date: string | null;
      invoiceTemplateId?: string | null;
    }[];
    for (const document of documents) templateByDocument.set(document.id, document);
  }

  const bills: OpenBill[] = [];
  for (const row of open) {
    const document = templateByDocument.get(row.sourceDocumentId as string);
    const kind = billKindOfTemplate(document?.invoiceTemplateId, UTILITY_BILL_TEMPLATE_ID, RENTAL_BILL_TEMPLATE_ID, BACKUP_BILL_TEMPLATE_ID);
    if (!kind || !document) continue;
    bills.push({
      receivableId: row.id,
      partyId: row.partyId ?? null,
      kind,
      referenceNo: row.referenceNo ?? "",
      invoiceNo: document.number ?? "",
      invoiceDate: row.invoiceDate || document.date || null,
      total: round2(Number(row.amountTotal)),
      paid: round2(Number(row.amountPaid)),
      outstanding: row.outstanding,
    });
  }
  return bills;
}

/** Bank credits for the Overview cards, filtered to the selected period when one is set. */
export async function summarizeBankCredits(range: OverviewRange | null): Promise<OverviewBankCredits> {
  // A period filter goes to the database, so a month does not read every credit the company ever had (CPU audit #6).
  const where: NonNullable<Parameters<typeof db.bankStatementTransaction.findMany>[0]>["where"] = { ignored: false, credit: { gte: 0.01 } };
  if (range) (where as Record<string, unknown>).txnDate = { gte: range.from, lte: range.to };
  const rows = await readAllPages((page) =>
    db.bankStatementTransaction.findMany({
      select: "txnDate,credit,paymentId",
      where,
      orderBy: { id: "asc" },
      range: page,
    }),
  );
  const inRange = (rows as Pick<BankStatementTransaction, "txnDate" | "credit" | "paymentId">[]).filter((row) => {
    if (!range) return true;
    const date = row.txnDate ?? "";
    return date >= range.from && date <= range.to;
  });
  const summary: OverviewBankCredits = { ...EMPTY_OVERVIEW_BANK_CREDITS };
  for (const row of inRange) {
    const amount = Number(row.credit) || 0;
    summary.creditCount += 1;
    summary.creditAmount += amount;
    if (row.paymentId) summary.recordedAmount += amount;
    else {
      summary.unmatchedCount += 1;
      summary.unmatchedAmount += amount;
    }
  }
  return {
    ...summary,
    creditAmount: round2(summary.creditAmount),
    recordedAmount: round2(summary.recordedAmount),
    unmatchedAmount: round2(summary.unmatchedAmount),
  };
}
