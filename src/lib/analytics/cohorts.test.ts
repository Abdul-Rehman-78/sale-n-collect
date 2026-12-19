import { describe, expect, it } from "vitest";
import {
  countPostedFbrBacklog,
  fiscalizationRateOnPostedEligible,
  grossPostedSalesTotal,
  netPurchaseSpend,
} from "@/lib/analytics/cohorts";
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

describe("analytics cohorts", () => {
  it("counts posted FBR backlog excluding drafts and fiscalized", () => {
    const rows = [
      doc({ type: "sale_invoice", status: "draft", fbrStatus: "pending", grandTotal: 100 }),
      doc({ type: "sale_invoice", status: "posted", fbrStatus: "fiscalized", grandTotal: 200 }),
      doc({ type: "sale_invoice", status: "posted", fbrStatus: "pending", grandTotal: 300 }),
      doc({ type: "sale_invoice", status: "posted", fbrStatus: "cancelled", grandTotal: 50 }),
    ];
    expect(countPostedFbrBacklog(rows)).toBe(1);
  });

  it("computes fiscalization rate on posted eligible only", () => {
    const rows = [
      doc({ type: "sale_invoice", status: "draft", fbrStatus: "pending", grandTotal: 1 }),
      doc({ type: "sale_invoice", status: "posted", fbrStatus: "fiscalized", grandTotal: 2 }),
      doc({ type: "sale_invoice", status: "posted", fbrStatus: "failed", grandTotal: 3 }),
    ];
    expect(fiscalizationRateOnPostedEligible(rows)).toEqual({ rate: 50, fiscalized: 1, eligible: 2 });
  });

  it("nets purchase spend with returns", () => {
    const rows = [
      doc({ type: "purchase_invoice", status: "posted", fbrStatus: "n/a", grandTotal: 1000 }),
      doc({ type: "purchase_return", status: "posted", fbrStatus: "n/a", grandTotal: 200 }),
      doc({ type: "purchase_order", status: "posted", fbrStatus: "n/a", grandTotal: 5000 }),
    ];
    expect(netPurchaseSpend(rows)).toBe(800);
    expect(grossPostedSalesTotal([doc({ type: "sale_return", status: "posted", fbrStatus: "fiscalized", grandTotal: 150 })])).toBe(-150);
  });
});
