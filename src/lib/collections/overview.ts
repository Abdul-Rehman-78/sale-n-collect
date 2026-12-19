import "server-only";
import type { CollectionDispatchLog, Receivable, ReceivablePayment, ReceivableStatus, ReceivableStatusHistory } from "@/types/database";
import { ageingBucket, businessDateIso, daysOverdue, outstandingOf, RECEIVABLE_STATUSES } from "./status";
import { AGEING_LABELS, isOpenReceivable, type OverviewAgeingBucket } from "./receivable-filters";
import type { OverviewRange } from "./overview-period";

export type OverviewReceivable = Pick<Receivable, "id" | "referenceNo" | "partyName" | "status" | "amountTotal" | "amountPaid" | "dueDate" | "createdAt" | "deletedAt"> & { invoiceDate?: string | null; contactPhone?: string | null };
export type OverviewPayment = Pick<ReceivablePayment, "receivableId" | "amount" | "paidOn" | "approvalStatus">;
export type OverviewDispatch = Pick<CollectionDispatchLog, "status" | "sentAt">;
export type OverviewHistory = Pick<ReceivableStatusHistory, "id" | "receivableId" | "changedAt" | "fromStatus" | "toStatus" | "reason" | "changedByName">;

export type OverviewBankCredits = {
  /** Credits (money in) from bank statements in the period. */
  creditCount: number;
  creditAmount: number;
  /** Credits already recorded as payments on receivables. */
  recordedAmount: number;
  /** Credits not yet recorded: awaiting approval or without a match. */
  unmatchedCount: number;
  unmatchedAmount: number;
};

export const EMPTY_OVERVIEW_BANK_CREDITS: OverviewBankCredits = {
  creditCount: 0,
  creditAmount: 0,
  recordedAmount: 0,
  unmatchedCount: 0,
  unmatchedAmount: 0,
};

export type CollectionsOverview = {
  asOf: string;
  upcomingThrough: string;
  range: OverviewRange | null;
  bankCredits: OverviewBankCredits;
  /** Sum of invoice totals in the selected period. */
  billedTotal: number;
  /** Approved payments, all time. */
  collectedOverall: number;
  /** Approved payments inside the selected period (all time when no period). */
  collectedInPeriod: number;
  totalOutstanding: number;
  openCount: number;
  overdueAmount: number;
  overdueCount: number;
  overdueShare: number;
  dueSoonAmount: number;
  dueSoonCount: number;
  sentThisMonth: number;
  collectedThisMonth: number;
  avgDaysToCollect: number | null;
  ageing: { bucket: OverviewAgeingBucket; label: string; amount: number; count: number }[];
  stages: { status: ReceivableStatus; label: string; color: string; amount: number; count: number }[];
  stageTrendRows: { date: string; status: ReceivableStatus; amount: number }[];
  priorityReceivables: { id: string; referenceNo: string; partyName: string; contactPhone: string; status: ReceivableStatus; outstanding: number; dueDate: string | null; daysOverdue: number }[];
  recentActivity: { id: string; receivableId: string; at: string; referenceNo: string; partyName: string; fromStatus: string; toStatus: string; reason: string; actor: string }[];
};

/** How many recent events the overview lists. */
export const RECENT_ACTIVITY_LIMIT = 8;

const dayNumber = (date: string) => Date.parse(`${date.slice(0, 10)}T00:00:00Z`) / 86_400_000;

