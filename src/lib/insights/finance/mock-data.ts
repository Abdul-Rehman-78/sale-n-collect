import type { FinanceOverviewResponse } from "./types";

export function isMockInsightsFinanceEnabled(): boolean {
  return process.env.USE_MOCK_INSIGHTS === "true" || process.env.NEXT_PUBLIC_USE_MOCK_INSIGHTS === "true";
}

export function mockFinanceOverview(trendType: "sales" | "purchases" = "purchases"): FinanceOverviewResponse {
  const asOf = new Date().toISOString();
  return {
    asOf,
    currency: "PKR",
    mock: true,
    dataNote: "Mock data (USE_MOCK_INSIGHTS). Draft and cancelled documents excluded.",
    filters: {
      vendorId: null,
      fyId: null,
      period: "ytd",
      month: null,
      from: null,
      to: null,
      compare: "prior_period",
      trendType,
      selectedMonth: null,
      agingBucket: null,
      detailTab: "pos",
    },
    fy: { id: "mock-fy", name: "FY 2025-26", startDate: "2025-07-01", endDate: "2026-06-30" },
    partyFilterOptions: [
      { id: "v1", name: "Alpha Supplies" },
      { id: "v2", name: "Beta Traders" },
    ],
    vendors: [
      { id: "v1", name: "Alpha Supplies", ytdSpend: 4200000, ytdSpendLabel: "Rs 4,200,000", deltaPct: 12, openPoCount: 2, overdueAmount: 0, overdueLabel: "Rs 0" },
      { id: "v2", name: "Beta Traders", ytdSpend: 1800000, ytdSpendLabel: "Rs 1,800,000", deltaPct: -5, openPoCount: 0, overdueAmount: 45000, overdueLabel: "Rs 45,000" },
    ],
    kpis:
      trendType === "sales"
        ? [
            { key: "sales", title: "Gross posted", value: 8200000, valueLabel: "Rs 8,200,000", deltaPct: 5, deltaLabel: "vs prior period", sparkline: [1, 2, 1.5, 2.2, 2.8, 3], tone: "lime" as const },
            { key: "fiscalization", title: "Fiscalization", value: 72, valueLabel: "72%", deltaPct: null, deltaLabel: "18 of 25 posted eligible", sparkline: [2, 2, 3, 2, 3, 3], tone: "violet" as const },
            { key: "fbrAwaiting", title: "Awaiting FBR", value: 4, valueLabel: "4", deltaPct: null, deltaLabel: "posted, not fiscalized", sparkline: [1, 1, 2, 1, 2, 2], tone: "white" as const },
            { key: "fbrFailed", title: "FBR failed", value: 1, valueLabel: "1", deltaPct: null, deltaLabel: "needs retry", sparkline: [0, 0, 0, 0, 0, 1], tone: "ink" as const },
          ]
        : [
            { key: "purchases", title: "Purchases", value: 6200000, valueLabel: "Rs 6,200,000", deltaPct: 8, deltaLabel: "vs prior period", sparkline: [1, 2, 1.5, 2.2, 2.8, 3], tone: "lime" },
            { key: "openPos", title: "Open POs", value: 3, valueLabel: "3", deltaPct: null, deltaLabel: "committed Rs 890,000", sparkline: [2, 2, 3, 2, 3, 3], tone: "violet" },
            { key: "payable", title: "Payable", value: 1200000, valueLabel: "Rs 1,200,000", deltaPct: 3, deltaLabel: "outstanding (PI proxy)", sparkline: [1, 1.1, 1.2, 1.15, 1.2, 1.2], tone: "white" },
            { key: "overdue", title: "Overdue", value: 45000, valueLabel: "Rs 45,000", deltaPct: null, deltaLabel: "bills 30+ days", sparkline: [0, 0, 0, 0.2, 0.3, 0.45], tone: "ink" },
          ],
    insights: [
      {
        id: "mock-1",
        rule: "overdue",
        severity: "danger",
        headline: "Rs 45,000 overdue to Beta Traders.",
        ctaLabel: "Fix now",
        ctaHref: "/docs/purchase_invoice",
      },
    ],
    monthly: Array.from({ length: 12 }, (_, i) => ({
      month: `2025-${String(i + 7).padStart(2, "0")}`,
      monthLabel: `M${i + 7}`,
      amount: 400000 + i * 50000,
      payments: 300000 + i * 40000,
      docCount: 5 + i,
      compareAmount: 380000 + i * 45000,
    })),
    topVendors: [
      { vendorId: "v1", name: "Alpha Supplies", amount: 4200000, amountLabel: "Rs 4,200,000" },
      { vendorId: "v2", name: "Beta Traders", amount: 1800000, amountLabel: "Rs 1,800,000" },
    ],
    topPartyTotal: 6200000,
    topPartyCount: 3,
    aging: [
      { bucket: "current", label: "Current", amount: 800000, count: 4 },
      { bucket: "1-30", label: "1–30 days", amount: 300000, count: 2 },
      { bucket: "31-60", label: "31–60 days", amount: 100000, count: 1 },
      { bucket: "61-90", label: "61–90 days", amount: 0, count: 0 },
      { bucket: "90+", label: "90+ days", amount: 0, count: 0 },
    ],
    fbr: { posted: 5, fiscalized: 2, awaiting: 2, failed: 1, topErrors: [{ code: "0300", count: 1, sampleMessage: "Invalid amounts" }] },
    poPipeline: [
      { stage: "draft", label: "Draft", count: 1, value: 50000 },
      { stage: "released", label: "Released", count: 3, value: 890000 },
      { stage: "received", label: "Received", count: 8, value: 2100000 },
      { stage: "invoiced", label: "Invoiced", count: 12, value: 5200000 },
      { stage: "paid", label: "Paid", count: 0, value: 0 },
    ],
    releasedNotReceived: [
      { number: "PO-1042", vendor: "Alpha Supplies", ageDays: 6, valueLabel: "Rs 120,000", href: "/docs/purchase_order/PO-1042" },
    ],
    tableRows: [],
  };
}
