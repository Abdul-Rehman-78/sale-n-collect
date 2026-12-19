import { businessDateIso } from "@/lib/collections/status";
import type { RecurringPlanStatus } from "@/types/database";

export type SchedulePlanLike = {
  startDate: string;
  endDate: string | null;
  billingDay: number;
  isLastDayOfMonth: boolean;
  status: RecurringPlanStatus;
};

export type PlanScheduleEvaluation = {
  isDueNow: boolean;
  dueMonth: string | null;
  dueDate: string | null;
  nextBillingDate: string | null;
  daysUntilNext: number | null;
  dueWithin30Days: boolean;
  /** Not due yet, but the billing date is 1–7 days away (eligible for early generation). */
  dueWithin7Days: boolean;
};

/** How many days before the billing date an invoice may be generated early. */
export const EARLY_GENERATION_WINDOW_DAYS = 7;

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function currentBusinessDateIso(now = new Date()): string {
  return businessDateIso(now);
}

/** Calendar days in a 1-indexed month (handles leap years accurately). */
export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function parseYearMonth(ym: string): { year: number; month: number } {
  const [y, m] = ym.slice(0, 7).split("-").map(Number);
  return {
    year: Number.isFinite(y) ? y : 2026,
    month: Number.isFinite(m) && m >= 1 && m <= 12 ? m : 1,
  };
}

