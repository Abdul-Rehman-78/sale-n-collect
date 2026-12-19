"use server";

import { revalidatePath } from "next/cache";
import { clearAppSetting, getAppSetting, SIDEBAR_LOGO_KEY, setAppSetting } from "@/lib/app-settings";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { PermissionDeniedError } from "@/lib/permissions/require";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import { dataUrlByteLength } from "@/lib/storage-quota/evaluate";
import { adjustCompanyFileStorageBytes, assertStorageAllowance } from "@/lib/storage-quota/server";
import { requireTenantId } from "@/lib/tenant-scope";

const MAX_COMPANY_LOGO_BYTES = 512_000;

// Raster only. SVG stays rejected so a stored logo can never become stored XSS.
const ALLOWED_PREFIXES = ["data:image/png;base64,", "data:image/jpeg;base64,", "data:image/jpg;base64,", "data:image/webp;base64,"];

export type CompanyLogoResult = { ok: true; logoUrl: string | null } | { ok: false; message: string };

async function requireCompanyUpdate(): Promise<CompanyLogoResult | null> {
  try {
    const { permissions } = await requireSessionPermissions();
    guardPermission("settings.company.view" as PermissionKey, permissions);
    guardPermission("settings.company.update" as PermissionKey, permissions);
    return null;
  } catch (err) {
    if (err instanceof PermissionDeniedError) return { ok: false, message: err.message };
    throw err;
  }
}

function refresh() {
  revalidatePath("/settings/company");
  revalidatePath("/", "layout");
}

export async function saveCompanyLogo(dataUrl: string): Promise<CompanyLogoResult> {
  const denied = await requireCompanyUpdate();
  if (denied) return denied;
  const value = String(dataUrl || "").trim();
  if (!ALLOWED_PREFIXES.some((prefix) => value.toLowerCase().startsWith(prefix))) {
    return { ok: false, message: "Upload a PNG, JPG or WebP logo." };
  }
  const nextBytes = dataUrlByteLength(value);
  if (!nextBytes || nextBytes > MAX_COMPANY_LOGO_BYTES) {
    return { ok: false, message: "Logo must be 500 KB or smaller." };
  }
  const tenantId = await requireTenantId("AppSetting");
  const prevBytes = dataUrlByteLength(await getAppSetting(SIDEBAR_LOGO_KEY));
  const deltaBytes = nextBytes - prevBytes;
  if (deltaBytes > 0) {
    const allowance = await assertStorageAllowance(tenantId, deltaBytes);
    if (!allowance.ok) return { ok: false, message: allowance.message };
  }
  await setAppSetting(SIDEBAR_LOGO_KEY, value);
  await adjustCompanyFileStorageBytes(tenantId, "brandingLogoBytes", deltaBytes, prevBytes > 0 ? 0 : 1);
  refresh();
  return { ok: true, logoUrl: value };
}

export async function removeCompanyLogo(): Promise<CompanyLogoResult> {
  const denied = await requireCompanyUpdate();
  if (denied) return denied;
  const tenantId = await requireTenantId("AppSetting");
  const prevBytes = dataUrlByteLength(await getAppSetting(SIDEBAR_LOGO_KEY));
  await clearAppSetting(SIDEBAR_LOGO_KEY);
  if (prevBytes > 0) {
    await adjustCompanyFileStorageBytes(tenantId, "brandingLogoBytes", -prevBytes, -1);
  }
  refresh();
  return { ok: true, logoUrl: null };
}
