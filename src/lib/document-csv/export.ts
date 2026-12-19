import { CSV_LIMITS, serializeCsv } from "@/lib/csv/tabular-file";
import { buildPrintTotals } from "@/lib/document-print";
import { PREFIX, DOCUMENT_META } from "@/lib/nav";
import { documentTypeSupportsFiscalize } from "@/lib/permissions/document-actions";
import type { Document, DocumentLine, Party } from "@/types/database";

export const DOCUMENT_LINE_EXPORT_TYPES = [
  "sale_quotation",
  "sale_order",
  "sale_invoice",
  "purchase_order",
  "goods_receipt",
  "purchase_invoice",
] as const;

export type DocumentLineExportType = (typeof DOCUMENT_LINE_EXPORT_TYPES)[number];

export const DOCUMENT_LINE_EXPORT_HEADERS = [
  "Document number",
  "Date",
  "Party name",
  "Party name Urdu",
  "Party registration",
  "Party NTN",
  "Party address",
  "PO number",
  "Delivery challan",
  "FBR status",
  "FBR invoice no",
  "Item name",
  "Item name Urdu",
  "HS code",
  "Unit",
  "Qty",
  "Rate",
  "Tax %",
  "Sale type",
  "EXCLUDING TAX",
  "GRAND TOTAL",
] as const;

export const EXPORT_TOO_MANY_MESSAGE = "Narrow the filters, then export again.";

export const MAX_DOCUMENT_LINE_EXPORT_IDS = 500;
export const MAX_DOCUMENT_LINE_EXPORT_DOCS = 100;

const SALE_TYPES = new Set<DocumentLineExportType>([
  "sale_quotation",
  "sale_order",
  "sale_invoice",
]);

export function isDocumentLineExportType(type: string): type is DocumentLineExportType {
  return (DOCUMENT_LINE_EXPORT_TYPES as readonly string[]).includes(type);
}

export function documentLineExportFilename(type: DocumentLineExportType): string {
  const prefix = PREFIX[type]?.toLowerCase() ?? type;
  return `${prefix}-lines.csv`;
}

export function documentListStatus(doc: Pick<Document, "cancelled" | "status">): string {
  return doc.cancelled ? "cancelled" : doc.status;
}

export function fbrInvoiceNoForExport(doc: Pick<Document, "fbrInvoiceNumber" | "fbrIrn">): string {
  return doc.fbrInvoiceNumber || doc.fbrIrn || "";
}

export function assertDocumentLineExportVolume(
  documentCount: number,
  dataRowCount: number,
): { ok: true } | { ok: false; message: string } {
  if (documentCount > MAX_DOCUMENT_LINE_EXPORT_DOCS || dataRowCount > CSV_LIMITS.maxDataRows) {
    return { ok: false, message: EXPORT_TOO_MANY_MESSAGE };
  }
  return { ok: true };
}

export type PartyBlockForExport = {
  partyName: string;
  partyNameUr: string;
  partyRegistration: string;
  partyNtn: string;
  partyCnic: string;
  partyStrn: string;
  partyAddress: string;
};

export function partyBlockForExport(party: Party | undefined): PartyBlockForExport {
  if (!party) {
    return {
      partyName: "—",
      partyNameUr: "",
      partyRegistration: "",
      partyNtn: "",
      partyCnic: "",
      partyStrn: "",
      partyAddress: "",
    };
  }
  const partyAddress = [party.address, party.province].filter(Boolean).join(" · ");
  return {
    partyName: party.name,
    partyNameUr: party.nameUr ?? "",
    partyRegistration: party.registrationType || "Unregistered",
    partyNtn: party.ntn ?? "",
    partyCnic: party.cnic ?? "",
    partyStrn: party.strn ?? "",
    partyAddress,
  };
}

/** @deprecated Use partyBlockForExport */
export function partyFieldsForExport(party: Party | undefined): { partyName: string; partyNtn: string } {
  const block = partyBlockForExport(party);
  return { partyName: block.partyName, partyNtn: block.partyNtn };
}

export function taxOnForDocumentExport(
  type: DocumentLineExportType,
  doc: Pick<Document, "taxInclusive">,
): boolean {
  const meta = DOCUMENT_META[type];
  return doc.taxInclusive ?? meta?.taxDefault !== false;
}

export type DocumentLineExportSource = Document & {
  taxOn: boolean;
} & PartyBlockForExport;

function lineAmountInput(line: DocumentLine, taxOn: boolean) {
  return {
    amount: line.qty * line.rate,
    taxRate: taxOn ? line.taxRate : 0,
    discount: line.discount,
    furtherTax: line.furtherTax,
    extraTax: line.extraTax,
    fedPayable: line.fedPayable,
    salesTaxWithheldAtSource: line.salesTaxWithheldAtSource,
    saleType: line.saleType,
  };
}

export function buildDocumentLineCsvRows(
  type: DocumentLineExportType,
  documents: DocumentLineExportSource[],
  linesByDocumentId: Map<string, DocumentLine[]>,
): (string | number)[][] {
  const includeSaleType = SALE_TYPES.has(type);
  const rows: (string | number)[][] = [];

  for (const doc of documents) {
    const lines = [...(linesByDocumentId.get(doc.id) ?? [])].sort((a, b) =>
      a.id.localeCompare(b.id),
    );
    if (!lines.length) continue;

    const printLines = lines.map((line) => lineAmountInput(line, doc.taxOn));
    const headerTotals = buildPrintTotals(printLines, doc.discount);

    lines.forEach((line) => {
      const valueExSt = line.qty * line.rate;
      rows.push([
        doc.number,
        doc.date,
        doc.partyName,
        doc.partyNameUr,
        doc.partyRegistration,
        doc.partyNtn,
        doc.partyAddress,
        doc.poNo,
        doc.deliveryChallanNo,
        doc.fbrStatus,
        fbrInvoiceNoForExport(doc),
        line.description,
        line.descriptionUr ?? "",
        line.hsCode,
        line.uomCode,
        line.qty,
        line.rate,
        doc.taxOn ? line.taxRate : 0,
        includeSaleType ? line.saleType : "",
        valueExSt,
        headerTotals.grandTotal,
      ]);
    });
  }

  return rows;
}

export function serializeDocumentLineExportCsv(
  type: DocumentLineExportType,
  documents: DocumentLineExportSource[],
  linesByDocumentId: Map<string, DocumentLine[]>,
): { csv: string; rowCount: number } {
  const dataRows = buildDocumentLineCsvRows(type, documents, linesByDocumentId);
  const csv = serializeCsv([...DOCUMENT_LINE_EXPORT_HEADERS], dataRows);
  return { csv, rowCount: dataRows.length };
}

export function fiscalizeForDocumentType(type: string): boolean {
  return documentTypeSupportsFiscalize(type);
}

/** Fields that must never appear in exported CSV payloads. */
export const FORBIDDEN_DOCUMENT_EXPORT_KEYS = [
  "scenarioId",
  "fbrEnvironment",
  "fbrQrPayload",
] as const;
