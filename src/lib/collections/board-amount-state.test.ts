import { describe, expect, it } from "vitest";
import type { ReceivableListRow } from "@/actions/collections";
import { buildBoardView, DEFAULT_BOARD_FILTERS, matchesBoardAmountState } from "./board";

function row(id: string, overrides: Partial<ReceivableListRow> = {}): ReceivableListRow {
  return { id, partyName: `Client ${id}`, referenceNo: `RCV-${id}`, contactPhone: "", contactEmail: "",
    status: "pending", outstanding: 1000, amountTotal: 1000, amountPaid: 0, dueDate: "2026-10-20", createdAt: "2026-10-01", updatedAt: "2026-10-01",
    invoices: [], invoiceCount: 0, ...overrides } as ReceivableListRow;
}
const today = "2026-10-25";

describe("board amount state filter", () => {
  const rows = [
    row("open"),
    row("zero", { amountTotal: 0, amountPaid: 0, outstanding: 0, status: "pending" }),
    row("zero-paid", { amountTotal: 0, amountPaid: 0, outstanding: 0, status: "paid" }),
    row("paid", { status: "paid", outstanding: 0, amountPaid: 1000 }),
    row("part", { status: "in_process", outstanding: 400, amountPaid: 600, amountTotal: 1000 }),
  ];

  it("keeps every row by default", () => {
    const view = buildBoardView(rows, DEFAULT_BOARD_FILTERS, today);
    expect(view.rows.map((r) => r.id).sort()).toEqual(["open", "paid", "part", "zero", "zero-paid"]);
  });

  it("zero value shows only records whose total is Rs 0", () => {
    const view = buildBoardView(rows, { ...DEFAULT_BOARD_FILTERS, amountState: "zero" }, today);
    expect(view.rows.map((r) => r.id).sort()).toEqual(["zero", "zero-paid"]);
  });

  it("fully paid shows records with a total above 0 and no balance", () => {
    const view = buildBoardView(rows, { ...DEFAULT_BOARD_FILTERS, amountState: "paid" }, today);
    expect(view.rows.map((r) => r.id)).toEqual(["paid"]);
  });

  it("part paid shows records with a payment and a balance still due", () => {
    const view = buildBoardView(rows, { ...DEFAULT_BOARD_FILTERS, amountState: "part" }, today);
    expect(view.rows.map((r) => r.id)).toEqual(["part"]);
  });

  it("matches the amount state helper directly", () => {
    expect(matchesBoardAmountState({ amountTotal: 0, amountPaid: 0, outstanding: 0 }, "zero")).toBe(true);
    expect(matchesBoardAmountState({ amountTotal: 500, amountPaid: 0, outstanding: 500 }, "zero")).toBe(false);
    expect(matchesBoardAmountState({ amountTotal: 500, amountPaid: 500, outstanding: 0 }, "paid")).toBe(true);
    expect(matchesBoardAmountState({ amountTotal: 500, amountPaid: 0, outstanding: 500 }, "part")).toBe(false);
  });
});
