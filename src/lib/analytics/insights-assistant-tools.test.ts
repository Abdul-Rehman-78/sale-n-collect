import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import { buildTenantInsightFacts } from "@/lib/analytics/insight-facts";
import { pickInsightsToolsFromQuestion } from "@/lib/analytics/insights-assistant-fallback";
import type { ErpAssistantPageContext } from "@/lib/assistant/erp-page-context";
import {
  listInsightsTools,
  runInsightsTool,
  type InsightsToolRunContext,
} from "@/lib/analytics/insights-assistant-tools";
import { grossPostedSalesTotal } from "@/lib/analytics/cohorts";
import { docsInWindow, periodWindow } from "@/lib/analytics/period-bounds";
import type { Document, Party } from "@/types/database";

// The fixtures are dated October 2026; pin the clock so the "monthly" window keeps matching them.
beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-15T10:00:00+05:00"));
});
afterAll(() => {
  vi.useRealTimers();
});

function doc(partial: Partial<Document> & Pick<Document, "type" | "status" | "fbrStatus" | "grandTotal">): Document {
  return {
    id: partial.id ?? "1",
    tenantId: "t",
    type: partial.type,
    number: partial.number ?? "DOC-1",
    date: partial.date ?? "2026-10-05",
    partyId: partial.partyId ?? null,
    locationId: null,
    posCounterId: null,
    jobId: null,
    fyId: null,
    status: partial.status,
    fbrStatus: partial.fbrStatus,
    fbrIrn: null,
    fbrQrPayload: null,
    taxInclusive: false,
    notes: "",
    subtotal: partial.grandTotal,
    taxAmount: partial.taxAmount ?? 0,
    discount: 0,
    grandTotal: partial.grandTotal,
    sourceId: partial.sourceId ?? null,
    poNo: "",
    deliveryChallanNo: "",
    scenarioId: "",
    invoiceRefNo: "",
    fbrInvoiceNumber: null,
    fbrEnvironment: "sandbox",
    cancelled: partial.cancelled ?? false,
    createdAt: "",
    updatedAt: "",
  };
}

const fullPerms = {
  canViewInsights: true,
  canViewSales: true,
  canViewPurchases: true,
  canViewDashboard: true,
  canAskAi: true,
  canGenerateReport: true,
  canViewCustomers: true,
};

function baseCtx(overrides?: Partial<InsightsToolRunContext>): InsightsToolRunContext {
  return {
    period: "monthly",
    perms: fullPerms,
    sales: [],
    purchases: [],
    parties: [],
    imports: [],
    fbrLogs: [],
    ...overrides,
  };
}

describe("listInsightsTools", () => {
  it("filters tools by sales and purchase permissions", () => {
    const salesOnly = listInsightsTools({ ...fullPerms, canViewPurchases: false });
    expect(salesOnly.some((t) => t.name === "get_sales_summary")).toBe(true);
    expect(salesOnly.some((t) => t.name === "get_purchase_summary")).toBe(false);
    expect(salesOnly.length).toBe(6);
  });

  it("exposes eleven tools when both modules are allowed", () => {
    expect(listInsightsTools(fullPerms).length).toBe(11);
    const salePage = {
      pathname: "/docs/sale_invoice",
      label: "Sale Invoice list",
      documentType: "sale_invoice",
      hints: [],
    };
    expect(listInsightsTools(fullPerms, salePage).length).toBe(13);
  });
});

