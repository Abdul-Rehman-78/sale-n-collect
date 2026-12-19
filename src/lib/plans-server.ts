import "server-only";

import crypto from "node:crypto";
import { nowIso } from "@/lib/format";
import { getSupabase } from "@/lib/supabase/server";
import { setOrgPolicies } from "@/lib/org-permission-store";
import { upsertPolicy } from "@/lib/email-center/quota/quota-store";
import { aiQuestionLimitForPlan, emailPolicyPatchForPlan, type PlanDailyLimits } from "@/lib/plan-limits";
import { allModuleIds, normalizeAvailableModuleIds, orgPolicyPatchForModules } from "@/lib/team-modules";
import { getTeamSeatSummary, type TeamSeatSummary } from "@/lib/team-seats-server";
import type { TeamLimitOverride } from "@/lib/team-seats";
import { invalidateCompanyStorageCache } from "@/lib/storage-quota/server";
import { normalizeEnforcementMode } from "@/lib/storage-quota/evaluate";
import type { StorageEnforcementMode, StorageLimitMode } from "@/lib/storage-quota/types";

export type PlanRow = PlanDailyLimits & {
  id: string;
  key: string;
  name: string;
  description: string | null;
  /** null = unlimited team members. */
  maxTeamMembers: number | null;
  /** null = unlimited storage (MB). */
  storageLimitMb: number | null;
  moduleIds: string[];
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

export type SavePlanInput = PlanDailyLimits & {
  id?: string;
  key: string;
  name: string;
  description?: string | null;
  maxTeamMembers: number | null;
  storageLimitMb?: number | null;
  moduleIds: readonly string[];
  active: boolean;
};

export type PlanResult<T = PlanRow> = { ok: true; value: T } | { ok: false; message: string };

const KEY_PATTERN = /^[a-z][a-z0-9_]{1,40}$/;

function normalizeModuleIds(requested: readonly string[]): PlanResult<string[]> {
  const unique = [...new Set(requested.map((id) => id.trim()).filter(Boolean))];
  const known = new Set(allModuleIds());
  const unknown = unique.filter((id) => !known.has(id));
  if (unknown.length > 0) return { ok: false, message: `Unknown module: ${unknown.join(", ")}.` };
  return { ok: true, value: unique };
}

function normalizePlanRow(row: PlanRow): PlanRow {
  return {
    ...row,
    storageLimitMb: row.storageLimitMb ?? null,
    moduleIds: normalizeAvailableModuleIds(row.moduleIds ?? []),
  };
}

export async function listPlans(): Promise<PlanRow[]> {
  const { data, error } = await getSupabase()
    .from("Plan")
    .select("*")
    .order("name", { ascending: true });
  if (error) throw new Error(error.message || "Could not load plans.");
  return ((data ?? []) as PlanRow[]).map(normalizePlanRow);
}

async function loadPlanById(id: string): Promise<PlanRow | null> {
  const { data, error } = await getSupabase().from("Plan").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message || "Could not load plan.");
  return data ? normalizePlanRow(data as PlanRow) : null;
}

