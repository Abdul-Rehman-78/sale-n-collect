"use server";

import { db } from "@/lib/db";
import { requireAdmin, requireSession, requireSuperadmin } from "@/lib/auth/session";
import { isSuperadmin } from "@/lib/auth/roles";
import {
  getOrgPolicyMap,
  getStaffAssignmentMap,
  listUserAccessRows,
  setAllOrgPolicies,
  setOrgPolicies,
  setStaffAssignments,
} from "@/lib/org-permission-store";
import {
  ALL_PERMISSION_KEYS,
  isPermissionKey,
  PERMISSION_CATALOG,
} from "@/lib/permissions/catalog";
import { normalizeOrgPermissionPatch, patchForGroup } from "@/lib/permissions/org-update-rules";
import {
  keysForStaffModulePreset,
  isStaffModulePresetId,
  type StaffModulePresetId,
} from "@/lib/permissions/staff-module-presets";
import { STAFF_BUNDLE } from "@/lib/permissions/staff-bundle";
import { requireTenantId, runUnscoped } from "@/lib/tenant-scope";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { normalizeUserAccessPatch, userAccessMap } from "@/lib/permissions/user-access";
import type { AccessRole } from "@/lib/permissions/user-access";
import { getSupabase } from "@/lib/supabase/server";
import { applyUserAccessPatch, loadUserAccessForTenant } from "@/lib/permissions/apply-user-access";

type ActionResult = { ok: true } | { ok: false; message: string };

function actionError(error: unknown): ActionResult {
  const message = error instanceof Error ? error.message : "Could not save module settings.";
  return { ok: false, message };
}

function rejectKeys(patch: Record<string, boolean>): string | null {
  for (const key of Object.keys(patch)) {
    if (!isPermissionKey(key)) return `Unknown permission: ${key}`;
  }
  return null;
}

function diffEnabled(
  before: Record<string, boolean>,
  after: Record<string, boolean>,
): Record<string, boolean> {
  const patch: Record<string, boolean> = {};
  for (const key of ALL_PERMISSION_KEYS) {
    if (before[key] !== after[key]) {
      patch[key] = after[key];
    }
  }
  return patch;
}

export async function getCompanyOrgPermissions(tenantId: string) {
  await requireSuperadmin();
  const company = await runUnscoped(() =>
    db.company.findFirst({ where: { tenantId } }),
  );
  if (!company) {
    return { ok: false as const, message: "Company not found." };
  }
  const policies = await runUnscoped(() => getOrgPolicyMap(tenantId));
  return {
    ok: true as const,
    tenantId,
    companyName: company.name,
    policies,
  };
}

export async function updateCompanyOrgPermissions(
  tenantId: string,
  patch: Record<string, boolean>,
): Promise<ActionResult> {
  const actor = await requireSuperadmin();
  const invalid = rejectKeys(patch);
  if (invalid) return { ok: false, message: invalid };

  const company = await runUnscoped(() =>
    db.company.findFirst({ where: { tenantId } }),
  );
  if (!company) return { ok: false, message: "Company not found." };

  const current = await runUnscoped(() => getOrgPolicyMap(tenantId));
  const next = normalizeOrgPermissionPatch(current, patch);
  const toWrite = diffEnabled(current, next);
  if (!Object.keys(toWrite).length) return { ok: true };

  try {
    await runUnscoped(() => setOrgPolicies(tenantId, toWrite, actor.id));
    return { ok: true };
  } catch (error) {
    return actionError(error);
  }
}

export async function enableAllCompanyModules(tenantId: string): Promise<ActionResult> {
  const actor = await requireSuperadmin();
  const company = await runUnscoped(() =>
    db.company.findFirst({ where: { tenantId } }),
  );
  if (!company) return { ok: false, message: "Company not found." };

  try {
    await runUnscoped(() => setAllOrgPolicies(tenantId, true, actor.id));
    await runUnscoped(async () => {
      const ts = new Date().toISOString();
      const { error } = await getSupabase().from("AuditEvent").insert({
        id: crypto.randomUUID(),
        tenantId,
        entity: "OrgPermissionPolicy",
        entityId: tenantId,
        action: "enable_all_modules",
        payload: JSON.stringify({ tenantId, updatedBy: actor.id }),
        createdAt: ts,
      });
      if (error) throw new Error(error.message);
    });
    return { ok: true };
  } catch (error) {
    return actionError(error);
  }
}

