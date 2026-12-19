import { describe, expect, it } from "vitest";
import type { ReceivableListRow } from "@/actions/collections";
import { BACKUP_BILL_TEMPLATE_ID, RENTAL_BILL_TEMPLATE_ID, UTILITY_BILL_TEMPLATE_ID } from "@/lib/invoice-templates/utility-bill/config";
import { applyOptimisticMove, applyRowPatch, predictMoveNeeds, reconcileRows, boardAmount, boardCardHeadline, boardColumnBlockReason, boardColumnFor, boardMoveBlockReason, boardOverdueDays, buildBoardView, DEFAULT_BOARD_FILTERS, DEFAULT_BOARD_LAYOUT, invoicesSentDateIso, invoicesSentInvoiceNo, invoicesSentPaymentState, invoicesSentTotals, isInvoicesSentColumn, isOffBoardRow, isOlderPaidRow, isRecurringReceivable, visibleBoardRows } from "./board";

function row(id: string, overrides: Partial<ReceivableListRow> = {}): ReceivableListRow {
  return { id, partyName: "Noor Traders", referenceNo: `RCV-${id}`, contactPhone: "+92 300 1234567", contactEmail: "Accounts@Noor.pk",
    status: "pending", outstanding: 1000, amountTotal: 1000, amountPaid: 0, dueDate: "2026-10-20", createdAt: "2026-10-01", updatedAt: "2026-10-01",
    invoices: [], invoiceCount: 0, ...overrides } as ReceivableListRow;
}
const today = "2026-10-25";

