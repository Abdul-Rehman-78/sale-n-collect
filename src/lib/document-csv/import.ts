import type { LineInput, SaveDocumentInput } from "@/actions/documents";
import { parseCsv, parseWesternNumber, stripFormulaGuard } from "@/lib/csv/tabular-file";
import { normalizeUomCode } from "@/lib/documents";
import { DEFAULT_SALE_TYPE } from "@/lib/fbr-constants";
import { normalizeFbrHsCode } from "@/lib/fbr-scenario-line";
import { normalizeNtn } from "@/lib/format";
import { DOCUMENT_META } from "@/lib/nav";
import { DOCUMENT_LINE_CSV_HEADERS } from "@/lib/document-csv/line-csv-headers";
import type { PartyIdentityFields } from "@/lib/party-utils";
import { createHash } from "node:crypto";

export const DOCUMENT_CSV_IMPORT_TYPES = [
  "sale_quotation",
  "sale_order",
  "sale_invoice",
  "purchase_order",
  "goods_receipt",
  "purchase_invoice",
] as const;

export type DocumentCsvImportType = (typeof DOCUMENT_CSV_IMPORT_TYPES)[number];

export { DOCUMENT_LINE_CSV_HEADERS } from "@/lib/document-csv/line-csv-headers";

const MAX_DOCUMENT_GROUPS = 100;
const ALLOWED_LINE_UOM = new Set(["pcs", "kg", "ltr", "mts", "ctn"]);
const EXEMPT_SALE_TYPE = "Exempt Goods";
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export type DocumentCsvImportItem = {
  id: string;
  sku: string;
  name: string;
};

export type DocumentCsvImportContext = {
  parties: PartyIdentityFields[];
  items: DocumentCsvImportItem[];
};

export type DocumentCsvSkipReason =
  | "header_mismatch"
  | "bad_line_no"
  | "party"
  | "item"
  | "unit"
  | "invalid_field";

export type DocumentCsvSkippedGroup = {
  groupKey: string;
  reason: DocumentCsvSkipReason;
  message?: string;
};

export type DocumentCsvReadyDraft = {
  groupKey: string;
  input: DocumentCsvSavePayload;
};

export type DocumentCsvCommitRow = DocumentCsvReadyDraft;

/** Payload passed to `saveDocument` from CSV import (forbidden fields omitted). */
export type DocumentCsvSavePayload = Pick<
  SaveDocumentInput,
  | "type"
  | "action"
  | "date"
  | "partyId"
  | "poNo"
  | "deliveryChallanNo"
  | "notes"
  | "discount"
  | "taxOn"
  | "lines"
  | "skipRevalidate"
>;

export type DocumentCsvImportPreview = {
  ok: true;
  ready: DocumentCsvReadyDraft[];
  skipped: DocumentCsvSkippedGroup[];
  readyCount: number;
  skipCount: number;
  sha256: string;
  canonical: DocumentCsvSavePayload[];
};

export type DocumentCsvImportFailure = { ok: false; message: string };

type ParsedRow = Record<(typeof DOCUMENT_LINE_CSV_HEADERS)[number], string>;

const IMPORT_REQUIRED_HEADERS = [
  "Document number",
  "Date",
  "Party name",
  "Party NTN",
  "Notes",
  "PO number",
  "Delivery challan",
  "Document discount",
  "Line no",
  "SKU",
  "Item name",
  "HS code",
  "Unit",
  "Qty",
  "Rate",
  "Tax %",
] as const;

export function validateImportHeaders(headers: string[], type: DocumentCsvImportType): boolean {
  const present = new Set(headers.map((h) => h.trim()));
  const required: readonly string[] = isSaleImportType(type)
    ? [...IMPORT_REQUIRED_HEADERS, "Sale type"]
    : IMPORT_REQUIRED_HEADERS;
  return required.every((name) => present.has(name));
}

function isImportType(type: string): type is DocumentCsvImportType {
  return (DOCUMENT_CSV_IMPORT_TYPES as readonly string[]).includes(type);
}

function stripTaxId(cell: string) {
  return cell.replace(/[\s,]/g, "");
}

function normalizeHeaderText(value: string) {
  return value.trim();
}

function normalizeHeaderDiscount(cell: string) {
  const parsed = parseWesternNumber(cell);
  if (parsed === null) return null;
  if (parsed === undefined) return 0;
  return parsed;
}

