"use server";

import { meterCpu } from "@/lib/cpu-meter";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { nowIso, todayIso } from "@/lib/format";
import { documentHref } from "@/lib/document-routes";
import { saveDocument } from "@/actions/documents";
import { importFailureMessage, rethrowImportFailure } from "@/lib/purchase-import/import-failure";
import { assertImportRate } from "@/lib/purchase-import/import-rate-guard";
import { adjustCompanyFileStorageBytes, assertStorageAllowance } from "@/lib/storage-quota/server";
import {
  MAX_PURCHASE_PDF_BYTES,
  PURCHASE_IMPORT_TYPES,
  SALE_IMPORT_TYPES,
  importBasePath,
  importModuleOf,
  importPartyKind,
  isDocumentImportType,
  purchaseImportStorageExtension,
  resolvePurchaseImportMimeType,
  type DocumentImportType,
  type ImportModule,
} from "@/lib/purchase-import/constants";
import { extractPurchaseDocument } from "@/lib/purchase-import/extract";
import { sanitizeFileName } from "@/lib/sanitize-file-name";
import type { ExtractionResult } from "@/lib/purchase-import/extraction-result";
import { encodePdfBase64, decodePdfBase64 } from "@/lib/purchase-import/storage";
import { dedupeCatalogItems } from "@/lib/catalog-items";
import { restoreSourceAssociations, reviewIssues, validateReviewForSave } from "@/lib/purchase-import/review-model";
import { vendorSuggestionsFromExtraction } from "@/lib/purchase-import/review-suggestions";
import type { PurchaseDocumentImportSummary, PurchaseImportReviewedData } from "@/types/database";
import { documentActionKey, PermissionDeniedError, type PermissionKey } from "@/lib/permissions";
import {
  hasRequestPermission,
  requireAnyRequestPermission,
  requireRequestPermission,
} from "@/lib/permissions/request-access";
import { requireTenantId } from "@/lib/tenant-scope";
import { CUSTOM_ITEM_ID } from "@/lib/documents";

const IMPORT_PERMISSIONS = {
  purchase: {
    view: "purchases.import.view" as PermissionKey,
    upload: "purchases.import.upload" as PermissionKey,
    create: "purchases.import.create" as PermissionKey,
  },
  sale: {
    view: "sales.import.view" as PermissionKey,
    upload: "sales.import.upload" as PermissionKey,
    create: "sales.import.create" as PermissionKey,
  },
} as const;

function importPermission(module: ImportModule, action: "view" | "upload" | "create") {
  return IMPORT_PERMISSIONS[module][action];
}

function revalidateImport(importId: string, documentType: string) {
  const base = importBasePath(importModuleOf(documentType));
  revalidatePath(base);
  revalidatePath(`${base}/${importId}`);
  revalidatePath(`/docs/${documentType}`);
}

/**
 * Every import column except the base64 PDF. Only the file routes and retry
 * need `fileData`; list, review, and status reads must never pull it.
 */
const IMPORT_COLUMNS =
  "id,tenantId,documentType,fileName,fileSize,mimeType,storagePath,extractedData,reviewedData,extractionStatus,extractionError,documentId,createdAt,updatedAt";

type ExtractPurchaseDocumentFn = (
  fileBytes: Buffer,
  documentType: DocumentImportType,
  context: { importId: string; tenantId: string },
  sourceMimeType: string,
) => Promise<ExtractionResult>;

const runExtraction = extractPurchaseDocument as ExtractPurchaseDocumentFn;

function toImportSummary(row: {
  fileData?: string;
  [key: string]: unknown;
}): PurchaseDocumentImportSummary {
  const summary = { ...row };
  delete summary.fileData;
  return summary as PurchaseDocumentImportSummary;
}

async function attachDocumentNumbers(rows: PurchaseDocumentImportSummary[]) {
  const ids = [...new Set(rows.map((row) => row.documentId).filter(Boolean))] as string[];
  const partyIds = [...new Set(rows.map((row) => row.reviewedData?.partyId).filter(Boolean))] as string[];
  const [docs, vendors] = await Promise.all([
    ids.length ? db.document.findMany({ where: { id: { in: ids } } }) : [],
    partyIds.length ? db.party.findMany({ where: { id: { in: partyIds } } }) : [],
  ]);
  const numbers = new Map(docs.map((doc) => [doc.id, doc.number]));
  const names = new Map(vendors.map((party) => [party.id, party.name]));
  return rows.map((row) => ({
    ...row,
    documentNumber: row.documentId ? numbers.get(row.documentId) : undefined,
    vendorDisplayName: (row.reviewedData?.partyId ? names.get(row.reviewedData.partyId) : undefined) || row.extractedData?.vendorName || "",
  }));
}

