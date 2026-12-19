"use server";

import { revalidatePath } from "next/cache";
import { requireSuperadmin } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { PLATFORM_TENANT, runUnscoped } from "@/lib/tenant-scope";
import type { BillingCycle, CompanyOpsRecord } from "@/lib/superadmin-company-ops";
import { loadCompanyOps, saveCompanyOps } from "@/lib/superadmin/platform-company-ops-persist";
import { revalidateSuperadminCompany } from "@/lib/superadmin/revalidate-company";
import { saveCompanyFbrSetup } from "@/actions/platform";

export type PlatformActionResult = { ok: true } | { ok: false; message: string };

export async function getSuperadminCompanyOps(tenantId: string): Promise<
  | { ok: true; ops: CompanyOpsRecord }
  | { ok: false; message: string }
> {
  await requireSuperadmin();
  const target = tenantId?.trim();
  if (!target || target === PLATFORM_TENANT) {
    return { ok: false, message: "Company is required." };
  }
  const ops = await loadCompanyOps(target);
  return { ok: true, ops };
}

export async function updateSuperadminCompanyOps(input: {
  tenantId: string;
  onboardedAt?: string | null;
  amountPaid?: number | null;
  lastPaidAt?: string | null;
  billingCycle?: BillingCycle;
}): Promise<PlatformActionResult> {
  await requireSuperadmin();
  const tenantId = input.tenantId?.trim();
  if (!tenantId || tenantId === PLATFORM_TENANT) {
    return { ok: false, message: "Company is required." };
  }

  const patch: Partial<CompanyOpsRecord> = {};
  if (input.onboardedAt !== undefined) {
    const v = input.onboardedAt?.trim();
    patch.onboardedAt = v ? v.slice(0, 10) : null;
  }
  if (input.amountPaid !== undefined) {
    if (input.amountPaid === null) {
      patch.amountPaid = null;
    } else if (!Number.isFinite(input.amountPaid) || input.amountPaid < 0) {
      return { ok: false, message: "Amount paid must be a non-negative number." };
    } else {
      patch.amountPaid = input.amountPaid;
    }
  }
  if (input.lastPaidAt !== undefined) {
    const v = input.lastPaidAt?.trim();
    patch.lastPaidAt = v ? v.slice(0, 10) : null;
  }
  if (input.billingCycle !== undefined) {
    if (input.billingCycle !== "monthly" && input.billingCycle !== "yearly") {
      return { ok: false, message: "Billing cycle must be monthly or yearly." };
    }
    patch.billingCycle = input.billingCycle;
  }

  await saveCompanyOps(tenantId, patch);
  revalidatePath("/superadmin/companies");
  revalidatePath(`/superadmin/companies/${tenantId}`);
  return { ok: true };
}

function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

export async function confirmCompanySandboxTestingDone(tenantId: string): Promise<PlatformActionResult> {
  await requireSuperadmin();
  const target = tenantId?.trim();
  if (!target || target === PLATFORM_TENANT) {
    return { ok: false, message: "Company is required." };
  }

  const ops = await loadCompanyOps(target);
  if (ops.sandboxTestingDoneAt) {
    return { ok: false, message: "Sandbox testing is already marked done for this company." };
  }

  const config = await runUnscoped(() => db.fbrConfig.findFirst({ where: { tenantId: target } }));
  if (!config?.sandboxToken?.trim()) {
    return { ok: false, message: "Save a sandbox token before marking sandbox testing done." };
  }

  await saveCompanyOps(target, { sandboxTestingDoneAt: todayIsoDate() });
  revalidateSuperadminCompany(target);
  revalidatePath("/superadmin/companies");
  return { ok: true };
}

export type ActivateCompanyProductionInput = {
  productionToken: string;
  businessActivity: string;
  businessSector: string;
  assignedScenarios: string;
  statlCheckEnabled: boolean;
  useSimulator: boolean;
};

export async function activateCompanyProductionInvoicing(
  tenantId: string,
  input: ActivateCompanyProductionInput
): Promise<PlatformActionResult> {
  await requireSuperadmin();
  const target = tenantId?.trim();
  if (!target || target === PLATFORM_TENANT) {
    return { ok: false, message: "Company is required." };
  }

  const saveResult = await saveCompanyFbrSetup({
    tenantId: target,
    environment: "production",
    ...(input.productionToken.trim() ? { productionToken: input.productionToken.trim() } : {}),
    useSimulator: input.useSimulator,
    statlCheckEnabled: input.statlCheckEnabled,
    businessActivity: input.businessActivity,
    businessSector: input.businessSector,
    assignedScenarios: input.assignedScenarios,
  });
  if (!saveResult.ok) return saveResult;

  const ops = await loadCompanyOps(target);
  if (ops.productionLiveAt) {
    return { ok: true };
  }

  const config = await runUnscoped(() => db.fbrConfig.findFirst({ where: { tenantId: target } }));
  if (!config?.productionToken?.trim()) {
    return { ok: false, message: "Paste a production bearer token to activate." };
  }

  await saveCompanyOps(target, { productionLiveAt: todayIsoDate() });
  revalidateSuperadminCompany(target);
  revalidatePath("/superadmin/companies");
  revalidatePath("/maintain/fbr-settings");
  return { ok: true };
}

/** @deprecated Prefer activateCompanyProductionInvoicing with form payload. */
export async function confirmCompanyProductionLive(tenantId: string): Promise<PlatformActionResult> {
  const target = tenantId?.trim();
  if (!target || target === PLATFORM_TENANT) {
    return { ok: false, message: "Company is required." };
  }
  const config = await runUnscoped(() => db.fbrConfig.findFirst({ where: { tenantId: target } }));
  return activateCompanyProductionInvoicing(target, {
    productionToken: "",
    businessActivity: config?.businessActivity ?? "",
    businessSector: config?.businessSector ?? "",
    assignedScenarios: config?.assignedScenarios ?? "",
    statlCheckEnabled: config?.statlCheckEnabled ?? true,
    useSimulator: config?.useSimulator ?? false,
  });
}
