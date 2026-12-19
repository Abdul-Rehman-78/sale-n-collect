"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { setDocumentPrintTemplateId } from "@/lib/invoice-print-template-store";
import { documentActionKey } from "@/lib/permissions/document-actions";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import { resolveInvoicePrintSettings } from "@/lib/resolve-invoice-print-settings";
import { isSaleInvoiceType } from "@/lib/sale-invoice-workflow";
import { requireTenantId } from "@/lib/tenant-scope";

export type RegeneratePrintResult =
  | { ok: true; templateName: string | null }
  | { ok: false; message: string };

/**
 * Re-gen print for a posted invoice: drops the per-invoice template pin so the invoice
 * follows the company's current default print template (then global print settings).
 * Works on fiscalized invoices too because it never touches the locked document itself.
 */
export async function regeneratePrintFormat(type: string, documentId: string): Promise<RegeneratePrintResult> {
  try {
    const { permissions } = await requireSessionPermissions();
    if (!isSaleInvoiceType(type)) return { ok: false, message: "Re-gen print is only available for sale invoices." };
    guardPermission(documentActionKey(type, "print"), permissions);

    const tenantId = await requireTenantId("Document");
    const doc = await db.document.findFirst({ where: { id: documentId, tenantId } });
    if (!doc || doc.type !== type) return { ok: false, message: "Document not found." };
    if (doc.status === "draft") return { ok: false, message: "Post the invoice before regenerating its print." };

    await setDocumentPrintTemplateId(doc.id, null);
    revalidatePath("/docs");
    const settings = await resolveInvoicePrintSettings(doc.id);
    return { ok: true, templateName: settings.templateName };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Could not regenerate the print." };
  }
}
