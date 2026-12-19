import "server-only";

import { db } from "@/lib/db";
import { ROLES } from "@/lib/auth/roles";
import { listUserInvitationsForTenant } from "@/lib/user-invitations";
import { getSupabase } from "@/lib/supabase/server";
import { normalizeAvailableModuleIds } from "@/lib/team-modules";
import { runUnscoped } from "@/lib/tenant-scope";
import {
  checkSeatAvailable,
  countTeamSeats,
  resolveTeamLimit,
  type SeatCheck,
  type TeamLimitOverride,
} from "@/lib/team-seats";

export type TeamSeatSummary = {
  used: number;
  activeMembers: number;
  pendingInvites: number;
  /** null = unlimited. */
  limit: number | null;
  source: "override" | "plan" | "unlimited";
};

/** Postgres "relation does not exist" — the plan tables are not migrated yet. */
function isMissingRelation(error: { code?: string; message?: string } | null | undefined) {
  if (!error) return false;
  return error.code === "42P01" || /does not exist/i.test(error.message ?? "");
}

async function loadTeamLimitInputs(tenantId: string): Promise<{
  override: TeamLimitOverride;
  planMaxTeamMembers: number | null;
}> {
  const supabase = getSupabase();
  const [overrideRes, planRes] = await Promise.all([
    supabase
      .from("CompanyLimitOverride")
      .select("teamMemberLimit,teamMemberLimitMode")
      .eq("tenantId", tenantId)
      .maybeSingle(),
    supabase
      .from("CompanyPlan")
      .select("planId, plan:Plan!inner(maxTeamMembers, active)")
      .eq("tenantId", tenantId)
      .eq("active", true)
      .maybeSingle(),
  ]);

  // Rollout tolerance: until the plan migration is applied, companies are uncapped.
  if (isMissingRelation(overrideRes.error) || isMissingRelation(planRes.error)) {
    return { override: undefined, planMaxTeamMembers: null };
  }
  if (overrideRes.error) throw new Error(overrideRes.error.message || "Seat override lookup failed.");
  if (planRes.error) throw new Error(planRes.error.message || "Plan lookup failed.");

  const overrideRow = overrideRes.data as {
    teamMemberLimit: number | null;
    teamMemberLimitMode?: string | null;
  } | null;
  let override: TeamLimitOverride = undefined;
  if (overrideRow) {
    if (overrideRow.teamMemberLimitMode === "plan") {
      override = undefined;
    } else if (overrideRow.teamMemberLimitMode === "unlimited") {
      override = null;
    } else {
      override = overrideRow.teamMemberLimit;
    }
  }

  const planRow = planRes.data as { plan?: { maxTeamMembers: number | null; active: boolean } | null } | null;
  const plan = planRow?.plan && planRow.plan.active ? planRow.plan : null;

  return { override, planMaxTeamMembers: plan?.maxTeamMembers ?? null };
}

/**
 * Module ids the company's active plan enables. `null` means no plan is assigned (or the plan
 * tables are not migrated yet), so every module is allowed.
 */
export async function getTenantPlanModuleIds(tenantId: string): Promise<string[] | null> {
  const { data, error } = await getSupabase()
    .from("CompanyPlan")
    .select("plan:Plan!inner(moduleIds, active)")
    .eq("tenantId", tenantId.trim())
    .eq("active", true)
    .maybeSingle();

  if (isMissingRelation(error)) return null;
  if (error) throw new Error(error.message || "Plan lookup failed.");

  const row = data as { plan?: { moduleIds: string[] | null; active: boolean } | null } | null;
  if (!row?.plan || !row.plan.active) return null;
  return normalizeAvailableModuleIds(row.plan.moduleIds ?? []);
}

export async function getTeamSeatSummary(tenantId: string): Promise<TeamSeatSummary> {
  const scope = tenantId.trim();
  const [limitInputs, users, invitations] = await Promise.all([
    loadTeamLimitInputs(scope),
    runUnscoped(() => db.appUser.findMany({ where: { tenantId: scope } })),
    listUserInvitationsForTenant(scope),
  ]);

  const activeMembers = users.filter(
    (u) => u.role !== ROLES.SUPERADMIN && u.active !== false,
  ).length;
  const now = Date.now();
  const pendingInvites = invitations.filter(
    (i) => i.status === "pending" && new Date(i.expiresAt).getTime() > now,
  ).length;

  const limit = resolveTeamLimit({
    override: limitInputs.override,
    planMaxTeamMembers: limitInputs.planMaxTeamMembers,
  });
  const source: TeamSeatSummary["source"] =
    limitInputs.override !== undefined
      ? "override"
      : limit === null
        ? "unlimited"
        : "plan";

  return {
    used: countTeamSeats({ activeMembers, pendingInvites }),
    activeMembers,
    pendingInvites,
    limit,
    source,
  };
}

/** Whether `requested` more seats fit for the tenant. Call before creating an invite or user. */
export async function checkTeamSeatAvailable(tenantId: string, requested = 1): Promise<SeatCheck> {
  const summary = await getTeamSeatSummary(tenantId);
  return checkSeatAvailable({ used: summary.used, limit: summary.limit, requested });
}
