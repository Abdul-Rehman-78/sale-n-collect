import "server-only";
import ExcelJS from "exceljs";
import type { StatementRow } from "@/lib/bank-statement/core";

/** Spreadsheets longer than this are refused, so one upload cannot stall the server. */
export const MAX_STATEMENT_ROWS = 5000;

function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) {
    const y = value.getUTCFullYear();
    const m = String(value.getUTCMonth() + 1).padStart(2, "0");
    const d = String(value.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  if (typeof value === "number") return value.toFixed(2);
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if ("result" in value && value.result !== undefined) return cellText(value.result as ExcelJS.CellValue);
  if ("richText" in value && Array.isArray(value.richText)) return value.richText.map((part) => part.text).join("");
  if ("text" in value && typeof value.text === "string") return value.text;
  if ("hyperlink" in value && typeof value.text === "string") return value.text;
  if ("error" in value) return "";
  return String(value);
}

/** Minimal CSV reader with quoted fields and doubled quotes. */
export function parseCsvRows(text: string): StatementRow[] {
  const rows: StatementRow[] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      row.push(field);
      if (row.some((cell) => cell.trim() !== "")) rows.push(row);
      row = [];
      field = "";
    } else field += char;
  }
  row.push(field);
  if (row.some((cell) => cell.trim() !== "")) rows.push(row);
  return rows;
}

export async function readSpreadsheetRows(bytes: Buffer, fileName: string): Promise<StatementRow[]> {
  if (/\.csv$/i.test(fileName)) {
    const rows = parseCsvRows(bytes.toString("utf8").replace(/^﻿/, ""));
    if (rows.length > MAX_STATEMENT_ROWS) throw new Error(`The file has more than ${MAX_STATEMENT_ROWS} rows.`);
    return rows;
  }

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes as unknown as Parameters<ExcelJS.Workbook["xlsx"]["load"]>[0]);
  const sheet = workbook.worksheets
    .slice()
    .sort((a, b) => b.rowCount - a.rowCount)[0];
  if (!sheet) throw new Error("The workbook has no sheets.");
  if (sheet.rowCount > MAX_STATEMENT_ROWS) throw new Error(`The sheet has more than ${MAX_STATEMENT_ROWS} rows.`);

  const rows: StatementRow[] = [];
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const width = row.cellCount;
    const cells: string[] = [];
    for (let col = 1; col <= width; col += 1) cells.push(cellText(row.getCell(col).value));
    if (cells.some((cell) => cell.trim() !== "")) rows.push(cells);
  });
  return rows;
}
