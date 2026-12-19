import type { PermissionKey } from "./catalog";
import type { ResolvedPermissions } from "./types";

export const APPROVE_FISCALIZE_KEY = "sales.sale_invoice.approve_fiscalize" as PermissionKey;
export const INVOICE_REVIEW_PREREQUISITES = [
  "sales.sale_invoice.view",
  "sales.sale_invoice.post",
  "sales.sale_invoice.fiscalize",
] as const;

export function canApproveSaleInvoices(permissions: ResolvedPermissions): boolean {
  return permissions.isSuperadminBypass || (
    permissions.keys.has(APPROVE_FISCALIZE_KEY) &&
    INVOICE_REVIEW_PREREQUISITES.every((key) => permissions.keys.has(key as PermissionKey))
  );
}

/** Explicitly disabling a prerequisite wins over an inconsistent copied/bulk grant. */
export function normalizeInvoiceReviewerAccess(
  access: Record<string, boolean>,
  patch: Record<string, boolean>,
): void {
  if (!access[APPROVE_FISCALIZE_KEY]) return;
  if (INVOICE_REVIEW_PREREQUISITES.some((key) => patch[key] === false)) {
    access[APPROVE_FISCALIZE_KEY] = false;
  } else {
    for (const key of INVOICE_REVIEW_PREREQUISITES) access[key] = true;
  }
}
