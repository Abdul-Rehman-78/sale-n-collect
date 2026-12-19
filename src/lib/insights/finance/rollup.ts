import "server-only";

import { documentHref } from "@/lib/document-routes";
import { documentPayableAmount } from "@/lib/invoice-templates/utility-bill/payable-total";
import { pkr, todayIso, addDaysIso } from "@/lib/format";
import {
  countFailedFbr,
  countPostedFbrBacklog,
  countPostedSaleInvoices,
  fiscalizationRateOnPostedEligible,
  grossPostedSalesTotal,
  isPostedDocument,
  isPostedSale,
  isPurchasePoType,
  isPurchaseSpendType,
  netPurchaseSpend,
} from "@/lib/analytics/cohorts";
import {
  buildPurchaseChainIndex,
  isOpenPostedPo,
  listOpenPostedPos,
  postedChildGrns,
} from "@/lib/analytics/document-chain";
import { aggregateFbrErrorCodes } from "@/lib/analytics/fbr-log-parse";
import { buildFbrFailureQueue } from "@/lib/analytics/fbr-failure-queue";
import { docsInWindow } from "@/lib/analytics/period-bounds";
import { db } from "@/lib/db";
import type { CashTxn, Document, FinancialYear, FbrSubmissionLog, Party } from "@/types/database";
import { buildFinanceInsightItems } from "./insight-rules";
import { buildInsightsFiscalYears } from "./fiscal-year";
import { fiscalYearMonthKeys, priorWindow, resolveFinanceWindow, resolveFy, rollingChartMonthKeys } from "./fy-window";
import type {
  AgingBucket,
  FinanceCoverage,
  FinanceDelta,
  FinanceFilters,
  FinanceKpi,
  FinanceOverviewResponse,
  FinanceTableRow,
  MonthlyPoint,
  PoPipelineStage,
  VendorRailItem,
} from "./types";

const DATA_NOTE =
  "Draft and cancelled documents excluded. Payable uses posted purchase invoices (payments allocation not fully wired).";

function deltaPct(current: number, prior: number): number | null {
  if (prior === 0) return current === 0 ? 0 : null;
  return Math.round(((current - prior) / prior) * 100);
}

/** Percent change vs prior. `new` when there was no prior activity to compare against. */
function buildDelta(current: number, prior: number, comparedTo: string): FinanceDelta {
  if (current === 0 && prior === 0) {
    return { direction: "none", pct: null, unit: "%", comparedTo };
  }
  if (prior === 0) {
    return { direction: "new", pct: null, unit: "%", comparedTo };
  }
  const pct = Math.round(((current - prior) / Math.abs(prior)) * 100);
  return { direction: pct > 0 ? "up" : pct < 0 ? "down" : "flat", pct, unit: "%", comparedTo };
}

/** Percentage-point change for rates such as fiscalization. */
function buildPointsDelta(rate: number, priorRate: number, priorEligible: number, comparedTo: string): FinanceDelta {
  if (priorEligible === 0) {
    return { direction: "new", pct: null, unit: " pts", comparedTo };
  }
  const pts = Math.round(rate - priorRate);
  return { direction: pts > 0 ? "up" : pts < 0 ? "down" : "flat", pct: pts, unit: " pts", comparedTo };
}

function shortDate(iso: string) {
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

function shiftMonthKey(ym: string, delta: number) {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 7);
}

function inMonth(doc: Document, ym: string) {
  return doc.date.slice(0, 7) === ym;
}

function vendorFilter<T extends { partyId: string | null }>(rows: T[], vendorId: string | null) {
  if (!vendorId) return rows;
  return rows.filter((r) => r.partyId === vendorId);
}

/** Net amount and document count for one month (sales: posted gross; purchases: net PI spend). */
function monthTotals(docs: Document[], ym: string, trendType: "sales" | "purchases") {
  let amount = 0;
  let docCount = 0;
  for (const d of docs) {
    if (!inMonth(d, ym) || !isPostedDocument(d) || d.cancelled) continue;
    if (trendType === "sales") {
      if (d.type === "sale_return") amount -= Math.abs(documentPayableAmount(d));
      else if (d.type === "sale_invoice" || d.type === "sale_invoice_nontax") {
        amount += documentPayableAmount(d);
        docCount += 1;
      }
    } else if (isPurchaseSpendType(d.type)) {
      amount += d.grandTotal;
      docCount += 1;
    } else if (d.type === "purchase_return" || d.type === "purchase_return_nontax") {
      amount -= Math.abs(d.grandTotal);
    }
  }
  return { amount, docCount };
}