function headerFieldsMatch(a: ParsedRow, b: ParsedRow) {
  const discountA = normalizeHeaderDiscount(a["Document discount"]);
  const discountB = normalizeHeaderDiscount(b["Document discount"]);
  if (discountA === null || discountB === null || discountA !== discountB) return false;
  return (
    a.Date.trim() === b.Date.trim() &&
    normalizeHeaderText(a["Party name"]) === normalizeHeaderText(b["Party name"]) &&
    stripTaxId(a["Party NTN"]) === stripTaxId(b["Party NTN"]) &&
    normalizeHeaderText(a.Notes) === normalizeHeaderText(b.Notes) &&
    normalizeHeaderText(a["PO number"]) === normalizeHeaderText(b["PO number"]) &&
    normalizeHeaderText(a["Delivery challan"]) === normalizeHeaderText(b["Delivery challan"])
  );
}

function isSaleImportType(type: DocumentCsvImportType) {
  return type === "sale_quotation" || type === "sale_order" || type === "sale_invoice";
}

function matchParty(
  parties: PartyIdentityFields[],
  kind: "customer" | "vendor",
  csvNtn: string,
  csvName: string,
): { ok: true; id: string } | { ok: false } {
  const scoped = parties.filter((p) => p.kind === kind);
  const ntnNorm = normalizeNtn(stripTaxId(csvNtn));
  if (ntnNorm) {
    const matches = scoped.filter((p) => normalizeNtn(p.ntn || "") === ntnNorm);
    if (matches.length === 1) return { ok: true, id: matches[0]!.id };
    return { ok: false };
  }
  const name = csvName.trim();
  if (!name) return { ok: false };
  const matches = scoped.filter((p) => {
    const partyNtn = normalizeNtn(p.ntn || "");
    const partyCnic = (p.cnic || "").replace(/\D/g, "");
    return !partyNtn && !partyCnic && p.name.trim().toLowerCase() === name.toLowerCase();
  });
  if (matches.length === 1) return { ok: true, id: matches[0]!.id };
  return { ok: false };
}

function matchCatalogItem(items: DocumentCsvImportItem[], sku: string, name: string) {
  const pool = items.filter((i) => i.sku.trim().toLowerCase() !== "misc");
  const skuTrim = sku.trim();
  if (skuTrim && skuTrim.toLowerCase() !== "misc") {
    const matches = pool.filter((i) => i.sku.trim().toLowerCase() === skuTrim.toLowerCase());
    if (matches.length === 1) return matches[0];
    return undefined;
  }
  const itemName = name.trim();
  if (!itemName) return undefined;
  const matches = pool.filter((i) => i.name.trim().toLowerCase() === itemName.toLowerCase());
  if (matches.length === 1) return matches[0];
  return undefined;
}

function resolveLineUom(cell: string): string | null {
  const trimmed = cell.trim();
  if (!trimmed) return "pcs";
  const code =
    trimmed.length <= 4 ? normalizeUomCode(trimmed) : normalizeUomCode("", trimmed);
  return ALLOWED_LINE_UOM.has(code) ? code : null;
}

function resolveLineTaxRate(
  type: DocumentCsvImportType,
  saleTypeCell: string,
  taxCell: string,
): number | null {
  const meta = DOCUMENT_META[type];
  const taxDefaultOn = meta?.taxDefault !== false;
  const parsed = parseWesternNumber(taxCell);
  if (parsed === null) return null;

  if (!isSaleImportType(type)) {
    if (parsed === undefined) return taxDefaultOn ? 18 : 0;
    return parsed;
  }

  const saleType = saleTypeCell.trim() || DEFAULT_SALE_TYPE;
  if (saleType === EXEMPT_SALE_TYPE) return 0;
  if (parsed === undefined) return taxDefaultOn ? 18 : 0;
  return parsed;
}

function resolveStoredSaleType(type: DocumentCsvImportType, saleTypeCell: string) {
  if (!isSaleImportType(type)) return "";
  const trimmed = saleTypeCell.trim();
  return trimmed || DEFAULT_SALE_TYPE;
}

function parseRowCells(headers: string[], cells: string[]): ParsedRow {
  const indexByHeader = new Map<string, number>();
  headers.forEach((header, index) => {
    indexByHeader.set(header.trim(), index);
  });

  const row = {} as ParsedRow;
  for (const key of DOCUMENT_LINE_CSV_HEADERS) {
    const index = indexByHeader.get(key);
    row[key] =
      index === undefined ? "" : stripFormulaGuard(cells[index] ?? "").trim();
  }
  return row;
}

