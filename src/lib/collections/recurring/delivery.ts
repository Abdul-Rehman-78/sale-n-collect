import { diffCalendarDays } from "@/lib/collections/recurring/schedule";
import type { RecurringPlanRow } from "@/lib/collections/recurring/types";
import type { RecurringBillingRun, RecurringPlan } from "@/types/database";

export type PendingChannels = { email: boolean; whatsapp: boolean };

/** Runs older than this are never treated as awaiting delivery. */
export const DELIVERY_PENDING_MAX_AGE_DAYS = 45;

/**
 * Channels an invoice of this plan still has to go out on. A channel is required when the plan is
 * active and has it switched on, and done only once a send on it succeeded. Draft sale invoices
 * cannot be sent at all.
 */
export function pendingDeliveryChannels(
  plan: Pick<RecurringPlan, "invoiceMode" | "postingBehavior" | "sendEmailOnPost" | "sendWhatsAppOnPost"> &
    Partial<Pick<RecurringPlan, "status">>,
  run: Pick<RecurringBillingRun, "status" | "billingDate" | "emailOutcome" | "whatsappOutcome"> | null,
  todayIso: string,
): PendingChannels {
  const none = { email: false, whatsapp: false };
  if (plan.status && plan.status !== "active") return none;
  if (!run || run.status !== "generated") return none;
  if (plan.invoiceMode === "sale_invoice" && plan.postingBehavior !== "post") return none;
  if (diffCalendarDays(run.billingDate, todayIso) > DELIVERY_PENDING_MAX_AGE_DAYS) return none;
  return {
    email: plan.sendEmailOnPost && run.emailOutcome !== "sent",
    whatsapp: plan.sendWhatsAppOnPost && run.whatsappOutcome !== "sent",
  };
}

/**
 * Splits recurring plan rows into the Due Queue and Upcoming (next 7 days) tabs.
 * Only active plans appear in either queue; paused and cancelled plans are always excluded
 * (their already-generated invoices remain accessible under All Recurring Plans and Invoices).
 */
export function partitionRecurringQueues(
  rows: RecurringPlanRow[],
  today: string,
): { dueQueue: RecurringPlanRow[]; upcoming: RecurringPlanRow[] } {
  const activeRows = rows.filter((row) => row.status === "active");

  const withPendingDates = (row: RecurringPlanRow): RecurringPlanRow => {
    const run = row.pendingRun;
    if (!run) return row;
    return {
      ...row,
      isDueNow: false,
      dueDate: run.billingDate,
      nextBillingDate: run.billingDate,
      daysUntilNext: diffCalendarDays(today, run.billingDate),
    };
  };

  const pendingDueRows = activeRows
    .filter((row) => row.pendingRun && row.pendingRun.billingDate <= today)
    .map(withPendingDates);
  const pendingUpcomingRows = activeRows
    .filter((row) => row.pendingRun && row.pendingRun.billingDate > today)
    .map(withPendingDates);

  const dueQueue = [
    ...pendingDueRows,
    ...activeRows.filter((row) => row.isDueNow && !row.pendingRun),
  ].sort(
    (a, b) =>
      (a.dueDate ?? "").localeCompare(b.dueDate ?? "") ||
      a.partyName.localeCompare(b.partyName),
  );

  const upcoming = [
    ...pendingUpcomingRows,
    ...activeRows.filter((row) => row.dueWithin7Days && !row.pendingRun),
  ].sort(
    (a, b) =>
      (a.nextBillingDate ?? "").localeCompare(b.nextBillingDate ?? "") ||
      a.partyName.localeCompare(b.partyName),
  );

  return { dueQueue, upcoming };
}
