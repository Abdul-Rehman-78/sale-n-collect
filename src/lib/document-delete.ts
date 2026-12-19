import type { DocumentCaps } from "@/lib/permissions/document-caps";
import { DOCUMENT_META } from "@/lib/nav";
import { DOCUMENT_TYPE_GROUP } from "@/lib/permissions/document-actions";

export type DocumentDeleteState = {
  status: string;
  fbrStatus: string;
  cancelled: boolean;
  /** Set only for a sandbox-fiscalized invoice deleted by a company admin (see isSandboxFiscalDeletable). */
  sandboxFiscalDeletable?: boolean;
};

/**
 * Sandbox-testing documents are visible only to platform superadmin. Company admins and staff
 * never see them in lists, on detail pages, or by direct URL.
 * Non-fiscalizable documents (e.g. Purchase Orders, GRNs, Purchase Invoices) are never hidden.
 */
export function isSandboxDocumentHiddenFrom(
  doc: { fbrEnvironment?: string | null; type?: string | null },
  role: string | null | undefined,
): boolean {
  if (doc.type && !DOCUMENT_META[doc.type]?.fiscalize) return false;
  return doc.fbrEnvironment === "sandbox" && role !== "superadmin";
}

/** Only platform superadmins (acting in a company) and company admins may delete sales documents. Staff never can. */
export function canRoleDeleteSalesDocuments(role: string | null | undefined): boolean {
  return role === "superadmin" || role === "admin";
}

/**
 * Sandbox-testing invoices may be deleted even after sandbox fiscalization, by superadmin or company admin.
 * Production fiscalized invoices are never deletable.
 */
export function isSandboxFiscalDeletable(
  doc: { fbrEnvironment?: string | null },
  role: string | null | undefined,
): boolean {
  return canRoleDeleteSalesDocuments(role) && doc.fbrEnvironment === "sandbox";
}

export function isSalesOrPurchasesDocumentType(type: string): boolean {
  const group = DOCUMENT_TYPE_GROUP[type];
  return group === "sales" || group === "purchases";
}

export function documentDeleteError(doc: DocumentDeleteState): string | null {
  if (doc.cancelled || doc.status === "cancelled") {
    return "Cancelled documents cannot be deleted.";
  }
  if (doc.fbrStatus === "fiscalized" && !doc.sandboxFiscalDeletable) {
    return "Fiscalized documents cannot be deleted.";
  }
  if (doc.fbrStatus === "pending") {
    return "FBR submission is pending. Wait for it to finish before deleting this document.";
  }
  if (doc.status === "draft" || doc.status === "posted") {
    return null;
  }
  return "This document cannot be deleted.";
}

export function isPostedDocumentDelete(doc: DocumentDeleteState): boolean {
  return doc.status === "posted";
}

export function canDeleteDocumentListRow(
  doc: DocumentDeleteState,
  caps: Pick<DocumentCaps, "delete">,
): boolean {
  return caps.delete && !documentDeleteError(doc);
}

/** Documents that can be purged after a line CSV export (same rules as list delete). */
export function isEligibleForLineExportPurge(doc: DocumentDeleteState): boolean {
  return documentDeleteError(doc) === null;
}
