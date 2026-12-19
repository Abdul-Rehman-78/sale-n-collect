import { describe, expect, it } from "vitest";
import { parseCsv } from "@/lib/csv/tabular-file";
import { lineTotals } from "@/lib/document-totals";
import { PURCHASE_IMPORT_TYPES, SALE_IMPORT_TYPES } from "@/lib/purchase-import/constants";
import { parseSaleInvoiceSheet, SALE_INVOICE_SHEET_HEADERS, salesSheetTemplateConfig } from "./spreadsheet";

const headers = [...SALE_INVOICE_SHEET_HEADERS];

function row(values: Record<string, string>) {
  return headers.map((header) => values[header] ?? "");
}

describe("sale invoice spreadsheet", () => {
  it("keeps one invoice line and ignores the sample row", () => {
    const result = parseSaleInvoiceSheet(headers, [
      row({
        "Customer name": "Example customer",
        "Customer NTN": "1234567",
        "Invoice date": "2026-10-24",
        "Item name": "Example item",
        Qty: "1",
        Rate: "1000",
      }),
      row({
        "Customer name": "Acme Traders",
        "Customer NTN": "2046004",
        "Invoice date": "24/10/2026",
        "Item name": "Brass valve",
        SKU: "BV-1",
        "HS code": "8481.8090",
        Unit: "pcs",
        Qty: "2",
        Rate: "1,500",
        "PO number": "PO-1",
        "Delivery challan": "DC-9",
      }),
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.skipped).toEqual([{ row: 2, message: "Sample row was left in the file." }]);
    expect(result.invoices).toHaveLength(1);
    expect(result.invoices[0]).toMatchObject({
      customerName: "Acme Traders",
      ntn: "2046004",
      date: "2026-10-24",
      poNo: "PO-1",
    });
    expect(result.invoices[0]?.lines).toEqual([
      expect.objectContaining({ itemName: "Brass valve", sku: "BV-1", qty: 2, rate: 1500, taxRate: 18 }),
    ]);
  });

  it("puts a second item on the same row and a later row with the same NTN onto one invoice", () => {
    const result = parseSaleInvoiceSheet(headers, [
      row({
        "Customer name": "Acme Traders",
        "Customer NTN": "2046004",
        "Invoice date": "2026-10-24",
        "Item name": "Brass valve | Copper pipe",
        Qty: "2 | 1",
        Rate: "1500 | 800",
        "Item name 2": "Washer",
        "Qty 2": "4",
        "Rate 2": "20",
      }),
      row({
        "Customer NTN": "2046004",
        "Item name": "Gasket",
        Qty: "3",
        Rate: "90",
      }),
      row({
        "Customer name": "Acme Traders",
        "Customer NTN": "2046004",
        "Invoice date": "2026-10-25",
        "Item name": "Next day item",
        Qty: "1",
        Rate: "10",
      }),
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.invoices).toHaveLength(2);
    expect(result.invoices[0]?.lines.map((line) => line.itemName)).toEqual([
      "Brass valve",
      "Copper pipe",
      "Washer",
      "Gasket",
    ]);
    expect(result.invoices[1]?.lines.map((line) => line.itemName)).toEqual(["Next day item"]);
    expect(result.sheetRows.map((row) => row.invoiceIndex)).toEqual([0, 0, 1]);
    expect(result.invoices[0]?.sourceRows).toEqual([2, 3]);
  });

  it("keeps repeated SKU as separate lines on one invoice", () => {
    const result = parseSaleInvoiceSheet(headers, [
      row({
        "Customer name": "QA Duplicate Buyer",
        "Customer NTN": "7654321",
        "Invoice date": "2026-10-23",
        "Item name": "QA Repeated Item",
        SKU: "QA-REP-A",
        Unit: "pcs",
        Qty: "1",
        Rate: "100",
        "Tax %": "18",
        "Item name 2": "QA Repeated Item",
        "SKU 2": "QA-REP-A",
        "Unit 2": "pcs",
        "Qty 2": "2",
        "Rate 2": "200",
        "Tax % 2": "0",
        Discount: "0",
      }),
      row({
        "Item name": "QA Repeated Item",
        SKU: "QA-REP-A",
        Unit: "pcs",
        Qty: "3",
        Rate: "100",
        "Tax %": "18",
      }),
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.invoices).toHaveLength(1);
    expect(result.invoices[0]?.sourceRows).toEqual([2, 3]);
    expect(result.invoices[0]?.lines).toEqual([
      expect.objectContaining({ qty: 1, rate: 100, taxRate: 18 }),
      expect.objectContaining({ qty: 2, rate: 200, taxRate: 0 }),
      expect.objectContaining({ qty: 3, rate: 100, taxRate: 18 }),
    ]);
    const totals = lineTotals(
      result.invoices[0]!.lines.map((line) => ({
        qty: line.qty,
        rate: line.rate,
        taxRate: line.taxRate,
        discount: 0,
      })),
      true,
      0,
    );
    expect(totals).toMatchObject({ subtotal: 800, salesTax: 72, grandTotal: 872 });
  });

  it("rejects a file that is missing the template columns", () => {
    expect(parseSaleInvoiceSheet(["Name"], [["Acme"]])).toMatchObject({
      ok: false,
      message: expect.stringContaining("Customer name"),
    });
  });

  it("rejects a second Qty column that is not numbered as another item", () => {
    const ambiguous = [...headers];
    ambiguous.push("Qty");
    const result = parseSaleInvoiceSheet(ambiguous, [row({ "Customer name": "Acme", "Invoice date": "2026-10-24", "Item name": "Bolt", Qty: "1", Rate: "10" })]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toContain("repeated");
  });

  it("keeps a semicolon inside one item name", () => {
    const result = parseSaleInvoiceSheet(headers, [
      row({
        "Customer name": "Acme Traders",
        "Invoice date": "2026-10-24",
        "Item name": "Bolt; washer",
        Qty: "1",
        Rate: "10",
      }),
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.invoices[0]?.lines).toEqual([
      expect.objectContaining({ itemName: "Bolt; washer", qty: 1, rate: 10 }),
    ]);
  });

  it("parses Date and Document date columns for non-invoice sales documents", () => {
    const orderHeaders = SALE_INVOICE_SHEET_HEADERS.map((h) => (h === "Invoice date" ? "Date" : h));
    const orderResult = parseSaleInvoiceSheet(orderHeaders, [
      orderHeaders.map((h) =>
        h === "Customer name"
          ? "Acme Traders"
          : h === "Date"
            ? "2026-10-24"
            : h === "Item name"
              ? "Valve"
              : h === "Qty"
                ? "2"
                : h === "Rate"
                  ? "500"
                  : "",
      ),
    ]);
    expect(orderResult.ok).toBe(true);
    if (orderResult.ok) {
      expect(orderResult.invoices[0]?.date).toBe("2026-10-24");
    }

    const docDateHeaders = SALE_INVOICE_SHEET_HEADERS.map((h) => (h === "Invoice date" ? "Document date" : h));
    const docDateResult = parseSaleInvoiceSheet(docDateHeaders, [
      docDateHeaders.map((h) =>
        h === "Customer name"
          ? "Acme Traders"
          : h === "Document date"
            ? "2026-10-25"
            : h === "Item name"
              ? "Pipe"
              : h === "Qty"
                ? "3"
                : h === "Rate"
                  ? "200"
                  : "",
      ),
    ]);
    expect(docDateResult.ok).toBe(true);
    if (docDateResult.ok) {
      expect(docDateResult.invoices[0]?.date).toBe("2026-10-25");
    }
  });

  it("builds valid template configs for all four sales document types", () => {
    for (const type of SALE_IMPORT_TYPES) {
      const config = salesSheetTemplateConfig(type.value);
      expect(config.filename).toBe(`${type.value.replace(/_/g, "-")}-import-template.csv`);
      expect(config.headers).toHaveLength(SALE_INVOICE_SHEET_HEADERS.length);
      expect(config.requiredHeaders).toContain("Customer name");
      expect(config.requiredHeaders).toContain(type.value === "sale_invoice" ? "Invoice date" : "Date");
      const csvParsed = parseCsv(config.csv);
      expect(csvParsed.ok).toBe(true);
      if (!csvParsed.ok) continue;
      const parsed = parseSaleInvoiceSheet(csvParsed.headers, csvParsed.rows);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.invoices).toHaveLength(0);
      expect(parsed.skipped).toHaveLength(2);
    }
  });

  it("builds valid template configs and parses vendor headers for all three purchase document types", () => {
    for (const type of PURCHASE_IMPORT_TYPES) {
      const config = salesSheetTemplateConfig(type.value);
      expect(config.filename).toBe(`${type.value.replace(/_/g, "-")}-import-template.csv`);
      expect(config.headers).toContain("Vendor name");
      expect(config.headers).toContain("Vendor NTN");
      expect(config.headers).toContain("Date");
      expect(config.requiredHeaders).toContain("Vendor name");
      expect(config.requiredHeaders).toContain("Date");

      const csvParsed = parseCsv(config.csv);
      expect(csvParsed.ok).toBe(true);
      if (!csvParsed.ok) continue;
      const parsed = parseSaleInvoiceSheet(csvParsed.headers, csvParsed.rows);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.invoices).toHaveLength(0);
      expect(parsed.skipped).toHaveLength(2);
    }

    const vendorHeaders = ["Vendor name", "Vendor NTN", "Bill date", "Item name", "Qty", "Rate"];
    const vendorParsed = parseSaleInvoiceSheet(vendorHeaders, [
      ["Airflow Co", "4410876", "2026-11-04", "Industrial fan", "3", "12000"],
    ]);
    expect(vendorParsed.ok).toBe(true);
    if (vendorParsed.ok) {
      expect(vendorParsed.invoices).toHaveLength(1);
      expect(vendorParsed.invoices[0]).toMatchObject({
        customerName: "Airflow Co",
        ntn: "4410876",
        date: "2026-11-04",
      });
    }
  });
});