function orderGroupRows(rows: ParsedRow[]): { ok: true; rows: ParsedRow[] } | { ok: false } {
  const lineNos = rows.map((r) => r["Line no"].trim());
  const anySet = lineNos.some(Boolean);
  if (!anySet) return { ok: true, rows: [...rows] };
  if (lineNos.some((value) => !value)) return { ok: false };
  const numbers = lineNos.map((value) => Number(value));
  if (numbers.some((n) => !Number.isInteger(n) || n <= 0)) return { ok: false };
  if (new Set(numbers).size !== numbers.length) return { ok: false };
  const indexed = rows.map((row, index) => ({ row, lineNo: numbers[index]! }));
  indexed.sort((a, b) => a.lineNo - b.lineNo);
  return { ok: true, rows: indexed.map((entry) => entry.row) };
}

function buildLineInputs(
  type: DocumentCsvImportType,
  rows: ParsedRow[],
  items: DocumentCsvImportItem[],
): { ok: true; lines: LineInput[] } | { ok: false; reason: DocumentCsvSkipReason } {
  const lines: LineInput[] = [];
  for (const row of rows) {
    const item = matchCatalogItem(items, row.SKU, row["Item name"]);
    if (!item) return { ok: false, reason: "item" };

    const qty = parseWesternNumber(row.Qty);
    const rate = parseWesternNumber(row.Rate);
    if (qty === null || rate === null || qty === undefined || rate === undefined || qty <= 0) {
      return { ok: false, reason: "invalid_field" };
    }

    const uom = resolveLineUom(row.Unit);
    if (!uom) return { ok: false, reason: "unit" };

    const taxRate = resolveLineTaxRate(type, row["Sale type"], row["Tax %"]);
    if (taxRate === null) return { ok: false, reason: "invalid_field" };

    const saleType = resolveStoredSaleType(type, row["Sale type"]);
    const hsCode = normalizeFbrHsCode(row["HS code"]);

    lines.push({
      itemId: item.id,
      itemCode: item.sku.trim(),
      description: row["Item name"].trim() || item.name.trim(),
      uomCode: uom,
      qty,
      rate,
      taxRate,
      hsCode,
      saleType,
    });
  }
  return { ok: true, lines };
}

function buildGroupDraft(
  type: DocumentCsvImportType,
  groupKey: string,
  rows: ParsedRow[],
  context: DocumentCsvImportContext,
): { ok: true; draft: DocumentCsvReadyDraft } | { ok: false; skipped: DocumentCsvSkippedGroup } {
  if (!rows.length) {
    return { ok: false, skipped: { groupKey, reason: "invalid_field", message: "No lines" } };
  }

  const header = rows[0]!;
  if (!rows.every((row) => headerFieldsMatch(header, row))) {
    return { ok: false, skipped: { groupKey, reason: "header_mismatch" } };
  }

  const ordered = orderGroupRows(rows);
  if (!ordered.ok) {
    return { ok: false, skipped: { groupKey, reason: "bad_line_no" } };
  }

  const date = header.Date.trim();
  if (!ISO_DATE.test(date)) {
    return { ok: false, skipped: { groupKey, reason: "invalid_field", message: "Invalid date" } };
  }

  const discountParsed = parseWesternNumber(header["Document discount"]);
  if (discountParsed === null) {
    return { ok: false, skipped: { groupKey, reason: "invalid_field", message: "Invalid discount" } };
  }
  const discount = discountParsed ?? 0;

  const partyKind = DOCUMENT_META[type]?.partyKind;
  if (!partyKind) {
    return { ok: false, skipped: { groupKey, reason: "invalid_field", message: "Unsupported type" } };
  }

  const party = matchParty(context.parties, partyKind, header["Party NTN"], header["Party name"]);
  if (!party.ok) {
    return { ok: false, skipped: { groupKey, reason: "party" } };
  }

  const builtLines = buildLineInputs(type, ordered.rows, context.items);
  if (!builtLines.ok) {
    return { ok: false, skipped: { groupKey, reason: builtLines.reason } };
  }

  const taxOn = DOCUMENT_META[type]?.taxDefault !== false;
  const input: DocumentCsvSavePayload = {
    type,
    action: "draft",
    date,
    partyId: party.id,
    poNo: header["PO number"].trim(),
    deliveryChallanNo: header["Delivery challan"].trim(),
    notes: header.Notes.trim(),
    discount,
    taxOn,
    lines: builtLines.lines,
    skipRevalidate: true,
  };

  return { ok: true, draft: { groupKey, input } };
}

