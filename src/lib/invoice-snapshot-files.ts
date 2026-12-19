import { buildPrintFileName } from "@/lib/document-print";

export type InvoiceSnapshotFileNames = {
  base: string;
  zip: string;
  screenPng: string;
  auditTxt: string;
  pdf: string;
};

export function buildInvoiceSnapshotFileNames(
  invoiceNumber: string,
  customerName?: string | null
): InvoiceSnapshotFileNames {
  const base = buildPrintFileName(invoiceNumber, customerName);
  return {
    base,
    zip: `${base}_snapshot.zip`,
    screenPng: `${base}_invoice-screen.png`,
    auditTxt: `${base}_fbr-audit-trail.txt`,
    pdf: `${base}.pdf`,
  };
}
