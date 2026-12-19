import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { excelBufferToCsvText, excelCellToText, isExcelFileName } from "@/lib/csv/spreadsheet-to-csv";
import { parseCsv } from "@/lib/csv/tabular-file";
import { collectionsImportTemplateHeaders, parseCollectionsImportCsv } from "@/lib/collections/csv";
import { recurringPlansImportTemplateHeaders } from "@/lib/collections/recurring/import-csv";

async function workbookBuffer(build: (sheet: ExcelJS.Worksheet) => void): Promise<ArrayBuffer> {
  const workbook = new ExcelJS.Workbook();
  build(workbook.addWorksheet("Sheet1"));
  const buffer = await workbook.xlsx.writeBuffer();
  return buffer as unknown as ArrayBuffer;
}

describe("isExcelFileName", () => {
  it("accepts .xlsx in any letter case and rejects other types", () => {
    expect(isExcelFileName("clients.xlsx")).toBe(true);
    expect(isExcelFileName("Items.XLSX")).toBe(true);
    expect(isExcelFileName("clients.xls")).toBe(false);
    expect(isExcelFileName("clients.csv")).toBe(false);
  });
});

describe("excelCellToText", () => {
  it("reads formula results, rich text, hyperlinks and dates as plain text", () => {
    expect(excelCellToText({ formula: "1+2", result: 3 })).toBe("3");
    expect(excelCellToText({ richText: [{ text: "Ali " }, { text: "Khan" }] })).toBe("Ali Khan");
    expect(excelCellToText({ text: "Site", hyperlink: "https://example.com" })).toBe("Site");
    expect(excelCellToText(new Date(Date.UTC(2026, 0, 15)))).toBe("2026-01-15");
    expect(excelCellToText({ error: "#N/A" })).toBe("");
    expect(excelCellToText(null)).toBe("");
  });
});

describe("excelBufferToCsvText", () => {
  it("turns a client sheet into CSV that the existing parser reads back", async () => {
    const buffer = await workbookBuffer((sheet) => {
      sheet.addRow(["Name", "NTN", "CNIC", "Province", "Address"]);
      sheet.addRow(["Example, Customer A", "1234567-8", 3520212345671, "Punjab", 'Plot 4 "Main" Road']);
      sheet.addRow(["", "", "", "", ""]);
      sheet.addRow(["Example Customer B", null, null, "Sindh", { formula: "CONCATENATE(\"Karachi\")", result: "Karachi" }]);
    });

    const result = await excelBufferToCsvText(buffer);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const parsed = parseCsv(result.text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.headers).toEqual(["Name", "NTN", "CNIC", "Province", "Address"]);
    expect(parsed.rows).toEqual([
      ["Example, Customer A", "1234567-8", "3520212345671", "Punjab", 'Plot 4 "Main" Road'],
      ["Example Customer B", "", "", "Sindh", "Karachi"],
    ]);
  });

  it("keeps the rate column for item sheets, including thousands separators", async () => {
    const buffer = await workbookBuffer((sheet) => {
      sheet.addRow(["SKU", "Item details", "Rate"]);
      sheet.addRow(["SKU-001", "Example product A", 1000]);
      const rate = sheet.addRow(["SKU-002", "Example product B", 2500]);
      rate.getCell(3).numFmt = "#,##0";
      sheet.addRow(["", "Example product C (auto SKU)", "2,500"]);
    });

    const result = await excelBufferToCsvText(buffer);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const parsed = parseCsv(result.text);
    expect(parsed.ok && parsed.rows).toEqual([
      ["SKU-001", "Example product A", "1000"],
      ["SKU-002", "Example product B", "2500"],
      ["", "Example product C (auto SKU)", "2,500"],
    ]);
  });

  it("reports an empty workbook", async () => {
    const buffer = await workbookBuffer((sheet) => {
      sheet.addRow(["", ""]);
    });
    expect(await excelBufferToCsvText(buffer)).toEqual({ ok: false, reason: "empty" });
  });

  it("reports bytes that are not a workbook", async () => {
    const garbage = new TextEncoder().encode("this is not a spreadsheet").buffer as ArrayBuffer;
    expect(await excelBufferToCsvText(garbage)).toEqual({ ok: false, reason: "invalid" });
  });
});

describe("Excel uploads for receivables and recurring plans", () => {
  it("parses a receivables sheet with the collections parser", async () => {
    const headers = collectionsImportTemplateHeaders();
    const buffer = await workbookBuffer((sheet) => {
      sheet.addRow(headers);
      const values = headers.map((header) => {
        if (/party name/i.test(header)) return "Alpha Traders (Pvt) Ltd";
        if (/amount/i.test(header)) return 250000;
        return "";
      });
      sheet.addRow(values);
    });

    const result = await excelBufferToCsvText(buffer);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const parsed = parseCollectionsImportCsv(result.text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.mapping).toContain("party_name");
    expect(parsed.mapping).toContain("amount");
    const partyColumn = parsed.mapping.indexOf("party_name");
    const amountColumn = parsed.mapping.indexOf("amount");
    expect(parsed.rows[0]?.[partyColumn]).toBe("Alpha Traders (Pvt) Ltd");
    expect(parsed.rows[0]?.[amountColumn]).toBe("250000");
  });

  it("keeps the recurring-plan headers and values for the server parser", async () => {
    const headers = recurringPlansImportTemplateHeaders();
    const buffer = await workbookBuffer((sheet) => {
      sheet.addRow(headers);
      sheet.addRow(headers.map((header) => (/customer name/i.test(header) ? "Alpha Traders (Pvt) Ltd" : "")));
    });

    const result = await excelBufferToCsvText(buffer);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const parsed = parseCsv(result.text);
    expect(parsed.ok && parsed.headers).toEqual(headers);
    expect(parsed.ok && parsed.rows[0]?.[headers.findIndex((h) => /customer name/i.test(h))]).toBe(
      "Alpha Traders (Pvt) Ltd",
    );
  });
});
