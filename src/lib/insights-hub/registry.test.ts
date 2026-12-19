import { describe, expect, it } from "vitest";
import type { InsightsHubCapabilities } from "@/lib/analytics/insights-permissions";
import { DEFAULT_INSIGHTS_LAYOUT } from "./layout-prefs";
import {
  computeWidgetSignals,
  isWidgetPermitted,
  listPermittedWidgetIds,
  orderWidgetsDynamically,
  resolveEffectiveWidgetSize,
} from "./registry";
import type { InsightsHubState } from "./types";

function makeCaps(overrides: Partial<InsightsHubCapabilities> = {}): InsightsHubCapabilities {
  return {
    canViewInsights: true,
    canAskAi: false,
    canGenerateReport: false,
    canViewDashboard: false,
    canViewSales: false,
    canRetryFbr: false,
    canViewPurchases: false,
    canViewCollectionsOverview: false,
    canViewReceivables: false,
    canViewCollections: false,
    canViewBankRec: false,
    canViewWhatsAppBilling: false,
    canViewWhatsAppInbox: false,
    canViewEmailCenter: false,
    canViewEmailBilling: false,
    canViewEmailInbox: false,
    canViewUsage: false,
    canViewUsers: false,
    canViewInventory: false,
    canViewApprovals: false,
    canViewSalesImports: false,
    canViewPurchaseImports: false,
    ...overrides,
  };
}

