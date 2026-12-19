import type { PermissionKey } from "./catalog";
import { DOCUMENT_TYPE_GROUP, documentActionKey } from "./document-actions";
import type { ResolvedPermissions } from "./types";
import { hasPermission } from "./require";

export function canMutateCatalogFromDocument(
  permissions: ResolvedPermissions,
  document?: { type: string; id?: string },
): boolean {
  if (hasPermission("maintain.items.create" as PermissionKey, permissions)) return true;
  if (!document?.type) return false;
  if (!document.id) {
    return hasPermission(documentActionKey(document.type, "draft-create"), permissions);
  }
  return (
    hasPermission(documentActionKey(document.type, "draft-update"), permissions) ||
    hasPermission(documentActionKey(document.type, "update"), permissions)
  );
}

function documentGroupMatchesPartyKind(type: string, kind: "customer" | "vendor"): boolean {
  const group = DOCUMENT_TYPE_GROUP[type];
  if (!group) return false;
  if (kind === "customer") return group === "sales";
  return group === "purchases";
}

/** Inline customer/vendor from a document editor when the user can edit that document. */
export function canMutatePartyFromDocument(
  permissions: ResolvedPermissions,
  kind: "customer" | "vendor",
  document?: { type: string; id?: string },
): boolean {
  const maintainKey = (
    kind === "customer" ? "maintain.customers.create" : "maintain.vendors.create"
  ) as PermissionKey;
  if (hasPermission(maintainKey, permissions)) return true;
  if (!document?.type || !documentGroupMatchesPartyKind(document.type, kind)) return false;
  if (!document.id) {
    return hasPermission(documentActionKey(document.type, "draft-create"), permissions);
  }
  return (
    hasPermission(documentActionKey(document.type, "draft-update"), permissions) ||
    hasPermission(documentActionKey(document.type, "update"), permissions)
  );
}
