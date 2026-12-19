import { beforeEach, describe, expect, it, vi } from "vitest";
import { askInsightsAssistant } from "@/actions/insights-assistant";
import {
  consumeInsightsAssistantLimit,
  readInsightsAssistantLimit,
} from "@/lib/llm/insights/insights-assistant-limit";
import { routeInsightsAssistantQuestion } from "@/lib/llm/insights/route-insights-assistant";

vi.mock("@/lib/permissions/session-guard", () => ({
  requireSessionPermissions: vi.fn(async () => ({ permissions: {} })),
  guardPermission: vi.fn(),
}));
vi.mock("@/actions/documents", () => ({
  getDocumentByRoute: vi.fn(async () => null),
  listDocumentRows: vi.fn(async () => []),
}));
vi.mock("@/lib/analytics/queries", () => ({
  fbrLogLookbackIso: () => "2026-01-01",
  loadFbrLogsForInvoices: vi.fn(async () => []),
  loadInsightsDocumentBundle: vi.fn(async () => ({ sales: [], purchases: [], parties: [], imports: [] })),
  pickFailedSaleInvoiceIds: () => [],
}));
vi.mock("@/lib/tenant-scope", () => ({ currentTenantId: vi.fn(async () => "tenant-a") }));
vi.mock("@/lib/analytics/insights-permissions", () => ({
  resolveInsightsPermissions: () => ({
    canViewInsights: true,
    canViewSales: true,
    canViewPurchases: true,
    canViewDashboard: true,
    canAskAi: true,
    canGenerateReport: false,
    canViewCustomers: true,
  }),
}));
vi.mock("@/lib/llm/insights/insights-assistant-limit", () => ({
  readInsightsAssistantLimit: vi.fn(),
  consumeInsightsAssistantLimit: vi.fn(),
}));
vi.mock("@/lib/llm/insights/route-insights-assistant", () => ({
  routeInsightsAssistantQuestion: vi.fn(),
}));

const base = { period: "monthly" as const, tab: null, pagePath: "/docs/sale_invoice" };

const answered = {
  answer: "Gross posted sales are PKR 0 across 0 invoices in this period.",
  source: "keyword" as const,
  outcome: "answer" as const,
  queryPlan: [{ tool: "get_sales_summary" as const, label: "Sales summary" }],
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(readInsightsAssistantLimit).mockResolvedValue({ allowed: true, remaining: 10 });
  vi.mocked(consumeInsightsAssistantLimit).mockResolvedValue({ remaining: 9 });
  vi.mocked(routeInsightsAssistantQuestion).mockResolvedValue(answered);
});

describe("askInsightsAssistant input validation", () => {
  it("rejects empty questions before the quota gate or routing", async () => {
    const result = await askInsightsAssistant({ ...base, question: "   " });
    expect(result).toEqual({ ok: false, error: "Enter a question about your company data." });
    expect(readInsightsAssistantLimit).not.toHaveBeenCalled();
    expect(routeInsightsAssistantQuestion).not.toHaveBeenCalled();
  });

  it("rejects questions with no words or numbers", async () => {
    const result = await askInsightsAssistant({ ...base, question: "?!?" });
    expect(result).toMatchObject({ ok: false, error: "Enter a question with words or numbers." });
    expect(routeInsightsAssistantQuestion).not.toHaveBeenCalled();
  });

  it("rejects questions over 500 characters", async () => {
    const result = await askInsightsAssistant({ ...base, question: "a".repeat(501) });
    expect(result).toMatchObject({ ok: false });
    expect(routeInsightsAssistantQuestion).not.toHaveBeenCalled();
  });

  it("accepts a question of exactly 500 characters", async () => {
    const result = await askInsightsAssistant({ ...base, question: "a".repeat(500) });
    expect(result.ok).toBe(true);
  });

  it("strips control characters before routing", async () => {
    const result = await askInsightsAssistant({ ...base, question: `\u0007${"a".repeat(499)}` });
    expect(result.ok).toBe(true);
    const call = vi.mocked(routeInsightsAssistantQuestion).mock.calls[0][0];
    expect(call.question).toBe("a".repeat(499));
  });

  it("rejects an unknown period without touching the quota", async () => {
    const result = await askInsightsAssistant({ ...base, period: "yearly" as never, question: "sales" });
    expect(result).toMatchObject({ ok: false, error: "Choose a valid period." });
    expect(readInsightsAssistantLimit).not.toHaveBeenCalled();
  });

  it("rejects an unknown tab", async () => {
    const result = await askInsightsAssistant({ ...base, tab: "inventory" as never, question: "sales" });
    expect(result).toMatchObject({ ok: false, error: "Choose a valid tab." });
  });
});

describe("askInsightsAssistant quota", () => {
  it("refuses when today's quota is used up, without routing", async () => {
    vi.mocked(readInsightsAssistantLimit).mockResolvedValue({ allowed: false, remaining: 0 });
    const result = await askInsightsAssistant({ ...base, question: "sales" });
    expect(result).toMatchObject({ ok: false, remainingQuestions: 0 });
    expect(routeInsightsAssistantQuestion).not.toHaveBeenCalled();
    expect(consumeInsightsAssistantLimit).not.toHaveBeenCalled();
  });

  it("does not charge the quota for out-of-scope questions", async () => {
    vi.mocked(routeInsightsAssistantQuestion).mockResolvedValue({
      answer: "I can only answer questions about your company's ERP data.",
      source: "keyword",
      outcome: "out_of_scope",
      queryPlan: [],
    });
    const result = await askInsightsAssistant({ ...base, question: "i want a donut" });
    expect(consumeInsightsAssistantLimit).not.toHaveBeenCalled();
    expect(result).toMatchObject({ ok: true, data: { outcome: "out_of_scope", remainingQuestions: 10 } });
  });

  it("does not charge the quota for clarification responses", async () => {
    vi.mocked(routeInsightsAssistantQuestion).mockResolvedValue({
      answer: "I could not choose a data tool for that question.",
      source: "agent",
      outcome: "clarify",
      queryPlan: [],
    });
    await askInsightsAssistant({ ...base, question: "sales?" });
    expect(consumeInsightsAssistantLimit).not.toHaveBeenCalled();
  });

  it("charges the quota once a question is answered", async () => {
    const result = await askInsightsAssistant({ ...base, question: "gross sales" });
    expect(consumeInsightsAssistantLimit).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ ok: true, data: { remainingQuestions: 9 } });
  });
});
