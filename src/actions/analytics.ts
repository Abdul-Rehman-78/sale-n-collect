"use server";

import { meterCpu } from "@/lib/cpu-meter";
import { cache } from "react";
import type { DashboardPeriod } from "@/lib/dashboard-metrics";
import { buildInsightsAlerts } from "@/lib/analytics/alerts";
import {
  countPostedFbrBacklog,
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
import { filterPurchaseSideImports } from "@/lib/purchase-import/constants";
import {
  buildDeterministicInsightCards,
  buildTenantInsightFacts,
  type DeterministicInsightCard,
  type TenantInsightFacts,
} from "@/lib/analytics/insight-facts";
import {
  resolveInsightsPermissions,
  type InsightsPermissionSnapshot,
} from "@/lib/analytics/insights-permissions";
import { docsInWindow, periodWindow } from "@/lib/analytics/period-bounds";
import {
  fbrLogLookbackIso,
  loadFbrLogsForInvoices,
  loadInsightsDocumentBundle,
  pickFailedSaleInvoiceIds,
} from "@/lib/analytics/queries";
import { pkr } from "@/lib/format";
import { documentPayableAmount } from "@/lib/invoice-templates/utility-bill/payable-total";
import { narrateInsightCard } from "@/lib/llm/insights/narrate-insights";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import { currentTenantId } from "@/lib/tenant-scope";
import type { InsightsAlert } from "@/lib/analytics/alerts";
import type { Document, Party } from "@/types/database";

export type EssentialsStrip = {
  salesGross?: string;
  salesBacklog?: number;
  purchaseSpend?: string;
  canLinkDashboard: boolean;
};

export type SalesFbrMetrics = {
  fiscalizationRate: number;
  fiscalizedCount: number;
  eligiblePosted: number;
  failedPeriod: number;
  backlogAll: number;
  outputTaxFiscalized: string;
  draftCount: number;
  returnsCount: number;
  grossPosted: string;
  chartCompliance: { label: string; fiscalized: number; failed: number; pending: number }[];
  chartRevenue: { label: string; gross: number; tax: number }[];
  topErrors: { code: string; count: number; sampleMessage: string }[];
  topCustomers: { rank: number; name: string; amount: string }[];
};

export type PurchaseMetrics = {
  poCount: number;
  poCommitted: string;
  openPoCount: number;
  grnCount: number;
  netPiSpend: string;
  directPiPct: number;
  grnWithoutPi: number;
  chartCommitmentVsSpend: { label: string; poValue: number; piSpend: number }[];
  funnel: { po: number; grn: number; pi: number };
  openPos: { number: string; vendor: string; ageDays: number; value: string; href: string }[];
  topVendors: { name: string; spend: string }[];
  importFunnel: { uploaded: number; extracted: number; draftLinked: number; posted: number };
};

async function sessionPerms(): Promise<InsightsPermissionSnapshot> {
  const { permissions } = await requireSessionPermissions();
  return resolveInsightsPermissions(permissions);
}

function partyMap(parties: Party[]) {
  return new Map(parties.map((p) => [p.id, p.name]));
}

function ageDays(fromDate: string, today: string) {
  const start = new Date(`${fromDate}T00:00:00`).getTime();
  const end = new Date(`${today}T00:00:00`).getTime();
  return Math.max(0, Math.round((end - start) / (1000 * 60 * 60 * 24)));
}

function complianceBuckets(docs: Document[]) {
  const map = new Map<string, { fiscalized: number; failed: number; pending: number }>();
  for (const doc of docs) {
    if (doc.status !== "posted") continue;
    const key = doc.date.slice(0, 7);
    const row = map.get(key) ?? { fiscalized: 0, failed: 0, pending: 0 };
    if (doc.fbrStatus === "fiscalized") row.fiscalized += 1;
    else if (doc.fbrStatus === "failed") row.failed += 1;
    else if (doc.fbrStatus !== "cancelled") row.pending += 1;
    map.set(key, row);
  }
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-6)
    .map(([key, row]) => ({
      label: key,
      ...row,
    }));
}

function revenueBuckets(docs: Document[]) {
  const map = new Map<string, { gross: number; tax: number }>();
  for (const doc of docs) {
    if (doc.status !== "posted") continue;
    const key = doc.date.slice(0, 7);
    const row = map.get(key) ?? { gross: 0, tax: 0 };
    row.gross += doc.type === "sale_return" ? -documentPayableAmount(doc) : documentPayableAmount(doc);
    if (doc.fbrStatus === "fiscalized") row.tax += doc.taxAmount;
    map.set(key, row);
  }
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-6)
    .map(([key, row]) => ({ label: key, ...row }));
}

const loadBundleCached = cache(async () => loadInsightsDocumentBundle());