export async function disableAllCompanyModules(tenantId: string): Promise<ActionResult> {
  const actor = await requireSuperadmin();
  const company = await runUnscoped(() =>
    db.company.findFirst({ where: { tenantId } }),
  );
  if (!company) return { ok: false, message: "Company not found." };

  try {
    await runUnscoped(() => setAllOrgPolicies(tenantId, false, actor.id));
    return { ok: true };
  } catch (error) {
    return actionError(error);
  }
}

export async function enableCompanyGroupModules(
  tenantId: string,
  groupId: string,
  enabled: boolean,
): Promise<ActionResult> {
  const actor = await requireSuperadmin();
  const current = await runUnscoped(() => getOrgPolicyMap(tenantId));
  const patch = patchForGroup(groupId, enabled, current);
  const toWrite = diffEnabled(current, patch);
  if (!Object.keys(toWrite).length) return { ok: true };
  try {
    await runUnscoped(() => setOrgPolicies(tenantId, toWrite, actor.id));
    return { ok: true };
  } catch (error) {
    return actionError(error);
  }
}

async function loadStaffPermissionsPayload(tenantId: string, userId: string) {
  const target = await runUnscoped(() => db.appUser.findUnique({ where: { id: userId } }));
  if (!target || target.tenantId !== tenantId) {
    return { ok: false as const, message: "User not found." };
  }

  const orgPolicies = await runUnscoped(() => getOrgPolicyMap(tenantId));
  const assignments =
    target.role === "staff"
      ? await runUnscoped(() => getStaffAssignmentMap(tenantId, userId))
      : null;

  return {
    ok: true as const,
    user: {
      id: target.id,
      name: target.name,
      email: target.email,
      role: target.role,
    },
    orgPolicies,
    assignments,
  };
}

export async function getStaffPermissionsForCompany(tenantId: string, userId: string) {
  const actor = await requireSession();
  const scope = tenantId.trim();
  if (!scope) return { ok: false as const, message: "Company is required." };

  if (isSuperadmin(actor.role)) {
    await requireSuperadmin();
  } else {
    if (actor.role !== "admin") {
      return { ok: false as const, message: "You do not have access to this action." };
    }
    if (actor.tenantId !== scope) {
      return { ok: false as const, message: "User not found." };
    }
  }

  return loadStaffPermissionsPayload(scope, userId);
}

export async function getStaffPermissions(userId: string) {
  const actor = await requireSession();
  const target = await runUnscoped(() => db.appUser.findUnique({ where: { id: userId } }));
  if (!target) return { ok: false as const, message: "User not found." };

  if (!isSuperadmin(actor.role) && actor.tenantId !== target.tenantId) {
    return { ok: false as const, message: "User not found." };
  }
  if (!isSuperadmin(actor.role) && actor.role !== "admin") {
    return { ok: false as const, message: "You do not have access to this action." };
  }

  return loadStaffPermissionsPayload(target.tenantId, userId);
}

export async function updateStaffPermissions(
  userId: string,
  patch: Record<string, boolean>,
): Promise<ActionResult> {
  const actor = await requireAdmin();
  const invalid = rejectKeys(patch);
  if (invalid) return { ok: false, message: invalid };

  const target = await runUnscoped(() => db.appUser.findUnique({ where: { id: userId } }));
  if (!target) return { ok: false, message: "User not found." };
  if (!isSuperadmin(actor.role) && target.tenantId !== actor.tenantId) {
    return { ok: false, message: "User not found." };
  }
  if (target.role !== "staff") {
    return { ok: false, message: "Only staff accounts have module assignments." };
  }

  const orgPolicies = await runUnscoped(() => getOrgPolicyMap(target.tenantId));
  for (const key of Object.keys(patch)) {
    if (patch[key] && !orgPolicies[key]) {
      const label = PERMISSION_CATALOG.find((e) => e.key === key)?.label ?? key;
      return {
        ok: false,
        message: `Enable “${label}” for this company before assigning it to staff.`,
      };
    }
  }

  const current = userAccessMap("staff", await runUnscoped(() => listUserAccessRows(target.tenantId, userId)));
  const next = normalizeUserAccessPatch(current, patch);
  const toWrite = diffEnabled(current, next);
  if (!Object.keys(toWrite).length) return { ok: true };

  try {
    await runUnscoped(() => setStaffAssignments(target.tenantId, userId, toWrite, actor.id));
    return { ok: true };
  } catch (error) {
    return actionError(error);
  }
}