describe("runInsightsTool", () => {
  it("reconciles sales summary gross with cohort helpers", () => {
    const sales = [
      doc({ type: "sale_invoice", status: "posted", fbrStatus: "fiscalized", grandTotal: 1000 }),
      doc({ type: "sale_return", status: "posted", fbrStatus: "fiscalized", grandTotal: 200 }),
    ];
    const window = periodWindow("monthly");
    const ctx = baseCtx({ sales });
    const result = runInsightsTool("get_sales_summary", ctx);
    const expected = grossPostedSalesTotal(docsInWindow(sales, window.from, window.to));
    expect(expected).toBe(800);
    expect(result.summary).toMatch(/800/);
  });

  it("shows party names for top customers when customer viewing is allowed", () => {
    const sales = [
      doc({
        id: "inv-1",
        partyId: "party-a",
        type: "sale_invoice",
        status: "posted",
        fbrStatus: "fiscalized",
        grandTotal: 1_010_459,
      }),
      doc({
        id: "inv-2",
        partyId: "party-b",
        type: "sale_invoice",
        status: "posted",
        fbrStatus: "fiscalized",
        grandTotal: 976_568,
      }),
    ];
    const result = runInsightsTool(
      "get_top_customers",
      baseCtx({
        sales,
        parties: [
          { id: "party-a", name: "Crescent Retail", tenantId: "t", kind: "customer" } as Party,
          { id: "party-b", name: "Unity Stores", tenantId: "t", kind: "customer" } as Party,
        ],
      }),
    );
    expect(result.table?.rows[0]?.name).toBe("Crescent Retail");
    expect(result.table?.rows[1]?.name).toBe("Unity Stores");
  });

  it("masks customer names when maintain and sales customer access are denied", () => {
    const sales = [
      doc({
        partyId: "party-a",
        type: "sale_invoice",
        status: "posted",
        fbrStatus: "fiscalized",
        grandTotal: 1000,
      }),
    ];
    const result = runInsightsTool(
      "get_top_customers",
      baseCtx({
        sales,
        parties: [{ id: "party-a", name: "Hidden Co", tenantId: "t", kind: "customer" } as Party],
        perms: { ...fullPerms, canViewCustomers: false },
      }),
    );
    expect(result.table?.rows[0]?.name).toBe("Customer #1");
  });

  it("reports FBR backlog separately from period metrics", () => {
    const sales = [
      doc({ id: "a", type: "sale_invoice", status: "posted", fbrStatus: "pending", grandTotal: 1 }),
      doc({ id: "b", type: "sale_invoice", status: "posted", fbrStatus: "failed", grandTotal: 2 }),
    ];
    const result = runInsightsTool("get_fbr_queue", baseCtx({ sales }));
    expect(result.summary).toMatch(/2 posted/);
    expect(result.summary).toMatch(/1 failed/);
  });
});

describe("pickInsightsToolsFromQuestion", () => {
  const salePage: ErpAssistantPageContext = {
    pathname: "/docs/sale_invoice",
    label: "Sale Invoice list",
    documentType: "sale_invoice",
    hints: [],
  };

  it("routes specific invoice numbers to document detail", () => {
    expect(
      pickInsightsToolsFromQuestion("summarize SI-0154 inv what in it?", fullPerms, null, salePage)?.[0]?.tool
    ).toBe("get_document_detail");
  });

  it("prefers document list summary when on sale invoice page", () => {
    expect(
      pickInsightsToolsFromQuestion("analyse the current sales inv page", fullPerms, null, salePage)?.[0]?.tool
    ).toBe("get_document_list_summary");
  });

  it("routes FBR questions to queue or errors", () => {
    expect(pickInsightsToolsFromQuestion("fbr backlog", fullPerms)?.[0]?.tool).toBe("get_fbr_queue");
    expect(pickInsightsToolsFromQuestion("top pral error codes", fullPerms)?.[0]?.tool).toBe(
      "get_fbr_top_errors"
    );
  });

  it("matches insight facts sales gross for reconciliation", () => {
    const sales = [
      doc({ type: "sale_invoice", status: "posted", fbrStatus: "fiscalized", grandTotal: 500_000 }),
    ];
    const ctx = baseCtx({ sales });
    const facts = buildTenantInsightFacts({
      period: "monthly",
      sales,
      purchases: [],
      imports: [],
      fbrLogs: [],
      perms: fullPerms,
    });
    const tool = runInsightsTool("get_sales_summary", ctx);
    expect(facts.sales?.grossPosted).toBe(500_000);
    expect(tool.summary).toMatch(/500,000/);
  });
});