export async function getEssentialsStrip(period: DashboardPeriod): Promise<EssentialsStrip> {
  const perms = await sessionPerms();
  if (!perms.canViewInsights) {
    return { canLinkDashboard: perms.canViewDashboard };
  }
  const { sales, purchases } = await loadBundleCached();
  const window = periodWindow(period);
  const salesWindow = docsInWindow(sales, window.from, window.to);
  const purchasesWindow = docsInWindow(purchases, window.from, window.to);

  return {
    salesGross: perms.canViewSales ? pkr(grossPostedSalesTotal(salesWindow)) : undefined,
    salesBacklog: perms.canViewSales ? countPostedFbrBacklog(sales) : undefined,
    purchaseSpend: perms.canViewPurchases ? pkr(netPurchaseSpend(purchasesWindow)) : undefined,
    canLinkDashboard: perms.canViewDashboard,
  };
}

async function getSalesFbrMetricsImpl(period: DashboardPeriod): Promise<SalesFbrMetrics | null> {
  const perms = await sessionPerms();
  if (!perms.canViewSales) return null;

  const { sales, parties } = await loadBundleCached();
  const window = periodWindow(period);
  const salesWindow = docsInWindow(sales, window.from, window.to);
  const fiscal = fiscalizationRateOnPostedEligible(salesWindow);

  const failedIds = pickFailedSaleInvoiceIds(sales);
  const logs = await loadFbrLogsForInvoices(failedIds, fbrLogLookbackIso(90));
  const failedSet = new Set(failedIds);
  const topErrors = aggregateFbrErrorCodes(logs, failedSet).slice(0, 8);

  const names = partyMap(parties);
  const byParty = new Map<string, number>();
  for (const doc of salesWindow.filter((d) => d.status === "posted" && d.type !== "sale_return")) {
    const key = doc.partyId || "unknown";
    byParty.set(key, (byParty.get(key) || 0) + documentPayableAmount(doc));
  }
  const topCustomers = [...byParty.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([partyId, amount], index) => ({
      rank: index + 1,
      name: perms.canViewCustomers ? names.get(partyId) || `Customer ${index + 1}` : `Customer #${index + 1}`,
      amount: pkr(amount),
    }));

  return {
    fiscalizationRate: fiscal.rate,
    fiscalizedCount: fiscal.fiscalized,
    eligiblePosted: fiscal.eligible,
    failedPeriod: salesWindow.filter((d) => d.fbrStatus === "failed").length,
    backlogAll: countPostedFbrBacklog(sales),
    outputTaxFiscalized: pkr(fiscalizedOutputTax(salesWindow)),
    draftCount: salesWindow.filter((d) => d.status === "draft").length,
    returnsCount: salesWindow.filter((d) => d.type === "sale_return" && isPostedDocument(d)).length,
    grossPosted: pkr(grossPostedSalesTotal(salesWindow)),
    chartCompliance: complianceBuckets(salesWindow),
    chartRevenue: revenueBuckets(salesWindow),
    topErrors,
    topCustomers,
  };
}

async function getPurchaseMetricsImpl(period: DashboardPeriod): Promise<PurchaseMetrics | null> {
  const perms = await sessionPerms();
  if (!perms.canViewPurchases) return null;

  const { purchases, parties, imports } = await loadBundleCached();
  const window = periodWindow(period);
  const purchasesWindow = docsInWindow(purchases, window.from, window.to);
  const chain = buildPurchaseChainIndex(purchases);
  const names = partyMap(parties);
  const today = window.to;

  const openPos = listOpenPostedPos(purchases, chain)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 10);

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

  const piPosted = purchasesWindow.filter((d) => isPostedDocument(d) && isPurchaseSpendType(d.type)).length;
  const direct = directPostedPiCount(purchasesWindow);

  const monthMap = new Map<string, { poValue: number; piSpend: number }>();
  for (const doc of purchasesWindow.filter((d) => isPostedDocument(d))) {
    const key = doc.date.slice(0, 7);
    const row = monthMap.get(key) ?? { poValue: 0, piSpend: 0 };
    if (isPurchasePoType(doc.type)) row.poValue += doc.grandTotal;
    if (isPurchaseSpendType(doc.type)) row.piSpend += doc.grandTotal;
    if (doc.type === "purchase_return") row.piSpend -= Math.abs(doc.grandTotal);
    monthMap.set(key, row);
  }

  return {
    poCount: purchasesWindow.filter((d) => isPurchasePoType(d.type) && isPostedDocument(d)).length,
    poCommitted: pkr(poCommittedValue(purchasesWindow)),
    openPoCount: listOpenPostedPos(purchases, chain).length,
    grnCount: purchasesWindow.filter((d) => isPurchaseGrnType(d.type) && isPostedDocument(d)).length,
    netPiSpend: pkr(netPurchaseSpend(purchasesWindow)),
    directPiPct: piPosted ? Math.round((direct / piPosted) * 100) : 0,
    grnWithoutPi: listGrnWithoutPostedPi(purchases, chain).length,
    chartCommitmentVsSpend: [...monthMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-6)
      .map(([label, row]) => ({ label, ...row })),
    funnel: {
      po: purchases.filter((d) => isPurchasePoType(d.type) && isPostedDocument(d)).length,
      grn: purchases.filter((d) => isPurchaseGrnType(d.type) && isPostedDocument(d)).length,
      pi: purchases.filter((d) => isPurchaseSpendType(d.type) && isPostedDocument(d)).length,
    },
    openPos: openPos.map((doc) => ({
      number: doc.number,
      vendor: names.get(doc.partyId || "") || "Vendor",
      ageDays: ageDays(doc.date, today),
      value: pkr(doc.grandTotal),
      href: `/docs/purchase_order/${doc.number}`,
    })),
    topVendors: [...vendorSpend.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([partyId, amount]) => ({
        name: names.get(partyId) || "Vendor",
        spend: pkr(amount),
      })),
    importFunnel: (() => {
      const purchaseImports = filterPurchaseSideImports(imports);
      return {
      uploaded: purchaseImports.length,
      extracted: purchaseImports.filter((r) =>
        r.extractionStatus === "needs_review" || r.extractionStatus === "linked"
      ).length,
      draftLinked: purchaseImports.filter((r) => r.documentId).length,
      posted: purchaseImports.filter((r) => {
        if (!r.documentId) return false;
        const doc = purchases.find((d) => d.id === r.documentId);
        return doc?.status === "posted";
      }).length,
      };
    })(),
  };
}

