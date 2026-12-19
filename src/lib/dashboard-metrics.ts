import {
  countPostedFbrBacklog,
  countPostedSaleInvoices,
  fiscalizationRateOnPostedEligible,
  grossPostedSalesTotal,
  isPostedFbrBacklog,
  isPostedSaleInvoice,
  netPurchaseSpend,
  countFailedFbr,
} from "@/lib/analytics/cohorts";
import { docsInWindow, periodWindow } from "@/lib/analytics/period-bounds";
import { documentPayableAmount } from "@/lib/invoice-templates/utility-bill/payable-total";
import { addDaysIso, pkr, todayIso } from "@/lib/format";
import type { Document, Party } from "@/types/database";

export type DashboardPeriod = "daily" | "weekly" | "monthly";

export type DashboardKpi = {
  id: string;
  label: string;
  value: string;
  hint: string;
  delta: number;
  /** Per-bucket counts for the card sparkline (same bucketing as the sales chart). */
  series?: { value: number }[];
};

export type DashboardChartPoint = {
  label: string;
  value: number;
};

export type DashboardRecentTxn = {
  id: string;
  name: string;
  date: string;
  amount: number;
  direction: "in" | "out";
  href: string;
};

export type DashboardExtra = {
  purchasesValue: string;
  purchasesDelta: number;
  fiscalizedRate: number;
  fiscalizedCount: number;
  avgInvoice: string;
  topCustomer: { name: string; value: string } | null;
  failedFbr: number;
  pendingFbr: number;
  postedPendingFbr: number;
};

export type DashboardPeriodData = {
  kpis: DashboardKpi[];
  chart: DashboardChartPoint[];
  recent: DashboardRecentTxn[];
  extra: DashboardExtra;
};

