import { DOCUMENT_META } from "@/lib/nav";
import type { PermissionKey } from "./catalog";
import { documentActionKey, documentTypeSupportsFiscalize } from "./document-actions";
import type { ResolvedPermissions } from "./types";
import { hasPermission } from "./require";

export type DocumentCaps = {
  create: boolean;
  saveDraft: boolean;
  post: boolean;
  update: boolean;
  fiscalize: boolean;
  offline: boolean;
  cancel: boolean;
  print: boolean;
  export: boolean;
  delete: boolean;
  /** Without Sale Invoice Approve, sending to FBR needs an invoice-specific approval. */
  requiresInvoiceApproval?: boolean;
  /** Sales chain: convert this document into the next one (quotation to order, and so on). */
  convert?: boolean;
};

function cap(
  resolved: ResolvedPermissions,
  type: string,
  action: Parameters<typeof documentActionKey>[1],
): boolean {
  return hasPermission(documentActionKey(type, action), resolved);
}

export function buildDocumentCaps(type: string, resolved: ResolvedPermissions): DocumentCaps {
  return {
    create: cap(resolved, type, "draft-create"),
    saveDraft: cap(resolved, type, "draft-create") || cap(resolved, type, "draft-update"),
    post: cap(resolved, type, "post"),
    update: cap(resolved, type, "update"),
    fiscalize: documentTypeSupportsFiscalize(type)
      ? cap(resolved, type, "fiscalize")
      : false,
    offline: documentTypeSupportsFiscalize(type)
      ? cap(resolved, type, "offline")
      : false,
    cancel: cap(resolved, type, "cancel"),
    print: cap(resolved, type, "print"),
    export: cap(resolved, type, "export"),
    delete: cap(resolved, type, "delete"),
    convert: Boolean(DOCUMENT_META[type]?.convertTo) && cap(resolved, type, "convert"),
  };
}

export function hasAskAiPermission(resolved: ResolvedPermissions): boolean {
  return hasPermission("main.ai.ask" as PermissionKey, resolved);
}

export const EMPTY_DOCUMENT_CAPS: DocumentCaps = {
  create: false,
  saveDraft: false,
  post: false,
  update: false,
  fiscalize: false,
  offline: false,
  cancel: false,
  print: false,
  export: false,
  delete: false,
  convert: false,
};
