import { describe, expect, it } from "vitest";
import type { ReceivableListRow } from "@/actions/collections";
import { DEFAULT_BOARD_LAYOUT } from "@/lib/collections/board";
import { buildReceivablesExcel } from "@/lib/collections/receivables-excel";
import {
  boardExportFilename,
  buildBoardPdfHtml,
  groupBoardRows,
  resolveBoardExportRange,
} from "@/lib/collections/board-export";

function row(over: Partial<ReceivableListRow>): ReceivableListRow {
  return {
    id: "r1",
    referenceNo: "RCV-1",
    partyName: "Alpha <Traders>",
    partyType: "company",
    status: "pending",
    cadence: "once",
    invoiceDate: "2026-11-10",
    dueDate: "2026-11-20",
    amountTotal: 1000,
    amountPaid: 250,
    outstanding: 750,
    overdue: false,
    invoiceCount: 1,
    invoices: [],
    lastDispatch: null,
    assignedToName: "",
    contactName: "",
    contactEmail: "a@b.pk",
    contactPhone: "+923001234567",
    taxId: "",
    description: "Service",
    boardStage: null,
    source: null,
    sourceDocumentId: null,
    ...over,
  } as unknown as ReceivableListRow;
}

describe("resolveBoardExportRange", () => {
  const today = "2026-11-24";
  it("till now has no bounds", () => {
    const r = resolveBoardExportRange("all", {}, today);
    expect(r.ok && r.range.from).toBeNull();
    expect(r.ok && r.range.to).toBeNull();
  });
  it("this month starts on the 1st", () => {
    const r = resolveBoardExportRange("this_month", {}, today);
    expect(r.ok && r.range).toMatchObject({ from: "2026-11-01", to: today });
  });
  it("last month crosses the year boundary", () => {
    const r = resolveBoardExportRange("last_month", {}, "2026-01-15");
    expect(r.ok && r.range).toMatchObject({ from: "2025-12-01", to: "2025-12-31" });
  });
  it("last 30 days is inclusive", () => {
    const r = resolveBoardExportRange("last_30", {}, today);
    expect(r.ok && r.range).toMatchObject({ from: "2026-10-26", to: today });
  });
  it("rejects a backwards or incomplete custom range", () => {
    expect(resolveBoardExportRange("custom", { from: "2026-11-10", to: "2026-11-01" }, today).ok).toBe(false);
    expect(resolveBoardExportRange("custom", { from: "2026-11-10" }, today).ok).toBe(false);
    expect(resolveBoardExportRange("custom", { from: "2026-11-01", to: "2026-11-10" }, today).ok).toBe(true);
  });
});

describe("board export", () => {
  const range = { from: "2026-11-01", to: "2026-11-30", label: "Nov" };
  const rows = [
    row({ id: "a" }),
    row({ id: "b", invoiceDate: "2026-09-01", dueDate: "2026-09-10" }),
    row({ id: "c", status: "written_off" }),
  ];

  it("filters by invoice date and drops rows that are not on the board", () => {
    const groups = groupBoardRows(rows, DEFAULT_BOARD_LAYOUT, range);
    expect(groups.flatMap((g) => g.rows.map((r) => r.id))).toEqual(["a"]);
    expect(groups[0]!.outstanding).toBe(750);
  });

  it("names the file after the board and the date", () => {
    expect(boardExportFilename("xlsx", "2026-11-24")).toBe("Collection_Board_2026-11-24.xlsx");
    expect(boardExportFilename("pdf", "2026-11-24")).toBe("Collection_Board_2026-11-24.pdf");
  });

  it("escapes party names in the PDF html", () => {
    const html = buildBoardPdfHtml(groupBoardRows(rows, DEFAULT_BOARD_LAYOUT, range), {
      companyName: "Co",
      timelineLabel: "Nov",
      generatedAt: "now",
    });
    expect(html).toContain("Alpha &lt;Traders&gt;");
    expect(html).not.toContain("<Traders>");
  });

  it("builds a workbook with a summary sheet and one sheet per column", async () => {
    const three = [
      row({ id: "a", status: "pending" }),
      row({ id: "b", status: "sent" }),
      row({ id: "c", status: "sent" }),
    ];
    const groups = groupBoardRows(three, DEFAULT_BOARD_LAYOUT, { from: null, to: null, label: "all" });
    const buffer = await buildReceivablesExcel(groups.flatMap((g) => g.rows), {
      companyName: "Co",
      scope: "all",
      filter: {},
      generatedAt: "now",
      title: "Collection Board",
      stageSheets: [
        ...groups.map((g) => ({ label: g.label, rows: g.rows })),
        { label: "Pending", rows: [] },
        { label: "A/B: very long column name that exceeds the limit", rows: [] },
      ],
      summary: groups.map((g) => ({ label: g.label, count: g.rows.length, amount: g.amount, paid: g.paid, outstanding: g.outstanding })),
    });
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    const names = wb.worksheets.map((sheet) => sheet.name);
    expect(names[0]).toBe("Summary");
    expect(names).toContain("Sent");
    expect(names).toContain("Pending (2)");
    expect(new Set(names.map((n) => n.toLowerCase())).size).toBe(names.length);
    expect(names.every((n) => n.length <= 31 && !/[\/?*:[]]/.test(n))).toBe(true);
    expect(wb.getWorksheet("Sent")!.getRow(8).getCell(1).value).toBe("RCV-1");
  });

  it("includes paid and unpaid sent invoices in Invoices Sent export without double-counting the PDF summary", () => {
    const layout = {
      columns: [{ key: "c_iupyob", label: "Invoices Sent", hidden: false }, ...DEFAULT_BOARD_LAYOUT.columns],
      removedBuiltIns: [],
    };
    const items = [
      row({ id: "s1", status: "sent", amountTotal: 5000, amountPaid: 0, outstanding: 5000, invoiceSent: true }),
      row({ id: "p1", status: "paid", amountTotal: 7000, amountPaid: 7000, outstanding: 0, invoiceSent: true }),
      row({ id: "u1", status: "pending", amountTotal: 3000, amountPaid: 0, outstanding: 3000, invoiceSent: false }),
    ];
    const groups = groupBoardRows(items, layout, { from: null, to: null, label: "all" });
    const sentGroup = groups.find((g) => g.key === "c_iupyob");
    expect(sentGroup?.rows.map((r) => r.id)).toEqual(["s1", "p1"]);
    expect(sentGroup?.amount).toBe(12000);
    expect(sentGroup?.outstanding).toBe(5000);

    const html = buildBoardPdfHtml(groups, { companyName: "Co", timelineLabel: "All", generatedAt: "now" });
    expect(html).toContain("Total Rs 12,000.00 · Outstanding Rs 5,000.00");
    // Grand total in summary footer uses unique rows (5000 + 7000 + 3000 = 15000), not 27000.
    expect(html).toContain("<tfoot><tr><td>Total</td><td class=\"n\">3</td><td class=\"n\">15,000.00</td>");
  });
});