describe("collections board work queue", () => {
  it("prioritizes oldest overdue, then upcoming dates, with undated records last", () => {
    const view = buildBoardView([
      row("undated", { dueDate: null }), row("future", { dueDate: "2026-11-01" }), row("recent"),
      row("old", { dueDate: "2026-09-01" }), row("today", { dueDate: today }),
    ], DEFAULT_BOARD_FILTERS, today);
    expect(view.columns.get("pending")?.map((r) => r.id)).toEqual(["old", "recent", "today", "future", "undated"]);
  });

  it.each(["noor", "rcv-a", "accounts@noor.pk", "3001234567"])("searches names, references, emails and formatted phones: %s", (query) => {
    const view = buildBoardView([row("a"), row("b", { partyName: "Other", referenceNo: "OTHER", contactEmail: "", contactPhone: "" })], { ...DEFAULT_BOARD_FILTERS, query }, today);
    expect(view.rows.map((r) => r.id)).toEqual(["a"]);
  });

  it("combines due and amount filters and excludes closed balances from overdue summaries", () => {
    const rows = [row("old"), row("small", { outstanding: 200 }), row("paid", { status: "paid", outstanding: 0, amountPaid: 1000 }), row("off", { status: "written_off" })];
    const view = buildBoardView(rows, { ...DEFAULT_BOARD_FILTERS, due: "overdue", minAmount: "500", maxAmount: "1500" }, today);
    expect(view.rows.map((r) => r.id)).toEqual(["old"]);
    expect(view.summary).toEqual({ outstanding: 1000, overdue: 1000, dueToday: 0 });
    expect(view.totalCounts.get("pending")).toBe(2);
    expect([...view.columns.keys()]).toEqual(["attention", "pending", "invoiced", "sent", "in_process", "paid", "disputed", "recurring"]);
  });

  it("moves partial-payment receivables with nothing left to collect into Payment Received", () => {
    const view = buildBoardView([
      row("settled", { status: "in_process", outstanding: 0, amountPaid: 35000, amountTotal: 35000 }),
      row("open", { status: "in_process", outstanding: 15000, amountPaid: 5000, amountTotal: 20000 }),
    ], DEFAULT_BOARD_FILTERS, today);
    expect(view.columns.get("paid")?.map((r) => r.id)).toEqual(["settled"]);
    expect(view.columns.get("in_process")?.map((r) => r.id)).toEqual(["open"]);
    expect(boardAmount(row("settled", { status: "in_process", outstanding: 0, amountPaid: 35000 }))).toEqual({ value: 35000, label: "Paid" });
    expect(boardColumnBlockReason(row("settled", { status: "in_process", outstanding: 0 }), "paid", { role: "admin", canGenerate: true, canConfirmPayment: true, canWriteoff: true })).toBe("Already in this stage.");
  });

  it("puts recurring receivables in the Recurring lane (by source or plan link) and leaves written-off rows off the board", () => {
    const view = buildBoardView([
      row("bill", { status: "invoiced", source: "recurring", boardStage: "recurring" }),
      row("linked", { status: "invoiced", source: "csv", recurringPlanId: "plan-1", boardStage: "recurring" }),
      row("once", { status: "invoiced" }),
      row("off", { status: "written_off", source: "recurring", boardStage: "recurring" }),
    ], DEFAULT_BOARD_FILTERS, today);
    expect(view.columns.get("recurring")?.map((r) => r.id).sort()).toEqual(["bill", "linked"]);
    expect(view.columns.get("invoiced")?.map((r) => r.id)).toEqual(["once"]);
    expect(view.rows.map((r) => r.id).sort()).toEqual(["bill", "linked", "once"]);
    expect(view.totalCounts.get("recurring")).toBe(2);
    expect(view.totalCounts.get("invoiced")).toBe(1);
  });

  it("recognises recurring receivables by source or plan link only", () => {
    expect(isRecurringReceivable({ source: "recurring" })).toBe(true);
    expect(isRecurringReceivable({ source: "csv", recurringPlanId: "plan-1" })).toBe(true);
    expect(isRecurringReceivable({ source: "manual", recurringPlanId: null })).toBe(false);
    expect(isRecurringReceivable({})).toBe(false);
  });

  it("treats today and the next seven days as calendar dates without making settled records actionable", () => {
    const rows = [row("today", { dueDate: today }), row("week", { dueDate: "2026-11-01" }), row("later", { dueDate: "2026-11-02" }), row("paid", { status: "paid", dueDate: today, outstanding: 0 })];
    expect(buildBoardView(rows, { ...DEFAULT_BOARD_FILTERS, due: "today" }, today).rows.map((r) => r.id)).toEqual(["today"]);
    expect(buildBoardView(rows, { ...DEFAULT_BOARD_FILTERS, due: "week" }, today).rows.map((r) => r.id)).toEqual(["today", "week"]);
  });

  it("sorts by highest balance or newest without mutating the input", () => {
    const rows = [row("a"), row("b", { outstanding: 9000, createdAt: "2026-10-22" })];
    for (const sort of ["amount", "newest"] as const) {
      expect(buildBoardView(rows, { ...DEFAULT_BOARD_FILTERS, sort }, today).rows[0].id).toBe("b");
    }
    expect(rows[0].id).toBe("a");
  });

  it("orders settled cards the same way every render, whatever order they arrive in, without locale rules", () => {
    const rows = [
      row("b-2", { status: "paid", outstanding: 0, updatedAt: "2026-10-05T10:00:00.000Z" }),
      row("A-1", { status: "paid", outstanding: 0, updatedAt: "2026-10-05T10:00:00+00:00" }),
      row("a-3", { status: "paid", outstanding: 0, updatedAt: "2026-10-05T10:00:00Z" }),
      row("new", { status: "paid", outstanding: 0, updatedAt: "2026-10-06T00:00:00Z" }),
    ];
    const ids = (input: ReceivableListRow[]) => buildBoardView(input, DEFAULT_BOARD_FILTERS, today).columns.get("paid")?.map((r) => r.id);
    // Same instant ties break by id in code-unit order ("A" before "a"), never by ICU collation.
    expect(ids(rows)).toEqual(["new", "A-1", "a-3", "b-2"]);
    expect(ids([...rows].reverse())).toEqual(ids(rows));
  });

  it("renders progressive batches while retaining full filtered totals", () => {
    const view = buildBoardView(Array.from({ length: 514 }, (_, i) => row(String(i))), DEFAULT_BOARD_FILTERS, today);
    const pending = view.columns.get("pending")!;
    expect(visibleBoardRows(pending)).toHaveLength(25);
    expect(visibleBoardRows(pending, 50)).toHaveLength(50);
    expect(pending.reduce((sum, r) => sum + boardAmount(r).value, 0)).toBe(514000);
    expect(view.summary.outstanding).toBe(514000);
  });

  it("labels settled amounts instead of presenting zero as the value collected", () => {
    expect(boardAmount(row("paid", { status: "paid", outstanding: 0, amountPaid: 1000 }))).toEqual({ value: 1000, label: "Paid" });
    expect(boardAmount(row("off", { status: "written_off" }))).toEqual({ value: 1000, label: "Written off" });
  });
});

