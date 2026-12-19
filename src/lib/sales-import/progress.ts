import type { SaleInvoiceSheetViewRow } from "@/lib/sales-import/spreadsheet";

export type SaleSheetProgressEvent =
  | { type: "extracted"; invoiceCount: number; rows: SaleInvoiceSheetViewRow[] }
  | { type: "making"; index: number; total: number }
  | { type: "saved"; invoiceIndex: number; number: string; href: string }
  | { type: "failed"; invoiceIndex: number; message: string }
  | { type: "complete" }
  | { type: "error"; message: string };
