import { describe, expect, it } from "vitest";
import { BOARD_DEFAULT_LABELS, DEFAULT_BOARD_LAYOUT, boardColumnBlockReason, boardColumnFor, boardColumnsFor, buildBoardView, DEFAULT_BOARD_FILTERS } from "./board";
import { boardLayoutProblem, parseBoardLayout, sanitizeBoardLayout, type BoardLayout } from "./board-layout";
import type { ReceivableListRow } from "@/actions/collections";

const caps = { role: "admin", canGenerate: true, canConfirmPayment: true, canWriteoff: true };
const row = (values: Record<string, unknown> = {}) => ({
  id: "r1", status: "pending", cadence: "once", boardStage: null, outstanding: 100, amountPaid: 0, dueDate: null, createdAt: "2026-11-01T00:00:00Z",
  updatedAt: "2026-11-01T00:00:00Z", partyName: "A", referenceNo: "R-1", contactEmail: "", contactPhone: "", invoices: [], ...values,
}) as unknown as ReceivableListRow;
const layoutWith = (columns: BoardLayout["columns"]): BoardLayout => ({ columns });

describe("board layout", () => {
  it("defaults to the built-in columns in order, without the bank lane", () => {
    expect(DEFAULT_BOARD_LAYOUT.columns.map((c) => c.key)).toEqual(["attention", "pending", "invoiced", "sent", "in_process", "paid", "disputed", "recurring"]);
    expect(boardColumnsFor().map((c) => c.label)).toContain("Invoice Ready");
  });

  it("restores missing built-ins, drops junk, keeps custom columns and renames", () => {
    const result = sanitizeBoardLayout({ columns: [
      { key: "sent", label: "  Delivered  ", hidden: false },
      { key: "c_abc123", label: "Legal", hidden: false },
      { key: "bogus", label: "No", hidden: false },
      { key: "sent", label: "Dupe", hidden: false },
      { key: "C_BAD", label: "No", hidden: false },
    ] }, BOARD_DEFAULT_LABELS);
    // Attention needed is always added to the left of a saved layout that predates it.
    expect(result.columns[0]).toEqual({ key: "attention", label: "Attention needed", hidden: false });
    expect(result.columns.slice(1, 3).map((c) => [c.key, c.label])).toEqual([["sent", "Delivered"], ["c_abc123", "Legal"]]);
    expect(result.columns.map((c) => c.key)).toEqual(expect.arrayContaining(["pending", "invoiced", "in_process", "paid", "disputed", "recurring"]));
    expect(result.columns.some((c) => c.key === "bogus")).toBe(false);
  });

  it("keeps a saved order, including Attention needed when it was moved", () => {
    const result = sanitizeBoardLayout({ columns: [
      { key: "pending", label: "Pending", hidden: false },
      { key: "attention", label: "Attention needed", hidden: false },
      { key: "sent", label: "Sent", hidden: false },
    ] }, BOARD_DEFAULT_LABELS);
    expect(result.columns.map((c) => c.key).slice(0, 3)).toEqual(["pending", "attention", "sent"]);
  });

  it("never leaves every column hidden, and falls back on bad data", () => {
    const hidden = sanitizeBoardLayout({ columns: DEFAULT_BOARD_LAYOUT.columns.map((c) => ({ ...c, hidden: true })) }, BOARD_DEFAULT_LABELS);
    expect(hidden.columns.some((c) => !c.hidden)).toBe(true);
    expect(parseBoardLayout("not json", BOARD_DEFAULT_LABELS)).toEqual(DEFAULT_BOARD_LAYOUT);
    expect(parseBoardLayout(null, BOARD_DEFAULT_LABELS)).toEqual(DEFAULT_BOARD_LAYOUT);
  });

  it("rejects blank and duplicate names", () => {
    const base = DEFAULT_BOARD_LAYOUT.columns;
    expect(boardLayoutProblem(DEFAULT_BOARD_LAYOUT)).toBeNull();
    expect(boardLayoutProblem(layoutWith([...base, { key: "c_aaaa11", label: "", hidden: false }]))).toMatch(/name/i);
    expect(boardLayoutProblem(layoutWith([...base, { key: "c_aaaa11", label: "paid", hidden: false }]))).toMatch(/called/);
  });
});