describe("board destination permissions", () => {
  const caps = { role: "staff", canGenerate: true, canConfirmPayment: true, canWriteoff: true };
  it("blocks staff backwards and exception moves, independently of their module permissions", () => {
    expect(boardMoveBlockReason(row("a", { status: "sent" }), "pending", caps)).toBeTruthy();
    expect(boardMoveBlockReason(row("a"), "written_off", caps)).toBeTruthy();
    // Monthly billing moved to Recurring Invoicing, so nothing can be moved onto the retired Monthly lane.
    expect(boardColumnBlockReason(row("a"), "monthly", caps)).toBeTruthy();
    expect(boardColumnBlockReason(row("a", { cadence: "monthly", status: "invoiced" }), "invoiced", caps)).toBeNull();
    expect(boardMoveBlockReason(row("a"), "in_process", caps)).toBeNull();
  });
  it("requires payment permission and permits an existing invoice without generate permission", () => {
    expect(boardMoveBlockReason(row("a"), "paid", { ...caps, canConfirmPayment: false })).toBeTruthy();
    expect(boardMoveBlockReason(row("a"), "invoiced", { ...caps, canGenerate: false })).toBeTruthy();
    expect(boardMoveBlockReason(row("a", { invoices: [{ status: "final" } as ReceivableListRow["invoices"][number]] }), "invoiced", { ...caps, canGenerate: false })).toBeNull();
    expect(boardMoveBlockReason(row("a", { invoices: [{ status: "draft" } as ReceivableListRow["invoices"][number]] }), "invoiced", { ...caps, canGenerate: false })).toBeTruthy();
  });

  it("CB-BUG-001 and CB-BUG-002 block staff recovery and fully paid demotion in the board menu", () => {
    const admin = { role: "admin", canGenerate: true, canConfirmPayment: true, canWriteoff: true };
    expect(boardMoveBlockReason(row("d", { status: "disputed" }), "pending", caps)).toBeTruthy();
    expect(boardMoveBlockReason(row("d", { status: "written_off" }), "in_process", caps)).toBeTruthy();
    expect(boardMoveBlockReason(row("d", { status: "disputed" }), "pending", admin)).toBeNull();
    expect(boardMoveBlockReason(row("paid", { status: "paid", outstanding: 0, amountPaid: 1000 }), "pending", admin)).toBeTruthy();
    expect(boardMoveBlockReason(row("paid", { status: "paid", outstanding: 0, amountPaid: 1000 }), "disputed", admin)).toBeNull();
  });

  it("CB-VIEW-011 reports zero overdue days when the due date is today", () => {
    expect(boardOverdueDays(today, today)).toBe(0);
    expect(boardOverdueDays("2026-10-24", today)).toBe(1);
    expect(boardOverdueDays("2026-10-26", today)).toBe(0);
  });

  it("keeps hidden custom bank column cards off-board and blocks bank debits from moving to Paid", () => {
    const capsAdmin = { role: "admin", canGenerate: true, canConfirmPayment: true, canWriteoff: true };
    const layoutWithHiddenCredit = {
      columns: [
        ...DEFAULT_BOARD_LAYOUT.columns,
        { key: "c_credit", label: "Bank statement credit", hidden: true },
        { key: "c_debit", label: "Bank statement debit", hidden: false },
      ],
      removedBuiltIns: [],
    };
    const creditInHiddenCol = row("bc1", { source: "bank_statement", status: "paid", amountTotal: 5000, amountPaid: 5000, outstanding: 0, boardStage: "c_credit" });
    expect(boardColumnFor(creditInHiddenCol, layoutWithHiddenCredit)).toBeNull();

    const debitInCustom = row("bd1", { source: "bank_statement_debit", status: "paid", amountTotal: 5000, amountPaid: 5000, outstanding: 0, boardStage: "c_debit" });
    expect(boardColumnBlockReason(debitInCustom, "paid", capsAdmin, layoutWithHiddenCredit)).toContain("cannot move to Paid");

    const creditInPaid = row("bc2", { source: "bank_statement", status: "paid", amountTotal: 5000, amountPaid: 5000, outstanding: 0, boardStage: "__paid__" });
    const layoutVisibleCredit = {
      columns: [...DEFAULT_BOARD_LAYOUT.columns, { key: "c_credit", label: "Bank statement credit", hidden: false }],
      removedBuiltIns: [],
    };
    expect(boardColumnBlockReason(creditInPaid, "c_credit", capsAdmin, layoutVisibleCredit)).toBeNull();
  });

  it("places recurring-sourced receivables with boardStage='recurring' in Recurring Invoices and blocks non-recurring cards", () => {
    const recRow = row("rec1", { source: "recurring", boardStage: "recurring", status: "invoiced", dueDate: "2026-11-01" });
    expect(boardColumnFor(recRow)).toBe("recurring");
    expect(boardColumnBlockReason(row("normal1"), "recurring", caps)).toContain("Recurring Invoicing");
    expect(boardColumnBlockReason(recRow, "invoiced", caps)).toBeNull();
    expect(boardColumnBlockReason(row("rec2", { source: "recurring", status: "sent", boardStage: null }), "recurring", caps)).toBeNull();
  });
});