async function applyStaffPermissionKeys(
  actorId: string,
  tenantId: string,
  userId: string,
  keys: readonly string[],
): Promise<ActionResult> {
  const orgPolicies = await runUnscoped(() => getOrgPolicyMap(tenantId));
  const patch: Record<string, boolean> = {};
  for (const key of keys) {
    if (!isPermissionKey(key)) continue;
    if (!orgPolicies[key]) {
      const label = PERMISSION_CATALOG.find((e) => e.key === key)?.label ?? key;
      return {
        ok: false,
        message: `Enable “${label}” for this company first.`,
      };
    }
    patch[key] = true;
  }

  const current = userAccessMap("staff", await runUnscoped(() => listUserAccessRows(tenantId, userId)));
  const toWrite = diffEnabled(current, normalizeUserAccessPatch(current, patch));
  if (!Object.keys(toWrite).length) return { ok: true };

  try {
    await runUnscoped(() => setStaffAssignments(tenantId, userId, toWrite, actorId));
    return { ok: true };
  } catch (error) {
    return actionError(error);
  }
}

export async function applyStaffPermissionPreset(
  userId: string,
  presetId: string,
): Promise<ActionResult> {
  const actor = await requireAdmin();
  if (!isStaffModulePresetId(presetId)) {
    return { ok: false, message: "Unknown module preset." };
  }

  const target = await runUnscoped(() => db.appUser.findUnique({ where: { id: userId } }));
  if (!target) return { ok: false, message: "User not found." };
  if (!isSuperadmin(actor.role) && target.tenantId !== actor.tenantId) {
    return { ok: false, message: "User not found." };
  }
  if (target.role !== "staff") {
    return { ok: false, message: "Only staff accounts have module assignments." };
  }

  const orgPolicies = await runUnscoped(() => getOrgPolicyMap(target.tenantId));
  const keys = keysForStaffModulePreset(presetId as StaffModulePresetId, orgPolicies);
  return applyStaffPermissionKeys(actor.id, target.tenantId, userId, keys);
}

export async function applyStaffBundle(userId: string): Promise<ActionResult> {
  const actor = await requireAdmin();
  const target = await runUnscoped(() => db.appUser.findUnique({ where: { id: userId } }));
  if (!target) return { ok: false, message: "User not found." };
  if (!isSuperadmin(actor.role) && target.tenantId !== actor.tenantId) {
    return { ok: false, message: "User not found." };
  }
  if (target.role !== "staff") {
    return { ok: false, message: "Staff bundle applies only to staff accounts." };
  }

  return applyStaffPermissionKeys(actor.id, target.tenantId, userId, STAFF_BUNDLE);
}

export async function getAskAiAllowedForSession(): Promise<boolean> {
  const { loadResolvedPermissionsForSession } = await import(
    "@/lib/permissions/load-session-permissions"
  );
  const { hasAskAiPermission } = await import("@/lib/permissions/document-caps");
  const resolved = await loadResolvedPermissionsForSession();
  if (!resolved) return false;
  return hasAskAiPermission(resolved);
}

const ACCESS_VIEW_KEY = "settings.access.view" as PermissionKey;
const ACCESS_MANAGE_KEY = "settings.access.manage" as PermissionKey;

export type UserAccessPayload =
  | {
      ok: true;
      user: { id: string; name: string; email: string; role: AccessRole };
      access: Record<string, boolean>;
    }
  | { ok: false; message: string };

/** One teammate's access, feature by feature, for the Access control page. */
export async function getUserAccess(userId: string): Promise<UserAccessPayload> {
  try {
    const { permissions } = await requireSessionPermissions();
    guardPermission(ACCESS_VIEW_KEY, permissions);
    const tenantId = await requireTenantId("AppUser");
    return await loadUserAccessForTenant(tenantId, userId);
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Could not load access." };
  }
}

/** Turns features on or off for one teammate (admin or staff). */
export async function updateUserAccess(
  userId: string,
  patch: Record<string, boolean>,
): Promise<ActionResult> {
  try {
    const { user: actor, permissions } = await requireSessionPermissions();
    guardPermission(ACCESS_MANAGE_KEY, permissions);
    const tenantId = await requireTenantId("AppUser");
    return await applyUserAccessPatch({ tenantId, actorId: actor.id, userId, patch });
  } catch (error) {
    return actionError(error);
  }
}