export function addMonths(ym: string, delta: number): string {
  const { year, month } = parseYearMonth(ym);
  const d = new Date(Date.UTC(year, month - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}`;
}

export function diffCalendarDays(fromIso: string, toIso: string): number {
  const fromMs = Date.parse(`${fromIso.slice(0, 10)}T00:00:00Z`);
  const toMs = Date.parse(`${toIso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(fromMs) || Number.isNaN(toMs)) return 0;
  return Math.round((toMs - fromMs) / 86_400_000);
}

/** Resolves a plan's billing day (1–28 or Last day of month) to a YYYY-MM-DD date. */
export function resolveBillingDateForMonth(
  year: number,
  month: number,
  billingDay: number,
  isLastDayOfMonth: boolean,
): string {
  const maxDay = daysInMonth(year, month);
  const clamped = isLastDayOfMonth ? maxDay : Math.max(1, Math.min(28, Math.trunc(billingDay) || 1));
  return `${year}-${pad2(month)}-${pad2(Math.min(clamped, maxDay))}`;
}

/** True when `billingDateIso` is today or at most `EARLY_GENERATION_WINDOW_DAYS` days ahead. */
export function isWithinEarlyWindow(billingDateIso: string, todayIso: string): boolean {
  const days = diffCalendarDays(todayIso, billingDateIso);
  return days <= EARLY_GENERATION_WINDOW_DAYS;
}

function withinEarlyWindowDays(days: number): boolean {
  return days >= 1 && days <= EARLY_GENERATION_WINDOW_DAYS;
}

export function formatBillingPeriodLabel(billingMonth: string): string {
  const { year, month } = parseYearMonth(billingMonth);
  const name = MONTH_NAMES[month - 1] ?? "Month";
  return `${name} ${year}`;
}

export function servicePeriodText(billingMonth: string): string {
  return `Service period: ${formatBillingPeriodLabel(billingMonth)}`;
}

export function formatScheduleLabel(billingDay: number, isLastDayOfMonth: boolean): string {
  if (isLastDayOfMonth) return "Last day of month";
  const d = Math.max(1, Math.min(28, Math.trunc(billingDay) || 1));
  const mod100 = d % 100;
  const suffix =
    mod100 >= 11 && mod100 <= 13
      ? "th"
      : d % 10 === 1
        ? "st"
        : d % 10 === 2
          ? "nd"
          : d % 10 === 3
            ? "rd"
            : "th";
  return `${d}${suffix} of month`;
}

/**
 * Returns the effective billing date for a specific YYYY-MM month, respecting:
 * - Months before `startDate` return null.
 * - Mid-month start: if the billing day in the start month precedes `startDate`, the first
 *   invoice falls on `startDate` itself.
 * - End date: if the effective date exceeds `endDate`, returns null.
 */
export function effectiveBillingDateForMonth(plan: SchedulePlanLike, ym: string): string | null {
  const startIso = plan.startDate.slice(0, 10);
  const startYm = startIso.slice(0, 7);
  if (ym < startYm) return null;

  const { year, month } = parseYearMonth(ym);
  const resolved = resolveBillingDateForMonth(year, month, plan.billingDay, plan.isLastDayOfMonth);
  const effective = ym === startYm && resolved < startIso ? startIso : resolved;

  const endIso = plan.endDate ? plan.endDate.slice(0, 10) : null;
  if (endIso && effective > endIso) return null;

  return effective;
}

/**
 * Evaluates a plan on-demand against `todayIso` (Asia/Karachi) and the set of `YYYY-MM` months
 * that have already had a successful/in-progress billing run.
 *
 * - Paused and cancelled plans are never due and have no upcoming billing date.
 * - Delayed bulk processing: if the billing date in the current month has passed and no invoice
 *   has been generated for the current month yet, the plan remains due until processed.
 * - Capped at 1 invoice per calendar month: once `curYM` is in `generatedMonths`, `isDueNow`
 *   becomes false and `nextBillingDate` advances to the next eligible month.
 */
export function evaluatePlanSchedule(
  plan: SchedulePlanLike,
  generatedMonths: ReadonlySet<string>,
  todayIso: string,
): PlanScheduleEvaluation {
  if (plan.status !== "active") {
    return {
      isDueNow: false,
      dueMonth: null,
      dueDate: null,
      nextBillingDate: null,
      daysUntilNext: null,
      dueWithin30Days: false,
      dueWithin7Days: false,
    };
  }

  const today = todayIso.slice(0, 10);
  const curYm = today.slice(0, 7);
  const curEffective = effectiveBillingDateForMonth(plan, curYm);

  if (curEffective && !generatedMonths.has(curYm)) {
    if (curEffective <= today) {
      return {
        isDueNow: true,
        dueMonth: curYm,
        dueDate: curEffective,
        nextBillingDate: curEffective,
        daysUntilNext: 0,
        dueWithin30Days: true,
        dueWithin7Days: false,
      };
    }
    const days = diffCalendarDays(today, curEffective);
    return {
      isDueNow: false,
      dueMonth: null,
      dueDate: null,
      nextBillingDate: curEffective,
      daysUntilNext: days,
      dueWithin30Days: days >= 0 && days <= 30,
      dueWithin7Days: withinEarlyWindowDays(days),
    };
  }

  const startYm = plan.startDate.slice(0, 7);
  const nextBaseYm = addMonths(curYm, 1);
  let scanYm = startYm > nextBaseYm ? startYm : nextBaseYm;

  for (let i = 0; i < 24; i += 1) {
    const candidate = effectiveBillingDateForMonth(plan, scanYm);
    if (candidate && !generatedMonths.has(scanYm)) {
      const days = diffCalendarDays(today, candidate);
      return {
        isDueNow: false,
        dueMonth: null,
        dueDate: null,
        nextBillingDate: candidate,
        daysUntilNext: days,
        dueWithin30Days: days >= 0 && days <= 30,
        dueWithin7Days: withinEarlyWindowDays(days),
      };
    }
    scanYm = addMonths(scanYm, 1);
  }

  return {
    isDueNow: false,
    dueMonth: null,
    dueDate: null,
    nextBillingDate: null,
    daysUntilNext: null,
    dueWithin30Days: false,
    dueWithin7Days: false,
  };
}

export type RecurringInvoiceAmountBreakdown = {
  /** Base recurring monthly charge. */
  monthly: number;
  /** One-time previous balance included on this invoice (0 if none). */
  previous: number;
  /** Total amount actually billed (or to be billed) on this invoice. */
  total: number;
};

/**
 * Resolves the actual amount to be billed (or already billed by `run`) for a recurring plan.
 * - When a generated `run` is present, its stored `amount` is the source of truth because
 *   generation clears `plan.previousBalance` to 0 after adding it to the invoice.
 * - Otherwise, for `collection_receivable` plans, adds any pending `previousBalance`.
 */
export function effectiveInvoiceBreakdown(
  plan: {
    invoiceMode: "sale_invoice" | "collection_receivable";
    monthlyAmount: number;
    previousBalance?: number | null;
  },
  run?: { amount?: number | null } | null,
): RecurringInvoiceAmountBreakdown {
  const monthly = Math.max(0, Math.round((Number(plan.monthlyAmount) || 0) * 100) / 100);
  if (run && typeof run.amount === "number" && Number.isFinite(run.amount) && run.amount > 0) {
    const total = Math.round(run.amount * 100) / 100;
    const previous =
      plan.invoiceMode === "collection_receivable" && total > monthly
        ? Math.round((total - monthly) * 100) / 100
        : 0;
    return { monthly, previous, total };
  }
  const previous =
    plan.invoiceMode === "collection_receivable"
      ? Math.max(0, Math.round((Number(plan.previousBalance) || 0) * 100) / 100)
      : 0;
  return {
    monthly,
    previous,
    total: Math.round((monthly + previous) * 100) / 100,
  };
}