/** Create or update a plan. The key is fixed after creation. Companies on the plan re-sync. */
export async function savePlan(input: SavePlanInput): Promise<PlanResult> {
  const sb = getSupabase();
  const name = input.name?.trim() ?? "";
  if (!name) return { ok: false, message: "Plan name is required." };
  if (name.length > 80) return { ok: false, message: "Plan name must be 80 characters or fewer." };

  const modules = normalizeModuleIds(input.moduleIds ?? []);
  if (!modules.ok) return modules;

  if (input.maxTeamMembers !== null) {
    if (!Number.isInteger(input.maxTeamMembers) || input.maxTeamMembers < 1) {
      return { ok: false, message: "Team member cap must be a whole number of 1 or more, or blank for unlimited." };
    }
  }

  const storageLimitMb = input.storageLimitMb ?? null;
  if (storageLimitMb !== null) {
    if (!Number.isInteger(storageLimitMb) || storageLimitMb < 1) {
      return { ok: false, message: "Storage limit must be a whole number of 1 MB or more, or blank for unlimited." };
    }
  }

  const limitMessage = dailyLimitError(input);
  if (limitMessage) return { ok: false, message: limitMessage };

  const now = nowIso();
  const description = input.description?.trim() || null;

  if (input.id) {
    const existing = await loadPlanById(input.id);
    if (!existing) return { ok: false, message: "Plan not found." };

    const { data, error } = await sb
      .from("Plan")
      .update({
        name,
        description,
        maxTeamMembers: input.maxTeamMembers,
        storageLimitMb,
        moduleIds: modules.value,
        active: input.active,
        dailyManualEmailLimit: input.dailyManualEmailLimit,
        dailyAutomationEmailLimit: input.dailyAutomationEmailLimit,
        dailyAiQuestionLimit: input.dailyAiQuestionLimit,
        updatedAt: now,
      })
      .eq("id", input.id)
      .select("*")
      .single();
    if (error) throw new Error(error.message || "Could not save plan.");

    const saved = normalizePlanRow(data as PlanRow);
    await resyncCompaniesOnPlan(input.id, saved);
    return { ok: true, value: saved };
  }

  const key = input.key?.trim().toLowerCase() ?? "";
  if (!KEY_PATTERN.test(key)) {
    return { ok: false, message: "Plan key must start with a letter and use only lowercase letters, numbers and underscores." };
  }
  const { data: clash } = await sb.from("Plan").select("id").eq("key", key).maybeSingle();
  if (clash) return { ok: false, message: "A plan with this key already exists." };

  const { data, error } = await sb
    .from("Plan")
    .insert({
      id: crypto.randomUUID(),
      key,
      name,
      description,
      maxTeamMembers: input.maxTeamMembers,
      storageLimitMb,
      moduleIds: modules.value,
      active: input.active,
      dailyManualEmailLimit: input.dailyManualEmailLimit,
      dailyAutomationEmailLimit: input.dailyAutomationEmailLimit,
      dailyAiQuestionLimit: input.dailyAiQuestionLimit,
      createdAt: now,
      updatedAt: now,
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message || "Could not create plan.");
  return { ok: true, value: normalizePlanRow(data as PlanRow) };
}

const DAILY_LIMIT_FIELDS: { field: keyof PlanDailyLimits; label: string }[] = [
  { field: "dailyManualEmailLimit", label: "Manual emails per day" },
  { field: "dailyAutomationEmailLimit", label: "Automated emails per day" },
  { field: "dailyAiQuestionLimit", label: "AI questions per day" },
];

function dailyLimitError(input: PlanDailyLimits): string | null {
  for (const { field, label } of DAILY_LIMIT_FIELDS) {
    const value = input[field];
    if (value !== null && (!Number.isInteger(value) || value < 1)) {
      return `${label} must be a whole number of 1 or more, or blank for unlimited.`;
    }
  }
  return null;
}

/** Applies a plan to one company: module access and daily email lane limits. */
async function applyPlanToCompany(tenantId: string, plan: PlanRow, actor: string) {
  await setOrgPolicies(tenantId, orgPolicyPatchForModules(plan.moduleIds), actor);
  await upsertPolicy(tenantId, emailPolicyPatchForPlan(plan), actor);
}

/** Re-apply a saved plan to every company currently on it. */
async function resyncCompaniesOnPlan(planId: string, plan: PlanRow) {
  const { data, error } = await getSupabase()
    .from("CompanyPlan")
    .select("tenantId")
    .eq("planId", planId)
    .eq("active", true);
  if (error) throw new Error(error.message || "Could not load companies on plan.");
  for (const row of (data ?? []) as { tenantId: string }[]) {
    await applyPlanToCompany(row.tenantId, plan, "plan-sync");
    invalidateCompanyStorageCache(row.tenantId);
  }
}

/**
 * Assistant questions allowed today for the company's plan. null = unlimited.
 * Companies with no active plan keep the default limit.
 */
export async function resolveAiQuestionLimit(tenantId: string): Promise<number | null> {
  const { data: assignment, error } = await getSupabase()
    .from("CompanyPlan")
    .select("planId")
    .eq("tenantId", tenantId.trim())
    .eq("active", true)
    .maybeSingle();
  if (error) throw new Error(error.message || "Could not load company plan.");
  const planId = (assignment as { planId: string } | null)?.planId ?? null;
  const plan = planId ? await loadPlanById(planId) : null;
  return aiQuestionLimitForPlan(plan);
}

export type StorageLimitOverrideState = {
  mode: StorageLimitMode;
  limitMb: number | null;
  enforcement: StorageEnforcementMode;
};

export type CompanyPlanSummary = {
  plan: PlanRow | null;
  notes: string | null;
  assignedAt: string | null;
  override: TeamLimitOverride;
  storageOverride: StorageLimitOverrideState;
  seats: TeamSeatSummary;
};

export async function getCompanyPlanSummary(tenantId: string): Promise<CompanyPlanSummary> {
  const sb = getSupabase();
  const scope = tenantId.trim();
  const [assignment, override, seats] = await Promise.all([
    sb.from("CompanyPlan").select("planId, notes, assignedAt").eq("tenantId", scope).eq("active", true).maybeSingle(),
    sb
      .from("CompanyLimitOverride")
      .select("teamMemberLimit,teamMemberLimitMode,storageLimitMode,storageLimitMb,storageEnforcement")
      .eq("tenantId", scope)
      .maybeSingle(),
    getTeamSeatSummary(scope),
  ]);
  if (assignment.error) throw new Error(assignment.error.message || "Could not load company plan.");
  if (override.error) throw new Error(override.error.message || "Could not load seat override.");

  const row = assignment.data as { planId: string; notes: string | null; assignedAt: string } | null;
  const plan = row ? await loadPlanById(row.planId) : null;
  const overrideRow = override.data as {
    teamMemberLimit: number | null;
    teamMemberLimitMode?: string | null;
    storageLimitMode?: string | null;
    storageLimitMb?: number | null;
    storageEnforcement?: string | null;
  } | null;

  let teamOverride: TeamLimitOverride = undefined;
  if (overrideRow) {
    if (overrideRow.teamMemberLimitMode === "plan") teamOverride = undefined;
    else if (overrideRow.teamMemberLimitMode === "unlimited") teamOverride = null;
    else teamOverride = overrideRow.teamMemberLimit;
  }

  const storageMode: StorageLimitMode =
    overrideRow?.storageLimitMode === "unlimited" || overrideRow?.storageLimitMode === "custom"
      ? overrideRow.storageLimitMode
      : "plan";

  return {
    plan,
    notes: row?.notes ?? null,
    assignedAt: row?.assignedAt ?? null,
    override: teamOverride,
    storageOverride: {
      mode: storageMode,
      limitMb: overrideRow?.storageLimitMb ?? null,
      enforcement: normalizeEnforcementMode(overrideRow?.storageEnforcement),
    },
    seats,
  };
}

/** Make `planId` the company's only active plan and apply its modules to org policies. */
export async function assignCompanyPlan(input: {
  tenantId: string;
  planId: string;
  notes?: string | null;
  actorEmail: string;
}): Promise<PlanResult<PlanRow>> {
  const sb = getSupabase();
  const tenantId = input.tenantId.trim();
  const plan = await loadPlanById(input.planId);
  if (!plan) return { ok: false, message: "Plan not found." };
  if (!plan.active) return { ok: false, message: "Inactive plans cannot be assigned to a company." };

  const { error: deactivateError } = await sb
    .from("CompanyPlan")
    .update({ active: false })
    .eq("tenantId", tenantId)
    .eq("active", true);
  if (deactivateError) throw new Error(deactivateError.message || "Could not change plan.");

  const { error: insertError } = await sb.from("CompanyPlan").insert({
    id: crypto.randomUUID(),
    tenantId,
    planId: plan.id,
    assignedAt: nowIso(),
    assignedBy: input.actorEmail,
    notes: input.notes?.trim() || null,
    active: true,
  });
  if (insertError) throw new Error(insertError.message || "Could not assign plan.");

  await applyPlanToCompany(tenantId, plan, input.actorEmail);
  invalidateCompanyStorageCache(tenantId);
  return { ok: true, value: plan };
}

/** Seat override: "plan" resets seat cap to the plan's cap without erasing storage overrides. */
export async function setTeamLimitOverride(input: {
  tenantId: string;
  mode: "plan" | "unlimited" | "custom";
  customLimit?: number | null;
  actorEmail: string;
}): Promise<PlanResult<null>> {
  const sb = getSupabase();
  const tenantId = input.tenantId.trim();

  let teamMemberLimit: number | null = null;
  if (input.mode === "custom") {
    if (!Number.isInteger(input.customLimit) || (input.customLimit as number) < 1) {
      return { ok: false, message: "Custom seat limit must be a whole number of 1 or more." };
    }
    teamMemberLimit = input.customLimit as number;
  }

  const { error } = await sb.from("CompanyLimitOverride").upsert(
    {
      tenantId,
      teamMemberLimitMode: input.mode,
      teamMemberLimit,
      updatedAt: nowIso(),
      updatedBy: input.actorEmail,
    },
    { onConflict: "tenantId" },
  );
  if (error) throw new Error(error.message || "Could not save seat override.");
  return { ok: true, value: null };
}

/** Storage cap override & enforcement mode for a single company. */
export async function setStorageLimitOverride(input: {
  tenantId: string;
  mode: StorageLimitMode;
  customLimitMb?: number | null;
  enforcement: StorageEnforcementMode;
  actorEmail: string;
}): Promise<PlanResult<null>> {
  const sb = getSupabase();
  const tenantId = input.tenantId.trim();

  let storageLimitMb: number | null = null;
  if (input.mode === "custom") {
    if (!Number.isInteger(input.customLimitMb) || (input.customLimitMb as number) < 1) {
      return { ok: false, message: "Custom storage limit must be a whole number of 1 MB or more." };
    }
    storageLimitMb = input.customLimitMb as number;
  }

  const enforcement = normalizeEnforcementMode(input.enforcement);
  const { error } = await sb.from("CompanyLimitOverride").upsert(
    {
      tenantId,
      storageLimitMode: input.mode,
      storageLimitMb,
      storageEnforcement: enforcement,
      updatedAt: nowIso(),
      updatedBy: input.actorEmail,
    },
    { onConflict: "tenantId" },
  );
  if (error) throw new Error(error.message || "Could not save storage limit override.");
  invalidateCompanyStorageCache(tenantId);
  return { ok: true, value: null };
}
