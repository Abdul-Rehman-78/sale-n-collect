"use server";

import { revalidatePath } from "next/cache";
import { hasPermission } from "@/lib/permissions/require";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { PERMISSION_DENIED_MESSAGE, requireSessionPermissions } from "@/lib/permissions/session-guard";
import { setTenantSaleInvoiceDefault } from "@/lib/templates/service";
import { requireTenantId } from "@/lib/tenant-scope";

const PRINT_FORMATS_UPDATE = "settings.print_formats.update" as PermissionKey;

/** Makes one granted sales invoice type the default for new invoices. Admins only. */
export async function setSaleInvoiceDefaultTemplate(
  templateId: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const { user, permissions } = await requireSessionPermissions();
    if (!hasPermission(PRINT_FORMATS_UPDATE, permissions)) {
      return { ok: false, message: PERMISSION_DENIED_MESSAGE };
    }
    if (user.role === "staff") {
      return { ok: false, message: "Only an admin can change the default invoice type." };
    }
    const tenantId = await requireTenantId("Document");
    await setTenantSaleInvoiceDefault(tenantId, templateId, user.id);
    revalidatePath("/maintain/print-formats");
    revalidatePath("/docs/sale_invoice");
    return { ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not change the default invoice type.";
    return { ok: false, message };
  }
}