describe("Invoices Sent computed column", () => {
  const layoutWithInvoicesSent = {
    columns: [{ key: "c_iupyob", label: "Invoices Sent", hidden: false }, ...DEFAULT_BOARD_LAYOUT.columns],
    removedBuiltIns: [],
  };

  it("includes all 10 sent invoices (6 paid, 4 unpaid) with full amounts and excludes unsent/written-off/bank rows", () => {
    const sentPaid = Array.from({ length: 6 }, (_, i) =>
      row(`sp-${i + 1}`, {
        partyName: i === 0 ? "Zebra Co" : "Alpha Co",
        status: "paid",
        amountTotal: 1000 * (i + 1),
        amountPaid: 1000 * (i + 1),
        outstanding: 0,
        invoiceDate: `2026-10-0${i + 1}`,
        invoiceSent: true,
        invoices: [{ id: `inv-p-${i + 1}`, invoiceNo: `COL-P-${i + 1}`, total: 1000 * (i + 1), status: "final", createdAt: "2026-10-01", issueDate: `2026-10-0${i + 1}` }],
      }),
    );
    const sentUnpaid = Array.from({ length: 4 }, (_, i) =>
      row(`su-${i + 1}`, {
        partyName: i === 0 ? "Zebra Co" : "Beta Co",
        status: "sent",
        amountTotal: 500 * (i + 1),
        amountPaid: 0,
        outstanding: 500 * (i + 1),
        invoiceDate: `2026-10-1${i + 1}`,
        invoiceSent: true,
        invoices: [{ id: `inv-u-${i + 1}`, invoiceNo: `COL-U-${i + 1}`, total: 500 * (i + 1), status: "final", createdAt: "2026-10-10", issueDate: `2026-10-1${i + 1}` }],
      }),
    );
    const noise = [
      row("unsent-pending", { status: "pending", amountTotal: 9999, outstanding: 9999, invoiceSent: false }),
      row("unsent-paid", { status: "paid", amountTotal: 8888, amountPaid: 8888, outstanding: 0, invoiceSent: false }),
      row("written-off", { status: "written_off", amountTotal: 7777, outstanding: 7777, invoiceSent: true }),
      row("bank-credit", { source: "bank_statement", status: "paid", amountTotal: 6666, amountPaid: 6666, outstanding: 0, boardStage: "paid", invoiceSent: true }),
    ];

    const view = buildBoardView([...sentPaid, ...sentUnpaid, ...noise], DEFAULT_BOARD_FILTERS, today, layoutWithInvoicesSent);
    const sentCards = view.columns.get("c_iupyob") ?? [];
    expect(sentCards).toHaveLength(10);
    expect(view.totalCounts.get("c_iupyob")).toBe(10);
    // Expected full total: (1000..6000 = 21000) + (500..2000 = 5000) = 26000; unpaid = 5000.
    expect(invoicesSentTotals(sentCards)).toEqual({ count: 10, total: 26000, outstanding: 5000 });
    expect(view.columns.get("paid")?.map((r) => r.id)).toContain("sp-1");
    expect(view.columns.get("sent")?.map((r) => r.id)).toContain("su-1");
  });

  it("keeps count and total unchanged when a sent invoice is marked paid or partially paid", () => {
    const unpaid = row("inv-1", { status: "sent", amountTotal: 15000, amountPaid: 0, outstanding: 15000, invoiceDate: "2026-10-10", invoiceSent: true });
    const partial = row("inv-2", { status: "in_process", amountTotal: 10000, amountPaid: 4000, outstanding: 6000, invoiceDate: "2026-10-12", invoiceSent: true });
    const before = buildBoardView([unpaid, partial], DEFAULT_BOARD_FILTERS, today, layoutWithInvoicesSent);
    expect(invoicesSentTotals(before.columns.get("c_iupyob") ?? [])).toEqual({ count: 2, total: 25000, outstanding: 21000 });
    expect(invoicesSentPaymentState(unpaid)).toBe("unpaid");
    expect(invoicesSentPaymentState(partial)).toBe("partial");

    const nowPaid = row("inv-1", { status: "paid", amountTotal: 15000, amountPaid: 15000, outstanding: 0, invoiceDate: "2026-10-10", invoiceSent: true });
    const after = buildBoardView([nowPaid, partial], DEFAULT_BOARD_FILTERS, today, layoutWithInvoicesSent);
    expect(invoicesSentTotals(after.columns.get("c_iupyob") ?? [])).toEqual({ count: 2, total: 25000, outstanding: 6000 });
    expect(invoicesSentPaymentState(nowPaid)).toBe("paid");
  });

  it("applies customer, invoice number, and invoice date filters to both cards and totals", () => {
    const rows = [
      row("a", {
        partyName: "Acme Corp",
        status: "paid",
        amountTotal: 12000,
        amountPaid: 12000,
        outstanding: 0,
        invoiceDate: "2026-10-05",
        invoiceSent: true,
        invoices: [{ id: "i1", invoiceNo: "COL-0101", total: 12000, status: "final", createdAt: "2026-10-05", issueDate: "2026-10-05" }],
      }),
      row("b", {
        partyName: "Acme Corp",
        status: "sent",
        amountTotal: 8000,
        amountPaid: 0,
        outstanding: 8000,
        invoiceDate: "2026-10-20",
        invoiceSent: true,
        invoices: [{ id: "i2", invoiceNo: "COL-0202", total: 8000, status: "final", createdAt: "2026-10-20", issueDate: "2026-10-20" }],
      }),
      row("c", {
        partyName: "Other Ltd",
        status: "sent",
        amountTotal: 5000,
        amountPaid: 0,
        outstanding: 5000,
        invoiceDate: "2026-10-15",
        invoiceSent: true,
      }),
    ];

    const byCustomer = buildBoardView(rows, { ...DEFAULT_BOARD_FILTERS, query: "acme" }, today, layoutWithInvoicesSent);
    expect(byCustomer.columns.get("c_iupyob")?.map((r) => r.id)).toEqual(["b", "a"]);
    expect(byCustomer.totalCounts.get("c_iupyob")).toBe(3);
    expect(invoicesSentTotals(byCustomer.columns.get("c_iupyob") ?? [])).toEqual({ count: 2, total: 20000, outstanding: 8000 });

    const byInvoiceNo = buildBoardView(rows, { ...DEFAULT_BOARD_FILTERS, query: "COL-0101" }, today, layoutWithInvoicesSent);
    expect(invoicesSentTotals(byInvoiceNo.columns.get("c_iupyob") ?? [])).toEqual({ count: 1, total: 12000, outstanding: 0 });

    const byDate = buildBoardView(rows, { ...DEFAULT_BOARD_FILTERS, dateFrom: "2026-10-10", dateTo: "2026-10-25" }, today, layoutWithInvoicesSent);
    expect(byDate.columns.get("c_iupyob")?.map((r) => r.id)).toEqual(["b", "c"]);
    expect(invoicesSentTotals(byDate.columns.get("c_iupyob") ?? [])).toEqual({ count: 2, total: 13000, outstanding: 13000 });
  });

  it("blocks manual moves into Invoices Sent and never routes fallback cards into it", () => {
    const capsAdmin = { role: "admin", canGenerate: true, canConfirmPayment: true, canWriteoff: true };
    expect(isInvoicesSentColumn({ label: " Invoices Sent " })).toBe(true);
    expect(boardColumnBlockReason(row("r1"), "c_iupyob", capsAdmin, layoutWithInvoicesSent)).toContain("automatically");
    expect(boardColumnFor(row("r1", { boardStage: "c_iupyob" }), layoutWithInvoicesSent)).toBe("pending");
    expect(invoicesSentInvoiceNo(row("r1", { sourceDocumentNo: "INV-9" }))).toBe("INV-9");
  });

  it("boardCardHeadline shows the invoice number, then the bill type for backup and rental bills", () => {
    expect(boardCardHeadline(row("b1", { sourceInvoiceTemplateId: BACKUP_BILL_TEMPLATE_ID, sourceDocumentNo: "SI-7" }))).toBe("SI-7 · Backup generation");
    expect(boardCardHeadline(row("m1", { sourceInvoiceTemplateId: RENTAL_BILL_TEMPLATE_ID, sourceDocumentNo: "SI-8" }))).toBe("SI-8 · Monthly rental");
    expect(boardCardHeadline(row("s1", { sourceInvoiceTemplateId: "inv_standard", sourceDocumentNo: "SI-9" }))).toBe("SI-9");
    expect(boardCardHeadline(row("e1", { sourceInvoiceTemplateId: UTILITY_BILL_TEMPLATE_ID, sourceDocumentNo: "SI-10" }))).toBe("SI-10 · Backup generation");
    expect(boardCardHeadline(row("x1", { sourceDocumentNo: "", referenceNo: "RCV-1" }))).toBe("RCV-1");
    expect(invoicesSentDateIso(row("r1", { invoiceDate: null, createdAt: "2026-10-03T12:00:00Z" }))).toBe("2026-10-03");
  });
});


