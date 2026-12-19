import { isAwaitingPayment } from "@/lib/collections/status";

/** Cap so a send request cannot ask the server to merge an unbounded set. */
export const MAX_MERGE_INVOICES = 50;

export type MergeInvoiceInput = {
  id: string;
  invoiceNo: string;
  issueDate: string;
  dueDate: string | null;
  total: number;
  /** Already included in `total`. Optional so callers without it behave as before (0). */
  previousBalance?: number;
  /** Per-month breakdown of `previousBalance`. */
  previousBalanceItems?: Array<{ month: string; amount: number }>;
  status: string;
  mergedIntoId: string | null;
  receivableId: string | null;
  /** Sale document the receivable came from (its invoice template tells the bill type). */
  sourceDocumentId?: string | null;
  partyId: string | null;
  partyName: string;
  receivableStatus: string;
  receivableDeleted: boolean;
  outstanding: number;
};

export type MergeLine = {
  description: string;
  qty: number;
  rate: number;
  amount: number;
};

export function roundPkr(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function formatMergeAmount(n: number): string {
  return new Intl.NumberFormat("en-PK", { maximumFractionDigits: 2 }).format(roundPkr(n));
}

/** Same displayed party. Conflicting party ids are never treated as one party. */
export function sameCollectionParty(
  a: { partyId?: string | null; partyName: string },
  b: { partyId?: string | null; partyName: string },
): boolean {
  const nameA = a.partyName.trim().toLowerCase();
  const nameB = b.partyName.trim().toLowerCase();
  if (!nameA || nameA !== nameB) return false;
  const idA = a.partyId?.trim() ?? "";
  const idB = b.partyId?.trim() ?? "";
  if (idA && idB && idA !== idB) return false;
  return true;
}

/**
 * A collection invoice that can still be sent on its own.
 * Awaiting-payment receivables match the Pending Cash List. Already-merged rows are excluded.
 */
export function isPendingMergeInvoice(row: MergeInvoiceInput): boolean {
  if (!row.id || row.status === "void" || row.mergedIntoId) return false;
  if (!row.receivableId || row.receivableDeleted) return false;
  if (row.receivableStatus === "pending" && row.outstanding > 0.005) return true;
  return isAwaitingPayment({
    status: row.receivableStatus,
    amountTotal: row.outstanding,
    amountPaid: 0,
  });
}

/** Pending invoices for the anchor invoice's party, newest issue date first. */
export function pendingInvoicesForParty(anchorId: string, rows: MergeInvoiceInput[]): MergeInvoiceInput[] {
  const anchor = rows.find((row) => row.id === anchorId);
  if (!anchor) return [];
  return rows
    .filter((row) => sameCollectionParty(row, anchor) && isPendingMergeInvoice(row))
    .sort((a, b) => {
      const date = b.issueDate.localeCompare(a.issueDate);
      if (date !== 0) return date;
      return b.invoiceNo.localeCompare(a.invoiceNo);
    });
}

/**
 * Every invoice of the anchor's party that the send picker lists: sent and unsent alike. A combined
 * statement that absorbed other invoices is left out (its originals stand in for it), unless it is the
 * anchor itself. Newest issue date first.
 */
export function invoicesForSendPicker(anchorId: string, rows: MergeInvoiceInput[]): MergeInvoiceInput[] {
  const anchor = rows.find((row) => row.id === anchorId);
  if (!anchor) return [];
  const absorbed = new Set(rows.map((row) => row.mergedIntoId).filter((id): id is string => Boolean(id)));
  return rows
    .filter(
      (row) =>
        sameCollectionParty(row, anchor) &&
        row.status !== "void" &&
        Boolean(row.receivableId) &&
        !row.receivableDeleted &&
        (row.id === anchorId || !absorbed.has(row.id)),
    )
    .sort((a, b) => {
      const date = b.issueDate.localeCompare(a.issueDate);
      if (date !== 0) return date;
      return b.invoiceNo.localeCompare(a.invoiceNo);
    });
}

export function validateMergeSelection(
  selected: MergeInvoiceInput[],
): { ok: true } | { ok: false; message: string } {
  if (selected.length > MAX_MERGE_INVOICES) {
    return { ok: false, message: "Select fewer invoices to merge." };
  }
  if (selected.length < 2) {
    return { ok: false, message: "Select at least two invoices to merge." };
  }
  const ids = new Set(selected.map((row) => row.id));
  if (ids.size !== selected.length) {
    return { ok: false, message: "Duplicate invoices cannot be merged." };
  }
  if (!selected.every(isPendingMergeInvoice)) {
    return { ok: false, message: "Only pending invoices for this party can be merged." };
  }
  const anchor = selected[0]!;
  if (selected.some((row) => !sameCollectionParty(row, anchor))) {
    return { ok: false, message: "Selected invoices must belong to the same party." };
  }
  if (mergedStatementTotal(selected) <= 0) {
    return { ok: false, message: "Nothing to merge." };
  }
  return { ok: true };
}

/** Oldest first, so the statement reads in date order. */
export function sortMergeInvoices<T extends { issueDate: string; invoiceNo: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const date = a.issueDate.localeCompare(b.issueDate);
    if (date !== 0) return date;
    return a.invoiceNo.localeCompare(b.invoiceNo);
  });
}

