import { describe, expect, it } from "vitest";
import { serializeCsv } from "@/lib/csv/tabular-file";
import {
  assertCsvImportTokenPayload,
  csvImportBatchSettingKey,
  DOCUMENT_LINE_CSV_HEADERS,
  parseDocumentCsvImport,
  summarizeDocumentCsvReady,
  validateImportHeaders,
  type DocumentCsvImportContext,
} from "@/lib/document-csv/import";
import { DOCUMENT_LINE_EXPORT_HEADERS } from "@/lib/document-csv/export";

const party = {
  id: "p1",
  kind: "customer" as const,
  name: "Acme Traders",
  ntn: "1234567-8",
  cnic: "",
  registrationType: "Registered",
};

const item = { id: "i1", sku: "FAN", name: "Ceiling Fan" };

const context: DocumentCsvImportContext = {
  parties: [party],
  items: [item],
};

function csv(rows: string[][]) {
  return serializeCsv([...DOCUMENT_LINE_CSV_HEADERS], rows);
}

function baseRow(overrides: Partial<Record<(typeof DOCUMENT_LINE_CSV_HEADERS)[number], string>> = {}) {
  const defaults: Record<(typeof DOCUMENT_LINE_CSV_HEADERS)[number], string> = {
    "Document number": "DOC-1",
    Date: "2026-01-15",
    "Party name": "Acme Traders",
    "Party NTN": "1234567-8",
    Notes: "",
    "PO number": "",
    "Delivery challan": "",
    "Document discount": "0",
    Status: "draft",
    "FBR status": "",
    "FBR invoice no": "",
    "Line no": "",
    SKU: "FAN",
    "Item name": "Ceiling Fan",
    "HS code": "8414.5100",
    Unit: "pcs",
    Qty: "2",
    Rate: "1000",
    "Tax %": "18",
    "Sale type": "",
  };
  return DOCUMENT_LINE_CSV_HEADERS.map((header) => overrides[header] ?? defaults[header]);
}

