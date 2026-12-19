import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import type { ReceivableListRow } from "@/actions/collections";
import { buildReceivablesExcel, describeReceivablesFilter } from "@/lib/collections/receivables-excel";

function row(overrides: Partial<ReceivableListRow>): ReceivableListRow {
  return {
    id: "r1",
    tenantId: "t",
    referenceNo: "PC-0001",
    partyType: "company",
    partyId: null,
    partyName: "Acme Traders",
    contactName: "Ali",
    contactEmail: "ali@acme.test",
    contactPhone: "+923001234567",
    description: "Professional fee",
    projectRef: "",
    workDate: null,
    invoiceDate: "2026-10-01",
    taxId: "1234567",
    dueDate: "2026-10-15",
    currency: "PKR",
    amountTotal: 10000,
    amountPaid: 2500,
    taxRate: 0,
    taxAmount: 0,
    status: "pending",
    boardPosition: 0,
    assignedTo: null,
    createdBy: null,
    source: "manual",
    importBatchId: null,
    notes: "",
    tags: "",
    cadence: "once",
    createdAt: "2026-10-01T00:00:00Z",
    updatedAt: "2026-10-01T00:00:00Z",
    deletedAt: null,
    parentId: null,
    outstanding: 7500,
    overdue: true,
    invoiceCount: 1,
    invoices: [],
    lastDispatch: { channel: "whatsapp", status: "delivered", sentAt: "2026-10-16T05:00:00Z" },
    assignedToName: "Sara",
    ...overrides,
  } as unknown as ReceivableListRow;
}

describe("buildReceivablesExcel", () => {
  it("writes a titled, frozen, filterable sheet with one line per receivable and a SUM totals row", async () => {
    const rows = [
      row({}),
      row({ id: "r2", referenceNo: "PC-0002", partyName: "Beta Co", amountTotal: 5000, amountPaid: 0, outstanding: 5000, overdue: false, dueDate: "2026-12-01", lastDispatch: null, cadence: "monthly" }),
    ];
    const buffer = await buildReceivablesExcel(rows, {
      companyName: "M Aslam Bhatti and Company",
      scope: "all",
      filter: { statuses: ["pending"], overdueOnly: false },
      generatedAt: "07 Nov 2026, 10:00 PKT",
    });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as Parameters<ExcelJS.Workbook["xlsx"]["load"]>[0]);
    const ws = wb.getWorksheet("Pending Cash");
    expect(ws).toBeDefined();
    expect(ws!.getCell("A1").value).toBe("Pending Cash List");
    expect(ws!.getCell("A2").value).toBe("M Aslam Bhatti and Company");
    expect(String(ws!.getCell("A3").value)).toContain("All filtered records (2)");
    expect(String(ws!.getCell("A4").value)).toContain("Status: Pending");

    // Header on row 7, data from row 8.
    expect(ws!.getCell("A7").value).toBe("Reference");
    expect(ws!.getCell("A8").value).toBe("PC-0001");
    expect(ws!.getCell("B9").value).toBe("Beta Co");
    expect(ws!.getCell("F8").value).toBe("0300 1234567");
    expect(ws!.getCell("K8").value).toBe("Pending");
    expect(ws!.getCell("L9").value).toBe("Monthly");
    expect(Number(ws!.getCell("M8").value)).toBeGreaterThan(0); // overdue row shows a day count
    expect(ws!.getCell("M9").value).toBe(0); // not overdue

    // Totals row is row 10 with SUM formulas over the data rows.
    expect(ws!.getCell("A10").value).toBe("Total (2)");
    const amountTotal = ws!.getCell("O10").value as { formula: string; result: number };
    expect(amountTotal.formula).toBe("SUM(O8:O9)");
    expect(amountTotal.result).toBe(15000);
    const outstanding = ws!.getCell("Q10").value as { formula: string; result: number };
    expect(outstanding.result).toBe(12500);

    expect(ws!.views?.[0]?.state).toBe("frozen");
    expect((ws!.views?.[0] as { ySplit?: number } | undefined)?.ySplit).toBe(7);
    expect(ws!.autoFilter).toBeTruthy();
  });

  it("labels a selection export and writes the selected count", async () => {
    const buffer = await buildReceivablesExcel([row({})], {
      companyName: "Co",
      scope: "selected",
      filter: {},
      generatedAt: "now",
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as Parameters<ExcelJS.Workbook["xlsx"]["load"]>[0]);
    expect(String(wb.getWorksheet("Pending Cash")!.getCell("A3").value)).toContain("Selected records (1)");
  });
});

describe("describeReceivablesFilter", () => {
  it("summarises active filters in plain English", () => {
    expect(describeReceivablesFilter({})).toBe("None (all records)");
    expect(describeReceivablesFilter({ q: "acme", overdueOnly: true, ageing: "31-60" }))
      .toBe("Search: acme · Overdue only · Ageing: 31–60 days");
    expect(describeReceivablesFilter({ awaitingPaymentOnly: true, from: "2026-01-01" }))
      .toBe("Awaiting payment · Due from 2026-01-01");
  });
});
