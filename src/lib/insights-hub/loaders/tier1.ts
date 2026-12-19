import "server-only";

import { getCollectionsOverview } from "@/actions/collections";
import { getFiscalizeApprovalStats } from "@/actions/fiscalize-approvals";
import type { InsightsHubCapabilities } from "@/lib/analytics/insights-permissions";
import {
  PURCHASE_CHAIN_TYPES,
  SALE_COHORT_TYPES,
  countFailedFbr,
  countPostedFbrBacklog,
  countPostedSaleInvoices,
  fiscalizationRateOnPostedEligible,
  grossPostedSalesTotal,
  isPostedDocument,
  isPostedSale,
  isPurchaseGrnType,
  isPurchasePoType,
  isPurchaseSpendType,
  netPurchaseSpend,
  poCommittedValue,
} from "@/lib/analytics/cohorts";
import { buildPurchaseChainIndex, listOpenPostedPos } from "@/lib/analytics/document-chain";
import { buildFbrFailureQueue } from "@/lib/analytics/fbr-failure-queue";
import { docsInWindow, insightsLookbackSince } from "@/lib/analytics/period-bounds";
import { fbrLogLookbackIso, loadFbrLogsForInvoices, pickFailedSaleInvoiceIds } from "@/lib/analytics/queries";
import { buildBankStatementDashboard } from "@/lib/bank-statement/dashboard";
import type { BankStatementReconciliation } from "@/lib/bank-statement/core";
import { groupStatementsByFileName } from "@/lib/bank-statement/group";
import { bankStatementSlug } from "@/lib/bank-statement/slug";
import { readAllPages } from "@/lib/bank-statement/store";
import { dedupeCatalogItems } from "@/lib/catalog-item-utils";
import { buildCollectionsOverview, EMPTY_OVERVIEW_BANK_CREDITS } from "@/lib/collections/overview";
import { buildDashboardData } from "@/lib/dashboard-metrics";
import { db } from "@/lib/db";
import { isSandboxDocumentHiddenFrom } from "@/lib/document-delete";
import { documentHref } from "@/lib/document-routes";
import { addDaysIso } from "@/lib/format";
import { documentPayableAmount } from "@/lib/invoice-templates/utility-bill/payable-total";
import { applyPrintedBillTotals } from "@/lib/invoice-templates/utility-bill/server";
import { getInvoiceCatalogSyncState } from "@/lib/invoice-catalog-sync";
import { listAllTenantParties } from "@/lib/lookups";
import { importBasePath, importModuleOf, isPurchaseImportType, isSaleImportType } from "@/lib/purchase-import/constants";
import { getCompanyStorageSummaryCached } from "@/lib/storage-quota/server";
import type {
  BankStatement,
  BankStatementTransaction,
  Document,
  Party,
  PurchaseDocumentImport,
  Receivable,
} from "@/types/database";
import type {
  BankRecInsightData,
  CollectionsInsightData,
  InsightsWidgetDataMap,
  InsightsWidgetId,
  OperationsInsightData,
  PurchasesInsightData,
  SalesFbrInsightData,
  StorageInsightData,
  WidgetResult,
} from "../types";
import { capsKey, createInsightsHubCache, hubKey } from "../hub-cache";
import type { resolveInsightsRange } from "./range";

type ResolvedRange = ReturnType<typeof resolveInsightsRange>;

// Catalog columns the operations widget reads. The full Item row carries text fields the widget never shows.
const ITEM_STOCK_SELECT = "id,sku,name,hsCode,itemType,qtyPricingEnabled,qtyPricingQty,reorderLevel";

function pctDelta(cur: number, prev: number): number | null {
  if (prev === 0) return cur === 0 ? null : 100;
  return Math.round(((cur - prev) / Math.abs(prev)) * 100);
}

function dedupeVisibleDocs(docs: Document[], role: string | null | undefined): Document[] {
  const seen = new Set<string>();
  const out: Document[] = [];
  for (const doc of docs) {
    if (isSandboxDocumentHiddenFrom(doc, role)) continue;
    if (doc.number && seen.has(doc.number)) continue;
    if (doc.number) seen.add(doc.number);
    out.push(doc);
  }
  return out;
}

