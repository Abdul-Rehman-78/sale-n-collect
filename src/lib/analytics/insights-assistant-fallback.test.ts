import { describe, expect, it } from "vitest";
import { pickInsightsToolsFromQuestion } from "@/lib/analytics/insights-assistant-fallback";
import type { InsightsPermissionSnapshot } from "@/lib/analytics/insights-permissions";
import type { ErpAssistantPageContext } from "@/lib/assistant/erp-page-context";

const perms: InsightsPermissionSnapshot = {
  canViewInsights: true,
  canViewSales: true,
  canViewPurchases: true,
  canViewDashboard: true,
  canAskAi: true,
  canGenerateReport: true,
  canViewCustomers: true,
};

const salePage: ErpAssistantPageContext = {
  pathname: "/docs/sale_invoice",
  label: "Sale Invoice list",
  documentType: "sale_invoice",
  hints: [],
};

function toolFor(question: string, page?: ErpAssistantPageContext, scope = perms) {
  return pickInsightsToolsFromQuestion(question, scope, null, page)?.[0]?.tool ?? null;
}

describe("pickInsightsToolsFromQuestion scope gate", () => {
  it("returns no tool for off-topic questions instead of defaulting to sales", () => {
    expect(pickInsightsToolsFromQuestion("i want a donut", perms)).toBeNull();
    expect(pickInsightsToolsFromQuestion("tell me a joke", perms)).toBeNull();
    expect(pickInsightsToolsFromQuestion("hello", perms)).toBeNull();
  });

  it("returns no tool for empty input", () => {
    expect(pickInsightsToolsFromQuestion("   ", perms)).toBeNull();
  });

  it("does not default to sales on a list page for unrelated questions", () => {
    expect(pickInsightsToolsFromQuestion("i want a donut", perms, null, salePage)).toBeNull();
  });
});

describe("pickInsightsToolsFromQuestion whole-word matching", () => {
  it("does not treat words that contain a keyword as that keyword", () => {
    expect(toolFor("this is important")).toBeNull();
    expect(toolFor("wholesale rates")).toBeNull();
    expect(toolFor("whenever you can")).toBeNull();
    expect(toolFor("barcode lookup")).toBeNull();
  });

  it("still matches the real keywords", () => {
    expect(toolFor("sales this month")).toBe("get_sales_summary");
    expect(toolFor("gross sales")).toBe("get_sales_summary");
    expect(toolFor("import the purchase pdf")).toBe("get_pdf_import_funnel");
    expect(toolFor("net PI spend")).toBe("get_purchase_summary");
  });

  it("honours permissions when a keyword matches", () => {
    const noPurchases = { ...perms, canViewPurchases: false };
    expect(toolFor("top vendors", undefined, noPurchases)).toBeNull();
  });

  it("routes failed sale invoices on a sale list page to a failed filter", () => {
    const step = pickInsightsToolsFromQuestion("which invoices failed", perms, null, salePage)?.[0];
    expect(step?.tool).toBe("search_documents");
    expect(step?.args).toEqual({ fbrStatus: "failed", limit: 20 });
  });
});
