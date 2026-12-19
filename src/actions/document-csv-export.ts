"use server";

import { db } from "@/lib/db";
import {
  assertDocumentLineExportVolume,
  documentLineExportFilename,
  documentListStatus,
  fiscalizeForDocumentType,
  isDocumentLineExportType,
  MAX_DOCUMENT_LINE_EXPORT_IDS,
  partyBlockForExport,
  serializeDocumentLineExportCsv,
  taxOnForDocumentExport,
  type DocumentLineExportType,
} from "@/lib/document-csv/export";
import {
  dedupeDocumentsByNumber,
  filterDocumentListRows,
  type DocumentListFilterState,
} from "@/lib/document-list-filters";
import {
  documentActionKey,
  documentViewKey,
} from "@/lib/permissions";
import {
  guardPermission,
  requireSessionPermissions,
} from "@/lib/permissions/session-guard";
import { requireTenantId } from "@/lib/tenant-scope";
import { documentPayableAmount } from "@/lib/invoice-templates/utility-bill/payable-total";
import type { Document, DocumentLine, Party } from "@/types/database";
import { purgeDocumentsAfterLineExport } from "@/actions/documents";
import { getServerT } from "@/lib/i18n/server";

export type DocumentLineExportFilters = DocumentListFilterState & {
  documentIds?: string[];
  deleteAfterExport?: boolean;
};

export type DocumentLineExportResult =
  | {
      ok: true;
      csv: string;
      filename: string;
      rowCount: number;
      exportedDocumentCount: number;
      purge?: { deletedCount: number; skippedCount: number };
    }
  | { ok: false; message: string };

export async function exportDocumentLinesCsv(
  type: string,
  filters: DocumentLineExportFilters,
): Promise<DocumentLineExportResult> {
  const { permissions } = await requireSessionPermissions();
  await requireTenantId("Document");

  if (!isDocumentLineExportType(type)) {
    return { ok: false, message: "This document type cannot be exported as line CSV." };
  }

  const exportType: DocumentLineExportType = type;
  guardPermission(documentViewKey(exportType), permissions);
  guardPermission(documentActionKey(exportType, "export"), permissions);

  const deleteAfterExport = Boolean(filters.deleteAfterExport);
  if (deleteAfterExport) {
    guardPermission(documentActionKey(exportType, "delete"), permissions);
  }

  const t = await getServerT();

  const docs = await db.document.findMany({
    where: { type: exportType },
    orderBy: { createdAt: "desc" },
  });

  const deduped = dedupeDocumentsByNumber(docs as Document[]);
  const partyIds = [...new Set(deduped.map((d) => d.partyId).filter(Boolean))] as string[];
  const parties = partyIds.length
    ? await db.party.findMany({ where: { id: { in: partyIds } } })
    : [];
  const partyMap = new Map(parties.map((p) => [p.id, p as Party]));

  const listRows = deduped.map((d) => {
    const party = d.partyId ? partyMap.get(d.partyId) : undefined;
    return {
      id: d.id,
      number: d.number,
      date: d.date,
      status: documentListStatus(d),
      fbrStatus: d.fbrStatus,
      grandTotal: documentPayableAmount(d),
      cancelled: d.cancelled,
      partyName: party?.name ?? "—",
    };
  });

  let filteredIds = filterDocumentListRows(listRows, filters, {
    fiscalize: fiscalizeForDocumentType(exportType),
    t,
  }).map((row) => row.id);

  if (filters.documentIds?.length) {
    const allowed = new Set(filteredIds);
    const requested = filters.documentIds.slice(0, MAX_DOCUMENT_LINE_EXPORT_IDS);
    filteredIds = requested.filter((id) => allowed.has(id));
  }

  if (!filteredIds.length) {
    const { csv, rowCount } = serializeDocumentLineExportCsv(exportType, [], new Map());
    return {
      ok: true,
      csv,
      filename: documentLineExportFilename(exportType),
      rowCount,
      exportedDocumentCount: 0,
    };
  }

  const filteredDocs = deduped.filter((d) => filteredIds.includes(d.id));
  const lines = (await db.documentLine.findMany({
    where: { documentId: { in: filteredIds } },
  })) as DocumentLine[];

  const linesByDocumentId = new Map<string, DocumentLine[]>();
  for (const line of lines) {
    const bucket = linesByDocumentId.get(line.documentId) ?? [];
    bucket.push(line);
    linesByDocumentId.set(line.documentId, bucket);
  }

  const sources = filteredDocs.map((d) => {
    const party = d.partyId ? partyMap.get(d.partyId) : undefined;
    const partyBlock = partyBlockForExport(party);
    return {
      ...d,
      ...partyBlock,
      taxOn: taxOnForDocumentExport(exportType, d),
    };
  });

  const { rowCount } = serializeDocumentLineExportCsv(exportType, sources, linesByDocumentId);
  const volume = assertDocumentLineExportVolume(filteredDocs.length, rowCount);
  if (!volume.ok) {
    return { ok: false, message: volume.message };
  }

  const { csv } = serializeDocumentLineExportCsv(exportType, sources, linesByDocumentId);

  let purge: { deletedCount: number; skippedCount: number } | undefined;
  if (deleteAfterExport) {
    purge = await purgeDocumentsAfterLineExport(filteredIds);
  }

  return {
    ok: true,
    csv,
    filename: documentLineExportFilename(exportType),
    rowCount,
    exportedDocumentCount: filteredDocs.length,
    purge,
  };
}