/** What the invoice charges for its own period: its total less the previous balance it carried. */
export function currentChargesOf(row: Pick<MergeInvoiceInput, "total" | "previousBalance">): number {
  const total = Number(row.total) || 0;
  const previous = Math.min(Math.max(0, Number(row.previousBalance) || 0), total);
  return roundPkr(total - previous);
}

/**
 * One previous balance for the whole statement, taken from the oldest invoice.
 * Later invoices carry the earlier ones forward, so adding each one would count the same money twice.
 */
export function mergedPreviousBalance(selected: MergeInvoiceInput[]): number {
  const oldest = sortMergeInvoices(selected)[0];
  if (!oldest) return 0;
  const total = Number(oldest.total) || 0;
  return roundPkr(Math.min(Math.max(0, Number(oldest.previousBalance) || 0), total));
}

export function mergedStatementTotal(selected: MergeInvoiceInput[]): number {
  const current = selected.reduce((sum, row) => sum + currentChargesOf(row), 0);
  return roundPkr(current + mergedPreviousBalance(selected));
}

/** One statement line per source invoice: number, date, and amount. */
export function mergedStatementLines(selected: MergeInvoiceInput[]): MergeLine[] {
  return sortMergeInvoices(selected).map((row) => {
    const amount = currentChargesOf(row);
    const date = row.issueDate.slice(0, 10);
    return {
      description: `${row.invoiceNo} · ${date} · Rs ${formatMergeAmount(amount)}`,
      qty: 1,
      rate: amount,
      amount,
    };
  });
}

export type InvoiceVisibilityLink = {
  id: string;
  receivableId: string | null;
  status: string;
  mergedIntoId: string | null;
};

/** A collection invoice that still covers a receivable. Drafts, voids, and merged sources do not. */
export function isActiveCollectionInvoice(invoice: { status: string; mergedIntoId?: string | null }): boolean {
  return invoice.status === "final" && !invoice.mergedIntoId;
}

/**
 * Invoices still shown on a receivable. Merged sources drop out.
 * A statement is listed on every receivable its lines point at.
 */
export function visibleInvoiceIdsByReceivable(
  invoices: InvoiceVisibilityLink[],
  lines: { invoiceId: string; receivableId: string | null }[],
): Map<string, string[]> {
  const visibleIds = new Set(invoices.filter((invoice) => isActiveCollectionInvoice(invoice)).map((invoice) => invoice.id));
  const extraReceivables = new Map<string, string[]>();
  for (const line of lines) {
    if (!line.receivableId || !visibleIds.has(line.invoiceId)) continue;
    const list = extraReceivables.get(line.invoiceId) ?? [];
    if (!list.includes(line.receivableId)) list.push(line.receivableId);
    extraReceivables.set(line.invoiceId, list);
  }

  const byReceivable = new Map<string, string[]>();
  for (const invoice of invoices) {
    if (!visibleIds.has(invoice.id)) continue;
    const receivableIds = new Set<string>();
    if (invoice.receivableId) receivableIds.add(invoice.receivableId);
    for (const receivableId of extraReceivables.get(invoice.id) ?? []) receivableIds.add(receivableId);
    for (const receivableId of receivableIds) {
      const list = byReceivable.get(receivableId) ?? [];
      if (!list.includes(invoice.id)) list.push(invoice.id);
      byReceivable.set(receivableId, list);
    }
  }
  return byReceivable;
}