describe("optimistic board moves", () => {
  const final = { status: "final" } as ReceivableListRow["invoices"][number];
  const admin = { isStaff: false, requireReasonOnBackward: true };

  it("places a card in the destination column before the server answers", () => {
    const moved = applyOptimisticMove(row("a", { status: "invoiced" }), "sent", DEFAULT_BOARD_LAYOUT);
    expect(boardColumnFor(moved, DEFAULT_BOARD_LAYOUT)).toBe("sent");
    expect(moved.boardStage).toBeNull();
  });

  it("clears the monthly lane when a card moves back to a status column", () => {
    const moved = applyOptimisticMove(row("a", { status: "sent", cadence: "monthly" }), "sent", DEFAULT_BOARD_LAYOUT);
    expect(boardColumnFor(moved, DEFAULT_BOARD_LAYOUT)).toBe("sent");
    expect(moved.cadence).toBe("once");
  });

  it("applies a payment so partial payments land in Under Process and full ones in Paid", () => {
    const partial = applyOptimisticMove(row("a", { status: "sent" }), "paid", DEFAULT_BOARD_LAYOUT, 400);
    expect(partial.status).toBe("in_process");
    expect(partial.outstanding).toBe(600);
    expect(applyOptimisticMove(row("a", { status: "sent" }), "paid", DEFAULT_BOARD_LAYOUT, 1000).status).toBe("paid");
  });

  it("keeps outstanding in step with a patched paid amount", () => {
    expect(applyRowPatch(row("a"), { amountPaid: 250 }).outstanding).toBe(750);
  });

  it("predicts the dialog a move needs, only when sure", () => {
    expect(predictMoveNeeds(row("a"), "invoiced", admin)).toBe("generate");
    expect(predictMoveNeeds(row("a", { invoices: [final] }), "invoiced", admin)).toBeNull();
    expect(predictMoveNeeds(row("a", { status: "invoiced" }), "sent", admin)).toBe("send");
    expect(predictMoveNeeds(row("a", { status: "invoiced", lastDispatch: { channel: "email", status: "sent", sentAt: "x" } }), "sent", admin)).toBeNull();
    expect(predictMoveNeeds(row("a", { status: "invoiced" }), "disputed", admin)).toBe("reason");
    expect(predictMoveNeeds(row("a", { status: "sent", invoices: [final] }), "invoiced", admin)).toBe("reason");
    expect(predictMoveNeeds(row("a", { status: "sent", invoices: [final] }), "invoiced", { ...admin, requireReasonOnBackward: false })).toBeNull();
    expect(predictMoveNeeds(row("a", { status: "sent" }), "paid", admin)).toBe("payment");
    expect(predictMoveNeeds(row("a", { status: "sent" }), "in_process", admin)).toBeNull();
  });

  it("keeps row identity for unchanged rows after a refresh", () => {
    const a = row("a"); const b = row("b");
    const next = reconcileRows([a, b], [{ ...a }, { ...b, status: "sent", updatedAt: "2026-10-02" }]);
    expect(next[0]).toBe(a);
    expect(next[1]).not.toBe(b);
  });
});

