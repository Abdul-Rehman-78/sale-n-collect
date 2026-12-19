import { describe, expect, it } from "vitest";
import {
  buildPurchaseChainIndex,
  isGrnWithoutPostedPi,
  isOpenPostedPo,
  resolvePiFromPo,
} from "@/lib/analytics/document-chain";
import type { Document } from "@/types/database";

function chainDoc(
  id: string,
  type: string,
  status: string,
  sourceId: string | null,
  grandTotal = 100
): Document {
  return {
    id,
    tenantId: "t",
    type,
    number: id,
    date: "2026-10-01",
    partyId: "v1",
    locationId: null,
    posCounterId: null,
    jobId: null,
    fyId: null,
    status,
    fbrStatus: "n/a",
    fbrIrn: null,
    fbrQrPayload: null,
    taxInclusive: false,
    notes: "",
    subtotal: grandTotal,
    taxAmount: 0,
    discount: 0,
    grandTotal,
    sourceId,
    poNo: "",
    deliveryChallanNo: "",
    scenarioId: "",
    invoiceRefNo: "",
    fbrInvoiceNumber: null,
    fbrEnvironment: "sandbox",
    cancelled: false,
    createdAt: "",
    updatedAt: "",
  };
}

describe("purchase document chain", () => {
  it("walks PO ← GRN ← PI in two hops", () => {
    const po = chainDoc("po", "purchase_order", "posted", null);
    const grn = chainDoc("grn", "goods_receipt", "posted", "po");
    const pi = chainDoc("pi", "purchase_invoice", "posted", "grn");
    const index = buildPurchaseChainIndex([po, grn, pi]);
    expect(resolvePiFromPo(po, index).map((d) => d.id)).toEqual(["pi"]);
    expect(isOpenPostedPo(po, index)).toBe(false);
    expect(isGrnWithoutPostedPi(grn, index)).toBe(false);
  });

  it("flags open PO and GRN without PI", () => {
    const openPo = chainDoc("po2", "purchase_order", "posted", null);
    const lonelyGrn = chainDoc("grn2", "goods_receipt", "posted", "missing-po");
    const index = buildPurchaseChainIndex([openPo, lonelyGrn]);
    expect(isOpenPostedPo(openPo, index)).toBe(true);
    expect(isGrnWithoutPostedPi(lonelyGrn, index)).toBe(true);
  });
});
