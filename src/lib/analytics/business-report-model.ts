import "server-only";

import { createHash } from "crypto";
import {
  countFailedFbr,
  countPostedFbrBacklog,
  countPostedSaleInvoices,
  fiscalizationRateOnPostedEligible,
  fiscalizedOutputTax,
  grossPostedSalesTotal,
  isPostedDocument,
  isPurchaseGrnType,
  isPurchasePoType,
  isPurchaseSpendType,
  netPurchaseSpend,
  poCommittedValue,
} from "@/lib/analytics/cohorts";
import {
  buildPurchaseChainIndex,
  directPostedPiCount,
  listGrnWithoutPostedPi,
  listOpenPostedPos,
} from "@/lib/analytics/document-chain";
import { aggregateFbrErrorCodes } from "@/lib/analytics/fbr-log-parse";
import {
  aggregateTopLineItems,
  buildSaleInvoiceAppendixRows,
  loadDocumentLinesForInvoices,
} from "@/lib/analytics/business-report-queries";
import {
  buildDeterministicInsightCards,
  buildTenantInsightFacts,
  type DeterministicInsightCard,
} from "@/lib/analytics/insight-facts";
import type { InsightsPermissionSnapshot } from "@/lib/analytics/insights-permissions";
import { docsInWindow } from "@/lib/analytics/period-bounds";
import {
  bucketKeyForDate,
  type ReportPeriodPreset,
  type ReportPeriodResolved,
  priorPeriodDays,
  reportTrendGranularity,
} from "@/lib/analytics/report-period";
import {
  fbrLogLookbackIso,
  loadFbrLogsForInvoices,
  loadInsightsDocumentBundle,
  pickFailedSaleInvoiceIds,
} from "@/lib/analytics/queries";
import { getFbrConfig, isSandboxEnvironment } from "@/lib/fbr-config";
import { resolveCompanyForSession } from "@/lib/company-context";
import { pkr, todayIso } from "@/lib/format";
import { documentPayableAmount } from "@/lib/invoice-templates/utility-bill/payable-total";
import type { Document, FinancialYear, Party } from "@/types/database";
import type { BusinessReportNarration } from "@/lib/llm/insights/narrate-business-report";

export type PeriodDelta = {
  metric: string;
  current: number;
  previous?: number;
  changePct?: number;
};

export type BusinessReportModel = {
  meta: {
    title: string;
    companyName: string;
    companyNtn: string | null;
    period: ReportPeriodResolved;
    generatedAtPkt: string;
    fbrEnvironmentNote: string | null;
    disclaimer: string;
    factsHash: string;
  };
  executive: {
    highlights: DeterministicInsightCard;
    ai?: BusinessReportNarration | null;
    periodDeltas: PeriodDelta[];
  };
  sales: {
    grossPosted: number;
    grossPostedLabel: string;
    invoiceCount: number;
    averageInvoice: number;
    returnsCount: number;
    returnsValue: number;
    draftCountSnapshot: number;
    topCustomers: { name: string; amount: number; amountLabel: string }[];
    topItems: { description: string; amount: number; amountLabel: string }[];
    revenueTrend: { label: string; gross: number }[];
    taxMix: { taxInvoices: number; nonTaxInvoices: number };
  } | null;
  fbr: {
    fiscalizationRate: number;
    fiscalizedCount: number;
    eligiblePosted: number;
    failedPeriod: number;
    outputTax: number;
    outputTaxLabel: string;
    openQueue: {
      backlogAll: number;
      failedOpen: number;
      awaitingFiscalization: number;
    };
    topErrors: { code: string; count: number; hint: string | null; sampleMessage: string }[];
    appendix: ReturnType<typeof buildSaleInvoiceAppendixRows>;
  } | null;
  purchases: {
    netPiSpend: number;
    netPiSpendLabel: string;
    poCount: number;
    poCommitted: number;
    poCommittedLabel: string;
    grnCount: number;
    openPoCount: number;
    openPoValue: number;
    grnWithoutPi: number;
    directPiPct: number;
    topVendors: { name: string; spend: number; spendLabel: string }[];
    poPiTrend: { label: string; poValue: number; piSpend: number }[];
    openPos: { number: string; vendor: string; date: string; ageDays: number; value: number; valueLabel: string }[];
    grnWithoutPiList: { number: string; date: string; value: number; valueLabel: string }[];
  } | null;
  snapshot: {
    salesPrimary: string;
    salesSecondary: string;
    purchasesPrimary: string;
    purchasesSecondary: string;
    fbrPrimary: string;
    fbrSecondary: string;
  };
};