function buildMonthlySeries({
  months,
  docs,
  allDocs,
  cash,
  vendorId,
  trendType,
  compareLastYear,
  today,
}: {
  months: string[];
  docs: Document[];
  allDocs: Document[];
  cash: CashTxn[];
  vendorId: string | null;
  trendType: "sales" | "purchases";
  compareLastYear: boolean;
  today: string;
}): MonthlyPoint[] {
  const scoped = vendorFilter(docs, vendorId);
  const scopedAll = vendorFilter(allDocs, vendorId);
  const currentMonth = today.slice(0, 7);

  return months.map((ym) => {
    const label = new Date(`${ym}-01T00:00:00Z`).toLocaleString("en-PK", { month: "short", timeZone: "UTC" });
    if (ym > currentMonth) {
      return { month: ym, monthLabel: label, amount: 0, payments: 0, docCount: 0, future: true };
    }
    const { amount, docCount } = monthTotals(scoped, ym, trendType);
    const payments = vendorFilter(cash, vendorId)
      .filter((c) => c.date.slice(0, 7) === ym && c.kind === "payment")
      .reduce((s, c) => s + c.amount, 0);
    const compareAmount = compareLastYear
      ? monthTotals(scopedAll, shiftMonthKey(ym, -12), trendType).amount
      : undefined;
    return { month: ym, monthLabel: label, amount, payments, docCount, compareAmount };
  });
}

function buildVendorRail(
  vendors: Party[],
  purchases: Document[],
  chain: ReturnType<typeof buildPurchaseChainIndex>,
  fyWindow: { from: string; to: string }
): VendorRailItem[] {
  const prior = priorWindow(fyWindow, "prior_period");
  const items: VendorRailItem[] = vendors.map((v) => {
    const vendorDocs = purchases.filter((d) => d.partyId === v.id);
    const ytd = netPurchaseSpend(docsInWindow(vendorDocs, fyWindow.from, fyWindow.to));
    const prev = netPurchaseSpend(docsInWindow(vendorDocs, prior.from, prior.to));
    const openPoCount = vendorDocs.filter((d) => isOpenPostedPo(d, chain)).length;
    const overdueAmount = vendorDocs
      .filter((d) => isPostedDocument(d) && isPurchaseSpendType(d.type) && addDaysIso(d.date, 30) < todayIso())
      .reduce((s, d) => s + d.grandTotal, 0);
    return {
      id: v.id,
      name: v.name,
      ytdSpend: ytd,
      ytdSpendLabel: pkr(ytd),
      deltaPct: deltaPct(ytd, prev),
      openPoCount,
      overdueAmount,
      overdueLabel: pkr(overdueAmount),
    };
  });
  return items.sort((a, b) => b.ytdSpend - a.ytdSpend);
}

function buildAging(purchases: Document[], vendorId: string | null): AgingBucket[] {
  const today = todayIso();
  const buckets: Record<string, { amount: number; count: number }> = {
    current: { amount: 0, count: 0 },
    "1-30": { amount: 0, count: 0 },
    "31-60": { amount: 0, count: 0 },
    "61-90": { amount: 0, count: 0 },
    "90+": { amount: 0, count: 0 },
  };
  for (const doc of vendorFilter(purchases, vendorId)) {
    if (!isPostedDocument(doc) || !isPurchaseSpendType(doc.type)) continue;
    const due = addDaysIso(doc.date, 30);
    const outstanding = doc.grandTotal;
    let bucket = "current";
    if (due < today) {
      const days = Math.round(
        (new Date(`${today}T00:00:00`).getTime() - new Date(`${due}T00:00:00`).getTime()) / 86400000
      );
      if (days <= 30) bucket = "1-30";
      else if (days <= 60) bucket = "31-60";
      else if (days <= 90) bucket = "61-90";
      else bucket = "90+";
    }
    buckets[bucket].amount += outstanding;
    buckets[bucket].count += 1;
  }
  const labels: Record<string, string> = {
    current: "Current",
    "1-30": "1–30 days",
    "31-60": "31–60 days",
    "61-90": "61–90 days",
    "90+": "90+ days",
  };
  return Object.keys(buckets).map((bucket) => ({
    bucket,
    label: labels[bucket],
    amount: buckets[bucket].amount,
    count: buckets[bucket].count,
  }));
}

