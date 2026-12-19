import { describe, expect, it } from "vitest";
import {
  isPendingMergeInvoice,
  mergedPreviousBalance,
  mergedStatementLines,
  mergedStatementTotal,
  pendingInvoicesForParty,
  sameCollectionParty,
  validateMergeSelection,
  visibleInvoiceIdsByReceivable,
  type MergeInvoiceInput,
} from "@/lib/collections/merge-invoices";

function row(partial: Partial<MergeInvoiceInput> & Pick<MergeInvoiceInput, "id" | "invoiceNo">): MergeInvoiceInput {
  return {
    issueDate: "2026-10-18",
    dueDate: "2026-10-30",
    total: 95000,
    status: "final",
    mergedIntoId: null,
    receivableId: "rec-1",
    partyId: null,
    partyName: "Acme Traders",
    receivableStatus: "sent",
    receivableDeleted: false,
    outstanding: 95000,
    ...partial,
  };
}

describe("collection invoice merge selection", () => {
  const current = row({ id: "a", invoiceNo: "COL-0006", issueDate: "2026-10-18" });
  const older = row({ id: "b", invoiceNo: "COL-0004", issueDate: "2026-10-10", total: 40000, outstanding: 40000 });
  const otherParty = row({
    id: "c",
    invoiceNo: "COL-0002",
    partyName: "Other Co",
    receivableId: "rec-2",
  });

  it("treats one pending invoice as a normal send", () => {
    expect(pendingInvoicesForParty("a", [current, otherParty])).toHaveLength(1);
  });

  it("lists every pending invoice for the same party, with the newest first", () => {
    const pending = pendingInvoicesForParty("a", [older, current, otherParty]);
    expect(pending.map((invoice) => invoice.invoiceNo)).toEqual(["COL-0006", "COL-0004"]);
  });

  it("matches party names without case sensitivity and blocks conflicting party ids", () => {
    expect(sameCollectionParty({ partyName: "Acme Traders" }, { partyName: " acme traders " })).toBe(true);
    expect(
      sameCollectionParty(
        { partyId: "p1", partyName: "Acme Traders" },
        { partyId: "p2", partyName: "Acme Traders" },
      ),
    ).toBe(false);
  });

  it("drops void, merged, paid, and zero-outstanding invoices", () => {
    const rows = [
      current,
      row({ id: "void", invoiceNo: "COL-0001", status: "void" }),
      row({ id: "merged", invoiceNo: "COL-0003", mergedIntoId: "statement" }),
      row({ id: "paid", invoiceNo: "COL-0005", receivableStatus: "paid", outstanding: 0 }),
      row({ id: "written", invoiceNo: "COL-0007", receivableStatus: "written_off", outstanding: 100 }),
      row({ id: "zero", invoiceNo: "COL-0008", outstanding: 0, receivableStatus: "sent" }),
      row({ id: "deleted", invoiceNo: "COL-0009", receivableDeleted: true }),
    ];
    expect(pendingInvoicesForParty("a", rows).map((invoice) => invoice.id)).toEqual(["a"]);
    expect(isPendingMergeInvoice(rows[1]!)).toBe(false);
  });

  it("requires at least two pending invoices from the same party", () => {
    expect(validateMergeSelection([current]).ok).toBe(false);
    expect(validateMergeSelection([current, older]).ok).toBe(true);
    expect(validateMergeSelection([current, otherParty])).toEqual({
      ok: false,
      message: "Selected invoices must belong to the same party.",
    });
    expect(validateMergeSelection([current, { ...older, id: "a" }]).ok).toBe(false);
  });

  it("sums the selected invoices and lists number, date, and amount", () => {
    expect(mergedStatementTotal([current, older])).toBe(135000);
    expect(mergedStatementLines([current, older])).toEqual([
      {
        description: "COL-0004 · 2026-10-10 · Rs 40,000",
        qty: 1,
        rate: 40000,
        amount: 40000,
      },
      {
        description: "COL-0006 · 2026-10-18 · Rs 95,000",
        qty: 1,
        rate: 95000,
        amount: 95000,
      },
    ]);
  });

  it("hides merged sources and shows the statement on each covered receivable", () => {
    const map = visibleInvoiceIdsByReceivable(
      [
        { id: "src-1", receivableId: "r1", status: "final", mergedIntoId: "stmt" },
        { id: "src-2", receivableId: "r2", status: "final", mergedIntoId: "stmt" },
        { id: "stmt", receivableId: "r1", status: "final", mergedIntoId: null },
        { id: "voided", receivableId: "r1", status: "void", mergedIntoId: null },
      ],
      [
        { invoiceId: "stmt", receivableId: "r1" },
        { invoiceId: "stmt", receivableId: "r2" },
        { invoiceId: "src-1", receivableId: "r1" },
      ],
    );
    expect(map.get("r1")).toEqual(["stmt"]);
    expect(map.get("r2")).toEqual(["stmt"]);
  });

  it("CB-BUG-009 ignores a draft invoice", () => {
    const map = visibleInvoiceIdsByReceivable(
      [{ id: "draft", receivableId: "r1", status: "draft", mergedIntoId: null }],
      [],
    );
    expect(map.get("r1")).toBeUndefined();
  });
});

describe("merged statement previous balance", () => {
  const older = row({ id: "a", invoiceNo: "COL-1", issueDate: "2026-09-01", total: 150000, previousBalance: 50000 });
  const newer = row({ id: "b", invoiceNo: "COL-2", issueDate: "2026-10-01", total: 170000, previousBalance: 70000 });

  it("counts the previous balance once, from the oldest invoice", () => {
    expect(mergedPreviousBalance([newer, older])).toBe(50000);
    // 100,000 + 100,000 current charges + 50,000 carried from the oldest.
    expect(mergedStatementTotal([newer, older])).toBe(250000);
  });

  it("lists each invoice at its current charges", () => {
    expect(mergedStatementLines([newer, older]).map((line) => line.amount)).toEqual([100000, 100000]);
  });

  it("behaves as before when no invoice carries a previous balance", () => {
    const a = row({ id: "a", invoiceNo: "COL-1", total: 1000 });
    const b = row({ id: "b", invoiceNo: "COL-2", total: 2000 });
    expect(mergedPreviousBalance([a, b])).toBe(0);
    expect(mergedStatementTotal([a, b])).toBe(3000);
  });
});
