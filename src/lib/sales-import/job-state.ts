import type { SaleSheetProgressEvent } from "@/lib/sales-import/progress";
import type { SaleInvoiceSheetViewRow } from "@/lib/sales-import/spreadsheet";

export type SaleSheetResultRow = SaleInvoiceSheetViewRow & {
  invoiceNumber?: string;
  invoiceHref?: string;
};

export type SaleSheetJobState = {
  phase: "extracting" | "making" | "complete" | "error";
  index: number;
  total: number;
  created: number;
  rows: SaleSheetResultRow[];
  error: string | null;
};

export function emptySaleSheetJob(): SaleSheetJobState {
  return { phase: "extracting", index: 0, total: 0, created: 0, rows: [], error: null };
}

export function reduceSaleSheetEvent(state: SaleSheetJobState, event: SaleSheetProgressEvent): SaleSheetJobState {
  if (event.type === "extracted") {
    return {
      ...state,
      phase: event.invoiceCount > 0 ? "extracting" : "complete",
      total: event.invoiceCount,
      rows: event.rows.map((row) => ({ ...row })),
    };
  }
  if (event.type === "making") {
    return { ...state, phase: "making", index: event.index, total: event.total };
  }
  if (event.type === "saved") {
    return {
      ...state,
      created: state.created + 1,
      rows: state.rows.map((row) =>
        row.invoiceIndex === event.invoiceIndex
          ? { ...row, invoiceNumber: event.number, invoiceHref: event.href }
          : row,
      ),
    };
  }
  if (event.type === "failed") {
    return {
      ...state,
      rows: state.rows.map((row) =>
        row.invoiceIndex === event.invoiceIndex ? { ...row, message: row.message || event.message } : row,
      ),
    };
  }
  if (event.type === "complete") return { ...state, phase: "complete" };
  return { ...state, phase: "error", error: event.message };
}

export function countSheetIssues(rows: SaleSheetResultRow[]) {
  return rows.filter((row) => row.message).length;
}

/** Shown when the NDJSON stream ends without a complete or error event. */
export const SHEET_STREAM_INTERRUPTED =
  "The import stopped before it finished. Invoices already created are saved. Check them before importing this file again.";

export function sheetStreamInterrupted(state: SaleSheetJobState) {
  return state.phase !== "complete" && state.phase !== "error";
}
