import type { Receivable } from "@/types/database";
import { ageingBucket, isAwaitingPayment, isOverdue, isReceivableStatus, outstandingOf, type AgeingBucket } from "./status";

export type OverviewAgeingBucket = AgeingBucket | "undated";
export const AGEING_LABELS: Record<OverviewAgeingBucket, string> = {
  current: "Not overdue", "1-30": "1–30 days", "31-60": "31–60 days",
  "61-90": "61–90 days", "90+": "90+ days", undated: "No due date",
};

export type ReceivablesFilter = {
  q?: string;
  statuses?: string[];
  awaitingPaymentOnly?: boolean;
  overdueOnly?: boolean;
  openOnly?: boolean;
  partyType?: string;
  partyId?: string;
  from?: string;
  to?: string;
  ageing?: OverviewAgeingBucket;
  /** Only clients whose name marks them as a private limited company (PVT / PRIVATE). */
  companyKind?: "private_limited";
};

/** Matches "PVT", "PVT LTD", "PRIVATE LIMITED", "(PRIVATE)", "(SMC-PRIVATE)" in a client name. */
export function isPrivateLimitedName(name: string): boolean {
  return /\b(?:private|pvt)\b/i.test(name);
}

export function isOpenReceivable(row: Pick<Receivable, "status" | "amountTotal" | "amountPaid">): boolean {
  return row.status !== "paid" && row.status !== "written_off" && outstandingOf(row) > 0.005;
}

/** Shared by the overview and its drill-downs so their balances reconcile. */
export function matchesReceivableFilter(row: Receivable, filter: ReceivablesFilter, now = new Date()): boolean {
  if (row.deletedAt) return false;
  if ((filter.openOnly || filter.overdueOnly || filter.ageing) && !isOpenReceivable(row)) return false;
  if (filter.awaitingPaymentOnly && !isAwaitingPayment(row)) return false;
  if (filter.statuses?.length && !filter.statuses.includes(row.status)) return false;
  if (filter.overdueOnly && !isOverdue(row, now)) return false;
  if (filter.partyType && row.partyType !== filter.partyType) return false;
  if (filter.partyId && row.partyId !== filter.partyId) return false;
  if (filter.from && (!row.dueDate || row.dueDate < filter.from)) return false;
  if (filter.to && (!row.dueDate || row.dueDate > filter.to)) return false;
  if (filter.ageing && (row.dueDate ? ageingBucket(row.dueDate, now) : "undated") !== filter.ageing) return false;
  if (filter.companyKind === "private_limited" && !isPrivateLimitedName(row.partyName)) return false;
  const q = filter.q?.trim().toLowerCase();
  return !q || `${row.referenceNo} ${row.partyName} ${row.contactName} ${row.description} ${row.projectRef} ${row.tags}`.toLowerCase().includes(q);
}

function validDate(value: string | null): string | undefined {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : undefined;
}

export function parseReceivableListUrl(params: Pick<URLSearchParams, "get">) {
  const status = params.get("status") ?? "";
  const partyType = params.get("partyType") ?? "";
  const partyId = params.get("partyId")?.trim() ?? "";
  const ageing = params.get("ageing") ?? "";
  const filter: ReceivablesFilter = {
    // Keep spaces as typed: the URL is the input's source, so trimming here drops a space mid-name.
    // matchesReceivableFilter trims when filtering.
    q: params.get("q") || undefined,
    statuses: isReceivableStatus(status) ? [status] : undefined,
    awaitingPaymentOnly: status === "__awaiting_payment__" || undefined,
    openOnly: params.get("open") === "1" || undefined,
    overdueOnly: params.get("overdue") === "1" || undefined,
    partyType: partyType.trim() ? partyType.trim().slice(0, 40) : undefined,
    partyId: partyId ? partyId.slice(0, 80) : undefined,
    from: validDate(params.get("dueFrom")),
    to: validDate(params.get("dueTo")),
    ageing: Object.hasOwn(AGEING_LABELS, ageing) ? ageing as OverviewAgeingBucket : undefined,
    companyKind: params.get("company") === "private" ? "private_limited" : undefined,
  };
  return { filter, receivableId: params.get("receivableId")?.trim() || null };
}

export function receivablesHref(params: Record<string, string>): string {
  return `/collections/receivables?${new URLSearchParams(params).toString()}`;
}

export const RECEIVABLE_SORT_OPTIONS = [
  { value: "priority", label: "Collection priority" },
  { value: "newest", label: "Newest" },
  { value: "balance", label: "Highest balance" },
] as const;
export type ReceivableListSort = typeof RECEIVABLE_SORT_OPTIONS[number]["value"];

/** Apply the workspace default without changing the meaning of overview drill-downs. */
export function resolveReceivableListView(params: Pick<URLSearchParams, "get">) {
  const parsed = parseReceivableListUrl(params);
  const hasDrilldown = ["q", "status", "partyType", "partyId", "overdue", "dueFrom", "dueTo", "ageing", "company"]
    .some((key) => Boolean(params.get(key)));
  const closedStatus = parsed.filter.statuses?.some((status) => status === "paid" || status === "written_off");
  const openOnly = !closedStatus && (params.get("open") === "1" || (params.get("open") !== "0" && !hasDrilldown));
  const sortValue = params.get("sort");
  const sort: ReceivableListSort = sortValue === "newest" || sortValue === "balance" ? sortValue : "priority";
  return { ...parsed, filter: { ...parsed.filter, openOnly: openOnly || undefined }, sort };
}

/** Stable list ordering, before pagination. Never mutates the server result. */
export function compareReceivableRows<T extends {
  id: string; createdAt: string; dueDate: string | null; overdue: boolean; outstanding: number;
}>(a: T, b: T, sort: ReceivableListSort): number {
  const newest = b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id);
  if (sort === "newest") return newest;
  if (sort === "balance") return b.outstanding - a.outstanding || newest;
  return Number(b.overdue) - Number(a.overdue)
    || (a.dueDate ?? "9999-12-31").localeCompare(b.dueDate ?? "9999-12-31") || newest;
}

export function sortReceivableRows<T extends {
  id: string; createdAt: string; dueDate: string | null; overdue: boolean; outstanding: number;
}>(rows: T[], sort: ReceivableListSort): T[] {
  return [...rows].sort((a, b) => compareReceivableRows(a, b, sort));
}
