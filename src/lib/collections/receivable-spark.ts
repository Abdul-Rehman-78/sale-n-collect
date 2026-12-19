import { businessDateIso } from "@/lib/collections/status";

export type SparkPoint = { value: number };

/** Points on each Collections KPI sparkline. The last point is the headline. */
export const RECEIVABLE_SPARK_POINTS = 15;

const MONEY_EPS = 0.05;
const PAID_EPS = 0.005;

export type ReceivableSparkInput = {
  id: string;
  invoiceDate: string | null;
  createdAt: string;
  dueDate: string | null;
  amountTotal: number;
  amountPaid: number;
  status: string;
  /** Current unpaid amount shown on the card (`outstandingOf`). */
  outstanding: number;
  /** Current overdue flag (`isOverdue`), matching the Overdue card. */
  overdue: boolean;
  /** Issue dates of collection invoices linked to this receivable. */
  invoiceIssueDates?: string[];
};

export type ReceivableSparkPayment = {
  receivableId: string;
  amount: number;
  paidOn: string;
  approvalStatus: string;
};

export type ReceivableSparkStatusEvent = {
  receivableId: string;
  toStatus: string;
  changedAt: string;
};

export type ReceivableSparkSeries = {
  outstanding: SparkPoint[];
  overdue: SparkPoint[];
  openItems: SparkPoint[];
  collected: SparkPoint[];
};

type DatedPayment = { day: string; amount: number };
type DatedStatus = { toStatus: string; changedAt: string; day: string };

function asBusinessDay(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return businessDateIso(parsed);
}

function addUtcDays(iso: string, days: number): string {
  const time = Date.parse(`${iso}T00:00:00Z`);
  if (Number.isNaN(time)) return iso;
  return new Date(time + days * 86_400_000).toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string): number {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  return Math.round((end - start) / 86_400_000);
}

function dailyEnding(today: string, count: number): string[] {
  return Array.from({ length: count }, (_, index) => addUtcDays(today, -(count - 1 - index)));
}

/**
 * Sample dates ending today. Short histories stay on a daily window so a new
 * receivable steps up at the end. Longer histories are spread from the day
 * before the first event through today.
 */
export function receivableSparkAsOfDates(earliest: string | null, today: string, count = RECEIVABLE_SPARK_POINTS): string[] {
  if (!earliest || earliest > today) return dailyEnding(today, count);
  const start = addUtcDays(earliest, -1);
  const span = daysBetween(start, today);
  if (span < count - 1) return dailyEnding(today, count);
  const dates: string[] = [];
  let previous = "";
  for (let index = 0; index < count; index++) {
    let day = index === count - 1 ? today : addUtcDays(start, Math.round((span * index) / (count - 1)));
    if (previous && day <= previous) day = addUtcDays(previous, 1);
    if (day > today) day = today;
    dates.push(day);
    previous = day;
  }
  dates[count - 1] = today;
  return dates;
}

/** When the unpaid balance starts: invoice date, else a linked invoice, else creation. */
export function receivableBookDate(row: ReceivableSparkInput, today: string): string {
  const created = asBusinessDay(row.createdAt) ?? today;
  const invoice = asBusinessDay(row.invoiceDate);
  const issued = (row.invoiceIssueDates ?? [])
    .map((value) => asBusinessDay(value))
    .filter((value): value is string => Boolean(value))
    .sort();
  const preferred = invoice ?? issued[0] ?? created;
  if (preferred <= today) return preferred;
  return created <= today ? created : preferred;
}

function headlines(rows: ReceivableSparkInput[]) {
  let outstanding = 0;
  let overdue = 0;
  let openItems = 0;
  let collected = 0;
  for (const row of rows) {
    const unpaid = Number(row.outstanding) || 0;
    outstanding += unpaid;
    if (row.overdue) overdue += unpaid;
    if (row.status !== "paid" && row.status !== "written_off") openItems += 1;
    collected += Number(row.amountPaid) || 0;
  }
  return { outstanding, overdue, openItems, collected };
}

function emptySeries(count: number): ReceivableSparkSeries {
  const zeros = () => Array.from({ length: count }, () => ({ value: 0 }));
  return { outstanding: zeros(), overdue: zeros(), openItems: zeros(), collected: zeros() };
}

