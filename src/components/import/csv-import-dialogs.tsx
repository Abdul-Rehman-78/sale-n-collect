"use client";

import { CSV_LIMITS } from "@/lib/csv/tabular-file";
import { EXPORT_TOO_MANY_MESSAGE } from "@/lib/document-csv/export";

export const CSV_CLIENT_MAX_BYTES = CSV_LIMITS.maxBytes;

export type CsvImportResultLine = { key: string; text: string };

export function downloadTextFile(content: string, filename: string, mime = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function mapImportErrorMessage(message: string, t: (key: string) => string): string {
  if (message === "Nothing to import.") return t("import.nothingToImport");
  if (message === EXPORT_TOO_MANY_MESSAGE) return t("import.narrowFilters");
  return message;
}

type PreviewSkipRow = { row?: number; groupKey?: string; reason: string; message?: string; name?: string };

export function buildPreviewSkipLines(
  rows: PreviewSkipRow[],
  t: (key: string, params?: Record<string, string>) => string,
  localizeReason?: (code: string) => string,
): CsvImportResultLine[] {
  return rows.map((row, index) => {
    const label = row.row != null ? String(row.row) : row.groupKey ?? String(index + 1);
    const reason =
      row.message ?? (localizeReason ? localizeReason(row.reason) : row.reason);
    return {
      key: `${label}-${reason}-${index}`,
      text: t("import.rowSkipped", { row: label, reason }),
    };
  });
}

export async function readCsvFileText(
  file: File,
  t: (key: string) => string,
): Promise<{ ok: true; text: string } | { ok: false; message: string }> {
  if (file.size > CSV_CLIENT_MAX_BYTES) {
    return { ok: false, message: t("import.tooLarge") };
  }
  try {
    return { ok: true, text: await file.text() };
  } catch {
    return { ok: false, message: t("import.parseFailed") };
  }
}
