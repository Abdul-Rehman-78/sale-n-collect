import type { DocumentListRow } from "@/actions/documents";
import type { TFunction } from "@/lib/i18n/types";
import {
  documentListFbrStatusText,
  documentListStatusText,
  formatDocumentListDate,
  formatDocumentListTotal,
} from "@/lib/document-list-display";

export type DocumentListFilterState = {
  query: string;
  status: string;
  fbr: string;
  date: string;
};

export function isWithinDays(iso: string, days: number, now: Date = new Date()): boolean {
  const end = new Date(now);
  const start = new Date(now);
  start.setDate(start.getDate() - days);
  const d = new Date(`${iso}T12:00:00`);
  return d >= start && d <= end;
}

/** Newest `createdAt` first, then keep the first row per document number (matches `listDocuments`). */
export function dedupeDocumentsByNumber<T extends { number: string; createdAt: string }>(
  docs: T[],
): T[] {
  const seen = new Set<string>();
  return docs.filter((doc) => {
    if (seen.has(doc.number)) return false;
    seen.add(doc.number);
    return true;
  });
}

export function documentListRowMatchesQuery(
  row: DocumentListRow,
  query: string,
  options: { fiscalize: boolean; t: TFunction },
): boolean {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  if (!normalizedQuery) return true;
  const visibleFields = [
    row.number,
    row.partyName,
    formatDocumentListDate(row.date),
    documentListStatusText(row.status, options.t),
    ...(options.fiscalize ? [documentListFbrStatusText(row.fbrStatus, options.t)] : []),
    formatDocumentListTotal(row.grandTotal),
  ];
  return visibleFields.some((field) => field.toLocaleLowerCase().includes(normalizedQuery));
}

export function filterDocumentListRows(
  rows: DocumentListRow[],
  filters: DocumentListFilterState,
  options: { fiscalize: boolean; t: TFunction; now?: Date },
): DocumentListRow[] {
  const { fiscalize, now, t } = options;
  return rows.filter((row) => {
    if (!documentListRowMatchesQuery(row, filters.query, { fiscalize, t })) return false;
    if (filters.status !== "all" && row.status !== filters.status) return false;
    if (fiscalize && filters.fbr === "fiscalized" && row.fbrStatus !== "fiscalized") return false;
    if (fiscalize && filters.fbr === "failed" && row.fbrStatus !== "failed") return false;
    if (
      fiscalize &&
      filters.fbr === "pending" &&
      (row.fbrStatus === "fiscalized" ||
        row.fbrStatus === "failed" ||
        row.fbrStatus === "cancelled")
    ) {
      return false;
    }
    if (filters.date !== "all" && !isWithinDays(row.date, Number(filters.date), now)) return false;
    return true;
  });
}
