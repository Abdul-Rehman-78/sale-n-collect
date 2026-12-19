import "server-only";

import { revalidatePath } from "next/cache";
import { saveDocument } from "@/actions/documents";
import { createParty } from "@/actions/parties";
import { documentHref } from "@/lib/document-routes";
import { normalizeNtn, validateNtn } from "@/lib/format";
import { PREFIX } from "@/lib/nav";
import { documentActionKey, type PermissionKey } from "@/lib/permissions";
import { requireRequestPermission } from "@/lib/permissions/request-access";
import {
  importBasePath,
  importModuleOf,
  importPartyKind,
  isDocumentImportType,
  type DocumentImportType,
} from "@/lib/purchase-import/constants";
import type { SaleSheetProgressEvent } from "@/lib/sales-import/progress";
import { matchCustomer, matchItem, readSalesSpreadsheetMatrix } from "@/lib/sales-import/read-spreadsheet";
import {
  parseSaleInvoiceSheet,
  type SaleInvoiceSheetSkip,
} from "@/lib/sales-import/spreadsheet";
import { db } from "@/lib/db";
import { listAllTenantParties } from "@/lib/lookups";
import { importFailureMessage } from "@/lib/purchase-import/import-failure";
import { assertImportRate } from "@/lib/purchase-import/import-rate-guard";
import { requireTenantId } from "@/lib/tenant-scope";
import type { Party } from "@/types/database";

export type SaleInvoiceSpreadsheetResult =
  | {
      ok: true;
      created: { id: string; number: string; href: string }[];
      skipped: SaleInvoiceSheetSkip[];
    }
  | { ok: false; message: string };

async function reserveDocumentNumbers(type: DocumentImportType, count: number) {
  if (!count) return [];
  const prefix = PREFIX[type] || "SI";
  const docs = await db.document.findMany({
    where: { type, number: { startsWith: `${prefix}-` } },
  });
  let maxSeq = 0;
  const pattern = new RegExp(`^${prefix}-(\\d+)$`);
  for (const doc of docs) {
    const match = doc.number.match(pattern);
    if (match) maxSeq = Math.max(maxSeq, Number.parseInt(match[1], 10));
  }
  return Array.from({ length: count }, (_, index) => `${prefix}-${String(maxSeq + 1 + index).padStart(4, "0")}`);
}