export async function getInsightsAlerts(): Promise<InsightsAlert[]> {
  const perms = await sessionPerms();
  if (!perms.canViewInsights) return [];
  const { sales, purchases } = await loadBundleCached();
  return buildInsightsAlerts({ sales, purchases, perms });
}

async function getInsightCardsImpl(period: DashboardPeriod): Promise<DeterministicInsightCard> {
  const { permissions } = await requireSessionPermissions();
  guardPermission("main.ai.view" as PermissionKey, permissions);
  const perms = await sessionPerms();
  const { sales, purchases, imports } = await loadBundleCached();
  const failedIds = pickFailedSaleInvoiceIds(sales);
  const logs = await loadFbrLogsForInvoices(failedIds, fbrLogLookbackIso(90));
  const facts = buildTenantInsightFacts({
    period,
    sales,
    purchases,
    imports,
    fbrLogs: logs,
    perms,
  });
  return buildDeterministicInsightCards(facts);
}

export async function buildInsightFactsForPeriod(period: DashboardPeriod): Promise<TenantInsightFacts> {
  const perms = await sessionPerms();
  const { sales, purchases, imports } = await loadBundleCached();
  const failedIds = pickFailedSaleInvoiceIds(sales);
  const logs = await loadFbrLogsForInvoices(failedIds, fbrLogLookbackIso(90));
  return buildTenantInsightFacts({
    period,
    sales,
    purchases,
    imports,
    fbrLogs: logs,
    perms,
  });
}

/** Optional LLM narration via platform/company `insights_narration` provider chain (env Gemini key fallback). */
export async function generateInsights(period: DashboardPeriod): Promise<DeterministicInsightCard> {
  const { permissions } = await requireSessionPermissions();
  guardPermission("main.ai.view" as PermissionKey, permissions);

  const card = await getInsightCards(period);
  const tenantId = await currentTenantId();
  if (!tenantId) {
    return card;
  }

  try {
    const facts = await buildInsightFactsForPeriod(period);
    const enhanced = await narrateInsightCard(tenantId, facts, card);
    return enhanced ?? card;
  } catch (err) {
    console.warn("[insights] LLM narration failed:", err);
    return card;
  }
}

export type InsightsPagePayload = {
  perms: InsightsPermissionSnapshot;
  byPeriod: Record<
    DashboardPeriod,
    {
      essentials: EssentialsStrip;
      sales: SalesFbrMetrics | null;
      purchases: PurchaseMetrics | null;
      insightCard: DeterministicInsightCard;
    }
  >;
  alerts: InsightsAlert[];
};

export async function getSalesFbrMetrics(...args: Parameters<typeof getSalesFbrMetricsImpl>): ReturnType<typeof getSalesFbrMetricsImpl> {
  return meterCpu("action:analytics.getSalesFbrMetrics", () => getSalesFbrMetricsImpl(...args));
}

export async function getPurchaseMetrics(...args: Parameters<typeof getPurchaseMetricsImpl>): ReturnType<typeof getPurchaseMetricsImpl> {
  return meterCpu("action:analytics.getPurchaseMetrics", () => getPurchaseMetricsImpl(...args));
}

export async function getInsightCards(...args: Parameters<typeof getInsightCardsImpl>): ReturnType<typeof getInsightCardsImpl> {
  return meterCpu("action:analytics.getInsightCards", () => getInsightCardsImpl(...args));
}
