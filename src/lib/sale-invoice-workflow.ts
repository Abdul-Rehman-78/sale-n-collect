import { canDeleteDocumentListRow, documentDeleteError } from "@/lib/document-delete";
import type { DocumentCaps } from "@/lib/permissions/document-caps";
import { isRentalBillTemplateId } from "@/lib/invoice-templates/utility-bill/config";

export type InvoiceMode = "edit" | "review" | "view";
export type InvoiceState = { status: string; fbrStatus: string; cancelled: boolean };

export function isSaleInvoiceType(type: string) {
  return type === "sale_invoice" || type === "sale_invoice_nontax";
}

export function isSaleReturnType(type: string) {
  return type === "sale_return";
}

/** Sale invoices and sale returns share the fiscal invoice editor. */
export function isSaleFiscalEditorType(type: string) {
  return isSaleInvoiceType(type) || isSaleReturnType(type);
}

/**
 * Actions for a sale invoice. The monthly rental bill is kept in the ERP only: it has no FBR
 * fiscalize, retry, send or offline post.
 */
export function invoiceActions(doc: InvoiceState | null | undefined, caps: DocumentCaps, templateId?: string | null) {
  const locked = Boolean(doc && (doc.cancelled || doc.status === "cancelled" || ["fiscalized", "pending"].includes(doc.fbrStatus)));
  const posted = doc?.status === "posted";
  const erpOnly = isRentalBillTemplateId(templateId ?? null);
  return {
    edit: !locked && (doc ? caps.update : caps.create),
    saveDraft: !locked && !posted && (doc ? caps.update : caps.create),
    post: !locked && !posted && caps.post,
    fiscalize: !erpOnly && !locked && !posted && caps.fiscalize,
    send: !erpOnly && !locked && posted && doc?.fbrStatus === "draft" && caps.fiscalize,
    retry: !erpOnly && !locked && posted && ["failed", "provisional"].includes(doc?.fbrStatus ?? "") && caps.fiscalize,
    offline: !erpOnly && !locked && caps.offline && (!posted || doc?.fbrStatus === "draft"),
    cancel: Boolean(doc) && !locked && caps.cancel,
    print: Boolean(doc) && caps.print,
    snapshot: Boolean(doc) && caps.print,
  };
}

export function initialInvoiceMode(doc: InvoiceState | null | undefined, caps: DocumentCaps): InvoiceMode {
  return (!doc || doc.status === "draft") && invoiceActions(doc, caps).edit ? "edit" : "view";
}

export function invoiceMutationError(doc: InvoiceState, action: string): string | null {
  if (doc.cancelled || doc.status === "cancelled") return "Cancelled invoices cannot be changed.";
  if (doc.fbrStatus === "fiscalized") return "Fiscalized invoices cannot be changed. Create a debit note for corrections.";
  if (doc.fbrStatus === "pending") return "FBR submission is pending. Wait for it to finish before changing this invoice.";
  if (action === "update" && doc.status !== "posted") return "Only posted invoices can be updated.";
  if (doc.status === "posted" && !["update", "cancel", "submit"].includes(action)) return "This invoice is already posted. Use Update invoice or send the saved invoice to FBR.";
  return null;
}

export function documentMutationError(doc: InvoiceState, action: string): string | null {
  if (doc.cancelled || doc.status === "cancelled") return "Cancelled documents cannot be changed.";
  if (doc.fbrStatus === "fiscalized") return "Fiscalized documents cannot be changed. Create a debit note for corrections.";
  if (doc.fbrStatus === "pending") return "FBR submission is pending. Wait for it to finish before changing this document.";
  if (action === "update" && doc.status !== "posted") return "Only posted documents can be updated.";
  if (doc.status === "posted" && !["update", "cancel", "submit"].includes(action)) return "This document is already posted. Use Update to change it.";
  return null;
}

export function invoiceDeleteError(doc: InvoiceState): string | null {
  const error = documentDeleteError(doc);
  if (!error) return null;
  return error
    .replace(/documents/g, "invoices")
    .replace(/document/g, "invoice");
}

export function canDeleteSaleInvoiceListRow(
  doc: InvoiceState,
  caps: Pick<DocumentCaps, "delete">,
): boolean {
  return canDeleteDocumentListRow(doc, caps);
}