function monthBuckets(from: string, to: string, today: string): string[] {
  const startYm = from.slice(0, 7);
  const endYm = (to > today ? today : to).slice(0, 7);
  const out: string[] = [];
  let [y, m] = startYm.split("-").map(Number);
  const [ey, em] = endYm.split("-").map(Number);
  while (y < ey || (y === ey && m <= em)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    if (out.length >= 18) break;
  }
  return out;
}

function buildDailyOrMonthlySeries(
  docs: Document[],
  range: ResolvedRange,
  kind: "sales" | "purchases"
): Array<{ label: string; value: number }> {
  if (range.preset === "7d") {
    const out: Array<{ label: string; value: number }> = [];
    for (let i = 0; i < 7; i++) {
      const day = addDaysIso(range.from, i);
      const dayDocs = docs.filter((d) => d.date === day);
      const value = kind === "sales" ? grossPostedSalesTotal(dayDocs) : netPurchaseSpend(dayDocs);
      const dt = new Date(`${day}T00:00:00Z`);
      const label = dt.toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
      out.push({ label, value });
    }
    return out;
  }
  if (range.preset === "30d") {
    // 5 rolling 6-day buckets for compact clarity
    const out: Array<{ label: string; value: number }> = [];
    for (let start = 0; start < 30; start += 6) {
      const bFrom = addDaysIso(range.from, start);
      const bTo = start + 5 >= 29 ? range.to : addDaysIso(range.from, start + 5);
      const bDocs = docsInWindow(docs, bFrom, bTo);
      const value = kind === "sales" ? grossPostedSalesTotal(bDocs) : netPurchaseSpend(bDocs);
      const dt = new Date(`${bFrom}T00:00:00Z`);
      const label = dt.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
      out.push({ label, value });
    }
    return out;
  }
  const months = monthBuckets(range.from, range.to, range.today);
  return months.map((ym) => {
    const mDocs = docs.filter((d) => d.date.slice(0, 7) === ym);
    const value = kind === "sales" ? grossPostedSalesTotal(mDocs) : netPurchaseSpend(mDocs);
    const dt = new Date(`${ym}-01T00:00:00Z`);
    const label = dt.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" });
    return { label, value };
  });
}

