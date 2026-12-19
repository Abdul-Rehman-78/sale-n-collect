"use server";

import { revalidatePath } from "next/cache";
import { requireSuperadmin } from "@/lib/auth/session";
import {
  assignCompanyPlan,
  getCompanyPlanSummary,
  listPlans,
  savePlan,
  setStorageLimitOverride,
  setTeamLimitOverride,
  type CompanyPlanSummary,
  type PlanRow,
  type SavePlanInput,
} from "@/lib/plans-server";
import type { StorageEnforcementMode, StorageLimitMode } from "@/lib/storage-quota/types";
import { revalidateSuperadminCompany } from "@/lib/superadmin/revalidate-company";

export type PlanActionResult = { ok: true } | { ok: false; message: string };

export async function listPlansForSuperadmin(): Promise<PlanRow[]> {
  await requireSuperadmin();
  return listPlans();
}

export async function savePlanForSuperadmin(input: SavePlanInput): Promise<PlanActionResult> {
  await requireSuperadmin();
  const result = await savePlan(input);
  if (!result.ok) return result;
  revalidatePath("/superadmin/plans");
  return { ok: true };
}

export type CompanyPlanPanel = CompanyPlanSummary & { plans: PlanRow[] };

export async function getCompanyPlanPanel(tenantId: string): Promise<CompanyPlanPanel> {
  await requireSuperadmin();
  const [summary, plans] = await Promise.all([getCompanyPlanSummary(tenantId), listPlans()]);
  return { ...summary, plans };
}

export async function assignPlanForCompany(input: {
  tenantId: string;
  planId: string;
  notes?: string | null;
}): Promise<PlanActionResult> {
  const actor = await requireSuperadmin();
  const result = await assignCompanyPlan({
    tenantId: input.tenantId,
    planId: input.planId,
    notes: input.notes,
    actorEmail: actor.email,
  });
  if (!result.ok) return result;
  revalidateSuperadminCompany(input.tenantId);
  return { ok: true };
}

export async function setSeatOverrideForCompany(input: {
  tenantId: string;
  mode: "plan" | "unlimited" | "custom";
  customLimit?: number | null;
}): Promise<PlanActionResult> {
  const actor = await requireSuperadmin();
  const result = await setTeamLimitOverride({
    tenantId: input.tenantId,
    mode: input.mode,
    customLimit: input.customLimit,
    actorEmail: actor.email,
  });
  if (!result.ok) return result;
  revalidateSuperadminCompany(input.tenantId);
  return { ok: true };
}

export async function setStorageOverrideForCompany(input: {
  tenantId: string;
  mode: StorageLimitMode;
  customLimitMb?: number | null;
  enforcement: StorageEnforcementMode;
}): Promise<PlanActionResult> {
  const actor = await requireSuperadmin();
  const result = await setStorageLimitOverride({
    tenantId: input.tenantId,
    mode: input.mode,
    customLimitMb: input.customLimitMb,
    enforcement: input.enforcement,
    actorEmail: actor.email,
  });
  if (!result.ok) return result;
  revalidateSuperadminCompany(input.tenantId);
  revalidatePath("/superadmin/analytics");
  return { ok: true };
}
