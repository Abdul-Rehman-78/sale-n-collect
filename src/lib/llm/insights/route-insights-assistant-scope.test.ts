import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  resolveProviders: vi.fn(),
  invokeWithFailover: vi.fn(),
}));

vi.mock("@/lib/llm/insights/resolve-erp-assistant-llm", () => ({
  resolveErpAssistantLlmProviders: mocks.resolveProviders,
}));
vi.mock("@/lib/llm/config/llm-credential-failover", () => ({
  invokeProvidersWithCredentialFailover: mocks.invokeWithFailover,
}));

import { routeInsightsAssistantQuestion } from "@/lib/llm/insights/route-insights-assistant";

const perms = {
  canViewInsights: true,
  canViewSales: true,
  canViewPurchases: true,
  canViewDashboard: true,
  canAskAi: true,
  canGenerateReport: true,
  canViewCustomers: true,
};

const ctx = {
  period: "monthly" as const,
  perms,
  sales: [],
  purchases: [],
  parties: [],
  imports: [],
  fbrLogs: [],
};

const fakeProvider = [{ provider: "openai", model: "gpt-test", credentials: { provider: "openai", apiKey: "k" } }];

function ask(question: string) {
  return routeInsightsAssistantQuestion({ tenantId: "tenant-a", question, ctx, tab: null, remainingQuestions: 5 });
}

describe("routeInsightsAssistantQuestion scope handling", () => {
  beforeEach(() => {
    mocks.resolveProviders.mockResolvedValue(fakeProvider);
    mocks.invokeWithFailover.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns an out-of-scope answer when the LLM says the question is off-topic", async () => {
    mocks.invokeWithFailover.mockResolvedValueOnce({ result: JSON.stringify({ intent: "out_of_scope" }) });

    const response = await ask("i want a donut");

    expect(response.outcome).toBe("out_of_scope");
    expect(response.source).toBe("agent");
    expect(response.queryPlan).toEqual([]);
    expect(response.answer).toMatch(/only answer questions about your company/i);
    expect(mocks.invokeWithFailover).toHaveBeenCalledTimes(1);
  });

  it("runs the tool the LLM picks and synthesises the answer", async () => {
    mocks.invokeWithFailover
      .mockResolvedValueOnce({ result: JSON.stringify({ intent: "erp_data", tool: "get_sales_summary", args: { number: "nope" } }) })
      .mockResolvedValueOnce({ result: "Gross posted sales are PKR 0." });

    const response = await ask("how much did we sell");

    expect(response.outcome).toBe("answer");
    expect(response.source).toBe("agent");
    expect(response.queryPlan[0]).toMatchObject({ tool: "get_sales_summary", args: undefined });
    expect(response.answer).toBe("Gross posted sales are PKR 0.");
  });

  it("asks the user to rephrase when the LLM output is unusable", async () => {
    mocks.invokeWithFailover.mockResolvedValueOnce({ result: "not json at all" });

    const response = await ask("sales?");

    expect(response.outcome).toBe("clarify");
    expect(response.queryPlan).toEqual([]);
  });

  it("uses keyword routing and logs when the LLM call fails", async () => {
    mocks.invokeWithFailover.mockRejectedValueOnce(new Error("provider down"));

    const response = await ask("gross sales");

    expect(console.error).toHaveBeenCalled();
    expect(response.source).toBe("keyword");
    expect(response.outcome).toBe("answer");
    expect(response.queryPlan[0].tool).toBe("get_sales_summary");
  });

  it("does not guess a tool for off-topic questions when the LLM is down", async () => {
    mocks.invokeWithFailover.mockRejectedValueOnce(new Error("provider down"));

    const response = await ask("i want a donut");

    expect(response.outcome).toBe("clarify");
    expect(response.source).toBe("keyword");
    expect(response.queryPlan).toEqual([]);
  });
});

describe("routeInsightsAssistantQuestion without an LLM", () => {
  beforeEach(() => {
    mocks.resolveProviders.mockResolvedValue([]);
  });

  it("answers off-topic keyword-only questions as out of scope", async () => {
    const response = await routeInsightsAssistantQuestion({
      tenantId: null,
      question: "i want a donut",
      ctx,
      tab: null,
    });

    expect(response.outcome).toBe("out_of_scope");
    expect(response.source).toBe("keyword");
    expect(response.suggestions?.length).toBeGreaterThan(0);
  });
});
