import { describe, expect, it } from "vitest";
import type { BusinessReportModel } from "@/lib/analytics/business-report-model";
import { buildBusinessReportExcel } from "@/lib/reports/business-report-excel";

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

describe("buildBusinessReportExcel", () => {
  it("embeds chart parts when trend data exists", async () => {
    const model: BusinessReportModel = {
      meta: baseMeta,
      executive: {
        highlights: { summary: "S", bullets: [], actions: [], disclaimer: "d" },
        periodDeltas: [],
      },
      sales: {
        grossPosted: 1000,
        grossPostedLabel: "PKR 1,000",
        invoiceCount: 2,
        averageInvoice: 500,
        returnsCount: 0,
        returnsValue: 0,
        draftCountSnapshot: 0,
        topCustomers: [],
        topItems: [],
        revenueTrend: [
          { label: "W1", gross: 400 },
          { label: "W2", gross: 600 },
        ],
        taxMix: { taxInvoices: 2, nonTaxInvoices: 0 },
      },
      fbr: {
        fiscalizationRate: 50,
        fiscalizedCount: 1,
        eligiblePosted: 2,
        failedPeriod: 0,
        outputTax: 90,
        outputTaxLabel: "PKR 90",
        openQueue: { backlogAll: 1, failedOpen: 0, awaitingFiscalization: 1 },
        topErrors: [],
        appendix: [],
      },
      purchases: null,
      snapshot: {
        salesPrimary: "1,000",
        salesSecondary: "2",
        purchasesPrimary: "—",
        purchasesSecondary: "—",
        fbrPrimary: "50%",
        fbrSecondary: "0 failed",
      },
    };

    const buf = await buildBusinessReportExcel(model);
    expect(buf.subarray(0, 2).toString()).toBe("PK");
    const asText = buf.toString("latin1");
    expect(asText).toContain("xl/charts/chart");
  });
});
