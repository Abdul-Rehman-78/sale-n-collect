import "server-only";

import { lineTotals } from "@/lib/document-totals";
import { normalizeNtn, validateNtn } from "@/lib/format";
import { listAllTenantParties } from "@/lib/lookups";
import { documentActionKey, type PermissionKey } from "@/lib/permissions";
import { requireRequestPermission } from "@/lib/permissions/request-access";
import {
  importModuleOf,
  importPartyKind,
  isDocumentImportType,
  type DocumentImportType,
} from "@/lib/purchase-import/constants";
import { validatePurchaseOrderDraft } from "@/lib/purchase-order-draft-validation";
import { matchCustomer, readSalesSpreadsheetMatrix } from "@/lib/sales-import/read-spreadsheet";
import { parseSaleInvoiceSheet } from "@/lib/sales-import/spreadsheet";
import { requireTenantId } from "@/lib/tenant-scope";
import type { Party } from "@/types/database";

const PREVIEW_MAX_ROWS = 50;

export type SalesSpreadsheetGridPreviewResult =
  | {
      ok: true;
      headers: string[];
      rows: string[][];
      totalRows: number;
    }
  | { ok: false; message: string };

export type SalesSpreadsheetPreviewRow = {
  key: string;
  rowNumber: number;
  documentGroupIndex: number | null;
  customerName: string;
  ntn: string;
  date: string;
  itemName: string;
  qty: string;
  rate: string;
  lineCount: number;
  amountPkr: string;
  action: "create" | "skip";
  customerStatus: "existing" | "new" | null;
  reason: string;
};

export type SalesSpreadsheetPreviewResult =
  | {
      ok: true;
      documentType: DocumentImportType;
      readyDocuments: number;
      readyRows: number;
      totalLines: number;
      newCustomers: number;
      skipRows: number;
      rows: SalesSpreadsheetPreviewRow[];
    }
  | { ok: false; message: string };

function resolveDocumentType(formData: FormData): DocumentImportType {
  const rawType = formData.get("documentType");
  return typeof rawType === "string" && isDocumentImportType(rawType) ? rawType : "sale_invoice";
}

export async function readSalesSpreadsheetPreviewGrid(
  formData: FormData,
): Promise<SalesSpreadsheetGridPreviewResult> {
  const documentType = resolveDocumentType(formData);
  const importModule = importModuleOf(documentType);
  const uploadPerm = (importModule === "sale" ? "sales.import.upload" : "purchases.import.upload") as PermissionKey;
  await requireRequestPermission(uploadPerm);
  await requireTenantId("Document");

  const matrix = await readSalesSpreadsheetMatrix(formData.get("file"));
  if (!matrix.ok) return matrix;
  return {
    ok: true,
    headers: matrix.headers,
    rows: matrix.rows.slice(0, PREVIEW_MAX_ROWS),
    totalRows: matrix.rows.length,
  };
}

