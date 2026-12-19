"use server";

/**
 * Resend Receiving request actions for /settings/email. Same access rules as the other
 * org email actions: settings.email.settings, and no company write in superadmin_managed mode.
 * Only the company's own pending request can be cancelled.
 */

import { revalidatePath } from "next/cache";

import { cancelPendingRoute, createEmailCenterStores } from "@/lib/email-center/store";
import type { MessageKey } from "@/lib/i18n/message-keys";
import { getServerT } from "@/lib/i18n/server";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { hasPermission } from "@/lib/permissions/require";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";
import { currentTenantId } from "@/lib/tenant-scope";

export type ReceivingRequestActionResult = { ok: true; message?: string } | { ok: false; message: string };

const WRITE_KEY = "settings.email.settings" as PermissionKey;

async function translate(key: string, params?: Record<string, string | number>): Promise<string> {
  const t = await getServerT();
  return t(key as MessageKey, params);
}

/**
 * Cancels a pending Resend Receiving request. The address is released; the request
 * is not kept as a cancelled record (the table allows only pending, approved, rejected, revoked).
 */
export async function cancelInboundRouteRequestAction(input: { routeId: string }): Promise<ReceivingRequestActionResult> {
  const { user, permissions } = await requireSessionPermissions();
  const tenantId = await currentTenantId();
  if (!tenantId) return { ok: false, message: await translate("emailOrg.common.error") };

  if (!hasPermission(WRITE_KEY, permissions)) {
    return { ok: false, message: await translate("emailOrg.common.noAccess") };
  }

  const stores = createEmailCenterStores();
  const settings = await stores.settings.getCompanySettings(tenantId);
  const superadmin = String(user.role) === "superadmin";
  if (settings?.managementMode === "superadmin_managed" && !superadmin) {
    return { ok: false, message: await translate("emailOrg.managed.copy") };
  }

  const routeId = typeof input?.routeId === "string" ? input.routeId.trim() : "";
  if (!routeId) return { ok: false, message: await translate("emailOrg.receiving.resend.cancelNotPending") };

  const result = await cancelPendingRoute(tenantId, routeId);
  if (!result.ok) {
    const key = result.reason === "not_found" ? "emailOrg.receiving.resend.cancelNotFound" : "emailOrg.receiving.resend.cancelNotPending";
    return { ok: false, message: await translate(key) };
  }

  revalidatePath("/settings/email");
  return { ok: true, message: await translate("emailOrg.receiving.resend.cancelled") };
}
