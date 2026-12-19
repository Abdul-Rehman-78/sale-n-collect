"use server";

import { revalidatePath } from "next/cache";
import { getAppSetting, setAppSetting } from "@/lib/app-settings";
import { parseSalesFeed, sanitizeSalesFeed, SALES_FEED_KEY, type SalesFeedSettings } from "@/lib/collections/sales-feed";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";

export async function loadSalesFeedSettings(): Promise<SalesFeedSettings> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.settings.view" as PermissionKey, ctx.permissions);
  return parseSalesFeed(await getAppSetting(SALES_FEED_KEY));
}

/** Which sales documents create Collections receivables from now on. Posted documents are never re-linked. */
export async function saveSalesFeedSettings(
  input: SalesFeedSettings,
): Promise<{ ok: boolean; message: string; settings?: SalesFeedSettings }> {
  const ctx = await requireSessionPermissions();
  guardPermission("collections.settings.update" as PermissionKey, ctx.permissions);
  if (ctx.user.role === "staff") return { ok: false, message: "Only an admin can change the Collections feed." };
  const settings = sanitizeSalesFeed(input);
  await setAppSetting(SALES_FEED_KEY, JSON.stringify(settings));
  revalidatePath("/settings/company");
  return { ok: true, message: "Collections feed saved.", settings };
}
