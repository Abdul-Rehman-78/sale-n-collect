import { describe, expect, it } from "vitest";
import { parseCsv } from "@/lib/csv/tabular-file";
import type { Document, DocumentLine, Party } from "@/types/database";
import {
  assertDocumentLineExportVolume,
  buildDocumentLineCsvRows,
  DOCUMENT_LINE_EXPORT_HEADERS,
  documentLineExportFilename,
  FORBIDDEN_DOCUMENT_EXPORT_KEYS,
  isDocumentLineExportType,
  partyBlockForExport,
  serializeDocumentLineExportCsv,
} from "./export";

function doc(partial: Partial<Document> & Pick<Document, "id" | "number">): Document {
  return {
    tenantId: "t1",
    type: "sale_invoice",
    date: "2026-03-01",
    partyId: "p1",
    locationId: null,
    posCounterId: null,
    jobId: null,
    fyId: null,
    status: "posted",
    fbrStatus: "fiscalized",
    fbrIrn: "IRN-1",
    fbrQrPayload: "qr-secret",
    taxInclusive: true,
    notes: "=SUM(A1:A2)",
    subtotal: 100,
    taxAmount: 18,
    discount: 5,
    grandTotal: 113,
    sourceId: null,
    poNo: "PO-9",
    deliveryChallanNo: "DC-1",
    scenarioId: "SN001",
    invoiceRefNo: "",
    fbrInvoiceNumber: "FBR-99",
    fbrEnvironment: "sandbox",
    cancelled: false,
    createdAt: "2026-03-01T00:00:00Z",
    updatedAt: "2026-03-01T00:00:00Z",
    ...partial,
  };
}

function line(partial: Partial<DocumentLine> & Pick<DocumentLine, "id" | "documentId">): DocumentLine {
  return {
    itemId: "item-1",
    itemCode: "SKU-1",
    description: "Widget",
    uomCode: "pcs",
    qty: 2,
    rate: 50,
    taxRate: 18,
    hsCode: "0101.2100",
    amount: 100,
    saleType: "Goods at Standard Rate (default)",
    sroScheduleNo: "",
    sroItemSerialNo: "",
    furtherTax: 0,
    extraTax: 0,
    fedPayable: 0,
    salesTaxWithheldAtSource: 0,
    fixedNotifiedValueOrRetailPrice: 0,
    discount: 0,
    rateId: "",
    rateDesc: "",
    ...partial,
  };
}

function exportSource(
  d: Document,
  extra: Partial<Parameters<typeof buildDocumentLineCsvRows>[1][0]> = {},
) {
  return {
    ...d,
    partyName: "Buyer",
    partyNameUr: "",
    partyRegistration: "Registered",
    partyNtn: "1234567-8",
    partyCnic: "",
    partyStrn: "",
    partyAddress: "Street 1 · Punjab",
    taxOn: true,
    ...extra,
  };
}

describe("document-csv export", () => {
  it("rejects unknown document types", () => {
    expect(isDocumentLineExportType("delivery_challan")).toBe(false);
    expect(isDocumentLineExportType("sale_invoice")).toBe(true);
  });

  it("uses PREFIX-based filenames", () => {
    expect(documentLineExportFilename("sale_invoice")).toBe("si-lines.csv");
    expect(documentLineExportFilename("goods_receipt")).toBe("grn-lines.csv");
  });

  it("exports 21 columns including party block and line totals", () => {
    expect(DOCUMENT_LINE_EXPORT_HEADERS).toHaveLength(21);
    const party: Party = {
      id: "p1",
      tenantId: "t1",
      kind: "customer",
      name: "Buyer Co",
      nameUr: "خریدار",
      ntn: "1234567-8",
      strn: "STRN-1",
      phone: "",
      address: "Street 1",
      regionId: null,
      registrationType: "Registered",
      cnic: "1000000000000",
      province: "Punjab",
      email: "",
    };
    const block = partyBlockForExport(party);
    expect(block.partyNameUr).toBe("خریدار");
    expect(block.partyAddress).toBe("Street 1 · Punjab");
    expect(block.partyRegistration).toBe("Registered");
  });

  it("repeats header fields and numbers lines for multi-line documents", () => {
    const d = doc({ id: "d1", number: "SI-0100" });
    const source = exportSource(d);
    const lines = new Map<string, DocumentLine[]>([
      [
        "d1",
        [
          line({ id: "l1", documentId: "d1", itemCode: "A" }),
          line({ id: "l2", documentId: "d1", itemCode: "B", description: "Bolt" }),
        ],
      ],
    ]);
    const rows = buildDocumentLineCsvRows("sale_invoice", [source], lines);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveLength(21);
    expect(rows[0]![0]).toBe("SI-0100");
    expect(rows[1]![0]).toBe("SI-0100");
    expect(rows[0]![18]).toBe("Goods at Standard Rate (default)");
    expect(rows[1]![18]).toBe("Goods at Standard Rate (default)");
  });

  it("computes line metrics from qty, rate, and tax on", () => {
    const d = doc({ id: "d1", number: "SI-0101", discount: 0 });
    const source = exportSource(d, { taxOn: true });
    const lines = new Map<string, DocumentLine[]>([
      [d.id, [line({ id: "l1", documentId: d.id, qty: 2, rate: 50, taxRate: 18 })]],
    ]);
    const rows = buildDocumentLineCsvRows("sale_invoice", [source], lines);
    expect(rows[0]![19]).toBe(100);
    expect(rows[0]![20]).toBe(118);
  });

  it("leaves sale type empty on purchase documents", () => {
    const d = doc({ id: "d2", number: "PI-0001", type: "purchase_invoice" });
    const source = exportSource(d, { partyName: "Vendor" });
    const lines = new Map<string, DocumentLine[]>([
      [d.id, [line({ id: "l3", documentId: d.id, saleType: "Should not export" })]],
    ]);
    const rows = buildDocumentLineCsvRows("purchase_invoice", [source], lines);
    expect(rows[0]![18]).toBe("");
  });

  it("omits notes and sandbox metadata keys from CSV text", () => {
    const d = doc({ id: "d3", number: "SI-0200" });
    const source = exportSource(d);
    const lines = new Map<string, DocumentLine[]>([[d.id, [line({ id: "l4", documentId: d.id })]]]);
    const { csv } = serializeDocumentLineExportCsv("sale_invoice", [source], lines);
    expect(csv).not.toContain("=SUM(A1:A2)");
    expect(csv).not.toContain("SN001");
    expect(csv).not.toContain("sandbox");
    for (const key of FORBIDDEN_DOCUMENT_EXPORT_KEYS) {
      expect(csv.toLowerCase()).not.toContain(key.toLowerCase());
    }
  });

  it("returns header-only CSV when there are no data rows", () => {
    const { csv, rowCount } = serializeDocumentLineExportCsv("sale_quotation", [], new Map());
    expect(rowCount).toBe(0);
    const parsed = parseCsv(csv.replace(/^\uFEFF/, ""));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.rows).toHaveLength(0);
      expect(parsed.headers).toHaveLength(21);
      expect(parsed.headers[0]).toBe("Document number");
    }
  });

  it("fails volume checks over document or row caps", () => {
    expect(assertDocumentLineExportVolume(101, 1).ok).toBe(false);
    expect(assertDocumentLineExportVolume(10, 5001).ok).toBe(false);
    expect(assertDocumentLineExportVolume(10, 100).ok).toBe(true);
  });
});