describe("board lanes", () => {
  const custom = layoutWith([...DEFAULT_BOARD_LAYOUT.columns, { key: "c_legal1", label: "Legal", hidden: false }]);

  it("places a receivable by status or custom column; the retired Monthly lane falls back to a shown column", () => {
    expect(boardColumnFor(row(), custom)).toBe("pending");
    expect(boardColumnFor(row({ boardStage: "c_legal1" }), custom)).toBe("c_legal1");
    expect(boardColumnFor(row({ boardStage: "c_legal1", cadence: "monthly" }), custom)).toBe("pending");
    expect(boardColumnFor(row({ status: "written_off" }), custom)).toBeNull();
  });

  it("ignores a stage whose column was deleted or hidden", () => {
    expect(boardColumnFor(row({ boardStage: "c_gone99" }), custom)).toBe("pending");
    const hiddenLegal = layoutWith(custom.columns.map((c) => (c.key === "c_legal1" ? { ...c, hidden: true } : c)));
    expect(boardColumnFor(row({ boardStage: "c_legal1" }), hiddenLegal)).toBe("pending");
  });

  it("shows cards of a hidden column in the nearest shown one, looking back first", () => {
    const hideSent = layoutWith(DEFAULT_BOARD_LAYOUT.columns.map((c) => (c.key === "sent" ? { ...c, hidden: true } : c)));
    expect(boardColumnFor(row({ status: "sent" }), hideSent)).toBe("invoiced");
    const hideFirst = layoutWith(DEFAULT_BOARD_LAYOUT.columns.map((c) => (c.key === "pending" ? { ...c, hidden: true } : c)));
    expect(boardColumnFor(row({ status: "pending" }), hideFirst)).toBe("invoiced");
  });

  it("builds columns in the company's order with every card counted once", () => {
    const rows = [row({ id: "a" }), row({ id: "b", boardStage: "c_legal1" }), row({ id: "c", status: "sent" })];
    const view = buildBoardView(rows, DEFAULT_BOARD_FILTERS, "2026-11-06", custom);
    expect([...view.columns.keys()].at(-1)).toBe("c_legal1");
    expect(view.columns.get("c_legal1")?.map((r) => r.id)).toEqual(["b"]);
    expect(view.columns.get("pending")?.map((r) => r.id)).toEqual(["a"]);
    expect([...view.totalCounts.values()].reduce((a, b) => a + b, 0)).toBe(3);
  });

  it("allows moving into a custom column and out again, but not for paid cards", () => {
    expect(boardColumnBlockReason(row(), "c_legal1", caps, custom)).toBeNull();
    expect(boardColumnBlockReason(row({ boardStage: "c_legal1" }), "c_legal1", caps, custom)).toBe("Already in this stage.");
    expect(boardColumnBlockReason(row({ status: "paid", outstanding: 0 }), "c_legal1", caps, custom)).toMatch(/Paid/);
    // back to the column of its own status clears the custom column and needs no transition
    expect(boardColumnBlockReason(row({ boardStage: "c_legal1" }), "pending", caps, custom)).toBeNull();
  });
});

describe("deleting board columns", () => {
  it("keeps a deleted built-in column deleted when the layout loads, and never lists the bank lane", () => {
    const saved = { columns: DEFAULT_BOARD_LAYOUT.columns.filter((c) => c.key !== "sent"), removedBuiltIns: ["sent"] };
    const loaded = sanitizeBoardLayout(saved, BOARD_DEFAULT_LABELS);
    expect(loaded.columns.map((c) => c.key)).not.toContain("sent");
    expect(loaded.columns.map((c) => c.key)).not.toContain("bank_statement");
    expect(loaded.removedBuiltIns).toEqual(["sent"]);
  });

  it("falls back to built-in columns when the saved list is empty", () => {
    const none = sanitizeBoardLayout({ columns: [] }, BOARD_DEFAULT_LABELS);
    expect(none.columns.length).toBeGreaterThan(0);
  });
});