describe("parseDocumentCsvImport", () => {
  it("summarizeDocumentCsvReady maps party name and line count", () => {
    const text = csv([
      baseRow({ "Document number": "G1", "PO number": "PO-9" }),
      baseRow({ "Document number": "G1", "PO number": "PO-9" }),
    ]);
    const result = parseDocumentCsvImport("sale_quotation", text, context);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.readyCount).toBe(1);
    const summaries = summarizeDocumentCsvReady(result.ready, context);
    expect(summaries).toEqual([
      {
        groupKey: "G1",
        date: "2026-01-15",
        partyName: "Acme Traders",
        lineCount: 2,
        poNo: "PO-9",
      },
    ]);
  });

  it("skips a header-mismatch group and keeps the other ready", () => {
    const text = csv([
      baseRow({ "Document number": "G1", Notes: "A" }),
      baseRow({ "Document number": "G2", Notes: "B" }),
      baseRow({ "Document number": "G2", Notes: "Different" }),
    ]);
    const result = parseDocumentCsvImport("sale_quotation", text, context);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.readyCount).toBe(1);
    expect(result.ready[0]?.groupKey).toBe("G1");
    expect(result.skipped).toEqual([{ groupKey: "G2", reason: "header_mismatch" }]);
  });

  it("skips a group when the party cannot be resolved", () => {
    const text = csv([baseRow({ "Party NTN": "9999999-9" })]);
    const result = parseDocumentCsvImport("sale_invoice", text, context);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.readyCount).toBe(0);
    expect(result.skipped[0]).toMatchObject({ reason: "party" });
  });

  it("skips a group when an item cannot be resolved", () => {
    const text = csv([baseRow({ SKU: "MISSING", "Item name": "Ghost item" })]);
    const result = parseDocumentCsvImport("sale_order", text, context);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.skipped[0]).toMatchObject({ reason: "item" });
  });

  it("forces tax 0 for Exempt Goods on sale documents", () => {
    const text = csv([
      baseRow({ "Tax %": "18", "Sale type": "Exempt Goods" }),
    ]);
    const result = parseDocumentCsvImport("sale_invoice", text, context);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.ready[0]?.input.lines[0]?.taxRate).toBe(0);
  });

  it("passes HS through normalizeFbrHsCode without item-name lookup", () => {
    const text = csv([baseRow({ "HS code": "8414.5100", "Item name": "Unrelated label" })]);
    const result = parseDocumentCsvImport("sale_quotation", text, context);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.ready[0]?.input.lines[0]?.hsCode).toBe("8414.5100");
  });

  it("keeps pcs and maps kilogram to kg", () => {
    const pcs = parseDocumentCsvImport("sale_quotation", csv([baseRow({ Unit: "pcs" })]), context);
    const kg = parseDocumentCsvImport(
      "sale_quotation",
      csv([baseRow({ Unit: "kilogram" })]),
      context,
    );
    expect(pcs.ok && pcs.ready[0]?.input.lines[0]?.uomCode).toBe("pcs");
    expect(kg.ok && kg.ready[0]?.input.lines[0]?.uomCode).toBe("kg");
  });

  it("rejects a long unit that normalizes to a non-allowed code", () => {
    const result = parseDocumentCsvImport(
      "purchase_order",
      csv([
        baseRow({
          Unit: "rand",
          "Party NTN": "1234567-8",
          "Party name": "Acme Traders",
        }),
      ]),
      {
        parties: [{ ...party, kind: "vendor" }],
        items: [item],
      },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.skipped[0]).toMatchObject({ reason: "unit" });
  });

  it("builds save payloads without id or scenario fields", () => {
    const result = parseDocumentCsvImport("sale_invoice", csv([baseRow()]), context);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const input = result.ready[0]?.input;
    expect(input).toBeDefined();
    expect("id" in (input as object)).toBe(false);
    expect("scenarioId" in (input as object)).toBe(false);
    expect("fbrEnvironment" in (input as object)).toBe(false);
    expect("sourceImportId" in (input as object)).toBe(false);
    expect(input?.action).toBe("draft");
  });

  it("groups by file document number and does not assign that number to save input", () => {
    const result = parseDocumentCsvImport(
      "sale_quotation",
      csv([baseRow({ "Document number": "USER-999" })]),
      context,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.ready[0]?.groupKey).toBe("USER-999");
    expect("number" in (result.ready[0]?.input as object)).toBe(false);
  });

  it("stores document discount zero explicitly", () => {
    const result = parseDocumentCsvImport(
      "sale_quotation",
      csv([baseRow({ "Document discount": "0" })]),
      context,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.ready[0]?.input.discount).toBe(0);
  });

  it("accepts legacy 20-column import headers but not slim line-export headers", () => {
    expect(validateImportHeaders([...DOCUMENT_LINE_CSV_HEADERS], "sale_invoice")).toBe(true);
    expect(validateImportHeaders([...DOCUMENT_LINE_EXPORT_HEADERS], "sale_invoice")).toBe(false);
    expect(validateImportHeaders([...DOCUMENT_LINE_EXPORT_HEADERS], "purchase_invoice")).toBe(
      false,
    );
  });

  it("imports a legacy 37-column export-shaped file with extra columns ignored", () => {
    const legacyExportHeaders = [
      "Document number",
      "Date",
      "Party name",
      "Party name Urdu",
      "Party registration",
      "Party NTN",
      "Party CNIC",
      "Party STRN",
      "Party address",
      "Location",
      "PO number",
      "Delivery challan",
      "Print template",
      "Tax on",
      "Notes",
      "Document discount",
      "Status",
      "FBR status",
      "FBR invoice no",
      "Subtotal ex ST",
      "Sales tax",
      "Further tax",
      "Grand total",
      "Line no",
      "SKU",
      "Item name",
      "Item name Urdu",
      "HS code",
      "Unit",
      "Qty",
      "Rate",
      "Tax %",
      "Sale type",
      "Value ex ST",
      "Line sales tax",
      "Line further tax",
      "Line total",
    ] as const;
    const defaults: Record<string, string> = {
      "Document number": "DOC-1",
      Date: "2026-01-15",
      "Party name": "Acme Traders",
      "Party name Urdu": "ignored",
      "Party registration": "Registered",
      "Party NTN": "1234567-8",
      "Party CNIC": "",
      "Party STRN": "",
      "Party address": "Addr",
      Location: "Main",
      "PO number": "",
      "Delivery challan": "",
      "Print template": "Custom",
      "Tax on": "Yes",
      Notes: "",
      "Document discount": "0",
      Status: "posted",
      "FBR status": "fiscalized",
      "FBR invoice no": "FBR-1",
      "Subtotal ex ST": "2000",
      "Sales tax": "360",
      "Further tax": "0",
      "Grand total": "2360",
      "Line no": "",
      SKU: "FAN",
      "Item name": "Ceiling Fan",
      "Item name Urdu": "",
      "HS code": "8414.5100",
      Unit: "pcs",
      Qty: "2",
      Rate: "1000",
      "Tax %": "18",
      "Sale type": "",
      "Value ex ST": "2000",
      "Line sales tax": "360",
      "Line further tax": "0",
      "Line total": "2360",
    };
    const row = legacyExportHeaders.map((header) => defaults[header] ?? "");
    const text = serializeCsv([...legacyExportHeaders], [row]);
    const result = parseDocumentCsvImport("sale_invoice", text, context);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.readyCount).toBe(1);
    expect(result.ready[0]?.input.discount).toBe(0);
    expect(result.ready[0]?.input.lines[0]?.qty).toBe(2);
    expect(result.ready[0]?.input.taxOn).toBe(true);
  });

  it("clears sale type on purchase documents", () => {
    const vendorContext: DocumentCsvImportContext = {
      parties: [{ ...party, id: "v1", kind: "vendor" }],
      items: [item],
    };
    const result = parseDocumentCsvImport(
      "purchase_invoice",
      csv([
        baseRow({
          "Party name": "Acme Traders",
          "Party NTN": "1234567-8",
          "Sale type": "Goods at Standard Rate (default)",
        }),
      ]),
      vendorContext,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.ready[0]?.input.lines[0]?.saleType).toBe("");
  });
});

describe("csv import token guard", () => {
  it("describes replay via batch setting key without implying a second save payload", () => {
    const batchId = "batch-123";
    expect(csvImportBatchSettingKey(batchId)).toBe("csv_import_batch_batch-123");
    const payload = {
      v: 1 as const,
      kind: "sale_invoice" as const,
      batchId,
      tenantId: "t1",
      userId: "u1",
      sha256: "abc",
      expiresAt: Date.now() + 60_000,
    };
    expect(() =>
      assertCsvImportTokenPayload(payload, {
        kind: "sale_invoice",
        tenantId: "t1",
        userId: "u1",
        sha256: "abc",
      }),
    ).not.toThrow();
    expect(() =>
      assertCsvImportTokenPayload(payload, {
        kind: "sale_invoice",
        tenantId: "t1",
        userId: "u1",
        sha256: "different",
      }),
    ).toThrow(/Invalid import preview/);
  });
});
