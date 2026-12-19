import { CSV_LIMITS } from "@/lib/csv/tabular-file";

/** Excel workbooks accepted by the masters import wizard (legacy .xls is not supported). */
export const EXCEL_EXTENSION = ".xlsx";
export const EXCEL_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function isExcelFileName(name: string): boolean {
  return name.trim().toLowerCase().endsWith(EXCEL_EXTENSION);
}

type ExcelJsModule = typeof import("exceljs");
type ExcelWorkbook = InstanceType<ExcelJsModule["Workbook"]>;

export type SpreadsheetToCsvResult =
  | { ok: true; text: string }
  | { ok: false; reason: "invalid" | "empty" };

/** Cell values as plain text. Dates use yyyy-mm-dd, formulas use their cached result. */
export function excelCellToText(value: unknown): string {
  if (value == null) return "";
  if (value instanceof Date) {
    const year = value.getUTCFullYear();
    const month = String(value.getUTCMonth() + 1).padStart(2, "0");
    const day = String(value.getUTCDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (typeof value === "object") {
    const record = value as {
      result?: unknown;
      richText?: { text: string }[];
      text?: unknown;
      error?: unknown;
    };
    if ("result" in record) return excelCellToText(record.result);
    if (Array.isArray(record.richText)) return record.richText.map((part) => part.text).join("");
    if (typeof record.text === "string") return record.text;
    if ("error" in record) return "";
  }
  return String(value);
}

function csvField(text: string): string {
  return `"${text.replace(/"/g, '""')}"`;
}

/**
 * Converts the first worksheet of an .xlsx file to CSV text, so the existing
 * CSV parsers, previews and commit actions handle Excel uploads unchanged.
 * Blank rows are dropped; column positions are kept.
 */
export async function excelBufferToCsvText(buffer: ArrayBuffer): Promise<SpreadsheetToCsvResult> {
  const imported = (await import("exceljs")) as ExcelJsModule & { default?: ExcelJsModule };
  const ExcelJS = imported.default ?? imported;
  const workbook: ExcelWorkbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer as unknown as Parameters<ExcelWorkbook["xlsx"]["load"]>[0]);
  } catch {
    return { ok: false, reason: "invalid" };
  }

  const sheet = workbook.worksheets[0];
  if (!sheet) return { ok: false, reason: "empty" };

  const lines: string[] = [];
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const cells: string[] = [];
    for (let column = 1; column <= row.cellCount; column += 1) {
      cells.push(excelCellToText(row.getCell(column).value).trim());
    }
    if (cells.every((cell) => cell === "")) return;
    lines.push(cells.map(csvField).join(","));
  });

  if (lines.length === 0) return { ok: false, reason: "empty" };

  const text = lines.join("\r\n");
  if (new TextEncoder().encode(text).length > CSV_LIMITS.maxBytes) {
    return { ok: false, reason: "invalid" };
  }
  return { ok: true, text };
}

export async function excelFileToCsvText(file: File): Promise<SpreadsheetToCsvResult> {
  try {
    return await excelBufferToCsvText(await file.arrayBuffer());
  } catch {
    return { ok: false, reason: "invalid" };
  }
}