function partyMap(parties: Party[]) {
  return new Map(parties.map((p) => [p.id, p.name]));
}

function ageDays(fromDate: string, today: string) {
  const start = new Date(`${fromDate}T00:00:00`).getTime();
  const end = new Date(`${today}T00:00:00`).getTime();
  return Math.max(0, Math.round((end - start) / (1000 * 60 * 60 * 24)));
}

function pralHint(code: string): string | null {
  const normalized = code.trim().padStart(4, "0");
  const hints: Record<string, string> = {
    "0052": "HS code / sale type mismatch",
    "0053": "buyer registration does not match profile",
    "0077": "reduced rate needs an SRO reference",
    "0099": "unit of measure does not match HS code",
    "0300": "line amounts are invalid for PRAL",
    "0401": "seller NTN does not match the FBR token",
  };
  return hints[normalized] ?? null;
}

function deltaPct(current: number, previous: number | undefined): number | undefined {
  if (previous === undefined || previous === 0) return undefined;
  return Math.round(((current - previous) / Math.abs(previous)) * 100);
}

function enumerateBucketKeys(from: string, to: string, granularity: "day" | "week" | "month") {
  const keys: string[] = [];
  const seen = new Set<string>();
  const cursor = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (cursor <= end) {
    const iso = cursor.toISOString().slice(0, 10);
    const key = bucketKeyForDate(iso, granularity);
    if (!seen.has(key)) {
      seen.add(key);
      keys.push(key);
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return keys;
}

function formatTrendBucketLabel(key: string, granularity: "day" | "week" | "month") {
  if (granularity === "month") {
    const [y, m] = key.split("-");
    const monthName = new Date(`${y}-${m}-01T00:00:00Z`).toLocaleString("en-PK", {
      month: "short",
      timeZone: "Asia/Karachi",
    });
    return `${monthName} ${y}`;
  }
  const d = new Date(`${key}T00:00:00Z`);
  const short = d.toLocaleString("en-PK", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Karachi",
  });
  if (granularity === "week") return `W/c ${short}`;
  return short;
}

function trendGranularityForWindow(preset: ReportPeriodPreset, from: string, to: string) {
  return reportTrendGranularity(preset, priorPeriodDays(from, to));
}

function buildRevenueTrend(docs: Document[], preset: ReportPeriodPreset, from: string, to: string) {
  const granularity = trendGranularityForWindow(preset, from, to);
  const map = new Map<string, number>();
  for (const doc of docs) {
    if (!isPostedDocument(doc)) continue;
    const key = bucketKeyForDate(doc.date, granularity);
    const gross = doc.type === "sale_return" ? -documentPayableAmount(doc) : documentPayableAmount(doc);
    map.set(key, (map.get(key) || 0) + gross);
  }
  const keys = enumerateBucketKeys(from, to, granularity);
  const ordered = keys.length ? keys : [...map.keys()].sort((a, b) => a.localeCompare(b));
  return ordered.map((key) => ({
    label: formatTrendBucketLabel(key, granularity),
    gross: map.get(key) ?? 0,
  }));
}

function buildPoPiTrend(docs: Document[], preset: ReportPeriodPreset, from: string, to: string) {
  const granularity = trendGranularityForWindow(preset, from, to);
  const map = new Map<string, { poValue: number; piSpend: number }>();
  for (const doc of docs.filter((d) => isPostedDocument(d))) {
    const key = bucketKeyForDate(doc.date, granularity);
    const row = map.get(key) ?? { poValue: 0, piSpend: 0 };
    if (isPurchasePoType(doc.type)) row.poValue += doc.grandTotal;
    if (isPurchaseSpendType(doc.type)) row.piSpend += doc.grandTotal;
    if (doc.type === "purchase_return") row.piSpend -= Math.abs(doc.grandTotal);
    map.set(key, row);
  }
  const keys = enumerateBucketKeys(from, to, granularity);
  const ordered = keys.length ? keys : [...map.keys()].sort((a, b) => a.localeCompare(b));
  return ordered.map((key) => {
    const row = map.get(key) ?? { poValue: 0, piSpend: 0 };
    return { label: formatTrendBucketLabel(key, granularity), ...row };
  });
}

function pktTimestamp() {
  return new Date().toLocaleString("en-PK", { timeZone: "Asia/Karachi", dateStyle: "medium", timeStyle: "short" });
}

export function businessReportFactsHash(payload: {
  period: ReportPeriodResolved;
  sales: BusinessReportModel["sales"];
  purchases: BusinessReportModel["purchases"];
  fbr: BusinessReportModel["fbr"];
}) {
  return createHash("sha256").update(JSON.stringify(payload)).digest("hex").slice(0, 16);
}

export async function buildBusinessReportModel(params: {
  period: ReportPeriodResolved;
  perms: InsightsPermissionSnapshot;
  financialYears?: FinancialYear[];
  includeAi?: boolean;
  aiNarration?: BusinessReportNarration | null;
}): Promise<BusinessReportModel> {
  const { period, perms } = params;
  const window = {
    from: period.from,
    to: period.to,
    previousFrom: period.previousFrom ?? period.from,
    previousTo: period.previousTo ?? period.to,
  };

  const company = await resolveCompanyForSession();
  const fbrConfig = perms.canViewSales ? await getFbrConfig() : null;
  const { sales, purchases, parties, imports } = await loadInsightsDocumentBundle();
  const salesWindow = perms.canViewSales ? docsInWindow(sales, period.from, period.to) : [];
  const purchasesWindow = perms.canViewPurchases
    ? docsInWindow(purchases, period.from, period.to)
    : [];
  const prevSalesWindow =
    perms.canViewSales && period.previousFrom && period.previousTo
      ? docsInWindow(sales, period.previousFrom, period.previousTo)
      : [];
  const prevPurchasesWindow =
    perms.canViewPurchases && period.previousFrom && period.previousTo
      ? docsInWindow(purchases, period.previousFrom, period.previousTo)
      : [];

  const failedIds = pickFailedSaleInvoiceIds(sales);
  const logs = await loadFbrLogsForInvoices(failedIds, fbrLogLookbackIso(90));
  const facts = buildTenantInsightFacts({
    period: period.preset === "daily" ? "daily" : "monthly",
    window,
    sales,
    purchases,
    imports,
    fbrLogs: logs,
    perms,
  });
  const highlights = buildDeterministicInsightCards(facts);

  const names = partyMap(parties);
  const today = todayIso();
  const chain = buildPurchaseChainIndex(purchases);

  let salesSection: BusinessReportModel["sales"] = null;
  let fbrSection: BusinessReportModel["fbr"] = null;

  if (perms.canViewSales) {
    const postedInvoices = salesWindow.filter(
      (d) => isPostedDocument(d) && d.type !== "sale_return"
    );
    const invoiceCount = countPostedSaleInvoices(salesWindow);
    const gross = grossPostedSalesTotal(salesWindow);
    const returns = salesWindow.filter((d) => d.type === "sale_return" && isPostedDocument(d));
    const returnsValue = returns.reduce((s, d) => s + Math.abs(documentPayableAmount(d)), 0);

    const byParty = new Map<string, number>();
    for (const doc of postedInvoices) {
      const key = doc.partyId || "unknown";
      byParty.set(key, (byParty.get(key) || 0) + documentPayableAmount(doc));
    }
    const topCustomers = [...byParty.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([partyId, amount], index) => ({
        name: perms.canViewCustomers
          ? names.get(partyId) || `Customer ${index + 1}`
          : `Customer #${index + 1}`,
        amount,
        amountLabel: pkr(amount),
      }));

    const invoiceIds = postedInvoices.map((d) => d.id);
    const lines = await loadDocumentLinesForInvoices(invoiceIds);
    const docsById = new Map(postedInvoices.map((d) => [d.id, d]));
    const topItems = aggregateTopLineItems(lines, docsById, 10).map((row) => ({
      description: row.description,
      amount: row.amount,
      amountLabel: pkr(row.amount),
    }));

    const taxInvoices = postedInvoices.filter((d) => d.type === "sale_invoice").length;
    const nonTaxInvoices = postedInvoices.filter((d) => d.type === "sale_invoice_nontax").length;

    const fiscal = fiscalizationRateOnPostedEligible(salesWindow);
    const failedSet = new Set(failedIds);
    const topErrors = aggregateFbrErrorCodes(logs, failedSet)
      .slice(0, 5)
      .map((row) => ({
        ...row,
        hint: pralHint(row.code),
      }));

    const backlogAll = countPostedFbrBacklog(sales);
    const failedOpen = countFailedFbr(sales);

    salesSection = {
      grossPosted: gross,
      grossPostedLabel: pkr(gross),
      invoiceCount,
      averageInvoice: invoiceCount ? Math.round(gross / invoiceCount) : 0,
      returnsCount: returns.length,
      returnsValue,
      draftCountSnapshot: sales.filter((d) => d.status === "draft").length,
      topCustomers,
      topItems,
      revenueTrend: buildRevenueTrend(salesWindow, period.preset, period.from, period.to),
      taxMix: { taxInvoices, nonTaxInvoices },
    };

    fbrSection = {
      fiscalizationRate: fiscal.rate,
      fiscalizedCount: fiscal.fiscalized,
      eligiblePosted: fiscal.eligible,
      failedPeriod: salesWindow.filter((d) => d.fbrStatus === "failed").length,
      outputTax: fiscalizedOutputTax(salesWindow),
      outputTaxLabel: pkr(fiscalizedOutputTax(salesWindow)),
      openQueue: {
        backlogAll,
        failedOpen,
        awaitingFiscalization: Math.max(0, backlogAll - failedOpen),
      },
      topErrors,
      appendix: buildSaleInvoiceAppendixRows(salesWindow, names, !perms.canViewCustomers),
    };
  }

  let purchasesSection: BusinessReportModel["purchases"] = null;
  if (perms.canViewPurchases) {
    const openPos = listOpenPostedPos(purchases, chain);
    const openPoValue = openPos.reduce((s, d) => s + d.grandTotal, 0);
    const vendorSpend = new Map<string, number>();
    for (const doc of purchasesWindow) {
      if (!isPostedDocument(doc) || !isPurchaseSpendType(doc.type)) continue;
      const key = doc.partyId || "unknown";
      vendorSpend.set(key, (vendorSpend.get(key) || 0) + doc.grandTotal);
    }
    for (const doc of purchasesWindow) {
      if (!isPostedDocument(doc) || doc.type !== "purchase_return") continue;
      const key = doc.partyId || "unknown";
      vendorSpend.set(key, (vendorSpend.get(key) || 0) - Math.abs(doc.grandTotal));
    }
    const piPosted = purchasesWindow.filter(
      (d) => isPostedDocument(d) && isPurchaseSpendType(d.type)
    ).length;
    const direct = directPostedPiCount(purchasesWindow);
    const grnList = listGrnWithoutPostedPi(purchases, chain).slice(0, 50);

    purchasesSection = {
      netPiSpend: netPurchaseSpend(purchasesWindow),
      netPiSpendLabel: pkr(netPurchaseSpend(purchasesWindow)),
      poCount: purchasesWindow.filter((d) => isPurchasePoType(d.type) && isPostedDocument(d)).length,
      poCommitted: poCommittedValue(purchasesWindow),
      poCommittedLabel: pkr(poCommittedValue(purchasesWindow)),
      grnCount: purchasesWindow.filter((d) => isPurchaseGrnType(d.type) && isPostedDocument(d)).length,
      openPoCount: openPos.length,
      openPoValue,
      grnWithoutPi: grnList.length,
      directPiPct: piPosted ? Math.round((direct / piPosted) * 100) : 0,
      topVendors: [...vendorSpend.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([partyId, spend]) => ({
          name: names.get(partyId) || "Vendor",
          spend,
          spendLabel: pkr(spend),
        })),
      poPiTrend: buildPoPiTrend(purchasesWindow, period.preset, period.from, period.to),
      openPos: openPos
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(0, 50)
        .map((doc) => ({
          number: doc.number,
          vendor: names.get(doc.partyId || "") || "Vendor",
          date: doc.date,
          ageDays: ageDays(doc.date, today),
          value: doc.grandTotal,
          valueLabel: pkr(doc.grandTotal),
        })),
      grnWithoutPiList: grnList.map((doc) => ({
        number: doc.number,
        date: doc.date,
        value: doc.grandTotal,
        valueLabel: pkr(doc.grandTotal),
      })),
    };
  }

  const periodDeltas: PeriodDelta[] = [];
  if (salesSection && prevSalesWindow.length >= 0 && period.previousFrom) {
    const cur = grossPostedSalesTotal(salesWindow);
    const prev = grossPostedSalesTotal(prevSalesWindow);
    periodDeltas.push({
      metric: "Gross posted sales",
      current: cur,
      previous: prev,
      changePct: deltaPct(cur, prev),
    });
    const curFiscal = fiscalizationRateOnPostedEligible(salesWindow).rate;
    const prevFiscal = fiscalizationRateOnPostedEligible(prevSalesWindow).rate;
    periodDeltas.push({
      metric: "Fiscalization rate (%)",
      current: curFiscal,
      previous: prevFiscal,
      changePct: deltaPct(curFiscal, prevFiscal),
    });
  }
  if (purchasesSection && period.previousFrom) {
    const cur = netPurchaseSpend(purchasesWindow);
    const prev = netPurchaseSpend(prevPurchasesWindow);
    periodDeltas.push({
      metric: "Net PI spend",
      current: cur,
      previous: prev,
      changePct: deltaPct(cur, prev),
    });
  }

  const modelWithoutHash = {
    meta: {
      title: "Business analysis report",
      companyName: company?.name || "Company",
      companyNtn: company?.ntn || null,
      period,
      generatedAtPkt: pktTimestamp(),
      fbrEnvironmentNote:
        fbrConfig && perms.canViewSales
          ? isSandboxEnvironment(fbrConfig)
            ? "FBR environment: Sandbox (test data)."
            : "FBR environment: Production."
          : null,
      disclaimer: highlights.disclaimer,
      factsHash: "",
    },
    executive: {
      highlights,
      ai: params.includeAi ? params.aiNarration ?? null : undefined,
      periodDeltas,
    },
    sales: salesSection,
    fbr: fbrSection,
    purchases: purchasesSection,
    snapshot: {
      salesPrimary: salesSection ? salesSection.grossPostedLabel : "—",
      salesSecondary: salesSection ? `${salesSection.invoiceCount} invoices` : "—",
      purchasesPrimary: purchasesSection ? purchasesSection.netPiSpendLabel : "—",
      purchasesSecondary: purchasesSection ? `${purchasesSection.openPoCount} open POs` : "—",
      fbrPrimary: fbrSection ? `${fbrSection.fiscalizationRate}%` : "—",
      fbrSecondary: fbrSection ? `${fbrSection.openQueue.failedOpen} failed (all open)` : "—",
    },
  };

  const factsHash = businessReportFactsHash({
    period,
    sales: salesSection,
    purchases: purchasesSection,
    fbr: fbrSection,
  });

  return {
    ...modelWithoutHash,
    meta: { ...modelWithoutHash.meta, factsHash },
  };
}