export function canonicalDocumentCsvPayload(drafts: DocumentCsvSavePayload[]) {
  return drafts.map((draft) => ({
    type: draft.type,
    action: draft.action,
    date: draft.date,
    partyId: draft.partyId,
    poNo: draft.poNo,
    deliveryChallanNo: draft.deliveryChallanNo,
    notes: draft.notes,
    discount: draft.discount,
    taxOn: draft.taxOn,
    lines: draft.lines.map((line) => ({
      itemId: line.itemId,
      itemCode: line.itemCode,
      description: line.description,
      uomCode: line.uomCode,
      qty: line.qty,
      rate: line.rate,
      taxRate: line.taxRate,
      hsCode: line.hsCode,
      saleType: line.saleType ?? "",
    })),
  }));
}

export function hashDocumentCsvCommitPayload(drafts: DocumentCsvSavePayload[]) {
  const body = JSON.stringify(canonicalDocumentCsvPayload(drafts));
  return createHash("sha256").update(body).digest("hex");
}

export function csvImportBatchSettingKey(batchId: string) {
  return `csv_import_batch_${batchId}`;
}

export type DocumentCsvReadySummary = {
  groupKey: string;
  date: string;
  partyName: string;
  lineCount: number;
  poNo?: string;
};

export function summarizeDocumentCsvReady(
  ready: DocumentCsvReadyDraft[],
  context: DocumentCsvImportContext,
): DocumentCsvReadySummary[] {
  const partyById = new Map(context.parties.map((party) => [party.id, party]));
  return ready.map((draft) => {
    const party = partyById.get(draft.input.partyId ?? "");
    return {
      groupKey: draft.groupKey,
      date: draft.input.date ?? "",
      partyName: party?.name.trim() ?? "",
      lineCount: draft.input.lines.length,
      poNo: draft.input.poNo?.trim() || undefined,
    };
  });
}

export function parseDocumentCsvImport(
  type: string,
  csvText: string,
  context: DocumentCsvImportContext,
): DocumentCsvImportPreview | DocumentCsvImportFailure {
  if (!isImportType(type)) {
    return { ok: false, message: "This document type cannot be imported from CSV." };
  }

  const parsed = parseCsv(csvText);
  if (!parsed.ok) return { ok: false, message: parsed.message };
  if (!validateImportHeaders(parsed.headers, type)) {
    return { ok: false, message: "CSV header row does not match the expected template." };
  }

  const rows = parsed.rows.map((cells) => parseRowCells(parsed.headers, cells));
  const groups = new Map<string, ParsedRow[]>();
  for (const row of rows) {
    const key = row["Document number"].trim();
    if (!key) continue;
    const bucket = groups.get(key) ?? [];
    bucket.push(row);
    groups.set(key, bucket);
  }

  if (groups.size > MAX_DOCUMENT_GROUPS) {
    return { ok: false, message: "This file contains more than 100 documents." };
  }

  const ready: DocumentCsvReadyDraft[] = [];
  const skipped: DocumentCsvSkippedGroup[] = [];

  for (const [groupKey, groupRows] of groups) {
    const result = buildGroupDraft(type, groupKey, groupRows, context);
    if (result.ok) ready.push(result.draft);
    else skipped.push(result.skipped);
  }

  const canonical = ready.map((draft) => draft.input);
  const sha256 = hashDocumentCsvCommitPayload(canonical);

  return {
    ok: true,
    ready,
    skipped,
    readyCount: ready.length,
    skipCount: skipped.length,
    sha256,
    canonical,
  };
}

export type CsvImportTokenPayload = {
  v: 1;
  kind: DocumentCsvImportType;
  batchId: string;
  tenantId: string;
  userId: string;
  sha256: string;
  expiresAt: number;
};

export function assertCsvImportTokenPayload(
  payload: CsvImportTokenPayload,
  expected: { kind: DocumentCsvImportType; tenantId: string; userId: string; sha256: string; now?: number },
) {
  const now = expected.now ?? Date.now();
  if (payload.v !== 1) throw new Error("Invalid import preview.");
  if (payload.kind !== expected.kind) throw new Error("Invalid import preview.");
  if (payload.tenantId !== expected.tenantId) throw new Error("Invalid import preview.");
  if (payload.userId !== expected.userId) throw new Error("Invalid import preview.");
  if (payload.sha256 !== expected.sha256) throw new Error("Invalid import preview.");
  if (payload.expiresAt < now) throw new Error("This import preview expired. Upload the file again.");
}
