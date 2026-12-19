import "server-only";

import { getSessionUser } from "@/lib/auth/session";
import { canRoleDeleteSalesDocuments } from "@/lib/document-delete";
import { canApproveSaleInvoices } from "@/lib/permissions/invoice-approval-access";
import { loadResolvedPermissionsForSession } from "./load-session-permissions";
import {
  buildDocumentCaps,
  EMPTY_DOCUMENT_CAPS,
  type DocumentCaps,
} from "./document-caps";

export async function loadDocumentCapsForType(type: string): Promise<DocumentCaps> {
  const [resolved, user] = await Promise.all([
    loadResolvedPermissionsForSession(),
    getSessionUser(),
  ]);
  if (!resolved) return EMPTY_DOCUMENT_CAPS;
  const caps = buildDocumentCaps(type, resolved);
  // Delete is limited to superadmin and company admin, regardless of assigned permission keys.
  const merged = { ...caps, delete: caps.delete && canRoleDeleteSalesDocuments(user?.role) };
  // Company admins and staff without Approve both need an invoice-specific approval.
  // Read-only page rendering uses the already-loaded resolved permissions; mutation-time
  // submission still re-verifies fresh DB rows via `gateFiscalize` / `load_save_document_context`.
  if (user && type === "sale_invoice" && !resolved.isSuperadminBypass && !canApproveSaleInvoices(resolved)) {
    return { ...merged, fiscalize: false, offline: false, requiresInvoiceApproval: true };
  }
  return merged;
}