export function buildCollectionsOverview(
  rows: OverviewReceivable[], payments: OverviewPayment[], dispatches: OverviewDispatch[],
  history: OverviewHistory[], now = new Date(), range: OverviewRange | null = null,
  bankCredits: OverviewBankCredits = EMPTY_OVERVIEW_BANK_CREDITS,
): CollectionsOverview {
  const asOf = businessDateIso(now);
  const monthStart = `${asOf.slice(0, 7)}-01`;
  const upcomingThrough = new Date((dayNumber(asOf) + 6) * 86_400_000).toISOString().slice(0, 10);
  const visible = rows.filter((row) => !row.deletedAt);
  const scoped = range ? visible.filter((row) => {
    const date = (row.invoiceDate || businessDateIso(new Date(row.createdAt))).slice(0, 10);
    return date >= range.from && date <= range.to;
  }) : visible;
  const open = scoped.filter(isOpenReceivable);
  const overdue = open.filter((row) => row.dueDate && row.dueDate < asOf);
  const dueSoon = open.filter((row) => row.dueDate && row.dueDate >= asOf && row.dueDate <= upcomingThrough);
  const sum = (items: OverviewReceivable[]) => items.reduce((total, row) => total + outstandingOf(row), 0);
  const totalOutstanding = sum(open);
  const overdueAmount = sum(overdue);
  const approved = payments.filter((payment) => payment.approvalStatus === "approved" && payment.paidOn <= asOf);
  const finalPayment = new Map<string, string>();
  for (const payment of approved) {
    if (Number(payment.amount) <= 0) continue;
    if (!finalPayment.has(payment.receivableId) || finalPayment.get(payment.receivableId)! < payment.paidOn) {
      finalPayment.set(payment.receivableId, payment.paidOn);
    }
  }
  const collectionDays = scoped.filter((row) => row.status === "paid").flatMap((row) => {
    const paidOn = finalPayment.get(row.id);
    if (!paidOn) return [];
    const created = new Date(row.createdAt);
    if (Number.isNaN(created.getTime())) return [];
    return [Math.max(0, dayNumber(paidOn) - dayNumber(businessDateIso(created)))];
  });
  const ageing = (Object.entries(AGEING_LABELS) as [OverviewAgeingBucket, string][]).map(([bucket, label]) => {
    const items = open.filter((row) => (row.dueDate ? ageingBucket(row.dueDate, now) : "undated") === bucket);
    return { bucket, label, amount: sum(items), count: items.length };
  });
  const stages = RECEIVABLE_STATUSES.filter((stage) => stage.key !== "disputed" && stage.key !== "written_off").map((stage) => {
    const items = stage.key === "paid" ? scoped.filter((row) => row.status === "paid") : open.filter((row) => row.status === stage.key);
    const amount = stage.key === "paid"
      ? items.reduce((total, row) => total + (Number(row.amountPaid) || 0), 0)
      : sum(items);
    return { status: stage.key, label: stage.label, color: stage.color, amount, count: items.length };
  });
  const stageTrendRows = scoped.filter((row) => row.status !== "written_off" && row.status !== "disputed").map((row) => ({
    date: (row.invoiceDate || businessDateIso(new Date(row.createdAt))).slice(0, 10),
    status: row.status,
    amount: row.status === "paid" ? Number(row.amountPaid) || 0 : outstandingOf(row),
  }));
  const byId = new Map(visible.map((row) => [row.id, row]));
  return {
    asOf, upcomingThrough, range, bankCredits, totalOutstanding, openCount: open.length,
    billedTotal: scoped.reduce((total, row) => total + (Number(row.amountTotal) || 0), 0),
    collectedOverall: approved.reduce((total, payment) => total + (Number(payment.amount) || 0), 0),
    collectedInPeriod: approved.filter((payment) => !range || (payment.paidOn >= range.from && payment.paidOn <= range.to)).reduce((total, payment) => total + (Number(payment.amount) || 0), 0),
    overdueAmount, overdueCount: overdue.length, overdueShare: totalOutstanding ? overdueAmount / totalOutstanding * 100 : 0,
    dueSoonAmount: sum(dueSoon), dueSoonCount: dueSoon.length,
    sentThisMonth: dispatches.filter((dispatch) => {
      const timestamp = new Date(dispatch.sentAt);
      if (Number.isNaN(timestamp.getTime()) || timestamp > now) return false;
      const date = businessDateIso(timestamp);
      return (dispatch.status === "sent" || dispatch.status === "delivered") && date >= (range?.from ?? monthStart) && date <= (range?.to ?? asOf);
    }).length,
    collectedThisMonth: approved.filter((payment) => payment.paidOn >= monthStart).reduce((total, payment) => total + (Number(payment.amount) || 0), 0),
    avgDaysToCollect: collectionDays.length ? Math.round(collectionDays.reduce((a, b) => a + b, 0) / collectionDays.length) : null,
    ageing, stages, stageTrendRows,
    priorityReceivables: [...open].sort((a, b) =>
      (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || outstandingOf(b) - outstandingOf(a) || a.id.localeCompare(b.id),
    ).slice(0, 5).map((row) => ({
      id: row.id, referenceNo: row.referenceNo, partyName: row.partyName, contactPhone: row.contactPhone ?? "", status: row.status,
      outstanding: outstandingOf(row), dueDate: row.dueDate, daysOverdue: daysOverdue(row.dueDate, now),
    })),
    recentActivity: history.filter((event) => byId.has(event.receivableId)).sort((a, b) => b.changedAt.localeCompare(a.changedAt) || b.id.localeCompare(a.id)).slice(0, RECENT_ACTIVITY_LIMIT).map((event) => {
      const row = byId.get(event.receivableId)!;
      return { id: event.id, receivableId: row.id, at: event.changedAt, referenceNo: row.referenceNo,
        partyName: row.partyName, fromStatus: event.fromStatus, toStatus: event.toStatus,
        reason: event.reason.trim(), actor: event.changedByName.trim() || "System" };
    }),
  };
}
