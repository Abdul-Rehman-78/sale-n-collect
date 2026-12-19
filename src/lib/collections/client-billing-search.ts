import type { BillingFilters, BillingSortKey } from "@/lib/collections/whatsapp-billing/filters";
import type { BillingListResult, BillingRow, BillingWorkspaceSummary } from "@/lib/collections/whatsapp-billing/types";
import type { EmailBillingListResult, EmailBillingRow } from "@/lib/collections/email-billing/types";

/** Maximum rows returned for instant client-side search/sort/pagination; larger queues stay server-paginated. */
export const CLIENT_BILLING_SEARCH_MAX_ROWS = 500;

type SortableBillingRow = {
  id: string;
  invoiceNo: string;
  partyName: string;
  invoiceDate: string | null;
  dueDate: string | null;
  amount: number;
  balance: number;
  ageDays: number;
  lastSentAt: string | null;
};

function compareText(a: string | null | undefined, b: string | null | undefined): number {
  return (a ?? "").localeCompare(b ?? "", undefined, { sensitivity: "base", numeric: true });
}

function compareDate(a: string | null | undefined, b: string | null | undefined): number {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return a < b ? -1 : a > b ? 1 : 0;
}

export function sortBillingRowsClient<T extends SortableBillingRow>(
  rows: readonly T[],
  sort: BillingSortKey,
  dir: "asc" | "desc",
): T[] {
  const factor = dir === "desc" ? -1 : 1;
  return [...rows].sort((a, b) => {
    let cmp = 0;
    switch (sort) {
      case "invoiceNo":
        cmp = compareText(a.invoiceNo, b.invoiceNo);
        break;
      case "partyName":
        cmp = compareText(a.partyName, b.partyName);
        break;
      case "invoiceDate":
        cmp = compareDate(a.invoiceDate, b.invoiceDate);
        break;
      case "dueDate":
        cmp = compareDate(a.dueDate, b.dueDate);
        break;
      case "amount":
        cmp = a.amount - b.amount;
        break;
      case "balance":
        cmp = a.balance - b.balance;
        break;
      case "age":
        cmp = a.ageDays - b.ageDays;
        break;
      case "lastSent":
        cmp = compareDate(a.lastSentAt, b.lastSentAt);
        break;
    }
    if (cmp !== 0) return cmp * factor;
    return compareText(a.id, b.id);
  });
}

function matchesTokens(haystack: string, tokens: string[]): boolean {
  for (const token of tokens) {
    if (!haystack.includes(token)) return false;
  }
  return true;
}

export function filterWhatsAppRowsClient(rows: readonly BillingRow[], query: string): BillingRow[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return [...rows];
  const tokens = trimmed.split(/\s+/).filter(Boolean);
  return rows.filter((row) => {
    const haystack = [
      row.partyName,
      row.invoiceNo,
      row.phone,
      row.parentName,
      row.receivableStatusLabel,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return matchesTokens(haystack, tokens);
  });
}

export function filterEmailRowsClient(rows: readonly EmailBillingRow[], query: string): EmailBillingRow[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return [...rows];
  const tokens = trimmed.split(/\s+/).filter(Boolean);
  return rows.filter((row) => {
    const haystack = [
      row.partyName,
      row.invoiceNo,
      row.email,
      row.phone,
      row.receivableStatusLabel,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return matchesTokens(haystack, tokens);
  });
}

function summarizeWhatsAppClient(rows: readonly BillingRow[]): BillingWorkspaceSummary {
  let outstanding = 0;
  let readyCount = 0;
  let overdueCount = 0;
  let blockedCount = 0;
  for (const row of rows) {
    if (row.balance > 0.005) outstanding += row.balance;
    if (row.selectable && row.phoneOk) readyCount += 1;
    if (row.ageDays > 0 && row.balance > 0.005 && row.receivableStatus !== "paid" && row.receivableStatus !== "written_off") {
      overdueCount += 1;
    }
    if ((!row.selectable || !row.phoneOk) && row.balance > 0.005 && row.receivableStatus !== "paid" && row.receivableStatus !== "written_off") {
      blockedCount += 1;
    }
  }
  return { outstanding, readyCount, overdueCount, blockedCount };
}

function summarizeEmailClient(rows: readonly EmailBillingRow[]): BillingWorkspaceSummary {
  let outstanding = 0;
  let readyCount = 0;
  let overdueCount = 0;
  let blockedCount = 0;
  for (const row of rows) {
    if (row.balance > 0.005) outstanding += row.balance;
    if (row.selectable && row.emailOk) readyCount += 1;
    if (row.ageDays > 0) overdueCount += 1;
    if (row.doNotMessage || !row.emailOk || !row.hasCollectionInvoice) blockedCount += 1;
  }
  return { outstanding, readyCount, overdueCount, blockedCount };
}

export function applyClientWhatsAppBillingView(
  data: BillingListResult,
  filters: BillingFilters,
  query: string,
): BillingListResult {
  if (!data.allRows) return data;
  const filtered = filterWhatsAppRowsClient(data.allRows, query);
  const sorted = sortBillingRowsClient(filtered, filters.sort, filters.dir);
  const total = sorted.length;
  const pageCount = Math.max(1, Math.ceil(total / filters.pageSize));
  const safePage = Math.min(Math.max(1, filters.page), pageCount);
  const start = (safePage - 1) * filters.pageSize;
  const pageRows = sorted.slice(start, start + filters.pageSize);
  const summary = query.trim() ? summarizeWhatsAppClient(filtered) : data.summary;
  return {
    ...data,
    summary,
    rows: pageRows,
    total,
    page: safePage,
    pageSize: filters.pageSize,
  };
}

export function applyClientEmailBillingView(
  data: EmailBillingListResult,
  filters: BillingFilters,
  query: string,
): EmailBillingListResult {
  if (!data.allRows) return data;
  const filtered = filterEmailRowsClient(data.allRows, query);
  const sorted = sortBillingRowsClient(filtered, filters.sort, filters.dir);
  const total = sorted.length;
  const pageCount = Math.max(1, Math.ceil(total / filters.pageSize));
  const safePage = Math.min(Math.max(1, filters.page), pageCount);
  const start = (safePage - 1) * filters.pageSize;
  const pageRows = sorted.slice(start, start + filters.pageSize);
  const summary = query.trim() ? summarizeEmailClient(filtered) : data.summary;
  return {
    ...data,
    summary,
    rows: pageRows,
    total,
    page: safePage,
    pageSize: filters.pageSize,
  };
}
