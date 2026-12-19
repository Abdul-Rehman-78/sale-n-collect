import { describe, expect, it } from "vitest";
import { searchInsightsHub } from "./search";
import type { InsightsHubState } from "./types";

function stubState(): InsightsHubState {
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
      canViewPurchases: false,
      canViewCollectionsOverview: true,
      canViewReceivables: true,
      canViewCollections: true,
      canViewBankRec: false,
      canViewWhatsAppBilling: true,
      canViewWhatsAppInbox: false,
      canViewEmailCenter: false,
      canViewEmailBilling: false,
      canViewEmailInbox: false,
      canViewUsage: true,
      canViewUsers: false,
      canViewInventory: false,
      canViewApprovals: false,
      canViewSalesImports: false,
      canViewPurchaseImports: false,
    },
    widgets: {
      "sales-fbr": {
        status: "ok",
        data: {
          grossSales: 250000,
          prevSales: 200000,
          salesDeltaPct: 25,
          invoiceCount: 3,
          avgInvoice: 83333,
          fiscalizedRate: 67,
          fiscalizedCount: 2,
          eligibleCount: 3,
          pendingFbrCount: 0,
          failedFbrCount: 1,
          chart: [],
          sparkline: [],
          topCustomers: [{ id: "c1", name: "Crescent Textile Mills", amount: 150000, sharePct: 60 }],
          topFailedInvoices: [
            { id: "d1", number: "SI-0091", date: "2026-11-20", partyName: "Crescent Textile Mills", code: "0052", message: "Invalid HS", href: "/docs/sale_invoice/d1" },
          ],
          recentInvoices: [],
        },
      },
      purchases: { status: "forbidden" },
      collections: {
        status: "ok",
        data: {
          asOf: "2026-11-24",
          billedTotal: 500000,
          totalOutstanding: 120000,
          openCount: 2,
          collectedOverall: 380000,
          collectedInPeriod: 90000,
          overdueAmount: 75000,
          overdueCount: 1,
          overdueShare: 62,
          dueSoonAmount: 0,
          dueSoonCount: 0,
          sentThisMonth: 1,
          avgDaysToCollect: 14,
          ageing: [],
          stages: [],
          stageTrendRows: [],
          priorityReceivables: [
            { id: "r1", referenceNo: "REC-404", partyName: "Indus Pharma", contactPhone: "", status: "sent", outstanding: 75000, dueDate: "2026-11-01", daysOverdue: 23 },
          ],
          bankCredits: { creditCount: 0, creditAmount: 0, recordedAmount: 0, unmatchedCount: 0, unmatchedAmount: 0 },
        },
      },
      "bank-rec": { status: "forbidden" },
      whatsapp: {
        status: "ok",
        data: {
          stats: {
            summary: { total: 10, queued: 0, sent: 1, delivered: 4, read: 5, failed: 0, unreachable: 0, amountReminded: 100000 },
            byTemplate: [{ key: "tpl1", name: "gentle_payment_nudge", total: 10, queued: 0, sent: 1, delivered: 4, read: 5, failed: 0, unreachable: 0 }],
            week: [],
          },
          recentLogs: [],
          inbox: { available: false, openConversations: 0, unreadCount: 0, needsHumanCount: 0, handoffPreviews: [] },
        },
      },
      email: { status: "forbidden" },
      storage: {
        status: "ok",
        data: {
          tenantId: "t1",
          totalBytes: 1024,
          fileBytes: 256,
          dbBytes: 768,
          cacheBytes: 0,
          fileCount: 1,
          dbRowCount: 12,
          planLimitMb: 100,
          overrideMode: "plan",
          overrideLimitMb: null,
          effectiveLimitMb: 100,
          effectiveLimitBytes: 104857600,
          limitSource: "plan",
          enforcement: "block_uploads",
          percentUsed: 0,
          remainingBytes: 104856576,
          level: "ok",
          planName: "Growth",
          computedAt: "2026-11-24T12:00:00.000Z",
          updatedAt: "2026-11-24T12:00:00.000Z",
          breakdown: {
            whatsappMediaBytes: 0,
            documentUploadsBytes: 256,
            mailboxFilesBytes: 0,
            knowledgeBaseBytes: 0,
            brandingLogoBytes: 0,
            pdfCacheBytes: 0,
            databaseRecordsBytes: 768,
            topTables: [{ table: "SaleInvoiceAudit", bytes: 512, rows: 12 }],
          },
        },
      },
      activity: { status: "forbidden" },
      operations: { status: "forbidden" },
    },
  };
}

describe("insights-hub search", () => {
  it("matches widget titles, domain keywords, AND inner live records across permitted widgets only", () => {
    const state = stubState();
    const permitted = ["sales-fbr", "collections", "whatsapp", "storage"] as const;

    const byCustomer = searchInsightsHub("Crescent", permitted, state);
    expect(byCustomer.widgetIds).toEqual(["sales-fbr"]);
    expect(byCustomer.matchedItemsByWidget["sales-fbr"]).toContain("Crescent Textile Mills");

    const byPralCode = searchInsightsHub("0052", permitted, state);
    expect(byPralCode.widgetIds).toEqual(["sales-fbr"]);

    const byTemplate = searchInsightsHub("gentle_payment_nudge", permitted, state);
    expect(byTemplate.widgetIds).toEqual(["whatsapp"]);

    const byTable = searchInsightsHub("SaleInvoiceAudit", permitted, state);
    expect(byTable.widgetIds).toEqual(["storage"]);

    // Forbidden widget keyword must not return results because it isn't in permittedIds
    const forbiddenBank = searchInsightsHub("bank reconciliation", permitted, state);
    expect(forbiddenBank.widgetIds).toEqual([]);
  });
});
