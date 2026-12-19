"use server";

import { db } from "@/lib/db";
import { documentActionKey } from "@/lib/permissions/document-actions";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import { requireTenantId } from "@/lib/tenant-scope";

export type ReturnableSaleInvoice = {
  id: string;
  number: string;
  date: string;
  grandTotal: number;
  fbrInvoiceNumber: string | null;
};

/** Posted, non-cancelled sale invoices for one customer, newest first. Feeds the sale return picker. */
export async function listReturnableSaleInvoices(partyId: string): Promise<ReturnableSaleInvoice[]> {
  if (!partyId) return [];
  const { permissions } = await requireSessionPermissions();
  guardPermission(documentActionKey("sale_return", "draft-create"), permissions);
  const tenantId = await requireTenantId("Document");
  const rows = await db.document.findMany({
    where: { tenantId, type: "sale_invoice", partyId, status: "posted" },
  });
  return rows
    .filter((row) => !row.cancelled)
    .sort((a, b) => (b.date > a.date ? 1 : b.date < a.date ? -1 : b.number.localeCompare(a.number)))
    .slice(0, 100)
    .map((row) => ({
      id: row.id,
      number: row.number,
      date: row.date,
      grandTotal: Number(row.grandTotal) || 0,
      fbrInvoiceNumber: row.fbrInvoiceNumber || null,
    }));
}