function paidAsOf(target: number, book: string, dated: DatedPayment[], asOf: string): number {
  if (target <= 0) return 0;
  const recorded = dated.reduce((sum, payment) => sum + payment.amount, 0);
  if (dated.length > 0 && Math.abs(recorded - target) <= MONEY_EPS) {
    return dated.reduce((sum, payment) => (payment.day <= asOf ? sum + payment.amount : sum), 0);
  }
  return book <= asOf ? target : 0;
}

function statusAsOf(
  row: ReceivableSparkInput,
  events: DatedStatus[],
  asOf: string,
  book: string,
  paid: number,
): string | null {
  if (book > asOf) return null;
  let latest: DatedStatus | null = null;
  for (const event of events) {
    if (event.day > asOf) continue;
    if (!latest || event.changedAt >= latest.changedAt) latest = event;
  }
  if (latest) return latest.toStatus;
  if (events.length > 0) return "pending";
  if (row.status === "paid") {
    return paid >= Number(row.amountTotal) - PAID_EPS ? "paid" : "pending";
  }
  return row.status;
}

function isOpenStatus(status: string | null): boolean {
  return status !== null && status !== "paid" && status !== "written_off";
}

/**
 * Running balances for the four Collections KPI cards.
 * Outstanding includes written-off balances, matching the list total.
 * Overdue and open items follow `isOverdue` / the open-count status rules.
 * Collected follows approved `paidOn` dates when those payments sum to `amountPaid`.
 * The last point of each series is the current headline for the same rows.
 */
export function buildReceivableSparkSeries(
  rows: ReceivableSparkInput[],
  payments: ReceivableSparkPayment[],
  history: ReceivableSparkStatusEvent[],
  today: string,
  points = RECEIVABLE_SPARK_POINTS,
): ReceivableSparkSeries {
  if (!rows.length || points < 1) return emptySeries(Math.max(points, 1));

  const paymentsById = new Map<string, DatedPayment[]>();
  for (const payment of payments) {
    if (payment.approvalStatus !== "approved") continue;
    const day = asBusinessDay(payment.paidOn);
    const amount = Number(payment.amount) || 0;
    if (!day || amount <= 0) continue;
    const list = paymentsById.get(payment.receivableId) ?? [];
    list.push({ day, amount });
    paymentsById.set(payment.receivableId, list);
  }

  const historyById = new Map<string, DatedStatus[]>();
  for (const event of history) {
    const day = asBusinessDay(event.changedAt);
    if (!day || !event.toStatus) continue;
    const list = historyById.get(event.receivableId) ?? [];
    list.push({ toStatus: event.toStatus, changedAt: event.changedAt, day });
    historyById.set(event.receivableId, list);
  }

  let earliest: string | null = null;
  const consider = (day: string | null) => {
    if (!day || day > today) return;
    if (!earliest || day < earliest) earliest = day;
  };
  for (const row of rows) {
    consider(receivableBookDate(row, today));
    consider(asBusinessDay(row.dueDate));
  }
  for (const dated of paymentsById.values()) {
    for (const payment of dated) consider(payment.day);
  }

  const dates = receivableSparkAsOfDates(earliest, today, points);
  const prepared = rows.map((row) => ({
    row,
    book: receivableBookDate(row, today),
    due: asBusinessDay(row.dueDate),
    targetPaid: Math.max(0, Number(row.amountPaid) || 0),
    amountTotal: Number(row.amountTotal) || 0,
    dated: paymentsById.get(row.id) ?? [],
    events: historyById.get(row.id) ?? [],
  }));

  const series = dates.map((asOf) => {
    let outstanding = 0;
    let overdue = 0;
    let openItems = 0;
    let collected = 0;
    for (const item of prepared) {
      const paid = paidAsOf(item.targetPaid, item.book, item.dated, asOf);
      collected += paid;
      if (item.book > asOf) continue;
      const unpaid = Math.max(0, item.amountTotal - paid);
      outstanding += unpaid;
      const status = statusAsOf(item.row, item.events, asOf, item.book, paid);
      if (!isOpenStatus(status)) continue;
      openItems += 1;
      if (item.due && item.due < asOf) overdue += unpaid;
    }
    return { outstanding, overdue, openItems, collected };
  });

  const current = headlines(rows);
  const last = series.length - 1;
  series[last] = {
    outstanding: current.outstanding,
    overdue: current.overdue,
    openItems: current.openItems,
    collected: current.collected,
  };

  return {
    outstanding: series.map((point) => ({ value: point.outstanding })),
    overdue: series.map((point) => ({ value: point.overdue })),
    openItems: series.map((point) => ({ value: point.openItems })),
    collected: series.map((point) => ({ value: point.collected })),
  };
}