function buildPoPipeline(purchases: Document[], vendorId: string | null): PoPipelineStage[] {
  const scoped = vendorFilter(purchases, vendorId);
  const chain = buildPurchaseChainIndex(purchases);
  const stages: PoPipelineStage[] = [
    { stage: "draft", label: "Draft", count: 0, value: 0 },
    { stage: "released", label: "Released", count: 0, value: 0 },
    { stage: "received", label: "Received", count: 0, value: 0 },
    { stage: "invoiced", label: "Invoiced", count: 0, value: 0 },
    { stage: "paid", label: "Paid", count: 0, value: 0 },
  ];
  for (const doc of scoped) {
    if (isPurchasePoType(doc.type)) {
      if (doc.status === "draft") {
        stages[0].count += 1;
        stages[0].value += doc.grandTotal;
      } else if (isPostedDocument(doc)) {
        if (postedChildGrns(doc, chain).length === 0) {
          stages[1].count += 1;
          stages[1].value += doc.grandTotal;
        } else {
          stages[2].count += 1;
          stages[2].value += doc.grandTotal;
        }
      }
    }
    if (isPostedDocument(doc) && isPurchaseSpendType(doc.type)) {
      stages[3].count += 1;
      stages[3].value += doc.grandTotal;
    }
  }
  return stages;
}

function buildTableRows(
  purchases: Document[],
  parties: Party[],
  filters: FinanceFilters,
  window: { from: string; to: string }
): FinanceTableRow[] {
  const names = new Map(parties.map((p) => [p.id, p.name]));
  let docs = vendorFilter(purchases, filters.vendorId).filter((d) => !d.cancelled);
  docs = docsInWindow(docs, window.from, window.to);
  if (filters.selectedMonth) {
    docs = docs.filter((d) => d.date.slice(0, 7) === filters.selectedMonth);
  }

  const tab = filters.detailTab;
  docs = docs.filter((d) => {
    if (tab === "pos") return isPurchasePoType(d.type);
    if (tab === "invoices") return isPurchaseSpendType(d.type) || d.type.includes("purchase_return");
    return false;
  });

  return docs
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 50)
    .map((d) => ({
      id: d.id,
      type: d.type,
      number: d.number,
      date: d.date,
      partyName: names.get(d.partyId || "") || "—",
      amount: documentPayableAmount(d),
      amountLabel: pkr(documentPayableAmount(d)),
      status: d.status,
      href: documentHref(d.type, d),
    }));
}