describe("insights-hub registry", () => {
  it("denies every widget if main.ai.view is false and intersects module permissions otherwise", () => {
    const none = makeCaps({ canViewInsights: false, canViewSales: true, canViewUsage: true });
    expect(listPermittedWidgetIds(none)).toEqual([]);

    const salesAndUsage = makeCaps({ canViewSales: true, canViewUsage: true, canViewBankRec: true });
    expect(isWidgetPermitted("sales-fbr", salesAndUsage)).toBe(true);
    expect(isWidgetPermitted("storage", salesAndUsage)).toBe(true);
    expect(isWidgetPermitted("activity", salesAndUsage)).toBe(true);
    expect(isWidgetPermitted("bank-rec", salesAndUsage)).toBe(true);
    expect(isWidgetPermitted("purchases", salesAndUsage)).toBe(false);
    expect(isWidgetPermitted("whatsapp", salesAndUsage)).toBe(false);
  });

  it("scores FBR failures and critical storage caps above calm modules and tucks zero-data widgets into quiet shelf", () => {
    const storageCritical = computeWidgetSignals("storage", {
      status: "ok",
      data: {
        tenantId: "t1",
        totalBytes: 980,
        fileBytes: 500,
        dbBytes: 480,
        cacheBytes: 0,
        fileCount: 2,
        dbRowCount: 40,
        planLimitMb: 1,
        overrideMode: "plan",
        overrideLimitMb: null,
        effectiveLimitMb: 1,
        effectiveLimitBytes: 1000,
        limitSource: "plan",
        enforcement: "block_uploads",
        percentUsed: 98,
        remainingBytes: 20,
        level: "critical",
        planName: "Starter",
        computedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        breakdown: {
          whatsappMediaBytes: 0,
          documentUploadsBytes: 500,
          mailboxFilesBytes: 0,
          knowledgeBaseBytes: 0,
          brandingLogoBytes: 0,
          pdfCacheBytes: 0,
          databaseRecordsBytes: 480,
          topTables: [],
        },
      } satisfies Extract<InsightsHubState["widgets"]["storage"], { status: "ok" }>["data"],
    });

    const purchasesEmpty = computeWidgetSignals("purchases", {
      status: "ok",
      data: {
        netSpend: 0,
        prevSpend: 0,
        spendDeltaPct: null,
        poCommittedCount: 0,
        poCommittedValue: 0,
        openPoCount: 0,
        openPoValue: 0,
        grnCount: 0,
        piCount: 0,
        payableAmount: 0,
        overdueCount: 0,
        overdueAmount: 0,
        chart: [],
        sparkline: [],
        pipeline: [],
        topVendors: [],
      },
    });

    const emailCalm = computeWidgetSignals("email", {
      status: "ok",
      data: {
        centerAvailable: true,
        billingAvailable: false,
        activeSendKey: "managed_send",
        activeRouteHealth: "managed_ready",
        totals: { total: 4, outbound: 4, inbound: 0, deliveredOrSent: 4, failed: 0, queued: 0 },
        allowance: null,
        billingUsage: null,
        billingSummary: null,
        recentActivity: [],
        recentBillingLogs: [],
      },
    });

    expect(storageCritical.urgencyScore).toBe(95);
    expect(storageCritical.attentionItems[0]?.id).toBe("storage-critical");
    expect(purchasesEmpty.hasData).toBe(false);

    const ordered = orderWidgetsDynamically(
      ["purchases", "email", "storage"],
      { storage: storageCritical, purchases: purchasesEmpty, email: emailCalm },
      DEFAULT_INSIGHTS_LAYOUT
    );
    expect(ordered.visible).toEqual(["storage", "email"]);
    expect(ordered.quiet).toEqual(["purchases"]);

    const customOrdered = orderWidgetsDynamically(
      ["purchases", "email", "storage"],
      { storage: storageCritical, purchases: purchasesEmpty, email: emailCalm },
      { ...DEFAULT_INSIGHTS_LAYOUT, mode: "custom", order: ["email", "purchases", "storage"] }
    );
    expect(customOrdered.visible).toEqual(["email", "purchases", "storage"]);
    expect(customOrdered.quiet).toEqual([]);
  });

  it("adapts widget width to data density unless user explicitly overrides it, and marks bank-rec review queue as warn", () => {
    const sparseActivity = {
      status: "ok" as const,
      data: {
        fromDay: "2026-10-26",
        toDay: "2026-11-24",
        kpis: { totalActiveSeconds: 2460, activeUsersCount: 1, avgActiveSecondsPerUser: 2460 },
        prevKpis: { totalActiveSeconds: 0, activeUsersCount: 0, avgActiveSecondsPerUser: 0 },
        dailySeries: [{ dayKey: "2026-11-24", label: "24 Nov", activeSeconds: 2460, activeHours: 0.7, activeUsers: 1 }],
        topUsers: [],
        seats: null,
      },
    };
    expect(resolveEffectiveWidgetSize("activity", sparseActivity, DEFAULT_INSIGHTS_LAYOUT)).toBe("standard");
    expect(resolveEffectiveWidgetSize("activity", sparseActivity, { sizes: { activity: "wide" } })).toBe("wide");

    const busyEmail = {
      status: "ok" as const,
      data: {
        centerAvailable: true,
        billingAvailable: false,
        activeSendKey: "resend_send",
        activeRouteHealth: "ready" as const,
        totals: { total: 15, outbound: 15, inbound: 0, deliveredOrSent: 15, failed: 0, queued: 0 },
        allowance: null,
        billingUsage: null,
        billingSummary: null,
        recentActivity: Array.from({ length: 5 }, (_, i) => ({
          id: `e${i}`,
          direction: "outbound" as const,
          lane: "manual",
          purpose: "invoice",
          connectionKey: "resend_send",
          usedPlatformFallback: false,
          status: "sent",
          fromEmail: "a@b.com",
          toEmails: ["c@d.com"],
          subject: `Mail ${i}`,
          errorCode: "",
          createdAt: "2026-11-24T10:00:00.000Z",
          sentAt: "2026-11-24T10:00:00.000Z",
          retryable: false,
        })),
        recentBillingLogs: [],
      },
    };
    expect(resolveEffectiveWidgetSize("email", busyEmail, DEFAULT_INSIGHTS_LAYOUT)).toBe("standard");
    expect(resolveEffectiveWidgetSize("email", busyEmail, { sizes: { email: "wide" } })).toBe("wide");

    const bankSignal = computeWidgetSignals("bank-rec", {
      status: "ok",
      data: {
        today: "2026-11-24",
        dashboard: {
          statementCount: 4,
          appliedCount: 1,
          collected: 0,
          paidOut: 0,
          latestBalance: 0,
          latestBalanceDate: "2026-07-31",
          creditCount: 0,
          matchedCount: 0,
          laneCount: 0,
          waitingCount: 0,
          waitingAmount: 0,
          matchedPercent: 0,
          months: [],
          topClients: [],
          recent: [],
        },
        pipeline: { uploaded: 4, read: 3, needsReview: 2, reviewRows: 125, applied: 1, appliedRows: 10, failedAttempts: 1 },
        coverageGapDays: 116,
        latestPeriodEnd: "2026-07-31",
        firstReviewSlug: "pages_31_to_51",
        firstReviewFileName: "pages_31_to_51.pdf",
        firstReviewRowCount: 125,
        recentStatements: [],
      },
    });
    expect(bankSignal.badgeLabel).toBe("2 to review");
    expect(bankSignal.badgeTone).toBe("warn");
  });
});
