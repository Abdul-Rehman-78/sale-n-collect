import { describe, expect, it } from "vitest";
import { sandboxProgressDone } from "@/lib/superadmin-company-ops";
import type { Document } from "@/types/database";
import { cohortTotals, summarizeCompanyDocuments } from "@/lib/superadmin/company-document-stats";

function doc(partial: Partial<Document> & Pick<Document, "type" | "status" | "fbrStatus" | "grandTotal">): Document {
  return {
    id: partial.id ?? "1",
    tenantId: partial.tenantId ?? "t",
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
    taxAmount: 0,
    discount: 0,
    grandTotal: partial.grandTotal,
    sourceId: null,
    poNo: "",
    deliveryChallanNo: "",
    scenarioId: partial.scenarioId ?? "",
    invoiceRefNo: "",
    fbrInvoiceNumber: null,
    fbrEnvironment: "sandbox",
    cancelled: partial.cancelled ?? false,
    createdAt: partial.createdAt ?? "2026-10-01T00:00:00.000Z",
    updatedAt: partial.createdAt ?? "2026-10-01T00:00:00.000Z",
  };
}

describe("summarizeCompanyDocuments", () => {
  const rows = [
    doc({ type: "sale_invoice", status: "posted", fbrStatus: "fiscalized", grandTotal: 1000, scenarioId: "SN001", createdAt: "2026-10-02T00:00:00.000Z" }),
    doc({ type: "sale_invoice_nontax", status: "posted", fbrStatus: "draft", grandTotal: 250, createdAt: "2026-10-03T00:00:00.000Z" }),
    doc({ type: "sale_return", status: "posted", fbrStatus: "draft", grandTotal: -200, createdAt: "2026-10-04T00:00:00.000Z" }),
    doc({ type: "sale_invoice", status: "posted", fbrStatus: "fiscalized", grandTotal: 900, cancelled: true, scenarioId: "SN002" }),
    doc({ type: "sale_invoice", status: "draft", fbrStatus: "draft", grandTotal: 5000, scenarioId: "SN003" }),
    doc({ type: "purchase_invoice", status: "posted", fbrStatus: "draft", grandTotal: 500 }),
    doc({ type: "import_purchase", status: "posted", fbrStatus: "fiscalized", grandTotal: 80 }),
    doc({ type: "purchase_return", status: "posted", fbrStatus: "draft", grandTotal: 100 }),
    doc({ type: "purchase_invoice", status: "draft", fbrStatus: "draft", grandTotal: 700 }),
    doc({ type: "sale_invoice_nontax", status: "posted", fbrStatus: "fiscalized", grandTotal: 40, scenarioId: "SN004", createdAt: "2026-09-01T00:00:00.000Z" }),
  ];

  it("matches posted sales and purchase totals from cohorts.ts", () => {
    const summary = summarizeCompanyDocuments(rows);
    expect(cohortTotals(rows)).toEqual({
      salesTotal: summary.salesTotal,
      purchaseTotal: summary.purchaseTotal,
    });
    expect(summary.salesTotal).toBe(1000 + 250 - 200 + 40);
    expect(summary.purchaseTotal).toBe(500 + 80 - 100);
  });

  it("counts every document, fiscalized rows, and only fiscalized sale-invoice scenarios", () => {
    const summary = summarizeCompanyDocuments(rows);
    expect(summary.documentCount).toBe(rows.length);
    expect(summary.fiscalizedCount).toBe(4);
    expect(summary.fiscalizedScenarioIds.sort()).toEqual(["SN001", "SN002"]);
    expect(summary.firstActivity).toBe("2026-09-01T00:00:00.000Z");
    expect(summary.lastActivity).toBe("2026-10-04T00:00:00.000Z");
    expect(
      sandboxProgressDone(["SN001", "SN002"], rows),
    ).toBe(true);
    expect(sandboxProgressDone(["SN001", "SN003"], rows)).toBe(false);
    expect(
      sandboxProgressDone(
        ["SN001"],
        summary.fiscalizedScenarioIds.map((id) => ({ scenarioId: id, fbrStatus: "fiscalized" })),
      ),
    ).toBe(sandboxProgressDone(["SN001"], rows));
  });
});
