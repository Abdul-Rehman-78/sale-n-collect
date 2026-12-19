import { describe, expect, it, vi, beforeEach } from "vitest";
import { routeInsightsAssistantQuestion } from "@/lib/llm/insights/route-insights-assistant";

vi.mock("@/lib/llm/config/resolve-purchase-import-chain", () => ({
  resolveLlmRuntimeProviders: vi.fn(async () => []),
}));

const perms = {
  canViewInsights: true,
  canViewSales: true,
  canViewPurchases: true,
  canViewDashboard: true,
  canAskAi: true,
  canGenerateReport: true,
  canViewCustomers: true,
};

describe("routeInsightsAssistantQuestion", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("uses keyword fallback when no LLM providers are configured", async () => {
    const response = await routeInsightsAssistantQuestion({
      tenantId: "demo",
      question: "What is my FBR backlog?",
      tab: "sales",
      remainingQuestions: 29,
      ctx: {
        period: "monthly",
        perms,
        sales: [
          {
            id: "1",
            tenantId: "demo",
            type: "sale_invoice",
            number: "SI-1",
            date: "2026-10-01",
            partyId: null,
            locationId: null,
            posCounterId: null,
            jobId: null,
            fyId: null,
            status: "posted",
            fbrStatus: "pending",
            fbrIrn: null,
            fbrQrPayload: null,
            taxInclusive: false,
            notes: "",
            subtotal: 100,
            taxAmount: 0,
            discount: 0,
            grandTotal: 100,
            sourceId: null,
            poNo: "",
            deliveryChallanNo: "",
            scenarioId: "",
            invoiceRefNo: "",
            fbrInvoiceNumber: null,
            fbrEnvironment: "sandbox",
            cancelled: false,
            createdAt: "",
            updatedAt: "",
          },
        ],
        purchases: [],
        parties: [],
        imports: [],
        fbrLogs: [],
      },
    });

    expect(response.source).toBe("keyword");
    expect(response.queryPlan[0].tool).toBe("get_fbr_queue");
    expect(response.answer).toMatch(/FBR/i);
    expect(response.remainingQuestions).toBe(29);
  });
});