export async function runSaleInvoiceSpreadsheetImport(
  formData: FormData,
  emit?: (event: SaleSheetProgressEvent) => void,
): Promise<SaleInvoiceSpreadsheetResult> {
  const fail = (message: string): SaleInvoiceSpreadsheetResult => {
    emit?.({ type: "error", message });
    return { ok: false, message };
  };

  const rawType = formData.get("documentType");
  const documentType: DocumentImportType =
    typeof rawType === "string" && isDocumentImportType(rawType) ? rawType : "sale_invoice";
  const importModule = importModuleOf(documentType);
  const partyKind = importPartyKind(importModule);
  const partyLabel = partyKind === "vendor" ? "Vendor" : "Customer";
  const partyNoun = partyKind === "vendor" ? "vendor" : "customer";
  const uploadPerm = (importModule === "sale" ? "sales.import.upload" : "purchases.import.upload") as PermissionKey;

  await requireRequestPermission(uploadPerm);
  await requireRequestPermission(documentActionKey(documentType, "draft-create"));
  await requireTenantId("Document");
  await assertImportRate();

  const file = formData.get("file");
  const matrix = await readSalesSpreadsheetMatrix(file);
  if (!matrix.ok) return fail(matrix.message);

  const parsed = parseSaleInvoiceSheet(matrix.headers, matrix.rows);
  if (!parsed.ok) return fail(parsed.message);

  emit?.({ type: "extracted", invoiceCount: parsed.invoices.length, rows: parsed.sheetRows });

  const skipped = [...parsed.skipped];
  const created: { id: string; number: string; href: string }[] = [];
  if (!parsed.invoices.length) {
    emit?.({ type: "complete" });
    return { ok: true, created, skipped };
  }

  const fileName = file instanceof File ? file.name : "spreadsheet";
  const [parties, items, locations, numbers] = await Promise.all([
    listAllTenantParties({ kind: partyKind }),
    db.item.findMany({}),
    db.location.findMany({}),
    reserveDocumentNumbers(documentType, parsed.invoices.length),
  ]);
  const existingParties = [...parties];
  const catalog = [...items];
  const locationId = locations.find((location) => location.isDefault)?.id || locations[0]?.id;

  for (let index = 0; index < parsed.invoices.length; index += 1) {
    const row = parsed.invoices[index]!;
    emit?.({ type: "making", index: index + 1, total: parsed.invoices.length });
    try {
      if (row.ntn && !validateNtn(row.ntn)) {
        const message = `${partyLabel} NTN must be 7 digits, 7+check digit, or a 13-digit CNIC.`;
        skipped.push({ row: row.rowNumber, message });
        emit?.({ type: "failed", invoiceIndex: index, message });
        continue;
      }

      let partyRecord = matchCustomer(existingParties, row.customerName, row.ntn);
      if (
        partyRecord &&
        row.ntn &&
        normalizeNtn(partyRecord.ntn || "") &&
        normalizeNtn(partyRecord.ntn || "") !== normalizeNtn(row.ntn)
      ) {
        const message = `This ${partyNoun} name already exists with a different NTN.`;
        skipped.push({ row: row.rowNumber, message });
        emit?.({ type: "failed", invoiceIndex: index, message });
        continue;
      }
      if (!partyRecord) {
        const party = await createParty({
          kind: partyKind,
          name: row.customerName,
          ntn: row.ntn,
          strn: "",
          phone: "",
          address: "",
          registrationType: row.ntn ? "Registered" : "Unregistered",
          document: { type: documentType },
          skipRevalidate: true,
        });
        if (!party.ok) {
          skipped.push({ row: row.rowNumber, message: party.message });
          emit?.({ type: "failed", invoiceIndex: index, message: party.message });
          continue;
        }
        partyRecord = {
          id: party.party.id,
          name: party.party.name,
          ntn: party.party.ntn,
          kind: partyKind,
        } as Party;
        existingParties.push(partyRecord);
      }

      const lines = row.lines.map((line) => {
        const item = matchItem(catalog, line.sku, line.itemName);
        return {
          itemId: item?.id || "",
          itemCode: item?.sku || line.sku,
          description: item?.name || line.itemName,
          uomCode: line.unit,
          qty: line.qty,
          rate: line.rate,
          taxRate: line.taxRate,
          hsCode: line.hsCode || item?.hsCode || "",
        };
      });

      const result = await saveDocument({
        type: documentType,
        action: "draft",
        number: numbers[index],
        date: row.date,
        partyId: partyRecord.id,
        locationId,
        poNo: row.poNo,
        deliveryChallanNo: row.deliveryChallanNo,
        notes: row.notes || `Imported from ${fileName}`,
        discount: row.discount,
        taxOn: true,
        skipRevalidate: true,
        lines,
      });

      if (!result.ok) {
        const message = importFailureMessage(new Error(result.message));
        skipped.push({ row: row.rowNumber, message });
        emit?.({ type: "failed", invoiceIndex: index, message });
        continue;
      }
      const href = documentHref(documentType, { id: result.id, number: result.number });
      created.push({ id: result.id, number: result.number, href });
      emit?.({ type: "saved", invoiceIndex: index, number: result.number, href });
    } catch (error) {
      const message = importFailureMessage(error instanceof Error ? error : new Error("Could not create this document."));
      skipped.push({ row: row.rowNumber, message });
      emit?.({ type: "failed", invoiceIndex: index, message });
    }
  }

  revalidatePath(importBasePath(importModule));
  revalidatePath(`/docs/${documentType}`);
  if (created.length) {
    revalidatePath("/maintain/items");
    revalidatePath("/add-inventory");
    revalidatePath("/add-inventory/view");
  }
  skipped.sort((a, b) => a.row - b.row);
  emit?.({ type: "complete" });
  return { ok: true, created, skipped };
}