export async function buildFinanceOverview(
  filters: FinanceFilters,
  years: FinancialYear[],
  bundle: {
    sales: Document[];
    purchases: Document[];
    parties: Party[];
    fbrLogs: FbrSubmissionLog[];
  }
): Promise<FinanceOverviewResponse> {
  const today = todayIso();
  // Default FY is the year containing today (July start), even if no saved row is flagged current.
  const fyOptions = buildInsightsFiscalYears(years, today);
  const fy = resolveFy(fyOptions, filters.fyId, today);
  const window = resolveFinanceWindow(fy, filters);
  const prior = priorWindow(window, filters.compare);
  const comparedTo =
    filters.compare === "prior_year"
      ? "same period last year"
      : `previous period (${shortDate(prior.from)} – ${shortDate(prior.to)})`;
  const months =
    filters.period === "ytd" || filters.period === "quarter"
      ? fiscalYearMonthKeys(fy, today)
      : rollingChartMonthKeys(today);
  const vendors = bundle.parties.filter((p) => p.kind === "vendor");
  const chain = buildPurchaseChainIndex(bundle.purchases);

  let cash: CashTxn[] = [];
  try {
    cash = await db.cashTxn.findMany({ orderBy: { date: "desc" }, take: 5000 });
  } catch {
    cash = [];
  }

  const cashBalance = cash
    .filter((c) => c.kind === "receipt")
    .reduce((s, c) => s + c.amount, 0) -
    cash.filter((c) => c.kind === "payment").reduce((s, c) => s + c.amount, 0);

  const payablesDue14 = vendorFilter(bundle.purchases, filters.vendorId)
    .filter((d) => {
      if (!isPostedDocument(d) || !isPurchaseSpendType(d.type)) return false;
      const due = addDaysIso(d.date, 30);
      return due >= today && due <= addDaysIso(today, 14);
    })
    .reduce((s, d) => s + d.grandTotal, 0);

  const scopedPurchases = vendorFilter(bundle.purchases, filters.vendorId);
  const periodPurchases = docsInWindow(scopedPurchases, window.from, window.to);
  const priorPurchases = docsInWindow(scopedPurchases, prior.from, prior.to);

  const purchasesValue = netPurchaseSpend(periodPurchases);
  const purchasesPrior = netPurchaseSpend(priorPurchases);
  const openPos = listOpenPostedPos(scopedPurchases, chain);
  const openPoValue = openPos.reduce((s, d) => s + d.grandTotal, 0);
  const payable = scopedPurchases
    .filter((d) => isPostedDocument(d) && isPurchaseSpendType(d.type))
    .reduce((s, d) => s + d.grandTotal, 0);
  const overdue = scopedPurchases
    .filter((d) => isPostedDocument(d) && isPurchaseSpendType(d.type) && addDaysIso(d.date, 30) < today)
    .reduce((s, d) => s + d.grandTotal, 0);

  const compareLastYear = filters.compare === "prior_year";
  const trendDocs = filters.trendType === "sales" ? bundle.sales : bundle.purchases;
  const monthly = buildMonthlySeries({
    months,
    docs: trendDocs,
    allDocs: trendDocs,
    cash,
    vendorId: filters.vendorId,
    trendType: filters.trendType,
    compareLastYear,
    today,
  });

  const sparkline = monthly.map((m) => m.amount);

  const scopedSales = vendorFilter(bundle.sales, filters.vendorId);
  // Per-month rate for the rate chart. Same helper as the KPI, so the months add up to the period.
  const monthlyWithRate: MonthlyPoint[] = monthly.map((m) => {
    if (m.future) return m;
    if (filters.trendType === "sales") {
      const f = fiscalizationRateOnPostedEligible(scopedSales.filter((d) => d.date.slice(0, 7) === m.month));
      return { ...m, rate: f.eligible ? f.rate : null, fiscalEligible: f.eligible, fiscalized: f.fiscalized };
    }
    return { ...m, rate: m.amount > 0 ? Math.round((m.payments / m.amount) * 100) : null };
  });
  const periodSales = docsInWindow(scopedSales, window.from, window.to);
  const priorSales = docsInWindow(scopedSales, prior.from, prior.to);
  const salesValue = grossPostedSalesTotal(periodSales);
  const salesPrior = grossPostedSalesTotal(priorSales);
  const salesFiscal = fiscalizationRateOnPostedEligible(periodSales);
  const salesFiscalPrior = fiscalizationRateOnPostedEligible(priorSales);
  // Open FBR queue: all periods, so it matches the ?fbr= drill-down list and the Critical alert.
  const salesBacklog = countPostedFbrBacklog(scopedSales);
  const salesFailed = countFailedFbr(scopedSales);
  const salesAwaiting = Math.max(0, salesBacklog - salesFailed);
  const invoicesInPeriod = countPostedSaleInvoices(periodSales);

  const salesDelta = buildDelta(salesValue, salesPrior, comparedTo);
  const fiscalDelta = buildPointsDelta(salesFiscal.rate, salesFiscalPrior.rate, salesFiscalPrior.eligible, comparedTo);

  const kpis: FinanceKpi[] =
    filters.trendType === "sales"
      ? [
          {
            key: "sales",
            title: "Gross posted",
            value: salesValue,
            valueLabel: pkr(salesValue),
            deltaPct: salesDelta.pct,
            deltaLabel: `vs ${filters.compare === "prior_year" ? "last year" : "prior period"}`,
            delta: salesDelta,
            sparkline,
            tone: "lime",
            scope: "period",
            footnote: `${invoicesInPeriod} posted invoice${invoicesInPeriod === 1 ? "" : "s"} · tax inclusive`,
          },
          {
            key: "fiscalization",
            title: "Fiscalization",
            value: salesFiscal.rate,
            valueLabel: `${salesFiscal.rate}%`,
            deltaPct: fiscalDelta.pct,
            deltaLabel: `${salesFiscal.fiscalized} of ${salesFiscal.eligible} posted eligible`,
            delta: fiscalDelta,
            sparkline,
            tone: "violet",
            scope: "period",
            footnote: "Fiscalized ÷ posted eligible invoices in the period",
          },
          {
            key: "fbrAwaiting",
            title: "Awaiting FBR",
            value: salesAwaiting,
            valueLabel: String(salesAwaiting),
            deltaPct: null,
            deltaLabel: "posted, not fiscalized",
            sparkline,
            tone: "white",
            scope: "queue",
            href: "/docs/sale_invoice?fbr=pending&status=posted",
            footnote: "Open queue · all periods",
          },
          {
            key: "fbrFailed",
            title: "FBR failed",
            value: salesFailed,
            valueLabel: String(salesFailed),
            deltaPct: null,
            deltaLabel: "needs retry",
            sparkline,
            tone: salesFailed > 0 ? "ink" : "white",
            scope: "queue",
            href: "/docs/sale_invoice?fbr=failed&status=posted",
            footnote: "Open queue · all periods",
          },
        ]
      : [
          {
            key: "purchases",
            title: "Purchases",
            value: purchasesValue,
            valueLabel: pkr(purchasesValue),
            deltaPct: deltaPct(purchasesValue, purchasesPrior),
            deltaLabel: `vs ${filters.compare === "prior_year" ? "last year" : "prior period"}`,
            delta: buildDelta(purchasesValue, purchasesPrior, comparedTo),
            sparkline,
            tone: "lime",
            scope: "period",
          },
          {
            key: "openPos",
            title: "Open POs",
            value: openPos.length,
            valueLabel: String(openPos.length),
            deltaPct: null,
            deltaLabel: `committed ${pkr(openPoValue)}`,
            sparkline,
            tone: "violet",
            scope: "queue",
          },
          {
            key: "payable",
            title: "Payable",
            value: payable,
            valueLabel: pkr(payable),
            deltaPct: null,
            deltaLabel: "outstanding (PI proxy)",
            sparkline,
            tone: "white",
            scope: "queue",
          },
          {
            key: "overdue",
            title: "Overdue",
            value: overdue,
            valueLabel: pkr(overdue),
            deltaPct: null,
            deltaLabel: "bills 30+ days",
            sparkline,
            tone: overdue > 0 ? "ink" : "white",
            scope: "queue",
          },
        ];

  const vendorRail = buildVendorRail(vendors, bundle.purchases, chain, {
    from: fy?.startDate ?? window.from,
    to: window.to,
  });

  const customers = bundle.parties.filter((p) => p.kind === "customer");
  const partyNameById = new Map(bundle.parties.map((p) => [p.id, p.name]));

  const topPartyMap = new Map<string, number>();
  if (filters.trendType === "sales") {
    for (const doc of periodSales) {
      if (!isPostedDocument(doc) || doc.type === "sale_return") continue;
      const key = doc.partyId || "unknown";
      topPartyMap.set(key, (topPartyMap.get(key) || 0) + documentPayableAmount(doc));
    }
  } else {
    // Net of returns per supplier (same rule as the Purchases KPI), so supplier shares add up to 100%.
    const docsByParty = new Map<string, typeof periodPurchases>();
    for (const doc of periodPurchases) {
      const key = doc.partyId || "unknown";
      docsByParty.set(key, [...(docsByParty.get(key) ?? []), doc]);
    }
    for (const [key, docs] of docsByParty) {
      const net = netPurchaseSpend(docs);
      if (net > 0) topPartyMap.set(key, net);
    }
  }
  const topPartyTotal = [...topPartyMap.values()].reduce((s, v) => s + v, 0);
  const topPartyCount = topPartyMap.size;
  const topVendors = [...topPartyMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([vendorId, amount]) => ({
      vendorId,
      name: partyNameById.get(vendorId) ?? (filters.trendType === "sales" ? "Customer" : "Vendor"),
      amount,
      amountLabel: pkr(amount),
    }));

  const partyFilterOptions =
    filters.trendType === "sales"
      ? customers
          .filter((c) => scopedSales.some((d) => d.partyId === c.id))
          .map((c) => ({ id: c.id, name: c.name }))
          .sort((a, b) => a.name.localeCompare(b.name))
      : vendors.map((v) => ({ id: v.id, name: v.name }));

  const failedSales = bundle.sales.filter((d) => d.fbrStatus === "failed");
  const failedIds = new Set(failedSales.map((d) => d.id));
  const fbrErrors = aggregateFbrErrorCodes(bundle.fbrLogs, failedIds).slice(0, 5);
  const fbrQueue = buildFbrFailureQueue({ failedSales, parties: bundle.parties, logs: bundle.fbrLogs });
  const backlog = countPostedFbrBacklog(bundle.sales);
  const failed = countFailedFbr(bundle.sales);

  const insights = buildFinanceInsightItems({
    purchases: bundle.purchases,
    sales: bundle.sales,
    parties: bundle.parties,
    fbrLogs: bundle.fbrLogs,
    monthlyPurchases: buildMonthlySeries({
      months,
      docs: bundle.purchases,
      allDocs: bundle.purchases,
      cash,
      vendorId: filters.vendorId,
      trendType: "purchases",
      compareLastYear: false,
      today,
    }),
    vendorId: filters.vendorId,
    windowFrom: window.from,
    windowTo: window.to,
    cashBalance: Math.max(0, cashBalance),
    payablesDue14,
  });

  const releasedNotReceived = openPos
    .slice(0, 8)
    .map((po) => ({
      number: po.number,
      vendor: vendors.find((v) => v.id === po.partyId)?.name ?? "Vendor",
      ageDays: Math.max(
        0,
        Math.round((Date.now() - new Date(`${po.date}T00:00:00`).getTime()) / 86400000)
      ),
      valueLabel: pkr(po.grandTotal),
      href: documentHref("purchase_order", po),
    }));

  // Sales have no row table in Insights (the sale invoice list is the drill-down), so only purchases return rows.
  let tableRows: FinanceTableRow[] =
    filters.trendType === "sales" ? [] : buildTableRows(bundle.purchases, bundle.parties, filters, window);
  if (filters.trendType === "purchases" && filters.agingBucket) {
    const aging = buildAging(bundle.purchases, filters.vendorId);
    const bucket = aging.find((b) => b.bucket === filters.agingBucket);
    if (bucket && bucket.count === 0) tableRows = [];
  }

  const latestPostedSale = scopedSales
    .filter(isPostedSale)
    .reduce<string | null>((latest, d) => (!latest || d.date > latest ? d.date : latest), null);

  const coverage: FinanceCoverage = {
    fyName: fy?.name ?? "Period",
    periodLabel: `${shortDate(window.from)} – ${shortDate(window.to)}`,
    periodFrom: window.from,
    periodTo: window.to,
    isCurrentFy: Boolean(fy && fy.startDate <= today && today <= fy.endDate),
    postedInvoicesInPeriod: invoicesInPeriod,
    postedInvoicesAllTime: countPostedSaleInvoices(scopedSales),
    latestPostedSaleDate: latestPostedSale,
  };

  return {
    asOf: new Date().toISOString(),
    currency: "PKR",
    mock: false,
    dataNote: DATA_NOTE,
    filters,
    fy: fy ? { id: fy.id, name: fy.name, startDate: fy.startDate, endDate: fy.endDate } : null,
    partyFilterOptions,
    vendors: vendorRail,
    kpis,
    insights,
    monthly: monthlyWithRate,
    topVendors,
    topPartyTotal,
    topPartyCount,
    aging: buildAging(bundle.purchases, filters.vendorId),
    fbr: {
      posted: salesFiscal.eligible,
      fiscalized: salesFiscal.fiscalized,
      awaiting: Math.max(0, backlog - failed),
      failed,
      topErrors: fbrErrors,
    },
    fbrQueue: filters.trendType === "sales" ? { ...fbrQueue, failed } : null,
    poPipeline: buildPoPipeline(bundle.purchases, filters.vendorId),
    releasedNotReceived,
    tableRows,
    coverage,
  };
}
