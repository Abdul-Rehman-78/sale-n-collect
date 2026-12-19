import "server-only";

import { parseCsv } from "@/lib/csv/tabular-file";
import { normalizeNtn } from "@/lib/format";
import { saleSheetTooLarge } from "@/lib/sales-import/limits";
import { isSalesSpreadsheetName } from "@/lib/sales-import/spreadsheet";
import type { Item, Party } from "@/types/database";

export function excelCellText(value: unknown): string {
  if (value == null) return "";
  if (value instanceof Date) {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, "0");
    const day = String(value.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }
  if (typeof value === "object") {
    const record = value as { text?: unknown; result?: unknown; richText?: { text: string }[] };
    if (Array.isArray(record.richText)) return record.richText.map((part) => part.text).join("");
    if (typeof record.text === "string" || typeof record.text === "number") return String(record.text);
    if ("result" in record) return excelCellText(record.result);
  }
  return String(value).trim();
}

export async function matrixFromXlsx(bytes: Buffer) {
  const imported = (await import("exceljs")) as typeof import("exceljs") & {
    default?: typeof import("exceljs");
  };
  const ExcelJS = imported.default ?? imported;
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes as unknown as ArrayBuffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) return { ok: false as const, message: "The workbook has no sheets." };
  const matrix: string[][] = [];
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const width = Math.max(row.cellCount, 1);
    const cells: string[] = [];
    for (let index = 1; index <= width; index += 1) {
      cells.push(excelCellText(row.getCell(index).value));
    }
    matrix.push(cells);
  });
  if (!matrix.length) return { ok: false as const, message: "The file has no invoice rows." };
  return { ok: true as const, headers: matrix[0] ?? [], rows: matrix.slice(1) };
}

export async function readSalesSpreadsheetMatrix(
  file: unknown,
): Promise<{ ok: true; headers: string[]; rows: string[][] } | { ok: false; message: string }> {
  if (!(file instanceof File)) return { ok: false, message: "Choose a CSV or Excel file." };
  if (!isSalesSpreadsheetName(file.name)) return { ok: false, message: "Choose a CSV or Excel (.xlsx) file." };
  if (!file.size) return { ok: false, message: "Choose a non-empty file." };
  if (saleSheetTooLarge(file.size)) return { ok: false, message: "Spreadsheet must be 2 MB or smaller." };

  const bytes = Buffer.from(await file.arrayBuffer());
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (ext === "xlsx") return matrixFromXlsx(bytes);
  const parsed = parseCsv(bytes.toString("utf8"));
  return parsed.ok ? { ok: true, headers: parsed.headers, rows: parsed.rows } : parsed;
}

export function matchCustomer(parties: Party[], name: string, ntn: string) {
  const ntnNorm = ntn ? normalizeNtn(ntn) : "";
  const nameKey = name.trim().toLowerCase();
  // An NTN identifies a client only together with its name, so one NTN can belong to several clients.
  if (ntnNorm) {
    const byNtnAndName = parties.find(
      (party) => normalizeNtn(party.ntn || "") === ntnNorm && party.name.trim().toLowerCase() === nameKey,
    );
    if (byNtnAndName) return byNtnAndName;
  }
  return parties.find((party) => party.name.trim().toLowerCase() === nameKey);
}

export function matchItem(items: Item[], sku: string, name: string) {
  const skuKey = sku.trim().toLowerCase();
  if (skuKey) {
    const bySku = items.find((item) => item.sku.trim().toLowerCase() === skuKey);
    if (bySku) return bySku;
  }
  const nameKey = name.trim().toLowerCase();
  return items.find((item) => item.name.trim().toLowerCase() === nameKey);
}
