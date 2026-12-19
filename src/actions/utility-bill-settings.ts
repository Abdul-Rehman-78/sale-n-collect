"use server";

import { revalidatePath } from "next/cache";
import {
  BACKUP_BILL_TEMPLATE_ID,
  RENTAL_BILL_TEMPLATE_ID,
  isBillTemplateId,
  templateForNewBill,
  utilityBillConfigFrom,
} from "@/lib/invoice-templates/utility-bill/config";
import {
  normalizeUtilityBillSettings,
  utilityBillSettingsInputFrom,
  type UtilityBillSettingsInput,
} from "@/lib/invoice-templates/utility-bill/settings";
import {
  isTemplateGrantedForTenant,
  resetTenantTemplateOverride,
  resolveEffectiveTemplate,
  saveTenantTemplateOverride,
} from "@/lib/templates/service";
import { currentTenantId, PLATFORM_TENANT } from "@/lib/tenant-scope";
import { PermissionDeniedError, type PermissionKey } from "@/lib/permissions";
import { requireRequestPermission } from "@/lib/permissions/request-access";

/** Same permission as the standard invoice's print format settings. */
const PRINT_FORMATS_UPDATE = "settings.print_formats.update" as PermissionKey;

type Denied = { ok: false; errors: string[] };

/** Only the bill templates can be configured here, whatever id the client sends. */
function billTemplateOrDefault(templateId: string | undefined): string {
  return templateId && isBillTemplateId(templateId) ? templateForNewBill(templateId) : BACKUP_BILL_TEMPLATE_ID;
}

async function companyForBill(templateId: string): Promise<{ tenantId: string } | Denied> {
  try {
    await requireRequestPermission(PRINT_FORMATS_UPDATE);
  } catch (err) {
    if (err instanceof PermissionDeniedError) return { ok: false, errors: [err.message] };
    throw err;
  }
  const tenantId = await currentTenantId();
  if (!tenantId || tenantId === PLATFORM_TENANT) return { ok: false, errors: ["Company is required."] };
  if (!(await isTemplateGrantedForTenant(tenantId, templateId))) {
    const name = templateId === RENTAL_BILL_TEMPLATE_ID ? "The monthly rental bill" : "The electricity bill";
    return { ok: false, errors: [`${name} is not enabled for your company.`] };
  }
  return { tenantId };
}

/** Saves the company's bill settings as the template override. */
export async function saveUtilityBillSettings(
  input: UtilityBillSettingsInput,
  templateId?: string,
): Promise<{ ok: true } | Denied> {
  const id = billTemplateOrDefault(templateId);
  const company = await companyForBill(id);
  if ("errors" in company) return company;

  const normalized = normalizeUtilityBillSettings(input, id);
  if (!normalized.ok) return { ok: false, errors: normalized.errors };

  await saveTenantTemplateOverride(company.tenantId, id, normalized.value as unknown as Record<string, unknown>);
  revalidatePath("/maintain/print-formats");
  return { ok: true };
}

/** The company-level numbers shown in the sale invoice's bill card. */
export type UtilityBillCompanyDefaults = {
  description: string;
  hsCode: string;
  uom: string;
  rate: number | string;
  taxRate: number | string;
  /** Optional: when omitted the company keeps its saved further tax. */
  furtherTax?: number | string;
  dueDays?: number | string;
  lateSurchargePercent: number | string;
  /** Backup generation bill administrative fee (PKR). Optional: when omitted the company keeps its saved fee. */
  adminFee?: number | string;
};

/**
 * Saves the bill card's values as the company's defaults, keeping the rest of the company's bill
 * settings (bank accounts, contacts, due days) as they are. Validated like the full settings form.
 */
export async function saveUtilityBillCompanyDefaults(
  input: UtilityBillCompanyDefaults,
  templateId?: string,
): Promise<{ ok: true } | Denied> {
  const id = billTemplateOrDefault(templateId);
  const company = await companyForBill(id);
  if ("errors" in company) return company;

  const resolved = await resolveEffectiveTemplate(company.tenantId, id);
  if (!resolved) return { ok: false, errors: ["Bill template not found."] };
  const current = utilityBillSettingsInputFrom(utilityBillConfigFrom(resolved.effectiveDefinition, id));

  const merged: UtilityBillSettingsInput = {
    ...current,
    lateSurchargePercent: input.lateSurchargePercent,
    adminFee: input.adminFee ?? current.adminFee,
    furtherTax: input.furtherTax ?? current.furtherTax,
    dueDays: input.dueDays ?? current.dueDays,
    electricity: {
      description: input.description,
      hsCode: input.hsCode,
      uom: input.uom,
      rate: id === RENTAL_BILL_TEMPLATE_ID ? 0 : input.rate,
      taxRate: input.taxRate,
    },
  };
  const normalized = normalizeUtilityBillSettings(merged, id);
  if (!normalized.ok) return { ok: false, errors: normalized.errors };

  await saveTenantTemplateOverride(company.tenantId, id, normalized.value as unknown as Record<string, unknown>);
  revalidatePath("/maintain/print-formats");
  return { ok: true };
}

/** Removes the company's overrides, so the bill uses the template defaults again. */
export async function resetUtilityBillSettings(templateId?: string): Promise<{ ok: true } | Denied> {
  const id = billTemplateOrDefault(templateId);
  const company = await companyForBill(id);
  if ("errors" in company) return company;
  await resetTenantTemplateOverride(company.tenantId, id);
  revalidatePath("/maintain/print-formats");
  return { ok: true };
}
