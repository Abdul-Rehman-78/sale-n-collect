import { describe, expect, it } from "vitest";
import {
  isDocumentNumberConflict,
  missingPurchasePostingAccountCodes,
  planJournal,
  planStockMoves,
  PURCHASE_POSTING_ACCOUNT_CODES,
} from "@/lib/document-post-plan";

const accounts = {
  ar: { id: "ar" },
  ap: { id: "ap" },
  sales: { id: "sales" },
  tax: { id: "tax" },
  inv: { id: "inv" },
};

function doc(type: string, lines: { itemId: string; qty: number }[], extra: Record<string, unknown> = {}) {
  return {
    id: "doc-1",
    type,
    date: "2026-10-24",
    notes: "",
    number: "PI-0008",
    grandTotal: 236,
    subtotal: 200,
    taxAmount: 36,
    discount: 0,
    lines,
    ...extra,
  };
}

describe("document post plan", () => {
  it("API-007 DRF-013 recognizes the tenant type number unique conflict", () => {
    expect(isDocumentNumberConflict(new Error('duplicate key value violates unique constraint "Document_tenant_type_number_uidx"'))).toBe(true);
    expect(isDocumentNumberConflict(new Error("Line insert failed"))).toBe(false);
  });

  it("LIF-019 a purchase order plans no stock and no journal", () => {
    const order = doc("purchase_order", [{ itemId: "bolt", qty: 4 }], { grandTotal: 400, number: "PO-0002" });
    expect(planStockMoves(order, "w1", [], () => "m")).toEqual([]);
    expect(planJournal(order, accounts, () => "j")).toBeNull();
  });

  it("LIF-019 LIF-021 a purchase invoice plans one signed move per line and a balanced journal", () => {
    const invoice = doc("purchase_invoice", [
      { itemId: "bolt", qty: 2 },
      { itemId: "bolt", qty: 3 },
    ]);
    const moves = planStockMoves(invoice, "w1", [], () => "m");
    expect(moves.map((move) => move.qty)).toEqual([2, 3]);
    expect(new Set(moves.map((move) => move.itemId))).toEqual(new Set(["bolt"]));
    const journal = planJournal(invoice, accounts, (() => {
      let n = 0;
      return () => `id-${n++}`;
    })());
    expect(journal?.number).toBe("JV-PI-0008");
    const debit = journal!.lines.reduce((sum, line) => sum + line.debit, 0);
    const credit = journal!.lines.reduce((sum, line) => sum + line.credit, 0);
    expect(debit).toBe(236);
    expect(credit).toBe(236);
  });

  it.each([
    ["1200", { ...accounts, inv: null }],
    ["2100", { ...accounts, tax: null }],
    ["2000", { ...accounts, ap: null }],
  ] as const)("requires purchase posting account %s", (missingCode, incompleteAccounts) => {
    expect(missingPurchasePostingAccountCodes(PURCHASE_POSTING_ACCOUNT_CODES.filter((code) => code !== missingCode))).toEqual([missingCode]);
    expect(() => planJournal(doc("purchase_invoice", [{ itemId: "bolt", qty: 2 }]), incompleteAccounts, () => "j"))
      .toThrow(missingCode);
  });

  it("does not require posting accounts for a zero-total purchase invoice", () => {
    const invoice = doc("purchase_invoice", [{ itemId: "bolt", qty: 2 }], { grandTotal: 0 });
    expect(planJournal(invoice, { ar: null, ap: null, sales: null, tax: null, inv: null }, () => "j")).toBeNull();
  });

  it("LIF-020 a zero total still plans stock and skips the journal", () => {
    const invoice = doc("purchase_invoice", [{ itemId: "bolt", qty: 2 }], { grandTotal: 0, subtotal: 0, taxAmount: 0 });
    expect(planStockMoves(invoice, "w1", [], () => "m")).toHaveLength(1);
    expect(planJournal(invoice, accounts, () => "j")).toBeNull();
  });

  it("STK-011 a posted goods receipt suppresses a second receipt in the same direction", () => {
    const invoice = doc("purchase_invoice", [{ itemId: "bolt", qty: 4 }]);
    expect(planStockMoves(invoice, "w1", [{ type: "goods_receipt", status: "posted" }], () => "m")).toEqual([]);
    expect(planStockMoves(invoice, "w1", [{ type: "goods_receipt", status: "draft" }], () => "m")).toHaveLength(1);
  });

  it("a purchase return moves stock out and does not plan a payable journal", () => {
    const ret = doc("purchase_return", [{ itemId: "bolt", qty: 4 }], { number: "PR-0001" });
    expect(planStockMoves(ret, "w1", [], () => "m")[0]?.qty).toBe(-4);
    expect(planJournal(ret, accounts, () => "j")).toBeNull();
  });
});