function parseDate(iso: string) {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function monthKey(iso: string) {
  return iso.slice(0, 7);
}

function startOfWeek(iso: string) {
  const d = parseDate(iso);
  if (!d) return iso;
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d.toISOString().slice(0, 10);
}

function inRange(date: string, from: string, to: string) {
  return date >= from && date <= to;
}

function pctDelta(current: number, previous: number) {
  if (!previous) return current ? 100 : 0;
  return Math.round(((current - previous) / previous) * 100);
}

function deltaHint(delta: number, period: DashboardPeriod) {
  const scope =
    period === "daily" ? "yesterday" : period === "weekly" ? "last week" : "last month";
  const sign = delta > 0 ? "+" : "";
  return `${sign}${delta}% from ${scope}`;
}

function salesInRange(docs: Document[], from: string, to: string) {
  return docs.filter((d) => inRange(d.date, from, to));
}

/** Time buckets for KPI sparklines — mirrors buildChart's daily/weekly/monthly granularity. */
function kpiSeriesBuckets(period: DashboardPeriod, today: string): { from: string; to: string }[] {
  if (period === "daily") {
    return Array.from({ length: 7 }, (_, index) => {
      const day = addDaysIso(today, -6 + index);
      return { from: day, to: day };
    });
  }
  if (period === "weekly") {
    return Array.from({ length: 8 }, (_, index) => {
      const end = addDaysIso(today, -(7 - index) * 7);
      return { from: addDaysIso(end, -6), to: end };
    });
  }
  const year = today.slice(0, 4);
  return Array.from({ length: 12 }, (_, index) => {
    const key = `${year}-${String(index + 1).padStart(2, "0")}`;
    const monthEnd = new Date(Date.UTC(Number(year), index + 1, 0));
    return { from: `${key}-01`, to: monthEnd.toISOString().slice(0, 10) };
  });
}

function buildKpiSeries(
  period: DashboardPeriod,
  sales: Document[],
  today: string
): {
  invoices: { value: number }[];
  customers: { value: number }[];
  pending: { value: number }[];
  sales: { value: number }[];
} {
  const invoices: { value: number }[] = [];
  const customers: { value: number }[] = [];
  const pending: { value: number }[] = [];
  const salesSeries: { value: number }[] = [];
  for (const bucket of kpiSeriesBuckets(period, today)) {
    const inBucket = sales.filter((d) => inRange(d.date, bucket.from, bucket.to));
    salesSeries.push({ value: grossPostedSalesTotal(inBucket) });
    invoices.push({ value: countPostedSaleInvoices(inBucket) });
    pending.push({ value: inBucket.filter(isPostedFbrBacklog).length });
    const activeParties = new Set(
      inBucket.filter(isPostedSaleInvoice).map((d) => d.partyId || d.id)
    );
    customers.push({ value: activeParties.size });
  }
  return { invoices, customers, pending, sales: salesSeries };
}

function buildKpis(
  period: DashboardPeriod,
  sales: Document[],
  customers: Party[],
  today: string
): DashboardKpi[] {
  const yesterday = addDaysIso(today, -1);
  const weekStart = startOfWeek(today);
  const weekEnd = addDaysIso(weekStart, 6);
  const prevWeekStart = addDaysIso(weekStart, -7);
  const prevWeekEnd = addDaysIso(weekStart, -1);
  const monthStart = `${today.slice(0, 7)}-01`;
  const prevMonthDate = new Date(`${today}T00:00:00`);
  prevMonthDate.setMonth(prevMonthDate.getMonth() - 1);
  const prevMonthStart = `${prevMonthDate.getFullYear()}-${String(prevMonthDate.getMonth() + 1).padStart(2, "0")}-01`;
  const prevMonthEnd = addDaysIso(monthStart, -1);

  let currentInvoices: Document[];
  let previousInvoices: Document[];
  let currentSales: Document[];
  let previousSales: Document[];
  let salesLabel: string;

  if (period === "daily") {
    currentInvoices = sales.filter((d) => d.date === today);
    previousInvoices = sales.filter((d) => d.date === yesterday);
    currentSales = currentInvoices;
    previousSales = previousInvoices;
    salesLabel = "Sales Today";
  } else if (period === "weekly") {
    currentInvoices = salesInRange(sales, weekStart, weekEnd);
    previousInvoices = salesInRange(sales, prevWeekStart, prevWeekEnd);
    currentSales = currentInvoices;
    previousSales = previousInvoices;
    salesLabel = "Sales This Week";
  } else {
    currentInvoices = sales.filter((d) => monthKey(d.date) === monthKey(today));
    previousInvoices = sales.filter((d) => inRange(d.date, prevMonthStart, prevMonthEnd));
    currentSales = currentInvoices;
    previousSales = previousInvoices;
    salesLabel = "Sales This Month";
  }

  const pendingFbr = countPostedFbrBacklog(sales);
  const pendingCurrent = currentInvoices.filter(isPostedFbrBacklog).length;
  const pendingPrevious = previousInvoices.filter(isPostedFbrBacklog).length;

  const invoiceDelta = pctDelta(
    countPostedSaleInvoices(currentInvoices),
    countPostedSaleInvoices(previousInvoices)
  );
  const salesDelta = pctDelta(
    grossPostedSalesTotal(currentSales),
    grossPostedSalesTotal(previousSales)
  );
  const customerDelta = pctDelta(
    customers.length,
    Math.max(0, customers.length - currentInvoices.length)
  );
  const pendingDelta = pctDelta(pendingCurrent, pendingPrevious);

  const series = buildKpiSeries(period, sales, today);

  return [
    {
      id: "invoices",
      label: "Invoices",
      value: String(countPostedSaleInvoices(currentInvoices)),
      hint: deltaHint(invoiceDelta, period),
      delta: invoiceDelta,
      series: series.invoices,
    },
    {
      id: "customers",
      label: "Customers",
      value: String(customers.length),
      hint: deltaHint(customerDelta, period),
      delta: customerDelta,
      series: series.customers,
    },
    {
      id: "sales",
      label: salesLabel,
      value: pkr(grossPostedSalesTotal(currentSales)),
      hint: deltaHint(salesDelta, period),
      delta: salesDelta,
      series: series.sales,
    },
    {
      id: "pending",
      label: "Pending FBR",
      value: String(pendingFbr),
      hint: deltaHint(pendingDelta, period),
      delta: pendingDelta,
      series: series.pending,
    },
  ];
}

function buildChart(period: DashboardPeriod, sales: Document[], today: string): DashboardChartPoint[] {
  if (period === "monthly") {
    const year = today.slice(0, 4);
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return months.map((label, index) => {
      const key = `${year}-${String(index + 1).padStart(2, "0")}`;
      const value = grossPostedSalesTotal(sales.filter((d) => monthKey(d.date) === key));
      return { label, value };
    });
  }

  if (period === "weekly") {
    return Array.from({ length: 8 }, (_, index) => {
      const end = addDaysIso(today, -index * 7);
      const start = addDaysIso(end, -6);
      const value = grossPostedSalesTotal(salesInRange(sales, start, end));
      const d = parseDate(end);
      const label = d
        ? d.toLocaleDateString("en-PK", { month: "short", day: "numeric" })
        : `W${8 - index}`;
      return { label, value };
    }).reverse();
  }

  return Array.from({ length: 7 }, (_, index) => {
    const day = addDaysIso(today, -6 + index);
    const d = parseDate(day);
    const label = d ? d.toLocaleDateString("en-PK", { weekday: "short" }) : day;
    const value = grossPostedSalesTotal(sales.filter((doc) => doc.date === day));
    return { label, value };
  });
}

function toRecentTxn(
  doc: Document,
  partyMap: Map<string, string>,
  direction: "in" | "out"
): DashboardRecentTxn {
  return {
    id: doc.id,
    name: partyMap.get(doc.partyId || "") || doc.number,
    date: doc.date,
    amount: documentPayableAmount(doc),
    direction,
    href: `/docs/${doc.type}/${doc.number}`,
  };
}

function sortByDateDesc(a: DashboardRecentTxn, b: DashboardRecentTxn) {
  return a.date < b.date ? 1 : a.date > b.date ? -1 : 0;
}

function recentFingerprint(row: DashboardRecentTxn) {
  const name = row.name.trim().toLowerCase();
  return `${row.direction}|${name}|${row.date}|${Math.round(row.amount)}`;
}

function dedupeRecent(rows: DashboardRecentTxn[]) {
  const seenIds = new Set<string>();
  const seenFingerprints = new Set<string>();
  const unique: DashboardRecentTxn[] = [];

  for (const row of rows) {
    if (seenIds.has(row.id)) continue;
    const fingerprint = recentFingerprint(row);
    if (seenFingerprints.has(fingerprint)) continue;
    seenIds.add(row.id);
    seenFingerprints.add(fingerprint);
    unique.push(row);
  }

  return unique;
}

function previousMonthBounds(today: string) {
  const monthStart = `${today.slice(0, 7)}-01`;
  const prevMonthDate = new Date(`${today}T00:00:00`);
  prevMonthDate.setMonth(prevMonthDate.getMonth() - 1);
  const prevMonthStart = `${prevMonthDate.getFullYear()}-${String(prevMonthDate.getMonth() + 1).padStart(2, "0")}-01`;
  return { monthStart, prevMonthStart, prevMonthEnd: addDaysIso(monthStart, -1) };
}

function docsInPeriod(docs: Document[], period: DashboardPeriod, today: string, previous = false) {
  if (period === "daily") {
    const day = previous ? addDaysIso(today, -1) : today;
    return docs.filter((d) => d.date === day);
  }
  if (period === "weekly") {
    const weekStart = startOfWeek(today);
    const from = previous ? addDaysIso(weekStart, -7) : weekStart;
    const to = previous ? addDaysIso(weekStart, -1) : addDaysIso(weekStart, 6);
    return salesInRange(docs, from, to);
  }
  const { prevMonthStart, prevMonthEnd } = previousMonthBounds(today);
  if (previous) return docs.filter((d) => inRange(d.date, prevMonthStart, prevMonthEnd));
  return docs.filter((d) => monthKey(d.date) === monthKey(today));
}

function buildExtra(
  period: DashboardPeriod,
  sales: Document[],
  purchases: Document[],
  partyMap: Map<string, string>,
  today: string
): DashboardExtra {
  const window = periodWindow(period, today);
  const currentPurchases = docsInWindow(purchases, window.from, window.to);
  const previousPurchases = docsInWindow(purchases, window.previousFrom, window.previousTo);
  const currentSales = docsInPeriod(sales, period, today);
  const postedSales = currentSales.filter(isPostedSaleInvoice);
  const salesTotal = grossPostedSalesTotal(currentSales);
  const fiscal = fiscalizationRateOnPostedEligible(currentSales);
  const fiscalizedCount = fiscal.fiscalized;
  const postedPendingFbr = countPostedFbrBacklog(sales);

  const byParty = new Map<string, number>();
  for (const doc of postedSales) {
    const key = doc.partyId || "";
    byParty.set(key, (byParty.get(key) || 0) + doc.grandTotal);
  }
  let top: { name: string; amount: number } | null = null;
  for (const [partyId, amount] of byParty) {
    if (!top || amount > top.amount) {
      top = { name: partyMap.get(partyId) || "Customer", amount };
    }
  }

  return {
    purchasesValue: pkr(netPurchaseSpend(currentPurchases)),
    purchasesDelta: pctDelta(netPurchaseSpend(currentPurchases), netPurchaseSpend(previousPurchases)),
    fiscalizedRate: fiscal.rate,
    fiscalizedCount,
    avgInvoice: pkr(postedSales.length ? salesTotal / postedSales.length : 0),
    topCustomer: top ? { name: top.name, value: pkr(top.amount) } : null,
    failedFbr: countFailedFbr(sales),
    pendingFbr: postedPendingFbr,
    postedPendingFbr,
  };
}

function buildRecent(sales: Document[], purchases: Document[], partyMap: Map<string, string>) {
  const limit = 6;
  const perSide = Math.ceil(limit / 2);

  const saleRows = dedupeRecent(
    [...sales]
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
      .map((doc) => toRecentTxn(doc, partyMap, "in"))
  ).slice(0, perSide);

  const purchaseRows = dedupeRecent(
    [...purchases]
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
      .map((doc) => toRecentTxn(doc, partyMap, "out"))
  ).slice(0, perSide);

  return dedupeRecent([...saleRows, ...purchaseRows]).sort(sortByDateDesc).slice(0, limit);
}

export function buildDashboardData({
  sales,
  purchases,
  customers,
  parties,
  today = todayIso(),
}: {
  sales: Document[];
  purchases: Document[];
  customers: Party[];
  parties: Party[];
  today?: string;
}): Record<DashboardPeriod, DashboardPeriodData> {
  const partyMap = new Map(parties.map((p) => [p.id, p.name]));

  const periods: DashboardPeriod[] = ["daily", "weekly", "monthly"];
  return Object.fromEntries(
    periods.map((period) => [
      period,
      {
        kpis: buildKpis(period, sales, customers, today),
        chart: buildChart(period, sales, today),
        recent: buildRecent(sales, purchases, partyMap),
        extra: buildExtra(period, sales, purchases, partyMap, today),
      },
    ])
  ) as Record<DashboardPeriod, DashboardPeriodData>;
}
