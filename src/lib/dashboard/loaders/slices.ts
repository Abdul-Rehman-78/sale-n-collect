import "server-only";

import { getCollectionsOverview } from "@/actions/collections";
import { getRecurringOverviewSummary } from "@/actions/collections-recurring";
import { getFiscalizeApprovalStats } from "@/actions/fiscalize-approvals";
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
import { documentPayableAmount } from "@/lib/invoice-templates/utility-bill/payable-total";
import { applyPrintedBillTotals } from "@/lib/invoice-templates/utility-bill/server";
import { buildPurchaseChainIndex, listOpenPostedPos } from "@/lib/analytics/document-chain";
import { buildFbrFailureQueue } from "@/lib/analytics/fbr-failure-queue";
import type { InsightsHubCapabilities } from "@/lib/analytics/insights-permissions";
import { docsInWindow, insightsLookbackSince } from "@/lib/analytics/period-bounds";
import { fbrLogLookbackIso, loadFbrLogsForInvoices, pickFailedSaleInvoiceIds } from "@/lib/analytics/queries";
import type { BankStatementReconciliation } from "@/lib/bank-statement/core";
import { buildBankStatementDashboard } from "@/lib/bank-statement/dashboard";
import { groupStatementsByFileName } from "@/lib/bank-statement/group";
import { bankStatementSlug } from "@/lib/bank-statement/slug";
import { readAllPages } from "@/lib/bank-statement/store";
import { dedupeCatalogItems } from "@/lib/catalog-item-utils";
import { buildCollectionsOverview, EMPTY_OVERVIEW_BANK_CREDITS } from "@/lib/collections/overview";
import type { RecurringOverviewSummary } from "@/lib/collections/recurring/types";
import { billingLogStats, listBillingLog } from "@/lib/collections/whatsapp-billing/service";
import { cacheMeterHooks, meterCpu } from "@/lib/cpu-meter";
import { buildDashboardData, type DashboardPeriod } from "@/lib/dashboard-metrics";
import { db } from "@/lib/db";
import { isSandboxDocumentHiddenFrom } from "@/lib/document-delete";
import { documentHref } from "@/lib/document-routes";
import { addDaysIso } from "@/lib/format";
import type {
  BankRecInsightData,
  CollectionsInsightData,
  OperationsInsightData,
  PurchasesInsightData,
  SalesFbrInsightData,
  WhatsAppInsightData,
} from "@/lib/insights-hub/types";
import { getInvoiceCatalogSyncState } from "@/lib/invoice-catalog-sync";
import { listAllTenantParties } from "@/lib/lookups";
import {
  importBasePath,
  importModuleOf,
  isPurchaseImportType,
  isSaleImportType,
} from "@/lib/purchase-import/constants";
import { getSupabaseServiceRole } from "@/lib/supabase/server";
import { createTtlCache, type TtlCache } from "@/lib/ttl-cache";
import { loadCompanyWhatsAppConnectionCached } from "@/lib/whatsapp/company-connection";
import type {
  BankStatement,
  BankStatementTransaction,
  Document,
  Party,
  PurchaseDocumentImport,
  Receivable,
} from "@/types/database";
import type {
  DashboardDataSlice,
  DashboardSalesSliceData,
  DashboardSliceStateMap,
  DashboardSliceStatus,
} from "../types";
import { resolveDashboardWindow, type ResolvedDashboardWindow } from "./window";

const DASHBOARD_SLICE_TTL_MS = 45_000;
const DASHBOARD_FORCE_COOLDOWN_MS = 8_000;
const ITEM_STOCK_SELECT = "id,sku,name,hsCode,itemType,qtyPricingEnabled,qtyPricingQty,reorderLevel";

type Clearable = { invalidate(prefixOrKey?: string): void };
const cacheRegistry = new Set<Clearable>();

function createSliceCache<T>(name: string): TtlCache<T> {
  const cache = createTtlCache<T>(DASHBOARD_SLICE_TTL_MS, 300, Date.now, cacheMeterHooks(`dash-${name}`));
  cacheRegistry.add(cache);
  return cache;
}