describe("collections board load shaping", () => {
  it("drops rows the board never shows: written off, and bank rows that were not placed on it", () => {
    expect(isOffBoardRow({ status: "written_off", source: "manual" })).toBe(true);
    expect(isOffBoardRow({ status: "pending", source: "bank_statement", boardStage: null })).toBe(true);
    expect(isOffBoardRow({ status: "pending", source: "bank_statement_debit", boardStage: "c_abcd12" })).toBe(false);
    expect(isOffBoardRow({ status: "paid", source: "bank_statement", boardStage: "paid" })).toBe(false);
    expect(isOffBoardRow({ status: "pending", source: "manual", boardStage: null })).toBe(false);
  });

  it("agrees with the board: a row that is off board has no column", () => {
    for (const overrides of [{ status: "written_off" }, { source: "bank_statement" }, { source: "bank_statement_debit", boardStage: "paid" }, { source: "manual" }] as Array<Partial<ReceivableListRow>>) {
      const candidate = row("x", overrides);
      if (isOffBoardRow(candidate)) expect(boardColumnFor(candidate, DEFAULT_BOARD_LAYOUT)).toBeNull();
    }
  });

  it("treats only paid rows changed before the cutoff as older paid", () => {
    const cutoff = Date.parse("2026-09-01T00:00:00Z");
    expect(isOlderPaidRow({ status: "paid", updatedAt: "2026-08-31T23:59:59Z" }, cutoff)).toBe(true);
    expect(isOlderPaidRow({ status: "paid", updatedAt: "2026-09-01T00:00:01Z" }, cutoff)).toBe(false);
    expect(isOlderPaidRow({ status: "pending", updatedAt: "2026-01-01T00:00:00Z" }, cutoff)).toBe(false);
    expect(isOlderPaidRow({ status: "paid", updatedAt: "not a date" }, cutoff)).toBe(false);
  });

  it("returns the same view when the same rows are built twice (per-row caches do not go stale)", () => {
    const rows = [row("a"), row("b", { partyName: "Other Co" })];
    const first = buildBoardView(rows, { ...DEFAULT_BOARD_FILTERS, query: "other" }, today);
    const second = buildBoardView(rows, { ...DEFAULT_BOARD_FILTERS, query: "rcv-a" }, today);
    expect(first.rows.map((r) => r.id)).toEqual(["b"]);
    expect(second.rows.map((r) => r.id)).toEqual(["a"]);
    const replaced = [{ ...rows[0]!, partyName: "Other Co" }, rows[1]!];
    expect(buildBoardView(replaced, { ...DEFAULT_BOARD_FILTERS, query: "other" }, today).rows.map((r) => r.id).sort()).toEqual(["a", "b"]);
  });
});
