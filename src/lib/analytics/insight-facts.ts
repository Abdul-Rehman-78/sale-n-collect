import { createHash } from "crypto";
import type { DashboardPeriod } from "@/lib/dashboard-metrics";
import {
  countFailedFbr,
  countPostedFbrBacklog,
  countPostedSaleInvoices,
  fiscalizationRateOnPostedEligible,
  fiscalizedOutputTax,
  grossPostedSalesTotal,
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
import type { InsightsPermissionSnapshot } from "@/lib/analytics/insights-permissions";
import { docsInWindow, periodWindow, type PeriodWindow } from "@/lib/analytics/period-bounds";
import type { Document, FbrSubmissionLog, PurchaseDocumentImport } from "@/types/database";

export type TenantInsightFacts = {
  period: DashboardPeriod;
  from: string;
  to: string;
  sales?: {
    grossPosted: number;
    invoiceCount: number;
    fiscalizationRate: number;
    /** All-time open queue: posted eligible, not fiscalized/cancelled (includes failed). */
    postedBacklog: number;
    /** All-time posted invoices with fbrStatus failed. */
    failedOpen: number;
    /** Posted eligible awaiting first successful fiscalization (excludes failed). */
    awaitingFiscalization: number;
    outputTaxFiscalized: number;
    topErrorCode: string | null;
  };
  purchases?: {
    netPiSpend: number;
    poCommitted: number;
    openPoCount: number;
    grnWithoutPi: number;
    directPiPct: number;
    importFunnel: { uploaded: number; extracted: number; draftLinked: number; posted: number };
  };
};

export type InsightCardBullet = { text: string; actionHref?: string; actionLabel?: string };

export type DeterministicInsightCard = {
  summary: string;
  bullets: InsightCardBullet[];
  actions: InsightCardBullet[];
  disclaimer: string;
};

export function buildTenantInsightFacts({
  period,
  window: windowOverride,
  sales,
  purchases,
  imports,
  fbrLogs,
  perms,
}: {
  period: DashboardPeriod;
  window?: PeriodWindow;
  sales: Document[];
  purchases: Document[];
  imports: PurchaseDocumentImport[];
  fbrLogs: FbrSubmissionLog[];
  perms: InsightsPermissionSnapshot;
}): TenantInsightFacts {
  const window = windowOverride ?? periodWindow(period);
  const salesWindow = docsInWindow(sales, window.from, window.to);
  const purchasesWindow = docsInWindow(purchases, window.from, window.to);
  const chain = buildPurchaseChainIndex(purchases);

  const facts: TenantInsightFacts = { period, from: window.from, to: window.to };

  if (perms.canViewSales) {
    const fiscal = fiscalizationRateOnPostedEligible(salesWindow);
    const failedIds = new Set(sales.filter((d) => d.fbrStatus === "failed").map((d) => d.id));
    const errors = aggregateFbrErrorCodes(fbrLogs, failedIds);
    const postedBacklog = countPostedFbrBacklog(sales);
    const failedOpen = countFailedFbr(sales);
    facts.sales = {
      grossPosted: grossPostedSalesTotal(salesWindow),
      invoiceCount: countPostedSaleInvoices(salesWindow),
      fiscalizationRate: fiscal.rate,
      postedBacklog,
      failedOpen,
      awaitingFiscalization: Math.max(0, postedBacklog - failedOpen),
      outputTaxFiscalized: fiscalizedOutputTax(salesWindow),
      topErrorCode: errors[0]?.code ?? null,
    };
  }

  if (perms.canViewPurchases) {
    const postedPi = purchasesWindow.filter((d) => d.status === "posted");
    const piCount = postedPi.filter((d) =>
      ["purchase_invoice", "purchase_invoice_nontax", "import_purchase"].includes(d.type)
    ).length;
    const direct = directPostedPiCount(purchasesWindow);
    const purchaseImports = filterPurchaseSideImports(imports);
    const funnelPosted = purchaseImports.filter((row) => {
      if (!row.documentId) return false;
      const doc = purchases.find((d) => d.id === row.documentId);
      return doc?.status === "posted";
    }).length;
    facts.purchases = {
      netPiSpend: netPurchaseSpend(purchasesWindow),
      poCommitted: poCommittedValue(purchasesWindow),
      openPoCount: listOpenPostedPos(purchases, chain).length,
      grnWithoutPi: listGrnWithoutPostedPi(purchases, chain).length,
      directPiPct: piCount ? Math.round((direct / piCount) * 100) : 0,
      importFunnel: {
        uploaded: purchaseImports.length,
        extracted: purchaseImports.filter(
          (r) => r.extractionStatus === "needs_review" || r.extractionStatus === "linked"
        ).length,
        draftLinked: purchaseImports.filter((r) => r.documentId).length,
        posted: funnelPosted,
      },
    };
  }

  return facts;
}

export function factsHash(facts: TenantInsightFacts) {
  return createHash("sha256").update(JSON.stringify(facts)).digest("hex").slice(0, 16);
}

const HIGHLIGHTS_MAX_BULLETS = 5;

function invoiceWord(count: number) {
  return `${count} invoice${count === 1 ? "" : "s"}`;
}

function pralErrorPlainEnglish(code: string): string | null {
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

function formatTopPralErrorBullet(code: string): string {
  const hint = pralErrorPlainEnglish(code);
  const codeLabel = code.trim().padStart(4, "0");
  if (hint) {
    return `Top PRAL error on recent failures: ${hint} (code ${codeLabel}).`;
  }
  return `Top PRAL error on recent failures: code ${codeLabel}.`;
}

function buildFbrQueueBullet(sales: NonNullable<TenantInsightFacts["sales"]>): InsightCardBullet | null {
  const { failedOpen, awaitingFiscalization } = sales;
  if (failedOpen <= 0 && awaitingFiscalization <= 0) return null;

  const parts: string[] = [];
  if (failedOpen > 0) {
    parts.push(`${invoiceWord(failedOpen)} failed FBR`);
  }
  if (awaitingFiscalization > 0) {
    parts.push(
      `${invoiceWord(awaitingFiscalization)} posted awaiting fiscalization (IRN)`
    );
  }

  const primaryFailed = failedOpen > 0;
  return {
    text: `FBR attention (all open invoices): ${parts.join(" · ")}. Fix failed invoices first, then fiscalize the rest.`,
    actionHref: primaryFailed ? "/docs/sale_invoice?fbr=failed" : "/docs/sale_invoice",
    actionLabel: primaryFailed ? "Failed queue" : "View invoices",
  };
}

function buildHighlightsSummary(flags: {
  hasFbr: boolean;
  hasPurchases: boolean;
  hasPeriodSales: boolean;
}): string {
  if (!flags.hasFbr && !flags.hasPurchases && !flags.hasPeriodSales) {
    return "Enable sales or purchase permissions to see insights.";
  }
  const topics: string[] = [];
  if (flags.hasFbr) topics.push("open FBR invoices");
  if (flags.hasPurchases) topics.push("purchase follow-ups");
  if (flags.hasPeriodSales) topics.push("sales this period");
  if (topics.length === 1) {
    const only = topics[0];
    if (only === "open FBR invoices") {
      return "What needs attention on FBR across all open posted invoices.";
    }
    if (only === "purchase follow-ups") {
      return "Purchase commitments and documents that need your next step.";
    }
    return "Posted sales performance for the selected period.";
  }
  return `Key actions: ${topics.join(", ")}.`;
}

export function buildDeterministicInsightCards(facts: TenantInsightFacts): DeterministicInsightCard {
  const bullets: InsightCardBullet[] = [];
  const actions: InsightCardBullet[] = [];
  let hasFbrHighlight = false;
  let hasPurchaseHighlight = false;
  let hasPeriodSalesHighlight = false;

  if (facts.sales) {
    const fbrBullet = buildFbrQueueBullet(facts.sales);
    if (fbrBullet) {
      bullets.push(fbrBullet);
      hasFbrHighlight = true;
    }
    if (facts.sales.failedOpen > 0 && facts.sales.topErrorCode) {
      bullets.push({ text: formatTopPralErrorBullet(facts.sales.topErrorCode) });
      hasFbrHighlight = true;
    }
    const fbrQuiet = facts.sales.postedBacklog === 0 && facts.sales.failedOpen === 0;
    if (fbrQuiet && facts.sales.invoiceCount > 0) {
      bullets.push({
        text: `This period: ${facts.sales.invoiceCount} posted sale invoice${facts.sales.invoiceCount === 1 ? "" : "s"}, ${facts.sales.fiscalizationRate}% fiscalized among FBR-eligible.`,
      });
      hasPeriodSalesHighlight = true;
    } else if (fbrQuiet && facts.sales.grossPosted > 0) {
      bullets.push({
        text: `This period: PKR ${Math.round(facts.sales.grossPosted).toLocaleString("en-PK")} gross posted sales across ${facts.sales.invoiceCount} invoice${facts.sales.invoiceCount === 1 ? "" : "s"}.`,
      });
      hasPeriodSalesHighlight = true;
    }
    if (facts.sales.postedBacklog > 0 || facts.sales.failedOpen > 0) {
      actions.push({
        text: "Verify FBR tokens, sandbox vs production, and assigned scenarios.",
        actionHref: "/maintain/fbr-settings",
        actionLabel: "FBR settings",
      });
    }
  }

  if (facts.purchases) {
    if (facts.purchases.openPoCount > 0) {
      bullets.push({
        text: `${facts.purchases.openPoCount} posted PO${facts.purchases.openPoCount === 1 ? "" : "s"} (all open) still have no goods receipt.`,
        actionHref: "/docs/purchase_order",
        actionLabel: "Open POs",
      });
      hasPurchaseHighlight = true;
    }
    if (facts.purchases.grnWithoutPi > 0) {
      bullets.push({
        text: `${facts.purchases.grnWithoutPi} posted GRN${facts.purchases.grnWithoutPi === 1 ? "" : "s"} (all open) still need a posted purchase invoice.`,
        actionHref: "/docs/goods_receipt",
        actionLabel: "GRNs",
      });
      hasPurchaseHighlight = true;
    }
    const spendMention =
      !hasPurchaseHighlight ||
      (facts.purchases.netPiSpend > 0 && bullets.length < HIGHLIGHTS_MAX_BULLETS);
    if (spendMention && (facts.purchases.netPiSpend > 0 || facts.purchases.poCommitted > 0)) {
      bullets.push({
        text: `This period: net PI spend PKR ${Math.round(facts.purchases.netPiSpend).toLocaleString("en-PK")} vs PKR ${Math.round(facts.purchases.poCommitted).toLocaleString("en-PK")} posted PO commitment.`,
      });
      hasPurchaseHighlight = true;
    }
  }

  const summary = buildHighlightsSummary({
    hasFbr: hasFbrHighlight,
    hasPurchases: hasPurchaseHighlight,
    hasPeriodSales: hasPeriodSalesHighlight,
  });

  return {
    summary,
    bullets: bullets.slice(0, HIGHLIGHTS_MAX_BULLETS),
    actions: actions.slice(0, 2),
    disclaimer: "Analytics use posted documents only. FBR counts are all open invoices; sales KPIs use the selected period. Not legal or tax advice.",
  };
}
