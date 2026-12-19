import { describe, expect, it } from "vitest";
import type { BusinessReportModel } from "@/lib/analytics/business-report-model";
import {
  buildBusinessReportChartsSection,
  formatChartAxisValue,
  renderVerticalBarChart,
} from "@/lib/reports/business-report-charts";
import { buildBusinessReportHtml } from "@/lib/reports/business-report-html";

const baseMeta: BusinessReportModel["meta"] = {
  title: "Business analysis report",
  companyName: "Test Co",
  companyNtn: "1234567",
  period: {
    preset: "monthly",
    label: "This month",
    from: "2026-10-01",
    to: "2026-10-31",
    previousFrom: "2026-09-01",
    previousTo: "2026-09-30",
  },
  generatedAtPkt: "Oct 8, 2026",
  fbrEnvironmentNote: null,
  disclaimer: "Test disclaimer",
  factsHash: "abc123",
};

function minimalModel(overrides: Partial<BusinessReportModel> = {}): BusinessReportModel {
  return {
    meta: baseMeta,
    executive: {
      highlights: { summary: "Summary", bullets: [], actions: [], disclaimer: "d" },
      periodDeltas: [],
    },
    sales: null,
    fbr: null,
    purchases: null,
    snapshot: {
      salesPrimary: "—",
      salesSecondary: "—",
      purchasesPrimary: "—",
      purchasesSecondary: "—",
      fbrPrimary: "—",
      fbrSecondary: "—",
    },
    ...overrides,
  };
}

describe("business report charts", () => {
  it("formats compact axis labels", () => {
    expect(formatChartAxisValue(1_500_000, 2_000_000)).toBe("1.5M");
    expect(formatChartAxisValue(12_000, 50_000)).toBe("12k");
  });

  it("renders SVG bar chart without scripts", () => {
    const html = renderVerticalBarChart({
      title: "Revenue",
      points: [{ label: "2026-10-01", value: 1000 }],
    });
    expect(html).toContain("<svg");
    expect(html).toContain('fill="#274b3f"');
    expect(html).not.toContain("<script");
  });

  it("builds charts section when trend data exists", () => {
    const section = buildBusinessReportChartsSection(
      minimalModel({
        sales: {
          grossPosted: 100,
          grossPostedLabel: "PKR 100",
          invoiceCount: 1,
          averageInvoice: 100,
          returnsCount: 0,
          returnsValue: 0,
          draftCountSnapshot: 0,
          topCustomers: [],
          topItems: [],
          revenueTrend: [{ label: "2026-10-05", gross: 5000 }],
          taxMix: { taxInvoices: 1, nonTaxInvoices: 0 },
        },
        fbr: {
          fiscalizationRate: 100,
          fiscalizedCount: 1,
          eligiblePosted: 1,
          failedPeriod: 0,
          outputTax: 0,
          outputTaxLabel: "PKR 0",
          openQueue: { backlogAll: 0, failedOpen: 0, awaitingFiscalization: 0 },
          topErrors: [],
          appendix: [],
        },
      })
    );
    expect(section).toContain("Charts");
    expect(section).toContain("Revenue trend");
    expect(section).toContain("FBR status mix");
  });

  it("embeds charts in full report HTML", () => {
    const html = buildBusinessReportHtml(
      minimalModel({
        sales: {
          grossPosted: 100,
          grossPostedLabel: "PKR 100",
          invoiceCount: 1,
          averageInvoice: 100,
          returnsCount: 0,
          returnsValue: 0,
          draftCountSnapshot: 0,
          topCustomers: [],
          topItems: [],
          revenueTrend: [{ label: "W1", gross: 100 }],
          taxMix: { taxInvoices: 1, nonTaxInvoices: 0 },
        },
      })
    );
    expect(html).toContain("[data-business-report]");
    expect(html).toContain("chart-grid");
    expect(html).toContain("<svg");
  });
});
