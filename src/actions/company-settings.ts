"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { resolveCompanyForSession } from "@/lib/company-context";
import { requireTenantId } from "@/lib/tenant-scope";
import { COMPANY_LANDLINE_KEY, setAppSetting } from "@/lib/app-settings";
import { saveCompanyBankDetails } from "@/lib/company-bank-details-store";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { PermissionDeniedError } from "@/lib/permissions/require";
import {
  guardPermission,
  requireSessionPermissions,
} from "@/lib/permissions/session-guard";
import { validateCompanySettings, type CompanyFieldErrors } from "@/lib/company-settings-validation";

export type CompanySettingsInput = {
  name: string;
  ntn: string;
  strn?: string;
  address: string;
  province: string;
  phone?: string;
  landline?: string;
  email?: string;
  bankDetails?: string;
  posId?: string;
};

export type SaveCompanySettingsResult = { ok: true } | { ok: false; message: string; fieldErrors?: CompanyFieldErrors };

export async function saveCompanySettings(input: CompanySettingsInput): Promise<SaveCompanySettingsResult> {
  try {
    const { permissions } = await requireSessionPermissions();
    guardPermission("settings.company.view" as PermissionKey, permissions);
    guardPermission("settings.company.update" as PermissionKey, permissions);
  } catch (err) {
    if (err instanceof PermissionDeniedError) {
      return { ok: false, message: err.message };
    }
    throw err;
  }

  const name = input.name.trim();
  const ntn = input.ntn.trim();
  const strn = (input.strn || "").trim();
  const address = input.address.trim();
  const province = input.province.trim();

  const validation = validateCompanySettings(input);
  if (!validation.ok) return validation;

  const tenantId = await requireTenantId("Company");
  const existing = await db.company.findFirst({ where: { tenantId } });

  const data = {
    name,
    ntn,
    strn,
    address,
    province,
    phone: (input.phone || "").trim(),
    email: (input.email || "").trim(),
    posId: (input.posId || "").trim(),
  };
  const landline = (input.landline || "").trim();

  try {
    if (existing) {
      await db.company.update({ where: { id: existing.id }, data });
    } else {
      await db.company.create({ data: { ...data, tenantId } });
    }
    if (typeof input.bankDetails === "string") {
      await saveCompanyBankDetails(tenantId, input.bankDetails);
    }
    await setAppSetting(COMPANY_LANDLINE_KEY, landline);
  } catch {
    return { ok: false, message: "Company details could not be saved. Your changes are still here; try again." };
  }

  revalidatePath("/settings/company");
  revalidatePath("/docs", "layout");
  revalidatePath("/maintain/print-formats");
  revalidatePath("/collections/templates");
  revalidatePath("/(erp)", "layout");

  return { ok: true };
}

export async function getCompanySettingsForSession() {
  const { permissions } = await requireSessionPermissions();
  guardPermission("settings.company.view" as PermissionKey, permissions);
  return resolveCompanyForSession();
}