async function loadFinanceBundle(
  role: string,
  range: ResolvedRange,
  needSales: boolean,
  needPurchases: boolean
): Promise<{ sales: WidgetResult<SalesFbrInsightData>; purchases: WidgetResult<PurchasesInsightData> }> {
  const types: string[] = [
    ...(needSales ? [...SALE_COHORT_TYPES] : []),
    ...(needPurchases ? [...PURCHASE_CHAIN_TYPES] : []),
  ];
  const since = insightsLookbackSince(range.today) < range.prevFrom ? insightsLookbackSince(range.today) : range.prevFrom;

  // Every page is read. A single findMany is capped at 1,000 rows by PostgREST, which silently dropped
  // older documents for busy companies and understated every total. Pages are ordered by id so paging is
  // stable, then sorted newest first to keep the recent-invoice list and first-seen dedupe as before.
  const [rawDocs, parties] = await Promise.all([
    readAllPages((page) =>
      db.document.findMany({
        where: { type: { in: types }, cancelled: false, date: { gte: since } },
        orderBy: { id: "asc" },
        select: "id,type,number,date,partyId,status,fbrStatus,fbrEnvironment,grandTotal,totalPayable,invoiceTemplateId,taxAmount,sourceId,cancelled",
        range: page,
      })
    ),
    listAllTenantParties({ select: "id,name,kind" }),
  ]);
  rawDocs.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  // Bills count at the total their printed copy shows (in memory only).
  await applyPrintedBillTotals(rawDocs);

  const docs = dedupeVisibleDocs(rawDocs as Document[], role);
  const saleSet = new Set<string>(SALE_COHORT_TYPES);
  const purchaseSet = new Set<string>(PURCHASE_CHAIN_TYPES);
  const salesDocs = docs.filter((d) => saleSet.has(d.type));
  const purchaseDocs = docs.filter((d) => purchaseSet.has(d.type));
  const partyNameById = new Map((parties as Party[]).map((p) => [p.id, p.name]));

  let salesResult: WidgetResult<SalesFbrInsightData> = { status: "forbidden" };
  if (needSales) {
    const periodSales = docsInWindow(salesDocs, range.from, range.to);
    const prevSalesDocs = docsInWindow(salesDocs, range.prevFrom, range.prevTo);
    const grossSales = grossPostedSalesTotal(periodSales);
    const prevSales = grossPostedSalesTotal(prevSalesDocs);
    const invoiceCount = countPostedSaleInvoices(periodSales);
    const avgInvoice = invoiceCount > 0 ? Math.round(grossSales / invoiceCount) : 0;
    const fiscal = fiscalizationRateOnPostedEligible(periodSales);
    const pendingFbrCount = countPostedFbrBacklog(salesDocs);
    const failedFbrCount = countFailedFbr(salesDocs);

    const dash = buildDashboardData({
      sales: salesDocs.filter((d) => d.type === "sale_invoice" || d.type === "sale_invoice_nontax"),
      purchases: [],
      customers: (parties as Party[]).filter((p) => p.kind === "customer"),
      parties: parties as Party[],
    });
    const dashSnap = dash[range.dashboardPeriod];

    const byCustomer = new Map<string, number>();
    let totalCustomerRev = 0;
    for (const d of periodSales) {
      if (!isPostedSale(d) || d.type === "sale_return") continue;
      const key = d.partyId || "unknown";
      byCustomer.set(key, (byCustomer.get(key) ?? 0) + d.grandTotal);
      totalCustomerRev += d.grandTotal;
    }
    const topCustomers = [...byCustomer.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([id, amount]) => ({
        id,
        name: partyNameById.get(id) ?? "Walk-in / Customer",
        amount,
        sharePct: totalCustomerRev > 0 ? Math.round((amount / totalCustomerRev) * 100) : 0,
      }));

    const failedIds = pickFailedSaleInvoiceIds(salesDocs, 40);
    const fbrLogs = failedIds.length ? await loadFbrLogsForInvoices(failedIds, fbrLogLookbackIso(90)) : [];
    const queue = buildFbrFailureQueue({
      failedSales: salesDocs.filter((d) => d.fbrStatus === "failed"),
      parties: parties as Party[],
      logs: fbrLogs,
    });
    const topFailedInvoices: SalesFbrInsightData["topFailedInvoices"] = [];
    for (const codeRow of queue.codes) {
      for (const inv of codeRow.invoices) {
        if (topFailedInvoices.length >= 8) break;
        topFailedInvoices.push({
          id: inv.id,
          number: inv.number,
          date: inv.date,
          partyName: inv.partyName,
          code: codeRow.code,
          message: codeRow.title,
          href: inv.href,
        });
      }
    }
    if (queue.noCode && topFailedInvoices.length < 8) {
      for (const inv of queue.noCode.invoices) {
        if (topFailedInvoices.length >= 8) break;
        topFailedInvoices.push({
          id: inv.id,
          number: inv.number,
          date: inv.date,
          partyName: inv.partyName,
          code: "—",
          message: queue.noCode.title,
          href: inv.href,
        });
      }
    }

    const recentInvoices = salesDocs
      .filter((d) => d.type === "sale_invoice" || d.type === "sale_invoice_nontax")
      .slice(0, 8)
      .map((d) => ({
        id: d.id,
        number: d.number,
        date: d.date,
        partyName: partyNameById.get(d.partyId ?? "") ?? "Customer",
        amount: documentPayableAmount(d),
        status: d.status,
        fbrStatus: d.fbrStatus,
        href: documentHref(d.type, d),
      }));

    const chart = buildDailyOrMonthlySeries(salesDocs, range, "sales");
    const sparkline = (dashSnap.kpis.find((k) => k.id === "sales")?.series ?? chart.map((c) => ({ value: c.value })));

    salesResult = {
      status: "ok",
      data: {
        grossSales,
        prevSales,
        salesDeltaPct: pctDelta(grossSales, prevSales),
        invoiceCount,
        avgInvoice,
        fiscalizedRate: fiscal.rate,
        fiscalizedCount: fiscal.fiscalized,
        eligibleCount: fiscal.eligible,
        pendingFbrCount,
        failedFbrCount,
        chart,
        sparkline,
        topCustomers,
        topFailedInvoices,
        recentInvoices,
      },
    };
  }

  let purchasesResult: WidgetResult<PurchasesInsightData> = { status: "forbidden" };
  if (needPurchases) {
    const periodPurchases = docsInWindow(purchaseDocs, range.from, range.to);
    const prevPurchases = docsInWindow(purchaseDocs, range.prevFrom, range.prevTo);
    const netSpend = netPurchaseSpend(periodPurchases);
    const prevSpend = netPurchaseSpend(prevPurchases);
    const poCommittedCount = periodPurchases.filter((d) => isPostedDocument(d) && isPurchasePoType(d.type)).length;
    const committedPoValue = poCommittedValue(periodPurchases);
    const chain = buildPurchaseChainIndex(purchaseDocs);
    const openPos = listOpenPostedPos(purchaseDocs, chain);
    const openPoValue = openPos.reduce((s, d) => s + d.grandTotal, 0);
    const grnCount = periodPurchases.filter((d) => isPostedDocument(d) && isPurchaseGrnType(d.type)).length;
    const piDocs = periodPurchases.filter((d) => isPostedDocument(d) && isPurchaseSpendType(d.type));
    const piCount = piDocs.length;

    const payableDocs = purchaseDocs.filter((d) => isPostedDocument(d) && isPurchaseSpendType(d.type));
    const payableAmount = payableDocs.reduce((s, d) => s + d.grandTotal, 0);
    const overdueDocs = payableDocs.filter((d) => addDaysIso(d.date, 30) < range.today);
    const overdueCount = overdueDocs.length;
    const overdueAmount = overdueDocs.reduce((s, d) => s + d.grandTotal, 0);

    const byVendor = new Map<string, Document[]>();
    for (const d of periodPurchases) {
      const k = d.partyId || "unknown";
      const list = byVendor.get(k) ?? [];
      list.push(d);
      byVendor.set(k, list);
    }
    const vendorRows = [...byVendor.entries()]
      .map(([id, list]) => ({
        id,
        name: partyNameById.get(id) ?? "Supplier",
        amount: netPurchaseSpend(list),
        openPos: openPos.filter((po) => po.partyId === id).length,
      }))
      .filter((v) => v.amount > 0 || v.openPos > 0)
      .sort((a, b) => b.amount - a.amount);
    const totalVendorSpend = vendorRows.reduce((s, v) => s + Math.max(0, v.amount), 0);

    const pipeline = [
      { stage: "po", label: "POs", count: poCommittedCount, value: committedPoValue },
      { stage: "grn", label: "GRNs", count: grnCount, value: periodPurchases.filter((d) => isPostedDocument(d) && isPurchaseGrnType(d.type)).reduce((s, d) => s + d.grandTotal, 0) },
      { stage: "pi", label: "Bills (PI)", count: piCount, value: netSpend },
    ];
    const chart = buildDailyOrMonthlySeries(purchaseDocs, range, "purchases");

    purchasesResult = {
      status: "ok",
      data: {
        netSpend,
        prevSpend,
        spendDeltaPct: pctDelta(netSpend, prevSpend),
        poCommittedCount,
        poCommittedValue: committedPoValue,
        openPoCount: openPos.length,
        openPoValue,
        grnCount,
        piCount,
        payableAmount,
        overdueCount,
        overdueAmount,
        chart,
        sparkline: chart.map((c) => ({ value: Math.max(0, c.value) })),
        pipeline,
        topVendors: vendorRows.slice(0, 5).map((v) => ({
          ...v,
          sharePct: totalVendorSpend > 0 ? Math.round((v.amount / totalVendorSpend) * 100) : 0,
        })),
      },
    };
  }

  return { sales: salesResult, purchases: purchasesResult };
}

