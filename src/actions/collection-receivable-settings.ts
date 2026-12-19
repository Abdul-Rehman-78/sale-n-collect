"use server";

import { revalidatePath } from "next/cache";
import { meterCpu } from "@/lib/cpu-meter";
import { usedServiceNamesCache } from "@/lib/collections/used-service-cache";
import { getAppSetting, setAppSetting } from "@/lib/app-settings";
import {
  parseReceivableSettings,
  sanitizeReceivableSettings,
  type ReceivableSettings,
} from "@/lib/collections/receivable-settings";
import { mergeUsedServices } from "@/lib/collections/used-services";
import { db } from "@/lib/db";
import { requireTenantId } from "@/lib/tenant-scope";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";

const KEY = "collections_receivable_settings";

export async function loadReceivableSettings(): Promise<ReceivableSettings> {
  return meterCpu("action:collection-receivable-settings.load", loadReceivableSettingsImpl);
}

async function loadReceivableSettingsImpl(): Promise<ReceivableSettings> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.view" as PermissionKey, ctx.permissions);
  return parseReceivableSettings(await getAppSetting(KEY));
}

/**
 * Settings for the Add receivable form. Its service suggestions are the saved list plus services already
 * typed on existing receivables, so a company sees its own history from day one.
 */
export async function loadReceivableSettingsForEntry(): Promise<ReceivableSettings> {
  return meterCpu("action:collection-receivable-settings.forEntry", loadReceivableSettingsForEntryImpl);
}

// The history scan reads up to 2,500 rows just to feed the service autocomplete. A minute-old suggestion list is
// harmless (the saved list in the settings row is read fresh each time), so the scan is reused per tenant.

async function loadUsedServiceNames(): Promise<string[]> {
  const [rows, serviceItems] = await Promise.all([
    db.receivable.findMany({
      where: { deletedAt: null },
      select: "description",
      orderBy: { createdAt: "desc" },
      range: { from: 0, to: 1999 },
    }),
    db.item
      .findMany({
        where: { itemType: "service" },
        select: "name",
        orderBy: { name: "asc" },
        range: { from: 0, to: 499 },
      })
      .catch(() => []),
  ]);
  return [...rows.map((row) => row.description ?? ""), ...serviceItems.map((item) => item.name ?? "")];
}

async function loadReceivableSettingsForEntryImpl(): Promise<ReceivableSettings> {
  const settings = await loadReceivableSettings();
  try {
    // Keyed by the acting tenant, so a superadmin inside a company never reads another company's history.
    const tenantId = await requireTenantId("Receivable");
    const used = await usedServiceNamesCache.get(tenantId, () =>
      meterCpu("receivables-page:used-services", loadUsedServiceNames),
    );
    return { ...settings, services: mergeUsedServices(settings.services, used) };
  } catch {
    return settings;
  }
}

async function saveReceivableSettingsImpl(
  input: ReceivableSettings,
): Promise<{ ok: boolean; message: string; settings?: ReceivableSettings }> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.templates.manage" as PermissionKey, ctx.permissions);
  if (ctx.user.role === "staff") return { ok: false, message: "Only an admin can change collection settings." };
  if (!input.partyTypes?.length) return { ok: false, message: "Keep at least one party type." };
  const settings = sanitizeReceivableSettings(input);
  await setAppSetting(KEY, JSON.stringify(settings));
  revalidatePath("/collections/receivables");
  revalidatePath("/collections/templates");
  return { ok: true, message: "Settings saved.", settings };
}

export async function saveReceivableSettings(...args: Parameters<typeof saveReceivableSettingsImpl>): ReturnType<typeof saveReceivableSettingsImpl> {
  return meterCpu("action:collection-receivable-settings.save", () => saveReceivableSettingsImpl(...args));
}
