import type { PermissionKey } from "./catalog";
import { DOCUMENT_META } from "@/lib/nav";

/** Nav / domain prefix for each document type (stable ids, not parsed from href). */
export const DOCUMENT_TYPE_GROUP: Record<string, string> = {
  sale_quotation: "sales",
  sale_order: "sales",
  delivery_challan: "sales",
  sale_invoice: "sales",
  sale_invoice_nontax: "sales",
  sale_return: "sales",
  purchase_order: "purchases",
  goods_receipt: "purchases",
  purchase_invoice: "purchases",
  purchase_return: "purchases",
  purchase_invoice_nontax: "purchases",
  purchase_return_nontax: "purchases",
  import_purchase: "purchases",
  purchase_requisition: "store",
  inward_gate_pass: "store",
  outward_gate_pass: "store",
  production_order: "store",
  material_issue: "store",
  production_receipt: "store",
  stock_adjust: "store",
  stock_transfer: "store",
  opening_balance: "maintain",
};

export type DocumentFormAction =
  | "draft-create"
  | "draft-update"
  | "post"
  | "update"
  | "fiscalize"
  | "offline"
  | "cancel"
  | "convert"
  | "print"
  | "export"
  | "delete";

const FORM_ACTION_TO_SUFFIX: Record<DocumentFormAction, string> = {
  "draft-create": "create",
  "draft-update": "update",
  post: "post",
  update: "update",
  fiscalize: "fiscalize",
  offline: "fiscalize",
  cancel: "cancel",
  convert: "convert",
  print: "print",
  export: "export",
  delete: "delete",
};

const FISCALIZE_TYPES = new Set(
  Object.entries(DOCUMENT_META)
    .filter(([, meta]) => meta.fiscalize)
    .map(([type]) => type),
);

export function documentTypeSupportsFiscalize(type: string): boolean {
  return FISCALIZE_TYPES.has(type);
}

export function documentViewKey(type: string): PermissionKey {
  const group = DOCUMENT_TYPE_GROUP[type];
  if (!group) {
    throw new Error(`Unknown document type for permissions: ${type}`);
  }
  return `${group}.${type}.view` as PermissionKey;
}

export function documentActionKey(
  type: string,
  action: DocumentFormAction,
): PermissionKey {
  const group = DOCUMENT_TYPE_GROUP[type];
  if (!group) {
    throw new Error(`Unknown document type for permissions: ${type}`);
  }
  const suffix = FORM_ACTION_TO_SUFFIX[action];
  if (suffix === "fiscalize" && !FISCALIZE_TYPES.has(type)) {
    throw new Error(`Document type ${type} does not support fiscalize permissions`);
  }
  if (suffix === "convert") {
    const meta = DOCUMENT_META[type];
    if (!meta?.convertTo) {
      throw new Error(`Document type ${type} does not support convert permissions`);
    }
  }
  return `${group}.${type}.${suffix}` as PermissionKey;
}

export type SaveDocumentAction =
  | "draft"
  | "post"
  | "update"
  | "fiscalize"
  | "offline"
  | "cancel"
  | "convert";

export function saveDocumentPermissionKey(
  type: string,
  action: SaveDocumentAction,
  existingId?: string,
): PermissionKey {
  if (action === "draft") {
    return documentActionKey(type, existingId ? "draft-update" : "draft-create");
  }
  const mapped: Record<
    Exclude<SaveDocumentAction, "draft">,
    DocumentFormAction
  > = {
    post: "post",
    update: "update",
    fiscalize: "fiscalize",
    offline: "offline",
    cancel: "cancel",
    convert: "convert",
  };
  return documentActionKey(type, mapped[action]);
}
