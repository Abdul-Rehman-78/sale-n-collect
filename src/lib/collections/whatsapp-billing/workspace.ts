import { roundPkr } from "@/lib/collections/merge-invoices";
import { statusConfig } from "@/lib/collections/status";
import { PAYMENT_TOLERANCE } from "@/lib/collections/transition-policy";
import type { BillingFilters } from "./filters";
import type { BillingRow, BillingSelectionRow, BillingWorkspaceSummary } from "./types";

export const BILLING_SELECTION_LIMIT = 1000;
export const BILLING_AUTOMATION_LIMIT = 500;

export function isBillingSettled(row: Pick<BillingRow, "balance" | "receivableStatus">): boolean {
  return row.receivableStatus === "paid" || row.receivableStatus === "written_off" || row.balance <= PAYMENT_TOLERANCE;
}

/** Needs attention is a missing or opted-out contact. A missing invoice is not a contact problem. */
export function isBillingContactBlocked(row: Pick<BillingRow, "phoneOk" | "doNotMessage" | "selectable">): boolean {
  if (row.doNotMessage) return true;
  if (row.phoneOk === false) return true;
  if (typeof row.phoneOk !== "boolean") return !row.selectable;
  return false;
}

export function summarizeBillingRows(rows: readonly BillingRow[]): BillingWorkspaceSummary {
  return rows.reduce((summary, row) => {
    if (isBillingSettled(row)) return summary;
    return {
      outstanding: summary.outstanding + row.balance,
      readyCount: summary.readyCount + Number(row.selectable && row.phoneOk),
      overdueCount: summary.overdueCount + Number(row.ageDays > 0),
      blockedCount: summary.blockedCount + Number(isBillingContactBlocked(row)),
    };
  }, { outstanding: 0, readyCount: 0, overdueCount: 0, blockedCount: 0 });
}

export type BillingPaymentTone = "paid" | "partial" | "overdue" | "closed" | "open";

/** Partial wins over overdue pink. Fully paid wins over both. */
export function billingPaymentTone(
  row: Pick<BillingRow, "receivableStatus" | "balance" | "paid" | "ageDays" | "dueOffsetDays">,
  scope: "pending" | "monthly" = "pending",
): BillingPaymentTone {
  if (row.receivableStatus === "written_off") return "closed";
  if (row.receivableStatus === "paid" || row.balance <= PAYMENT_TOLERANCE) return "paid";
  if (row.paid > PAYMENT_TOLERANCE) return "partial";
  const overdueDays = scope === "monthly" ? (row.dueOffsetDays ?? row.ageDays) : row.ageDays;
  return overdueDays > 0 ? "overdue" : "open";
}

export function billingPaymentToneClass(tone: BillingPaymentTone): string {
  if (tone === "paid") return "bg-[var(--color-success-tint)]";
  if (tone === "partial") return "bg-[var(--color-warning-tint)]";
  if (tone === "overdue") return "bg-[color-mix(in_oklab,var(--destructive)_12%,transparent)]";
  if (tone === "closed") return "bg-muted/70";
  return "";
}

/** Local balance after the collections payment ledger accepts an amount. */
export function applyBillingPayment(row: BillingRow, amount: number): BillingRow {
  const paid = roundPkr(row.paid + amount);
  const balance = Math.max(0, roundPkr(row.amount - paid));
  const fully = balance <= PAYMENT_TOLERANCE;
  const receivableStatus = fully ? "paid" : "in_process";
  return {
    ...row,
    paid,
    balance: fully ? 0 : balance,
    receivableStatus,
    receivableStatusLabel: statusConfig(receivableStatus).label,
    selectable: !fully && !row.doNotMessage && balance > PAYMENT_TOLERANCE,
  };
}

/** Keep fully paid rows from this view when the pending query drops a zero balance. */
export function retainSessionPaidRows(serverRows: readonly BillingRow[], kept: readonly BillingRow[]): BillingRow[] {
  if (!kept.length) return [...serverRows];
  const seen = new Set(serverRows.map((row) => row.id));
  const extras = kept.filter((row) => !seen.has(row.id) && isBillingSettled(row) && row.receivableStatus !== "written_off");
  return extras.length ? [...extras, ...serverRows] : [...serverRows];
}

/** Page rows are also snapshots: selection must not depend on the capped bulk window. */
export function mergeSelection(current: ReadonlyMap<string, BillingSelectionRow>, rows: readonly BillingSelectionRow[]) {
  const next = new Map(current);
  for (const row of rows) if (row.selectable) next.set(row.id, row);
  if (next.size > BILLING_SELECTION_LIMIT) throw new Error("Select up to 1,000 invoices at a time.");
  return next;
}

export function audienceFilterKey(filters: BillingFilters): string {
  const { page: _page, pageSize: _pageSize, sort: _sort, dir: _dir, ...audience } = filters;
  void _page; void _pageSize; void _sort; void _dir;
  return JSON.stringify(audience);
}