const financeCache = createSliceCache<{
  sales: DashboardSliceStatus<DashboardSalesSliceData>;
  purchases: DashboardSliceStatus<PurchasesInsightData>;
}>("finance");
const collectionsCache = createSliceCache<CollectionsInsightData>("collections");
const recurringCache = createSliceCache<RecurringOverviewSummary>("recurring");
const bankRecCache = createSliceCache<BankRecInsightData>("bank-rec");
const whatsappCache = createSliceCache<WhatsAppInsightData>("whatsapp");
const opsCache = createSliceCache<OperationsInsightData>("ops");

const lastForcedAt = new Map<string, number>();

export function consumeDashboardForcedRefresh(tenantId: string, now: number = Date.now()): boolean {
  const last = lastForcedAt.get(tenantId);
  if (last !== undefined && now - last < DASHBOARD_FORCE_COOLDOWN_MS) return false;
  if (lastForcedAt.size > 2_000) lastForcedAt.clear();
  lastForcedAt.set(tenantId, now);
  const prefix = `${tenantId}|`;
  for (const cache of cacheRegistry) cache.invalidate(prefix);
  return true;
}

function sliceKey(tenantId: string, ...parts: Array<string | number | boolean | null | undefined>): string {
  return [tenantId, ...parts.map((p) => (p === null || p === undefined ? "-" : String(p)))].join("|");
}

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

function buildPurchaseSeries(
  docs: Document[],
  win: ResolvedDashboardWindow
): Array<{ label: string; value: number }> {
  if (win.period === "daily") {
    return Array.from({ length: 7 }, (_, idx) => {
      const day = addDaysIso(win.today, -6 + idx);
      const dt = new Date(`${day}T00:00:00Z`);
      const label = dt.toLocaleDateString("en-PK", { weekday: "short", timeZone: "UTC" });
      return { label, value: netPurchaseSpend(docs.filter((d) => d.date === day)) };
    });
  }
  if (win.period === "weekly") {
    return Array.from({ length: 8 }, (_, idx) => {
      const end = addDaysIso(win.today, -(7 - idx) * 7);
      const start = addDaysIso(end, -6);
      const dt = new Date(`${end}T00:00:00Z`);
      const label = dt.toLocaleDateString("en-PK", { month: "short", day: "numeric", timeZone: "UTC" });
      return { label, value: netPurchaseSpend(docsInWindow(docs, start, end)) };
    });
  }
  const year = win.today.slice(0, 4);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return months.map((label, idx) => {
    const key = `${year}-${String(idx + 1).padStart(2, "0")}`;
    return { label, value: netPurchaseSpend(docs.filter((d) => d.date.slice(0, 7) === key)) };
  });
}