async function loadCollectionsData(
  caps: InsightsHubCapabilities,
  range: ResolvedRange
): Promise<CollectionsInsightData> {
  if (caps.canViewCollectionsOverview) {
    const ov = await getCollectionsOverview(range.collectionsPeriod);
    return {
      asOf: ov.asOf,
      billedTotal: ov.billedTotal,
      totalOutstanding: ov.totalOutstanding,
      openCount: ov.openCount,
      collectedOverall: ov.collectedOverall,
      collectedInPeriod: ov.collectedInPeriod,
      overdueAmount: ov.overdueAmount,
      overdueCount: ov.overdueCount,
      overdueShare: ov.overdueShare,
      dueSoonAmount: ov.dueSoonAmount,
      dueSoonCount: ov.dueSoonCount,
      sentThisMonth: ov.sentThisMonth,
      avgDaysToCollect: ov.avgDaysToCollect,
      ageing: ov.ageing,
      stages: ov.stages,
      stageTrendRows: ov.stageTrendRows,
      priorityReceivables: ov.priorityReceivables.slice(0, 12),
      bankCredits: ov.bankCredits,
    };
  }
  const rows = await readAllPages((page) =>
    db.receivable.findMany({
      select: "id,referenceNo,partyName,contactPhone,status,amountTotal,amountPaid,dueDate,invoiceDate,createdAt,deletedAt",
      where: { deletedAt: null },
      orderBy: { id: "asc" },
      range: page,
    })
  );
  const ov = buildCollectionsOverview(
    rows as Receivable[],
    [],
    [],
    [],
    new Date(),
    { from: range.from, to: range.to },
    EMPTY_OVERVIEW_BANK_CREDITS
  );
  return {
    asOf: ov.asOf,
    billedTotal: ov.billedTotal,
    totalOutstanding: ov.totalOutstanding,
    openCount: ov.openCount,
    collectedOverall: ov.collectedOverall,
    collectedInPeriod: ov.collectedInPeriod,
    overdueAmount: ov.overdueAmount,
    overdueCount: ov.overdueCount,
    overdueShare: ov.overdueShare,
    dueSoonAmount: ov.dueSoonAmount,
    dueSoonCount: ov.dueSoonCount,
    sentThisMonth: ov.sentThisMonth,
    avgDaysToCollect: ov.avgDaysToCollect,
    ageing: ov.ageing,
    stages: ov.stages,
    stageTrendRows: ov.stageTrendRows,
    priorityReceivables: ov.priorityReceivables.slice(0, 12),
    bankCredits: ov.bankCredits,
  };
}

