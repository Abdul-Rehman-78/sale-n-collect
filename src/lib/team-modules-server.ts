import "server-only";

import { invalidateUserPermissions } from "@/lib/permissions/resolve";
import crypto from "node:crypto";
import { nowIso } from "@/lib/format";
import { getSupabase } from "@/lib/supabase/server";
import { allModuleIds, assignmentRowsForModules, modulesOutsidePlan } from "@/lib/team-modules";
import { getTenantPlanModuleIds } from "@/lib/team-seats-server";

const TABLE = "UserPermissionAssignment";

export type ModuleValidation =
  | { ok: true; moduleIds: string[] }
  | { ok: false; message: string };

/**
 * Trims, de-duplicates and checks requested module ids against the company's plan.
 * With no plan assigned (or plan tables not yet migrated) every catalog module is allowed.
 */
export async function validateModulesForTenant(
  tenantId: string,
  requested: readonly string[],
): Promise<ModuleValidation> {
  const unique = [
    ...new Set(
      requested
        .map((id) => {
          const trimmed = id.trim();
          return trimmed === "inventory" ? "maintain" : trimmed;
        })
        .filter(Boolean),
    ),
  ];
  const known = new Set(allModuleIds());
  const unknown = unique.filter((id) => !known.has(id));
  if (unknown.length > 0) {
    return { ok: false, message: `Unknown module: ${unknown.join(", ")}.` };
  }

  const planModules = await getTenantPlanModuleIds(tenantId);
  const allowed = planModules ?? allModuleIds();
  const outside = modulesOutsidePlan(unique, allowed);
  if (outside.length > 0) {
    return {
      ok: false,
      message: `These modules are not included in this company's plan: ${outside.join(", ")}.`,
    };
  }

  return { ok: true, moduleIds: unique };
}

/**
 * Replaces a staff member's permission rows with exactly the rows for `moduleIds`.
 * Deletes then inserts (not one transaction); a failed insert leaves the user with no
 * explicit rows, which the resolver treats as default staff access, so the admin can retry.
 */
export async function replaceStaffModuleRows(input: {
  tenantId: string;
  userId: string;
  moduleIds: readonly string[];
  updatedBy: string;
}): Promise<void> {
  const sb = getSupabase();
  const tenantId = input.tenantId.trim();
  const userId = input.userId.trim();

  const { error: deleteError } = await sb
    .from(TABLE)
    .delete()
    .eq("tenantId", tenantId)
    .eq("userId", userId);
  if (deleteError) throw new Error(deleteError.message || "Could not clear member access.");

  const now = nowIso();
  const rows = assignmentRowsForModules(input.moduleIds).map((row) => ({
    id: crypto.randomUUID(),
    tenantId,
    userId,
    permissionKey: row.permissionKey,
    enabled: row.enabled,
    updatedBy: input.updatedBy,
    createdAt: now,
    updatedAt: now,
  }));
  if (rows.length === 0) return;

  const { error: insertError } = await sb.from(TABLE).insert(rows);
  if (insertError) throw new Error(insertError.message || "Could not save member access.");
  invalidateUserPermissions(userId);
}