async function loadFinanceSlices(
  role: string,
  win: ResolvedDashboardWindow,
  needSales: boolean,
  needPurchases: boolean,
  includePurchaseRecentsInSales: boolean
): Promise<{
  sales: DashboardSliceStatus<DashboardSalesSliceData>;
  purchases: DashboardSliceStatus<PurchasesInsightData>;
}> {
  const fetchPurchaseDocs = needPurchases || (needSales && includePurchaseRecentsInSales);
  const types: string[] = [
    ...(needSales ? [...SALE_COHORT_TYPES] : []),
    ...(fetchPurchaseDocs ? [...PURCHASE_CHAIN_TYPES] : []),
  ];
  const since =
    insightsLookbackSince(win.today) < win.prevFrom
      ? insightsLookbackSince(win.today)
      : win.prevFrom;

  // The two paged reads are the DB cost of this slice; the rest of `dash:finance` is in-memory work.
  const [rawDocs, parties] = await meterCpu("dash:finance.read", () =>
    Promise.all([
      readAllPages((page) =>
        db.document.findMany({
          where: { type: { in: types }, cancelled: false, date: { gte: since } },
          orderBy: { id: "asc" },
          select:
            "id,type,number,date,partyId,status,fbrStatus,fbrEnvironment,grandTotal,totalPayable,invoiceTemplateId,taxAmount,sourceId,cancelled",
          range: page,
        })
      ),
      listAllTenantParties({ select: "id,name,kind" }),
    ])
  );

  rawDocs.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  // Bills count at the total their printed copy shows (in memory only).
  await applyPrintedBillTotals(rawDocs);
  const docs = dedupeVisibleDocs(rawDocs as Document[], role);
  const saleSet = new Set<string>(SALE_COHORT_TYPES);
  const purchaseSet = new Set<string>(PURCHASE_CHAIN_TYPES);
  const salesDocs = docs.filter((d) => saleSet.has(d.type));
  const purchaseDocs = docs.filter((d) => purchaseSet.has(d.type));
  const partyList = parties as Party[];
  const partyNameById = new Map(partyList.map((p) => [p.id, p.name]));
  const customers = partyList.filter((p) => p.kind === "customer");

  let salesStatus: DashboardSliceStatus<DashboardSalesSliceData> = { status: "forbidden" };
  if (needSales) {
    const homeSaleDocs = salesDocs.filter(
      (d) => d.type === "sale_invoice" || d.type === "sale_invoice_nontax"
    );
    const homeDash = buildDashboardData({
      sales: homeSaleDocs,
      purchases: fetchPurchaseDocs ? purchaseDocs : [],
      customers,
      parties: partyList,
      today: win.today,
    });
    const periodData = homeDash[win.period];

    const periodSales = docsInWindow(salesDocs, win.from, win.to);
    const prevSalesDocs = docsInWindow(salesDocs, win.prevFrom, win.prevTo);
    const grossSales = grossPostedSalesTotal(periodSales);
    const prevSales = grossPostedSalesTotal(prevSalesDocs);
    const invoiceCount = countPostedSaleInvoices(periodSales);
    const avgInvoice = invoiceCount > 0 ? Math.round(grossSales / invoiceCount) : 0;
    const fiscal = fiscalizationRateOnPostedEligible(periodSales);
    const pendingFbrCount = countPostedFbrBacklog(salesDocs);
    const failedFbrCount = countFailedFbr(salesDocs);

    const byCustomer = new Map<string, number>();
    let totalCustomerRev = 0;
    for (const d of periodSales) {
      if (!isPostedSale(d) || d.type === "sale_return") continue;
      const key = d.partyId || "unknown";
      const amount = documentPayableAmount(d);
      byCustomer.set(key, (byCustomer.get(key) ?? 0) + amount);
      totalCustomerRev += amount;
    }
    const topCustomers = [...byCustomer.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([id, amount]) => ({
        id,
        name: partyNameById.get(id) ?? "Walk-in / Customer",
        amount,
        sharePct: totalCustomerRev > 0 ? Math.round((amount / totalCustomerRev) * 100) : 0,
      }));

    const failedIds = pickFailedSaleInvoiceIds(salesDocs, 30);
    const fbrLogs = failedIds.length
      ? await meterCpu("dash:finance.fbr-logs", () => loadFbrLogsForInvoices(failedIds, fbrLogLookbackIso(90)))
      : [];
    const queue = buildFbrFailureQueue({
      failedSales: salesDocs.filter((d) => d.fbrStatus === "failed"),
      parties: partyList,
      logs: fbrLogs,
    });

    const topFailedInvoices: SalesFbrInsightData["topFailedInvoices"] = [];
    for (const codeRow of queue.codes) {
      for (const inv of codeRow.invoices) {
        if (topFailedInvoices.length >= 6) break;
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
    if (queue.noCode && topFailedInvoices.length < 6) {
      for (const inv of queue.noCode.invoices) {
        if (topFailedInvoices.length >= 6) break;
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

    const recentInvoices = homeSaleDocs.slice(0, 10).map((d) => ({
      id: d.id,
      number: d.number,
      date: d.date,
      partyName: partyNameById.get(d.partyId ?? "") ?? "Customer",
      amount: documentPayableAmount(d),
      status: d.status,
      fbrStatus: d.fbrStatus,
      href: documentHref(d.type, d),
    }));

    const sparkline = periodData.kpis.find((k) => k.id === "sales")?.series ?? [];

    salesStatus = {
      status: "ok",
      data: {
        periodData,
        customerCount: customers.length,
        insight: {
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
          chart: periodData.chart,
          sparkline,
          topCustomers,
          topFailedInvoices,
          recentInvoices,
        },
      },
    };
  }

  let purchasesStatus: DashboardSliceStatus<PurchasesInsightData> = { status: "forbidden" };
  if (needPurchases) {
    const periodPurchases = docsInWindow(purchaseDocs, win.from, win.to);
    const prevPurchases = docsInWindow(purchaseDocs, win.prevFrom, win.prevTo);
    const netSpend = netPurchaseSpend(periodPurchases);
    const prevSpend = netPurchaseSpend(prevPurchases);
    const poCommittedCount = periodPurchases.filter(
      (d) => isPostedDocument(d) && isPurchasePoType(d.type)
    ).length;
    const committedPoValue = poCommittedValue(periodPurchases);
    const chain = buildPurchaseChainIndex(purchaseDocs);
    const openPos = listOpenPostedPos(purchaseDocs, chain);
    const openPoValue = openPos.reduce((s, d) => s + d.grandTotal, 0);
    const grnCount = periodPurchases.filter(
      (d) => isPostedDocument(d) && isPurchaseGrnType(d.type)
    ).length;
    const piDocs = periodPurchases.filter(
      (d) => isPostedDocument(d) && isPurchaseSpendType(d.type)
    );
    const piCount = piDocs.length;

    const payableDocs = purchaseDocs.filter(
      (d) => isPostedDocument(d) && isPurchaseSpendType(d.type)
    );
    const payableAmount = payableDocs.reduce((s, d) => s + d.grandTotal, 0);
    const overdueDocs = payableDocs.filter((d) => addDaysIso(d.date, 30) < win.today);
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
      {
        stage: "grn",
        label: "GRNs",
        count: grnCount,
        value: periodPurchases
          .filter((d) => isPostedDocument(d) && isPurchaseGrnType(d.type))
          .reduce((s, d) => s + d.grandTotal, 0),
      },
      { stage: "pi", label: "Bills (PI)", count: piCount, value: netSpend },
    ];
    const chart = buildPurchaseSeries(purchaseDocs, win);

    purchasesStatus = {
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
        topVendors: vendorRows.slice(0, 8).map((v) => ({
          ...v,
          sharePct: totalVendorSpend > 0 ? Math.round((v.amount / totalVendorSpend) * 100) : 0,
        })),
      },
    };
  }

  return { sales: salesStatus, purchases: purchasesStatus };
}

async function loadCollectionsSlice(
  caps: InsightsHubCapabilities,
  win: ResolvedDashboardWindow
): Promise<CollectionsInsightData> {
  if (caps.canViewCollectionsOverview) {
    const ov = await getCollectionsOverview(win.collectionsPeriod);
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
      priorityReceivables: ov.priorityReceivables.slice(0, 10),
      bankCredits: ov.bankCredits,
    };
  }
  const rows = await readAllPages((page) =>
    db.receivable.findMany({
      select:
        "id,referenceNo,partyName,contactPhone,status,amountTotal,amountPaid,dueDate,invoiceDate,createdAt,deletedAt",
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
    { from: win.from, to: win.to },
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
    priorityReceivables: ov.priorityReceivables.slice(0, 10),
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

async function loadBankRecSlice(win: ResolvedDashboardWindow): Promise<BankRecInsightData> {
  const [txns, rawStatements] = await Promise.all([
    readAllPages((page) =>
      db.bankStatementTransaction.findMany({
        select: "txnDate,credit,debit,clientName,ignored,paymentId,receivableId,matchedReceivableId",
        where: { txnDate: { gte: insightsLookbackSince(win.today) } },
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
    { from: win.commsFrom, to: win.commsTo }
  );

  const groups = groupStatementsByFileName(parsedStatements);
  const usable = groups.filter((g) => g.primary.status !== "failed");
  const review = groups.filter((g) => g.primary.status === "needs_review");
  const applied = groups.filter((g) => g.primary.status === "applied");
  const firstReview = review[0]?.primary ?? null;
  const dated = usable.map((g) => g.primary).filter((s) => Boolean(s.periodTo));
  const latestPeriodEnd = dated.reduce<string | null>(
    (max, s) => (!max || (s.periodTo && s.periodTo > max) ? s.periodTo! : max),
    null
  );
  const coverageGapDays = latestPeriodEnd
    ? Math.max(
        0,
        Math.round(
          (Date.parse(`${win.today}T00:00:00Z`) - Date.parse(`${latestPeriodEnd}T00:00:00Z`)) / 86_400_000
        )
      )
    : 0;

  return {
    today: win.today,
    dashboard,
    pipeline: {
      uploaded: groups.length,
      read: usable.length,
      needsReview: review.length,
      reviewRows: review.reduce((sum, g) => sum + g.primary.rowCount, 0),
      applied: applied.length,
      appliedRows: applied.reduce((sum, g) => sum + g.primary.rowCount, 0),
      failedAttempts: parsedStatements.filter((s) => s.status === "failed").length,
    },
    coverageGapDays,
    latestPeriodEnd,
    firstReviewSlug: firstReview ? bankStatementSlug(firstReview.fileName) : null,
    firstReviewFileName: firstReview?.fileName ?? null,
    firstReviewRowCount: firstReview?.rowCount ?? 0,
    recentStatements: groups.slice(0, 6).map((g) => ({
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

async function loadWhatsAppSlice(
  tenantId: string,
  userId: string,
  caps: InsightsHubCapabilities,
  win: ResolvedDashboardWindow
): Promise<WhatsAppInsightData> {
  const emptyInbox: WhatsAppInsightData["inbox"] = {
    available: false,
    openConversations: 0,
    unreadCount: 0,
    needsHumanCount: 0,
    handoffPreviews: [],
  };

  const loadInbox = async (): Promise<WhatsAppInsightData["inbox"]> => {
    try {
      const conn = await loadCompanyWhatsAppConnectionCached(tenantId);
      const phoneNumberId = conn?.accountSource === "own" ? conn.phoneNumberId?.trim() : "";
      if (!phoneNumberId || !conn?.accessTokenEncrypted) return emptyInbox;
      const sb = getSupabaseServiceRole();
      const [openRes, handoffRes, unreadRes] = await Promise.all([
        sb
          .from("WhatsAppConversation")
          .select("id", { count: "exact", head: true })
          .eq("tenantId", tenantId)
          .eq("phoneNumberId", phoneNumberId),
        sb
          .from("WhatsAppConversation")
          .select("id,profileName,recipient,preview,lastMessageAt", { count: "exact" })
          .eq("tenantId", tenantId)
          .eq("phoneNumberId", phoneNumberId)
          .eq("needsHuman", true)
          .order("lastMessageAt", { ascending: false })
          .limit(3),
        sb.rpc("unread_whatsapp_inbox", { p_tenant: tenantId, p_phone: phoneNumberId, p_user: userId }),
      ]);
      const handoffs = (handoffRes.data ?? []) as Array<{
        id: string;
        profileName?: string | null;
        recipient?: string | null;
        preview?: string | null;
        lastMessageAt?: string | null;
      }>;
      return {
        available: true,
        openConversations: openRes.count ?? 0,
        unreadCount: typeof unreadRes.data === "number" ? unreadRes.data : 0,
        needsHumanCount: handoffRes.count ?? handoffs.length,
        handoffPreviews: handoffs.map((row) => ({
          id: String(row.id),
          name: row.profileName?.trim() || String(row.recipient ?? "Customer"),
          recipient: String(row.recipient ?? ""),
          preview: row.preview ?? "",
          lastMessageAt: row.lastMessageAt ?? null,
        })),
      };
    } catch {
      return emptyInbox;
    }
  };

  // Both billing reads need the template names, so they are read once, alongside them (CPU audit #9, S3).
  const templateNames = caps.canViewWhatsAppBilling
    ? meterCpu("dash:whatsapp.templates", async () => {
        const templates = await db.whatsAppBillingTemplate.findMany({ where: { tenantId }, select: "id,name" });
        return new Map(templates.map((template) => [template.id, template.name] as [string, string]));
      })
    : undefined;
  templateNames?.catch(() => undefined);
  const shared = templateNames ? { templateNames } : undefined;

  const [stats, logs, inbox] = await Promise.all([
    caps.canViewWhatsAppBilling
      ? meterCpu("dash:whatsapp.stats", () => billingLogStats(tenantId, { from: win.commsFrom, to: win.commsTo }, new Date(), shared))
      : Promise.resolve({
          summary: {
            total: 0,
            queued: 0,
            sent: 0,
            delivered: 0,
            read: 0,
            failed: 0,
            unreachable: 0,
            amountReminded: 0,
          },
          byTemplate: [],
          week: [],
        }),
    caps.canViewWhatsAppBilling
      ? meterCpu("dash:whatsapp.log", () => listBillingLog(tenantId, { page: 1, pageSize: 8 }, shared))
      : Promise.resolve({ rows: [], total: 0, capped: false }),
    caps.canViewWhatsAppInbox ? meterCpu("dash:whatsapp.inbox", () => loadInbox()) : Promise.resolve(emptyInbox),
  ]);

  return { stats, recentLogs: logs.rows, inbox };
}

async function loadOperationsSlice(caps: InsightsHubCapabilities): Promise<OperationsInsightData> {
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
          take: 30,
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
      alerts: alerts.slice(0, 8),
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

  const imports: OperationsInsightData["imports"] = {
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
      if (imports.recentPending.length < 8) {
        const mod = importModuleOf(r.documentType);
        imports.recentPending.push({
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
  }

  return { inventory, approvals, imports };
}

/**
 * Demand-driven dashboard data loader.
 * Queries ONLY the slices required by the active widgets on the user's dashboard,
 * running every independent slice in parallel with short per-tenant TTL caching.
 */
export async function loadDashboardSlices(args: {
  tenantId: string;
  userId: string;
  role: string;
  caps: InsightsHubCapabilities;
  period: DashboardPeriod;
  slices: readonly DashboardDataSlice[];
}): Promise<DashboardSliceStateMap> {
  const { tenantId, userId, role, caps, period, slices } = args;
  const requested = new Set<DashboardDataSlice>(slices);
  const win = resolveDashboardWindow(period);

  const wantSales = requested.has("sales") && (caps.canViewSales || caps.canViewDashboard);
  const wantPurchases = requested.has("purchases") && caps.canViewPurchases;
  const wantCollections = requested.has("collections") && caps.canViewCollections;
  const wantRecurring = requested.has("recurring") && caps.canViewCollections;
  const wantBankRec = requested.has("bank-rec") && caps.canViewBankRec;
  const wantWhatsApp =
    requested.has("whatsapp") && (caps.canViewWhatsAppBilling || caps.canViewWhatsAppInbox);
  const wantOps = requested.has("operations");

  const [
    financeSettled,
    collectionsSettled,
    recurringSettled,
    bankRecSettled,
    whatsappSettled,
    opsSettled,
  ] = await Promise.allSettled([
    wantSales || wantPurchases
      ? financeCache.get(
          sliceKey(tenantId, role, period, win.today, wantSales, wantPurchases, caps.canViewPurchases),
          () =>
            meterCpu("dash:finance", () =>
              loadFinanceSlices(role, win, wantSales, wantPurchases, caps.canViewPurchases)
            )
        )
      : Promise.resolve(null),
    wantCollections
      ? collectionsCache.get(
          sliceKey(tenantId, period, win.today, caps.canViewCollectionsOverview),
          () => meterCpu("dash:collections", () => loadCollectionsSlice(caps, win))
        )
      : Promise.resolve(null),
    wantRecurring
      ? recurringCache.get(sliceKey(tenantId, win.today), () =>
          meterCpu("dash:recurring", () => getRecurringOverviewSummary())
        )
      : Promise.resolve(null),
    wantBankRec
      ? bankRecCache.get(sliceKey(tenantId, period, win.today), () =>
          meterCpu("dash:bank-rec", () => loadBankRecSlice(win))
        )
      : Promise.resolve(null),
    wantWhatsApp
      ? whatsappCache.get(
          sliceKey(tenantId, userId, period, win.today, caps.canViewWhatsAppBilling, caps.canViewWhatsAppInbox),
          () => meterCpu("dash:whatsapp", () => loadWhatsAppSlice(tenantId, userId, caps, win))
        )
      : Promise.resolve(null),
    wantOps
      ? opsCache.get(
          sliceKey(
            tenantId,
            userId,
            caps.canViewInventory,
            caps.canViewApprovals,
            caps.canViewSalesImports,
            caps.canViewPurchaseImports
          ),
          () => meterCpu("dash:ops", () => loadOperationsSlice(caps))
        )
      : Promise.resolve(null),
  ]);

  const out: DashboardSliceStateMap = {};

  if (requested.has("sales")) {
    if (!wantSales) out.sales = { status: "forbidden" };
    else if (financeSettled.status === "fulfilled" && financeSettled.value) {
      out.sales = financeSettled.value.sales;
    } else {
      out.sales = { status: "error", message: "Could not load sales metrics." };
    }
  }

  if (requested.has("purchases")) {
    if (!wantPurchases) out.purchases = { status: "forbidden" };
    else if (financeSettled.status === "fulfilled" && financeSettled.value) {
      out.purchases = financeSettled.value.purchases;
    } else {
      out.purchases = { status: "error", message: "Could not load purchase metrics." };
    }
  }

  if (requested.has("collections")) {
    if (!wantCollections) out.collections = { status: "forbidden" };
    else if (collectionsSettled.status === "fulfilled" && collectionsSettled.value) {
      out.collections = { status: "ok", data: collectionsSettled.value };
    } else {
      out.collections = { status: "error", message: "Could not load collections summary." };
    }
  }

  if (requested.has("recurring")) {
    if (!wantRecurring) out.recurring = { status: "forbidden" };
    else if (recurringSettled.status === "fulfilled" && recurringSettled.value) {
      out.recurring = { status: "ok", data: recurringSettled.value };
    } else {
      out.recurring = { status: "error", message: "Could not load recurring billing summary." };
    }
  }

  if (requested.has("bank-rec")) {
    if (!wantBankRec) out["bank-rec"] = { status: "forbidden" };
    else if (bankRecSettled.status === "fulfilled" && bankRecSettled.value) {
      out["bank-rec"] = { status: "ok", data: bankRecSettled.value };
    } else {
      out["bank-rec"] = { status: "error", message: "Could not load bank reconciliation." };
    }
  }

  if (requested.has("whatsapp")) {
    if (!wantWhatsApp) out.whatsapp = { status: "forbidden" };
    else if (whatsappSettled.status === "fulfilled" && whatsappSettled.value) {
      out.whatsapp = { status: "ok", data: whatsappSettled.value };
    } else {
      out.whatsapp = { status: "error", message: "Could not load WhatsApp delivery data." };
    }
  }

  if (requested.has("operations")) {
    if (opsSettled.status === "fulfilled" && opsSettled.value) {
      out.operations = { status: "ok", data: opsSettled.value };
    } else {
      out.operations = { status: "error", message: "Could not load operational alerts." };
    }
  }

  return out;
}
