import { describe, expect, it } from "vitest";
import { grossPostedSalesTotal, netPurchaseSpend } from "@/lib/analytics/cohorts";
import { docsInWindow } from "@/lib/analytics/period-bounds";
import { resolveReportPeriod } from "@/lib/analytics/report-period";
import type { Document } from "@/types/database";

function doc(partial: Partial<Document> & Pick<Document, "type" | "status" | "fbrStatus" | "grandTotal">): Document {
  return {
    id: partial.id ?? "1",
    tenantId: "t",
    type: partial.type,
    number: partial.number ?? "DOC-1",
    date: partial.date ?? "2026-10-01",
    partyId: null,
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

describe("business report period totals", () => {
  it("matches cohort gross sales for monthly window", () => {
    const period = resolveReportPeriod({ preset: "monthly", today: "2026-10-08" });
    const sales = [
      doc({
        id: "a",
        type: "sale_invoice",
        status: "posted",
        fbrStatus: "fiscalized",
        grandTotal: 1000,
        date: "2026-10-05",
      }),
      doc({
        id: "b",
        type: "sale_return",
        status: "posted",
        fbrStatus: "fiscalized",
        grandTotal: 200,
        date: "2026-10-06",
      }),
      doc({
        id: "c",
        type: "sale_invoice",
        status: "posted",
        fbrStatus: "pending",
        grandTotal: 500,
        date: "2026-09-28",
      }),
    ];
    const windowed = docsInWindow(sales, period.from, period.to);
    expect(grossPostedSalesTotal(windowed)).toBe(800);
  });

  it("matches cohort net PI spend for monthly window", () => {
    const period = resolveReportPeriod({ preset: "monthly", today: "2026-10-08" });
    const purchases = [
      doc({
        type: "purchase_invoice",
        status: "posted",
        fbrStatus: "n/a",
        grandTotal: 1000,
        date: "2026-10-02",
      }),
      doc({
        type: "purchase_return",
        status: "posted",
        fbrStatus: "n/a",
        grandTotal: 150,
        date: "2026-10-03",
      }),
    ];
    const windowed = docsInWindow(purchases, period.from, period.to);
    expect(netPurchaseSpend(windowed)).toBe(850);
  });
});