function parseReconciliation(raw: string | null | undefined): BankStatementReconciliation | null {
  if (!raw || raw === "{}") return null;
  try {
    return JSON.parse(raw) as BankStatementReconciliation;
  } catch {
    return null;
  }
}

async function loadBankRecData(range: ResolvedRange): Promise<BankRecInsightData> {
  const [txns, rawStatements] = await Promise.all([
    // Every metric on this widget is scoped to the selected range, which always starts after the lookback
    // date, so older transactions never affect the numbers and are not read.
    readAllPages((page) =>
      db.bankStatementTransaction.findMany({
        select: "txnDate,credit,debit,clientName,ignored,paymentId,receivableId,matchedReceivableId",
        where: { txnDate: { gte: insightsLookbackSince(range.today) } },
        orderBy: { id: "asc" },
        range: page,
      })
    ),
    db.bankStatement.findMany({
      select:
        "id,fileName,status,closingBalance,totalCredits,totalDebits,rowCount,reconciliation,createdAt,appliedAt,periodFrom,periodTo",
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const parsedStatements = (rawStatements as Partial<BankStatement>[]).map((s) => ({
    id: String(s.id ?? ""),
    fileName: s.fileName ?? "",
    status: s.status ?? "processing",
    createdAt: s.createdAt ?? "",
    appliedAt: s.appliedAt ?? null,
    periodFrom: s.periodFrom ?? null,
    periodTo: s.periodTo ?? null,
    closingBalance:
      s.closingBalance === null || s.closingBalance === undefined ? null : Number(s.closingBalance),
    rowCount: Number(s.rowCount) || 0,
    totalCredits: Number(s.totalCredits) || 0,
    totalDebits: Number(s.totalDebits) || 0,
    reconciliation: parseReconciliation(typeof s.reconciliation === "string" ? s.reconciliation : undefined),
  }));

  const dashboard = buildBankStatementDashboard(
    (txns as Partial<BankStatementTransaction>[]).map((r) => ({
      txnDate: r.txnDate ?? null,
      credit: Number(r.credit) || 0,
      debit: Number(r.debit) || 0,
      clientName: r.clientName ?? "",
      ignored: Boolean(r.ignored),
      paymentId: r.paymentId ?? null,
      receivableId: r.receivableId ?? null,
      matchedReceivableId: r.matchedReceivableId ?? null,
    })),
    parsedStatements,
    { from: range.from, to: range.to }
  );

  const groups = groupStatementsByFileName(parsedStatements);
  const usable = groups.filter((g) => g.primary.status !== "failed");
  const review = groups.filter((g) => g.primary.status === "needs_review");
  const applied = groups.filter((g) => g.primary.status === "applied");
  const failedAttempts = parsedStatements.filter((s) => s.status === "failed").length;
  const firstReview = review[0]?.primary ?? null;

  const dated = usable.map((g) => g.primary).filter((s) => Boolean(s.periodTo));
  const latestPeriodEnd = dated.reduce<string | null>(
    (max, s) => (!max || (s.periodTo && s.periodTo > max) ? s.periodTo! : max),
    null
  );
  const coverageGapDays = latestPeriodEnd
    ? Math.max(0, Math.round((Date.parse(`${range.today}T00:00:00Z`) - Date.parse(`${latestPeriodEnd}T00:00:00Z`)) / 86_400_000))
    : 0;

  return {
    today: range.today,
    dashboard,
    pipeline: {
      uploaded: groups.length,
      read: usable.length,
      needsReview: review.length,
      reviewRows: review.reduce((sum, g) => sum + g.primary.rowCount, 0),
      applied: applied.length,
      appliedRows: applied.reduce((sum, g) => sum + g.primary.rowCount, 0),
      failedAttempts,
    },
    coverageGapDays,
    latestPeriodEnd,
    firstReviewSlug: firstReview ? bankStatementSlug(firstReview.fileName) : null,
    firstReviewFileName: firstReview?.fileName ?? null,
    firstReviewRowCount: firstReview?.rowCount ?? 0,
    recentStatements: groups.slice(0, 8).map((g) => ({
      id: g.primary.id,
      fileName: g.primary.fileName,
      slug: bankStatementSlug(g.primary.fileName),
      status: g.primary.status,
      rowCount: g.primary.rowCount,
      totalCredits: g.primary.totalCredits,
      totalDebits: g.primary.totalDebits,
      periodFrom: g.primary.periodFrom,
      periodTo: g.primary.periodTo,
      reconciliationPass: g.primary.reconciliation ? Boolean(g.primary.reconciliation.pass) : null,
    })),
  };
}

async function loadOperationsData(caps: InsightsHubCapabilities): Promise<OperationsInsightData> {
  const [inventoryRes, approvalsRes, importsRes] = await Promise.allSettled([
    caps.canViewInventory
      ? Promise.all([
          readAllPages((page) =>
            db.item.findMany({ select: ITEM_STOCK_SELECT, orderBy: { id: "asc" }, range: page })
          ),
          getInvoiceCatalogSyncState(),
        ])
      : Promise.resolve(null),
    caps.canViewApprovals ? getFiscalizeApprovalStats() : Promise.resolve(null),
    caps.canViewSalesImports || caps.canViewPurchaseImports
      ? db.purchaseDocumentImport.findMany({
          where: { extractionStatus: { in: ["needs_review", "failed"] } },
          select: "id,documentType,fileName,extractionStatus,createdAt",
          orderBy: { createdAt: "desc" },
          take: 40,
        })
      : Promise.resolve([]),
  ]);

  let inventory: OperationsInsightData["inventory"] = {
    enabled: false,
    totalItems: 0,
    trackedItems: 0,
    lowStockCount: 0,
    outOfStockCount: 0,
    missingHsCount: 0,
    syncPaused: false,
    pendingSyncCount: 0,
    alerts: [],
  };
  if (caps.canViewInventory && inventoryRes.status === "fulfilled" && inventoryRes.value) {
    const [rawItems, syncState] = inventoryRes.value;
    const items = dedupeCatalogItems(rawItems);
    const tracked = items.filter((i) => Boolean(i.qtyPricingEnabled) && i.itemType !== "service");
    const alerts: OperationsInsightData["inventory"]["alerts"] = [];
    let lowStockCount = 0;
    let outOfStockCount = 0;
    let missingHsCount = 0;

    for (const item of items) {
      if (!item.hsCode?.trim()) missingHsCount += 1;
    }
    for (const item of tracked) {
      const qty = Number(item.qtyPricingQty) || 0;
      const threshold = Math.max(5, Number(item.reorderLevel) || 0);
      if (qty <= 0) {
        outOfStockCount += 1;
        alerts.push({ id: item.id, name: item.name, sku: item.sku, qty, hsCode: item.hsCode });
      } else if (qty <= threshold) {
        lowStockCount += 1;
        alerts.push({ id: item.id, name: item.name, sku: item.sku, qty, hsCode: item.hsCode });
      }
    }
    alerts.sort((a, b) => a.qty - b.qty);

    inventory = {
      enabled: true,
      totalItems: items.length,
      trackedItems: tracked.length,
      lowStockCount,
      outOfStockCount,
      missingHsCount,
      syncPaused: syncState.paused,
      pendingSyncCount: syncState.pendingCount,
      alerts: alerts.slice(0, 12),
    };
  }

  let approvals: OperationsInsightData["approvals"] = {
    enabled: false,
    waitingOnYou: 0,
    yourRequestsOpen: 0,
    approved30: 0,
    rejected30: 0,
  };
  if (caps.canViewApprovals && approvalsRes.status === "fulfilled" && approvalsRes.value) {
    approvals = { enabled: true, ...approvalsRes.value };
  }

  let imports: OperationsInsightData["imports"] = {
    salesEnabled: caps.canViewSalesImports,
    purchasesEnabled: caps.canViewPurchaseImports,
    salesNeedsReview: 0,
    salesFailed: 0,
    purchaseNeedsReview: 0,
    purchaseFailed: 0,
    recentPending: [],
  };
  if ((caps.canViewSalesImports || caps.canViewPurchaseImports) && importsRes.status === "fulfilled") {
    const rows = (importsRes.value ?? []) as Array<
      Pick<PurchaseDocumentImport, "id" | "documentType" | "fileName" | "extractionStatus" | "createdAt">
    >;
    const recentPending: OperationsInsightData["imports"]["recentPending"] = [];
    for (const r of rows) {
      const isSale = isSaleImportType(r.documentType);
      const isPurchase = isPurchaseImportType(r.documentType);
      if (isSale && !caps.canViewSalesImports) continue;
      if (isPurchase && !caps.canViewPurchaseImports) continue;
      if (isSale) {
        if (r.extractionStatus === "needs_review") imports.salesNeedsReview += 1;
        else if (r.extractionStatus === "failed") imports.salesFailed += 1;
      } else {
        if (r.extractionStatus === "needs_review") imports.purchaseNeedsReview += 1;
        else if (r.extractionStatus === "failed") imports.purchaseFailed += 1;
      }
      if (recentPending.length < 10) {
        const mod = importModuleOf(r.documentType);
        recentPending.push({
          id: r.id,
          module: mod,
          fileName: r.fileName,
          documentType: r.documentType,
          status: r.extractionStatus,
          createdAt: r.createdAt,
          href: `${importBasePath(mod)}/${encodeURIComponent(r.id)}`,
        });
      }
    }
    imports = { ...imports, recentPending };
  }

  return { inventory, approvals, imports };
}

// Each family is cached on its own, so the hub, a single-widget refresh and the inspect sheet share one read.
// Loaders throw on failure, so a failed read is never cached. Keys carry role or user and capabilities
// wherever the result depends on them.
const financeHubCache = createInsightsHubCache<Awaited<ReturnType<typeof loadFinanceBundle>>>("finance");
const collectionsHubCache = createInsightsHubCache<CollectionsInsightData>("collections");
const bankRecHubCache = createInsightsHubCache<BankRecInsightData>("bank-rec");
const operationsHubCache = createInsightsHubCache<OperationsInsightData>("operations");

export async function loadInsightsHubTier1(args: {
  tenantId: string;
  userId: string;
  role: string;
  caps: InsightsHubCapabilities;
  range: ResolvedRange;
  deferredTier2Loading?: boolean;
  onlyWidgets?: ReadonlySet<InsightsWidgetId>;
}): Promise<InsightsWidgetDataMap> {
  const { tenantId, userId, role, caps, range, deferredTier2Loading = true, onlyWidgets } = args;
  const rangeKey = [range.preset, range.today];
  const opsCaps = {
    inventory: caps.canViewInventory,
    approvals: caps.canViewApprovals,
    salesImports: caps.canViewSalesImports,
    purchaseImports: caps.canViewPurchaseImports,
  };
  const want = (id: InsightsWidgetId) => !onlyWidgets || onlyWidgets.has(id);
  const needSales = (caps.canViewSales || caps.canViewDashboard) && want("sales-fbr");
  const needPurchases = caps.canViewPurchases && want("purchases");
  const needCollections = caps.canViewCollections && want("collections");
  const needBankRec = caps.canViewBankRec && want("bank-rec");
  const needStorage = caps.canViewUsage && want("storage");
  const needOps =
    (caps.canViewInventory ||
      caps.canViewApprovals ||
      caps.canViewSalesImports ||
      caps.canViewPurchaseImports) &&
    want("operations");

  const [financeSettled, collectionsSettled, bankSettled, storageSettled, opsSettled] =
    await Promise.allSettled([
      needSales || needPurchases
        ? financeHubCache.get(
            hubKey(tenantId, role, needSales, needPurchases, ...rangeKey),
            () => loadFinanceBundle(role, range, needSales, needPurchases)
          )
        : Promise.resolve({
            sales: { status: "forbidden" } as WidgetResult<SalesFbrInsightData>,
            purchases: { status: "forbidden" } as WidgetResult<PurchasesInsightData>,
          }),
      needCollections
        ? collectionsHubCache.get(
            hubKey(tenantId, caps.canViewCollectionsOverview, ...rangeKey),
            () => loadCollectionsData(caps, range)
          )
        : Promise.resolve(null),
      needBankRec
        ? bankRecHubCache.get(hubKey(tenantId, ...rangeKey), () => loadBankRecData(range))
        : Promise.resolve(null),
      // Already cached by the storage module with its own TTL.
      needStorage ? getCompanyStorageSummaryCached(tenantId) : Promise.resolve(null),
      needOps
        ? operationsHubCache.get(
            hubKey(tenantId, userId, capsKey(opsCaps)),
            () => loadOperationsData(caps)
          )
        : Promise.resolve(null),
    ]);

  const financeVal =
    financeSettled.status === "fulfilled"
      ? financeSettled.value
      : {
          sales: (needSales
            ? { status: "error", message: "Could not load sales & FBR metrics." }
            : { status: "forbidden" }) as WidgetResult<SalesFbrInsightData>,
          purchases: (needPurchases
            ? { status: "error", message: "Could not load purchase metrics." }
            : { status: "forbidden" }) as WidgetResult<PurchasesInsightData>,
        };

  const collections: WidgetResult<CollectionsInsightData> = !needCollections
    ? { status: "forbidden" }
    : collectionsSettled.status === "fulfilled" && collectionsSettled.value
      ? { status: "ok", data: collectionsSettled.value }
      : { status: "error", message: "Could not load collections overview." };

  const bankRec: WidgetResult<BankRecInsightData> = !needBankRec
    ? { status: "forbidden" }
    : bankSettled.status === "fulfilled" && bankSettled.value
      ? { status: "ok", data: bankSettled.value }
      : { status: "error", message: "Could not load bank reconciliation." };

  const storage: WidgetResult<StorageInsightData> = !needStorage
    ? { status: "forbidden" }
    : storageSettled.status === "fulfilled" && storageSettled.value
      ? { status: "ok", data: storageSettled.value }
      : { status: "error", message: "Could not load storage summary." };

  const operations: WidgetResult<OperationsInsightData> = !needOps
    ? { status: "forbidden" }
    : opsSettled.status === "fulfilled" && opsSettled.value
      ? { status: "ok", data: opsSettled.value }
      : { status: "error", message: "Could not load operational queues." };

  const tier2State = (allowed: boolean): WidgetResult<never> =>
    !allowed ? { status: "forbidden" } : deferredTier2Loading ? { status: "loading" } : { status: "loading" };

  return {
    "sales-fbr": financeVal.sales,
    purchases: financeVal.purchases,
    collections,
    "bank-rec": bankRec,
    storage,
    operations,
    whatsapp: tier2State(caps.canViewWhatsAppBilling || caps.canViewWhatsAppInbox),
    email: tier2State(caps.canViewEmailCenter || caps.canViewEmailBilling || caps.canViewEmailInbox),
    activity: tier2State(caps.canViewUsage),
  };
}
