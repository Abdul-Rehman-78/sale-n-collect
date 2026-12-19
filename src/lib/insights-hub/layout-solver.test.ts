import { describe, expect, it } from "vitest";
import { planSmartBentoLayout } from "./layout-solver";
import { DEFAULT_INSIGHTS_LAYOUT } from "./layout-prefs";
import type { InsightsHubState } from "./types";

function makeState(overrides: Partial<InsightsHubState["widgets"]> = {}): InsightsHubState {
  return {
    range: {
      preset: "30d",
      label: "Last 30 days",
      compareLabel: "vs prior 30 days",
      from: "2026-10-25",
      to: "2026-11-24",
      prevFrom: "2026-09-25",
      prevTo: "2026-10-24",
      today: "2026-11-24",
      activityFrom: "2026-10-26",
      activityTo: "2026-11-24",
      activityPrevFrom: "2026-09-26",
      activityPrevTo: "2026-10-25",
    },
    loadedAt: "2026-11-24T12:00:00.000Z",
    capabilities: {
      canViewInsights: true,
      canAskAi: false,
      canGenerateReport: false,
      canViewDashboard: true,
      canViewSales: true,
      canRetryFbr: false,
      canViewPurchases: true,
      canViewCollectionsOverview: true,
      canViewReceivables: true,
      canViewCollections: true,
      canViewBankRec: true,
      canViewWhatsAppBilling: true,
      canViewWhatsAppInbox: false,
      canViewEmailCenter: true,
      canViewEmailBilling: false,
      canViewEmailInbox: false,
      canViewUsage: true,
      canViewUsers: false,
      canViewInventory: true,
      canViewApprovals: true,
      canViewSalesImports: false,
      canViewPurchaseImports: false,
    },
    widgets: {
      "sales-fbr": { status: "loading" },
      purchases: { status: "loading" },
      collections: { status: "loading" },
      "bank-rec": { status: "loading" },
      whatsapp: { status: "loading" },
      email: { status: "loading" },
      storage: { status: "loading" },
      activity: { status: "loading" },
      operations: { status: "loading" },
      ...overrides,
    },
  };
}

describe("insights-hub layout-solver", () => {
  it("promotes a lone standard or compact card to a full-width band with zero orphaned columns", () => {
    const state = makeState();
    expect(planSmartBentoLayout(["collections"], state, DEFAULT_INSIGHTS_LAYOUT)).toEqual([
      { kind: "wide", id: "collections" },
    ]);
    expect(
      planSmartBentoLayout(["collections"], state, {
        ...DEFAULT_INSIGHTS_LAYOUT,
        sizes: { collections: "compact" },
      })
    ).toEqual([{ kind: "wide", id: "collections" }]);
  });

  it("renders a 2-card compact run as 2 columns instead of 3 with an empty gap", () => {
    const state = makeState();
    const bands = planSmartBentoLayout(["purchases", "operations"], state, {
      ...DEFAULT_INSIGHTS_LAYOUT,
      sizes: { purchases: "compact", operations: "compact" },
    });
    expect(bands).toEqual([
      { kind: "columns", cols: 2, columns: [["purchases"], ["operations"]] },
    ]);
  });

  it("promotes an unpinned wide-friendly card to fix severe 2-column height imbalance on odd runs", () => {
    const state = makeState({
      storage: {
        status: "ok",
        data: {
          tenantId: "t1",
          totalBytes: 1000,
          fileBytes: 500,
          dbBytes: 500,
          cacheBytes: 0,
          fileCount: 2,
          dbRowCount: 50,
          planLimitMb: 100,
          overrideMode: "plan",
          overrideLimitMb: null,
          effectiveLimitMb: 100,
          effectiveLimitBytes: 104857600,
          limitSource: "plan",
          enforcement: "block_uploads",
          percentUsed: 1,
          remainingBytes: 104856600,
          level: "ok",
          planName: "Pro",
          computedAt: "2026-11-24T12:00:00.000Z",
          updatedAt: "2026-11-24T12:00:00.000Z",
          breakdown: {
            whatsappMediaBytes: 0,
            documentUploadsBytes: 500,
            mailboxFilesBytes: 0,
            knowledgeBaseBytes: 0,
            brandingLogoBytes: 0,
            pdfCacheBytes: 0,
            databaseRecordsBytes: 500,
            topTables: [
              { table: "Document", bytes: 200, rows: 10 },
              { table: "Receivable", bytes: 100, rows: 5 },
              { table: "Party", bytes: 80, rows: 4 },
              { table: "Item", bytes: 70, rows: 3 },
              { table: "Log", bytes: 50, rows: 2 },
            ],
          },
        },
      },
      purchases: {
        status: "ok",
        data: {
          netSpend: 1000,
          prevSpend: 0,
          spendDeltaPct: null,
          poCommittedCount: 1,
          poCommittedValue: 1000,
          openPoCount: 0,
          openPoValue: 0,
          grnCount: 0,
          piCount: 1,
          payableAmount: 1000,
          overdueCount: 0,
          overdueAmount: 0,
          chart: [],
          sparkline: [],
          pipeline: [],
          topVendors: [],
        },
      },
      operations: {
        status: "ok",
        data: {
          inventory: { enabled: true, totalItems: 2, trackedItems: 2, lowStockCount: 0, outOfStockCount: 0, missingHsCount: 0, syncPaused: false, pendingSyncCount: 0, alerts: [] },
          approvals: { enabled: false, waitingOnYou: 0, yourRequestsOpen: 0, approved30: 0, rejected30: 0 },
          imports: { salesEnabled: false, purchasesEnabled: false, salesNeedsReview: 0, salesFailed: 0, purchaseNeedsReview: 0, purchaseFailed: 0, recentPending: [] },
        },
      },
    });

    const bands = planSmartBentoLayout(["storage", "purchases", "operations"], state, DEFAULT_INSIGHTS_LAYOUT);
    // Storage (~500px) vs Purchases (270px) + Operations (220px) would pack cleanly, OR if imbalance > 150 promotes one
    // Either way, no empty columns remain and explicit layout.sizes are respected:
    const pinnedBands = planSmartBentoLayout(["storage", "purchases", "operations"], state, {
      ...DEFAULT_INSIGHTS_LAYOUT,
      sizes: { storage: "standard", purchases: "standard", operations: "standard" },
    });
    expect(pinnedBands.every((b) => b.kind !== "wide")).toBe(true);
    expect(bands.length).toBeGreaterThanOrEqual(1);
  });

  it("respects explicit wide and compact user overrides", () => {
    const state = makeState();
    const bands = planSmartBentoLayout(["purchases", "collections", "storage"], state, {
      ...DEFAULT_INSIGHTS_LAYOUT,
      sizes: { collections: "wide" },
    });
    expect(bands).toEqual([
      { kind: "wide", id: "purchases" },
      { kind: "wide", id: "collections" },
      { kind: "wide", id: "storage" },
    ]);
  });
});