export async function previewSalesSpreadsheetImport(
  formData: FormData,
): Promise<SalesSpreadsheetPreviewResult> {
  const documentType = resolveDocumentType(formData);
  const importModule = importModuleOf(documentType);
  const partyKind = importPartyKind(importModule);
  const partyLabel = partyKind === "vendor" ? "Vendor" : "Client";
  const partyNoun = partyKind === "vendor" ? "vendor" : "client";
  const uploadPerm = (importModule === "sale" ? "sales.import.upload" : "purchases.import.upload") as PermissionKey;

  await requireRequestPermission(uploadPerm);
  await requireRequestPermission(documentActionKey(documentType, "draft-create"));
  await requireTenantId("Document");

  const matrix = await readSalesSpreadsheetMatrix(formData.get("file"));
  if (!matrix.ok) return matrix;

  const parsed = parseSaleInvoiceSheet(matrix.headers, matrix.rows);
  if (!parsed.ok) return parsed;

  const parties = parsed.invoices.length ? await listAllTenantParties({ kind: partyKind }) : [];
  const existingParties = [...parties];

  type GroupStatus =
    | {
        ok: true;
        draftNumber: number;
        customerStatus: "existing" | "new";
        lineCount: number;
        amountPkr: string;
      }
    | { ok: false; message: string };

  const groupStatuses = new Map<number, GroupStatus>();
  let readyDocuments = 0;
  let totalLines = 0;
  let newCustomers = 0;

  for (let index = 0; index < parsed.invoices.length; index += 1) {
    const invoice = parsed.invoices[index]!;
    if (invoice.ntn && !validateNtn(invoice.ntn)) {
      groupStatuses.set(index, {
        ok: false,
        message: `${partyLabel} NTN must be 7 digits, 7+check digit, or a 13-digit CNIC.`,
      });
      continue;
    }

    const existing = matchCustomer(existingParties, invoice.customerName, invoice.ntn);
    if (
      existing &&
      invoice.ntn &&
      normalizeNtn(existing.ntn || "") &&
      normalizeNtn(existing.ntn || "") !== normalizeNtn(invoice.ntn)
    ) {
      groupStatuses.set(index, {
        ok: false,
        message: `This ${partyNoun} name already exists with a different NTN.`,
      });
      continue;
    }

    if (documentType === "purchase_order") {
      const poIssues = validatePurchaseOrderDraft({
        partyId: existing?.id || "preview-party",
        lines: invoice.lines.map((line) => ({
          description: line.itemName,
          qty: line.qty,
          rate: line.rate,
          taxRate: line.taxRate,
        })),
        discount: invoice.discount,
        taxOn: true,
      });
      if (poIssues.length > 0) {
        groupStatuses.set(index, {
          ok: false,
          message: poIssues[0]!.message,
        });
        continue;
      }
    }

    let customerStatus: "existing" | "new" = "existing";
    if (!existing) {
      customerStatus = "new";
      newCustomers += 1;
      existingParties.push({
        id: `preview-new-${index}`,
        name: invoice.customerName,
        ntn: invoice.ntn,
        kind: partyKind,
      } as Party);
    }

    readyDocuments += 1;
    totalLines += invoice.lines.length;
    const totals = lineTotals(
      invoice.lines.map((line) => ({
        qty: line.qty,
        rate: line.rate,
        taxRate: line.taxRate,
        discount: 0,
      })),
      true,
      invoice.discount,
    );
    const amountPkr = Math.round(totals.grandTotal).toLocaleString("en-PK");

    groupStatuses.set(index, {
      ok: true,
      draftNumber: readyDocuments,
      customerStatus,
      lineCount: invoice.lines.length,
      amountPkr,
    });
  }

  const seenReadyDrafts = new Set<number>();
  let readyRows = 0;
  let skipRows = 0;

  const rows: SalesSpreadsheetPreviewRow[] = parsed.sheetRows.map((sheetRow, idx) => {
    if (sheetRow.message || sheetRow.invoiceIndex == null) {
      skipRows += 1;
      return {
        key: `skip-${sheetRow.rowNumber}-${idx}`,
        rowNumber: sheetRow.rowNumber,
        documentGroupIndex: null,
        customerName: sheetRow.customerName,
        ntn: sheetRow.ntn,
        date: sheetRow.date,
        itemName: sheetRow.itemName,
        qty: sheetRow.qty,
        rate: sheetRow.rate,
        lineCount: 0,
        amountPkr: "",
        action: "skip",
        customerStatus: null,
        reason: sheetRow.message || "Row could not be parsed.",
      };
    }

    const group = groupStatuses.get(sheetRow.invoiceIndex);
    if (!group || !group.ok) {
      skipRows += 1;
      return {
        key: `skip-${sheetRow.rowNumber}-${idx}`,
        rowNumber: sheetRow.rowNumber,
        documentGroupIndex: null,
        customerName: sheetRow.customerName,
        ntn: sheetRow.ntn,
        date: sheetRow.date,
        itemName: sheetRow.itemName,
        qty: sheetRow.qty,
        rate: sheetRow.rate,
        lineCount: 0,
        amountPkr: "",
        action: "skip",
        customerStatus: null,
        reason: group && !group.ok ? group.message : "Row could not be validated.",
      };
    }

    readyRows += 1;
    const isFirstRowOfDraft = !seenReadyDrafts.has(group.draftNumber);
    seenReadyDrafts.add(group.draftNumber);
    const lineWord = group.lineCount === 1 ? "line" : "lines";
    const partyCopy =
      group.customerStatus === "new" ? `New ${partyNoun} will be created` : `Existing ${partyNoun}`;
    const reason = isFirstRowOfDraft
      ? `Draft #${group.draftNumber} · ${partyCopy} (${group.lineCount} ${lineWord})`
      : `Merged into Draft #${group.draftNumber} (same NTN & date)`;

    return {
      key: `create-${sheetRow.rowNumber}-${idx}`,
      rowNumber: sheetRow.rowNumber,
      documentGroupIndex: group.draftNumber,
      customerName: sheetRow.customerName,
      ntn: sheetRow.ntn,
      date: sheetRow.date,
      itemName: sheetRow.itemName,
      qty: sheetRow.qty,
      rate: sheetRow.rate,
      lineCount: group.lineCount,
      amountPkr: group.amountPkr,
      action: "create",
      customerStatus: group.customerStatus,
      reason,
    };
  });

  return {
    ok: true,
    documentType,
    readyDocuments,
    readyRows,
    totalLines,
    newCustomers,
    skipRows,
    rows,
  };
}