function defaultReviewedData(
  extracted: ExtractionResult,
  locationId: string | null
): PurchaseImportReviewedData {
  return {
    partyId: null,
    locationId,
    lines: extracted.lines.map((line, sourceLineIndex) => ({
      sourceLineIndex,
      itemId: "",
      description: line.description || "",
      itemCode: line.itemCode || "",
      hsCode: line.hsCode || "",
      uomCode: line.uomCode || "pcs",
      qty: line.qty ?? 1,
      rate: line.rate ?? 0,
      taxRate: line.taxRate ?? 18,
    })),
    date: extracted.documentDate?.trim() || todayIso(),
    notes: extracted.notes || "",
    discount: extracted.discount || 0,
    poNo: extracted.poNumber || "",
    deliveryChallanNo: extracted.deliveryChallan || "",
    linkToDocumentId: null,
    updatedAt: nowIso(),
  };
}

function requireEditableReview(row: PurchaseDocumentImportSummary) {
  if (row.documentId || row.extractionStatus === "linked") throw new Error("This import is already linked to a draft. Open the draft to make changes.");
  if (row.extractionStatus !== "needs_review") throw new Error("Wait for a successful extraction before editing the review");
}

async function listImports(module: ImportModule, documentType?: string): Promise<PurchaseDocumentImportSummary[]> {
  await requireRequestPermission(importPermission(module, "view"));

  const allowed = (module === "sale" ? SALE_IMPORT_TYPES : PURCHASE_IMPORT_TYPES).map((type) => type.value);
  const selected = documentType && allowed.includes(documentType as (typeof allowed)[number]) ? documentType : undefined;
  try {
    const rows = await db.purchaseDocumentImport.findMany({
      where: { documentType: selected ?? { in: allowed } },
      select: IMPORT_COLUMNS,
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    const summaries = rows.map(toImportSummary);
    return attachDocumentNumbers(summaries);
  } catch (err) {
    if (err instanceof PermissionDeniedError) throw err;
    const message = err instanceof Error ? err.message : "Database request failed";
    if (message.includes("PurchaseDocumentImport") || message.includes("PGRST205")) {
      return [];
    }
    throw err;
  }
}

export async function listPurchaseImports(documentType?: string) {
  return listImports("purchase", documentType);
}

export async function listSaleImports(documentType?: string) {
  return listImports("sale", documentType);
}

export async function getPurchaseImportSetupStatus(module: ImportModule = "purchase") {
  await requireRequestPermission(importPermission(module, "view"));

  try {
    await db.purchaseDocumentImport.findMany({ select: "id", take: 1 });
    return { ready: true as const, message: "" };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Database request failed";
    if (message.includes("PurchaseDocumentImport") || message.includes("PGRST205")) {
      return {
        ready: false as const,
        message: "The PurchaseDocumentImport table has not been created yet.",
      };
    }
    throw err;
  }
}

export async function getPurchaseImport(id: string) {
  const row = await db.purchaseDocumentImport.findFirst({ where: { id }, select: IMPORT_COLUMNS });
  if (!row) return null;
  await requireRequestPermission(importPermission(importModuleOf(row.documentType), "view"));
  return toImportSummary(row);
}

/**
 * Lightweight status read for polling extraction progress: only ids and status,
 * never the rows or the PDF.
 */
export async function getPurchaseImportStatuses(ids: string[]) {
  return meterCpu("action:purchase-imports.getPurchaseImportStatuses", () => getPurchaseImportStatusesImpl(ids));
}

async function getPurchaseImportStatusesImpl(ids: string[]) {
  const unique = [...new Set(ids.filter(Boolean))].slice(0, 100);
  if (!unique.length) return [];
  const rows = await db.purchaseDocumentImport.findMany({
    where: { id: { in: unique } },
    select: "id,documentType,extractionStatus,documentId",
  });
  if (!rows.length) {
    await requireAnyRequestPermission([importPermission("purchase", "view"), importPermission("sale", "view")]);
    return [];
  }
  const modules = new Set(rows.map((row) => importModuleOf(row.documentType)));
  for (const importSide of modules) {
    await requireRequestPermission(importPermission(importSide, "view"));
  }
  return rows.map((row) => ({
    id: row.id,
    extractionStatus: row.extractionStatus,
    linked: Boolean(row.documentId),
  }));
}

export async function getPurchaseImportPdfUrl(id: string) {
  const row = await db.purchaseDocumentImport.findFirst({ where: { id }, select: "id,documentType" });
  if (!row) throw new Error("Import record not found");
  await requireRequestPermission(importPermission(importModuleOf(row.documentType), "view"));
  return `/api/purchase-imports/${id}/pdf`;
}

export async function getPurchaseImportReviewContext(id: string) {
  const row = await db.purchaseDocumentImport.findFirst({ where: { id }, select: IMPORT_COLUMNS });
  if (!row || !isDocumentImportType(row.documentType)) return null;
  const importSide = importModuleOf(row.documentType);
  await requireRequestPermission(importPermission(importSide, "view"));
  const partyKind = importPartyKind(importSide);

  const [vendors, items, locations, canCreate, canUpload] = await Promise.all([
    db.party.findMany({ where: { kind: partyKind } }),
    db.item.findMany({}),
    db.location.findMany({}),
    hasRequestPermission(importPermission(importSide, "create")),
    hasRequestPermission(importPermission(importSide, "upload")),
  ]);
  const canDraft = await hasRequestPermission(documentActionKey(row.documentType, "draft-create"));

  const defaultLocation = locations.find((l) => l.isDefault) || locations[0] || null;
  const extracted = row.extractedData as ExtractionResult | null;
  const reviewed =
    (row.reviewedData ? restoreSourceAssociations(row.reviewedData, extracted) : null) ||
    (extracted ? defaultReviewedData(extracted, defaultLocation?.id ?? null) : null);

  const [duplicate, linkedDocument] = await Promise.all([
    findDuplicateImportDocument(id, row.documentType, row.fileName, row.fileSize),
    row.documentId ? db.document.findFirst({ where: { id: row.documentId } }) : null,
  ]);
  const vendorSuggestions = vendorSuggestionsFromExtraction(extracted, vendors, partyKind);
  const documentNumber: string | undefined = linkedDocument?.number;

  const extractionStale =
    Boolean(row.reviewedData?.updatedAt) &&
    row.reviewedData!.updatedAt < row.updatedAt &&
    row.extractionStatus === "needs_review";

  return {
    module: importSide,
    partyKind,
    import: toImportSummary({ ...row, documentNumber }),
    vendors,
    items: dedupeCatalogItems(items),
    locations,
    reviewed,
    vendorSuggestions,
    duplicate: duplicate
      ? {
          importId: duplicate.prior.id,
          documentId: duplicate.existing.id,
          documentNumber: duplicate.existing.number,
        }
      : null,
    permissions: {
      canSave: canCreate && canDraft && row.extractionStatus === "needs_review" && !row.documentId,
      canConfirm: canCreate && canDraft && row.extractionStatus === "needs_review" && !row.documentId,
      canRetry: canUpload && row.extractionStatus !== "linked" && row.extractionStatus !== "processing" && !row.documentId,
      readOnly: !(canCreate && canDraft) || Boolean(row.documentId) || row.extractionStatus !== "needs_review",
    },
    extractionStale,
  };
}

async function uploadPurchaseImportWork(formData: FormData) {
  const documentType = String(formData.get("documentType") || "");
  const file = formData.get("file");

  if (!isDocumentImportType(documentType)) {
    throw new Error("Select a valid document type");
  }
  const importSide = importModuleOf(documentType);
  await requireRequestPermission(importPermission(importSide, "upload"));
  if (!(file instanceof File)) {
    throw new Error("Choose a PDF or image file to upload");
  }
  const mimeType = resolvePurchaseImportMimeType(file);
  if (!mimeType) {
    throw new Error("Only PDF, JPEG, PNG, WebP, or GIF files are supported");
  }
  if (!file.size) throw new Error("Choose a non-empty file to upload");
  if (file.size > MAX_PURCHASE_PDF_BYTES) {
    throw new Error(`File must be ${MAX_PURCHASE_PDF_BYTES / (1024 * 1024)} MB or smaller`);
  }

  const tenantId = await requireTenantId("PurchaseDocumentImport");
  await assertImportRate();
  const allowance = await assertStorageAllowance(tenantId, file.size);
  if (!allowance.ok) {
    throw new Error(allowance.message);
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  const id = crypto.randomUUID();
  const now = nowIso();
  const extension = purchaseImportStorageExtension(mimeType, file.name);
  const storagePath = `${tenantId}/${documentType}/${id}.${extension}`;

  await db.purchaseDocumentImport.create({
    data: {
      id,
      documentType,
      fileName: sanitizeFileName(file.name, "upload"),
      fileSize: file.size,
      mimeType,
      storagePath,
      fileData: encodePdfBase64(bytes),
      extractedData: null,
      reviewedData: null,
      extractionStatus: "processing",
      extractionError: "",
      documentId: null,
      createdAt: now,
      updatedAt: now,
    },
  });
  await adjustCompanyFileStorageBytes(tenantId, "documentUploadsBytes", file.size, 1);

  try {
    const extracted = await runExtraction(bytes, documentType, { importId: id, tenantId }, mimeType);

    await db.purchaseDocumentImport.update({
      where: { id },
      data: {
        extractedData: extracted,
        extractionStatus: "needs_review",
        extractionError: "",
        updatedAt: nowIso(),
      },
    });
  } catch (err) {
    const message = importFailureMessage(err);
    await db.purchaseDocumentImport.update({
      where: { id },
      data: {
        extractionStatus: "failed",
        extractionError: message,
        updatedAt: nowIso(),
      },
    });
    revalidateImport(id, documentType);
    return { ok: false as const, id, href: `${importBasePath(importSide)}/${id}`, error: message };
  }

  revalidateImport(id, documentType);
  return { ok: true as const, id, href: `${importBasePath(importSide)}/${id}` };
}

async function findLinkedImportDocument(importId: string) {
  const row = await db.purchaseDocumentImport.findFirst({ where: { id: importId } });
  if (!row?.documentId) return null;
  const existing = await db.document.findFirst({ where: { id: row.documentId } });
  if (!existing) return null;
  return { row, existing };
}

async function findDuplicateImportDocument(
  importId: string,
  documentType: string,
  fileName: string,
  fileSize: number
) {
  const matches = await db.purchaseDocumentImport.findMany({
    where: {
      documentType,
      fileName,
      fileSize,
      extractionStatus: "linked",
    },
    select: IMPORT_COLUMNS,
    orderBy: { createdAt: "asc" },
  });
  const prior = matches.find((row) => row.documentId && row.id !== importId);
  if (!prior?.documentId) return null;
  const existing = await db.document.findFirst({ where: { id: prior.documentId } });
  if (!existing) return null;
  return { prior, existing };
}

export async function savePurchaseImportReview(importId: string, reviewed: PurchaseImportReviewedData) {
  const row = await db.purchaseDocumentImport.findFirst({ where: { id: importId } });
  if (!row) throw new Error("Import record not found");
  await requireRequestPermission(importPermission(importModuleOf(row.documentType), "create"));
  await requireRequestPermission(documentActionKey(row.documentType, "draft-create"));

  requireEditableReview(toImportSummary(row));
  const savedAt = nowIso();
  const payload: PurchaseImportReviewedData = {
    ...validateReviewForSave(reviewed),
    updatedAt: savedAt,
  };

  await db.purchaseDocumentImport.update({
    where: { id: importId },
    data: { reviewedData: payload, updatedAt: savedAt },
  });

  revalidateImport(importId, row.documentType);
  return { ok: true as const, savedAt };
}

export async function resetPurchaseImportReview(importId: string) {
  const row = await db.purchaseDocumentImport.findFirst({ where: { id: importId } });
  if (!row) throw new Error("Import record not found");
  await requireRequestPermission(importPermission(importModuleOf(row.documentType), "create"));
  await requireRequestPermission(documentActionKey(row.documentType, "draft-create"));
  requireEditableReview(toImportSummary(row));

  const extracted = row.extractedData as ExtractionResult | null;
  if (!extracted) throw new Error("No extraction snapshot to reset from");

  const locations = await db.location.findMany({});
  const defaultLocation = locations.find((l) => l.isDefault) || locations[0] || null;
  const reviewed = defaultReviewedData(extracted, defaultLocation?.id ?? null);

  await db.purchaseDocumentImport.update({
    where: { id: importId },
    data: { reviewedData: reviewed, updatedAt: reviewed.updatedAt },
  });

  revalidateImport(importId, row.documentType);
  return { reviewed };
}

async function confirmImportDraftWork(importId: string) {
  const linked = await findLinkedImportDocument(importId);
  if (linked) {
    await requireRequestPermission(importPermission(importModuleOf(linked.row.documentType), "create"));
    await requireRequestPermission(documentActionKey(linked.row.documentType, "draft-create"));
    return {
      documentId: linked.existing.id,
      number: linked.existing.number,
      href: documentHref(linked.row.documentType, linked.existing),
    };
  }

  const row = await db.purchaseDocumentImport.findFirst({ where: { id: importId } });
  if (!row) throw new Error("Import record not found");
  await requireRequestPermission(importPermission(importModuleOf(row.documentType), "create"));
  if (row.extractionStatus !== "needs_review" && row.extractionStatus !== "linked") {
    throw new Error("Import is not ready to confirm");
  }
  if (!row.extractedData) {
    throw new Error("Import must be successfully extracted before creating a document");
  }

  await requireRequestPermission(documentActionKey(row.documentType, "draft-create"));

  const reviewed = row.reviewedData as PurchaseImportReviewedData | null;
  if (!reviewed) {
    throw new Error("Save your review before confirming the draft");
  }

  validateReviewForSave(reviewed);
  const blocking = reviewIssues(reviewed, row.extractedData, row.documentType).filter((issue) => issue.blocking);
  if (blocking.length) throw new Error(blocking.map((issue) => issue.message).join(". "));

  if (reviewed.linkToDocumentId) {
    const existing = await db.document.findFirst({ where: { id: reviewed.linkToDocumentId } });
    if (!existing || existing.type !== row.documentType) throw new Error("Linked document was not found");
    const candidate = await findDuplicateImportDocument(importId, row.documentType, row.fileName, row.fileSize);
    if (candidate?.existing.id !== existing.id) throw new Error("Choose the existing draft for this duplicate file");

    const linkTarget = await db.purchaseDocumentImport.findFirst({ where: { id: importId } });
    if (!linkTarget?.documentId) {
      await db.purchaseDocumentImport.update({
        where: { id: importId },
        data: {
          documentId: existing.id,
          extractionStatus: "linked",
          updatedAt: nowIso(),
        },
      });
    }

    revalidateImport(importId, row.documentType);

    return {
      documentId: existing.id,
      number: existing.number,
      href: documentHref(row.documentType, existing),
    };
  }

  const partyKind = importPartyKind(importModuleOf(row.documentType));
  const partyNoun = partyKind === "customer" ? "customer" : "vendor";
  if (!reviewed.partyId?.trim()) {
    throw new Error(`Select a ${partyNoun} before confirming the draft`);
  }

  const vendor = await db.party.findFirst({ where: { id: reviewed.partyId, kind: partyKind } });
  if (!vendor) throw new Error(`Select a ${partyNoun} from this company`);
  if (reviewed.locationId && !(await db.location.findFirst({ where: { id: reviewed.locationId } }))) throw new Error("Select a location from this company");
  const itemIds = [...new Set(reviewed.lines.map((line) => line.itemId).filter((id) => id && id !== CUSTOM_ITEM_ID))];
  if (itemIds.length) {
    const items = await db.item.findMany({ where: { id: { in: itemIds } } });
    if (items.length !== itemIds.length) throw new Error("Select catalog items from this company");
  }

  const duplicate = await findDuplicateImportDocument(
    importId,
    row.documentType,
    row.fileName,
    row.fileSize
  );
  if (duplicate && !reviewed.linkToDocumentId && reviewed.duplicateChoice !== "create_new") {
    throw new Error(
      `A draft already exists for this file (${duplicate.existing.number}). Link to it or choose Create a new draft.`
    );
  }

  const lines = reviewed.lines
    .filter((line) => line.description?.trim())
    .map((line) => ({
      itemId: line.itemId || "",
      itemCode: line.itemCode || "",
      description: line.description.trim(),
      descriptionUr: typeof line.descriptionUr === "string" ? line.descriptionUr.trim() : "",
      uomCode: line.uomCode || "pcs",
      qty: line.qty ?? 1,
      rate: line.rate ?? 0,
      taxRate: line.taxRate ?? 18,
      hsCode: line.hsCode || "",
    }));

  const result = await saveDocument({
    sourceImportId: importId,
    type: row.documentType,
    date: reviewed.date || undefined,
    partyId: reviewed.partyId,
    locationId: reviewed.locationId || undefined,
    poNo: reviewed.poNo || "",
    deliveryChallanNo: reviewed.deliveryChallanNo || "",
    notes: reviewed.notes || `Imported from ${row.fileName}`,
    discount: reviewed.discount || 0,
    lines,
    action: "draft",
  });

  if (result.ok === false) {
    throw new Error(result.message);
  }

  const beforeLink = await db.purchaseDocumentImport.findFirst({ where: { id: importId } });
  if (!beforeLink?.documentId) {
    await db.purchaseDocumentImport.update({
      where: { id: importId },
      data: {
        documentId: result.id,
        extractionStatus: "linked",
        updatedAt: nowIso(),
      },
    });
  } else {
    const again = await findLinkedImportDocument(importId);
    if (again) {
      return {
        documentId: again.existing.id,
        number: again.existing.number,
        href: documentHref(row.documentType, again.existing),
      };
    }
  }

  revalidateImport(importId, row.documentType);

  const doc = await db.document.findFirst({ where: { id: result.id } });
  return {
    documentId: result.id,
    number: doc?.number || result.number,
    href: doc ? documentHref(row.documentType, doc) : `/docs/${row.documentType}/${result.id}`,
  };
}

async function retryPurchaseImportWork(importId: string) {
  const row = await db.purchaseDocumentImport.findFirst({ where: { id: importId } });
  if (!row) throw new Error("Import record not found");
  if (!isDocumentImportType(row.documentType)) throw new Error("Invalid document type");
  await requireRequestPermission(importPermission(importModuleOf(row.documentType), "upload"));
  if (row.documentId || row.extractionStatus === "linked") throw new Error("This import is already linked to a draft");
  if (row.extractionStatus === "processing") throw new Error("Extraction is already in progress");
  if (!row.fileData) throw new Error("Source file data is missing for this import");

  const tenantId = await requireTenantId("PurchaseDocumentImport");
  await assertImportRate();
  const bytes = decodePdfBase64(row.fileData);
  const documentType = row.documentType;

  await db.purchaseDocumentImport.update({
    where: { id: importId },
    data: {
      extractionStatus: "processing",
      extractionError: "",
      updatedAt: nowIso(),
    },
  });

  try {
    const extracted = await runExtraction(
      bytes,
      documentType,
      { importId, tenantId },
      row.mimeType || "application/pdf",
    );
    await db.purchaseDocumentImport.update({
      where: { id: importId },
      data: {
        extractedData: extracted,
        extractionStatus: "needs_review",
        extractionError: "",
        updatedAt: nowIso(),
      },
    });
  } catch (err) {
    const message = importFailureMessage(err);
    await db.purchaseDocumentImport.update({
      where: { id: importId },
      data: {
        extractionStatus: "failed",
        extractionError: message,
        updatedAt: nowIso(),
      },
    });
    revalidateImport(importId, documentType);
    return { ok: false as const, id: importId, href: `${importBasePath(importModuleOf(documentType))}/${importId}`, error: message };
  }

  revalidateImport(importId, documentType);
  return { ok: true as const, id: importId, href: `${importBasePath(importModuleOf(documentType))}/${importId}` };
}

async function uploadPurchaseImportImpl(formData: FormData) {
  try {
    return await uploadPurchaseImportWork(formData);
  } catch (error) {
    rethrowImportFailure(error);
  }
}

async function confirmImportDraftImpl(importId: string) {
  try {
    return await confirmImportDraftWork(importId);
  } catch (error) {
    rethrowImportFailure(error);
  }
}

async function retryPurchaseImportImpl(importId: string) {
  try {
    return await retryPurchaseImportWork(importId);
  } catch (error) {
    rethrowImportFailure(error);
  }
}

export async function uploadPurchaseImport(...args: Parameters<typeof uploadPurchaseImportImpl>): ReturnType<typeof uploadPurchaseImportImpl> {
  return meterCpu("action:purchase-imports.uploadPurchaseImport", () => uploadPurchaseImportImpl(...args));
}

export async function confirmImportDraft(...args: Parameters<typeof confirmImportDraftImpl>): ReturnType<typeof confirmImportDraftImpl> {
  return meterCpu("action:purchase-imports.confirmImportDraft", () => confirmImportDraftImpl(...args));
}

export async function retryPurchaseImport(...args: Parameters<typeof retryPurchaseImportImpl>): ReturnType<typeof retryPurchaseImportImpl> {
  return meterCpu("action:purchase-imports.retryPurchaseImport", () => retryPurchaseImportImpl(...args));
}
