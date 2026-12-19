import {
  COLLECTIONS_IMPORT_SAMPLE_ROWS,
  collectionsImportTemplateCsv,
  collectionsImportTemplateHeaders,
} from "@/lib/collections/csv";
import {
  RECURRING_PLAN_SAMPLE_ROWS,
  recurringPlansImportTemplateCsv,
  recurringPlansImportTemplateHeaders,
} from "@/lib/collections/recurring/import-csv";
import { serializeCsv } from "@/lib/csv/tabular-file";
import { DOCUMENT_LINE_CSV_HEADERS } from "@/lib/document-csv/line-csv-headers";
import type { DocumentLineExportType } from "@/lib/document-csv/export";
import { ITEM_CSV_HEADERS } from "@/lib/item-csv-headers";
import { partyCsvHeaders, type PartyCsvKind } from "@/lib/party-csv-headers";

export type ImportTemplateConfig =
  | { mode: "party"; kind: PartyCsvKind; includeRental?: boolean }
  | { mode: "item" }
  | { mode: "document"; type: DocumentLineExportType }
  | { mode: "collections" }
  | { mode: "recurring_plans" };

function partySampleRows(kind: PartyCsvKind, includeRental = false): string[][] {
  const label = kind === "customer" ? "Customer" : "Vendor";
  const rows: string[][] = [
    [`Example ${label} A`, "1234567-8", "", "", "Registered", "Punjab", "+923001234567", "123 Main St, Lahore"],
    [`Example ${label} B`, "7654321-0", "3520212345671", "", "Unregistered", "Sindh", "+923009876543", "45 Clifton, Karachi"],
    [`Example ${label} C`, "", "3520298765432", "32-77-8761-234-56", "Registered", "Islamabad Capital Territory", "", "Blue Area, Islamabad"],
  ];
  if (!includeRental || kind !== "customer") return rows;
  const rentalSamples: [string, string][] = [
    ["C63", "125000"],
    ["B12", "85000"],
    ["", ""],
  ];
  return rows.map((row, index) => [...row, ...(rentalSamples[index] ?? ["", ""])]);
}

function itemSampleRows(): string[][] {
  return [
    ["SKU-001", "Example product A", "1000"],
    ["SKU-002", "Example product B", "2,500"],
    ["", "Example product C (auto SKU)", "500"],
  ];
}

function documentSampleRow(
  type: DocumentLineExportType,
  overrides: Partial<Record<(typeof DOCUMENT_LINE_CSV_HEADERS)[number], string>>,
): string[] {
  const isPurchase =
    type === "purchase_order" || type === "goods_receipt" || type === "purchase_invoice";
  const defaults: Record<(typeof DOCUMENT_LINE_CSV_HEADERS)[number], string> = {
    "Document number": "IMP-001",
    Date: "2026-01-15",
    "Party name": isPurchase ? "Example Vendor" : "Example Customer",
    "Party NTN": "1234567-8",
    Notes: "",
    "PO number": "",
    "Delivery challan": "",
    "Document discount": "0",
    Status: "draft",
    "FBR status": "",
    "FBR invoice no": "",
    "Line no": "1",
    SKU: "SKU-001",
    "Item name": "Example product A",
    "HS code": "8414.5100",
    Unit: "pcs",
    Qty: "1",
    Rate: "1000",
    "Tax %": "18",
    "Sale type": isPurchase ? "" : "Goods at Standard Rate (default)",
  };
  return DOCUMENT_LINE_CSV_HEADERS.map((header) => overrides[header] ?? defaults[header]);
}

function documentSampleRows(type: DocumentLineExportType): string[][] {
  return [
    documentSampleRow(type, {}),
    documentSampleRow(type, {
      "Line no": "2",
      SKU: "SKU-002",
      "Item name": "Example product B",
      "HS code": "7308.9000",
      Qty: "2",
      Rate: "500",
    }),
    documentSampleRow(type, {
      "Document number": "IMP-002",
      Date: "2026-01-20",
      "PO number": "PO-100",
      "Line no": "1",
      SKU: "SKU-003",
      "Item name": "Example product C",
      "HS code": "3923.2100",
      Unit: "kg",
      Qty: "10",
      Rate: "120",
      Notes: "Second document group",
    }),
  ];
}

export function importTemplateHeaders(config: ImportTemplateConfig): string[] {
  if (config.mode === "party") {
    return [...partyCsvHeaders(Boolean(config.kind === "customer" && config.includeRental))];
  }
  if (config.mode === "item") return [...ITEM_CSV_HEADERS];
  if (config.mode === "collections") return collectionsImportTemplateHeaders();
  if (config.mode === "recurring_plans") return recurringPlansImportTemplateHeaders();
  return [...DOCUMENT_LINE_CSV_HEADERS];
}

export function importTemplateSampleRows(config: ImportTemplateConfig): string[][] {
  if (config.mode === "party") {
    return partySampleRows(config.kind, Boolean(config.kind === "customer" && config.includeRental));
  }
  if (config.mode === "item") return itemSampleRows();
  if (config.mode === "collections") return COLLECTIONS_IMPORT_SAMPLE_ROWS;
  if (config.mode === "recurring_plans") return RECURRING_PLAN_SAMPLE_ROWS;
  return documentSampleRows(config.type);
}

export function importTemplateFilename(config: ImportTemplateConfig): string {
  if (config.mode === "party") {
    return config.kind === "customer" ? "customers-import-template.csv" : "vendors-import-template.csv";
  }
  if (config.mode === "item") return "items-import-template.csv";
  if (config.mode === "collections") return "collections-import-template.csv";
  if (config.mode === "recurring_plans") return "recurring-plans-import-template.csv";
  const slug = config.type.replace(/_/g, "-");
  return `${slug}-import-template.csv`;
}

export function buildImportTemplateCsv(config: ImportTemplateConfig): string {
  if (config.mode === "collections") return collectionsImportTemplateCsv();
  if (config.mode === "recurring_plans") return recurringPlansImportTemplateCsv();
  const headers = importTemplateHeaders(config);
  const samples = importTemplateSampleRows(config);
  return serializeCsv(headers, samples);
}
