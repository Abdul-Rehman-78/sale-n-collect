import { db } from "@/lib/db";
import { getOrgPolicyMap, listTenantAccessRows, listUserAccessRows, setStaffAssignments } from "@/lib/org-permission-store";
import { isPermissionKey, PERMISSION_CATALOG } from "@/lib/permissions/catalog";
import { runUnscoped } from "@/lib/tenant-scope";
import { invalidateUserPermissions } from "./resolve";
import {
  accessMapDiff,
  adminKeepsAccessControl,
  companyAllowsKey,
  normalizeUserAccessPatch,
  userAccessMap,
  type AccessRole,
} from "@/lib/permissions/user-access";

/**
 * Tenant-explicit core of the Access control reads and writes. The company page resolves the
 * tenant from the session; the superadmin company page passes the tenant it is editing.
 * Callers do their own permission checks first.
 */

export type UserAccessLoad =
  | {
      ok: true;
      user: { id: string; name: string; email: string; role: AccessRole };
      access: Record<string, boolean>;
    }
  | { ok: false; message: string };

export type UserAccessWrite = { ok: true } | { ok: false; message: string };

function isAccessRole(role: string): role is AccessRole {
  return role === "admin" || role === "staff";
}

export async function loadUserAccessForTenant(tenantId: string, userId: string): Promise<UserAccessLoad> {
  const target = await runUnscoped(() => db.appUser.findUnique({ where: { id: userId } }));
  if (!target || target.tenantId !== tenantId || !isAccessRole(target.role)) {
    return { ok: false, message: "User not found." };
  }
  const rows = await runUnscoped(() => listUserAccessRows(tenantId, userId));
  return {
    ok: true,
    user: { id: target.id, name: target.name, email: target.email, role: target.role },
    access: userAccessMap(target.role, rows),
  };
}

export async function applyUserAccessPatch(input: {
  tenantId: string;
  actorId: string;
  userId: string;
  patch: Record<string, boolean>;
  /** The company page blocks editing yourself. A superadmin is never the target, so it passes true. */
  allowSelf?: boolean;
  /** Superadmin edits only company admins. */
  adminsOnly?: boolean;
}): Promise<UserAccessWrite> {
  const { tenantId, actorId, userId, patch } = input;
  for (const key of Object.keys(patch)) {
    if (!isPermissionKey(key)) return { ok: false, message: `Unknown permission: ${key}` };
  }

  const [target, orgPolicies, rows] = await Promise.all([
    runUnscoped(() => db.appUser.findUnique({ where: { id: userId } })),
    runUnscoped(() => getOrgPolicyMap(tenantId)),
    runUnscoped(() => listUserAccessRows(tenantId, userId)),
  ]);
  if (!target || target.tenantId !== tenantId || !isAccessRole(target.role)) {
    return { ok: false, message: "User not found." };
  }
  if (input.adminsOnly && target.role !== "admin") {
    return { ok: false, message: "Staff access is managed by the company admin." };
  }
  if (!input.allowSelf && target.id === actorId) {
    return { ok: false, message: "You cannot change your own access. Ask another admin." };
  }

  for (const key of Object.keys(patch)) {
    if (patch[key] && !companyAllowsKey(key, orgPolicies)) {
      const label = PERMISSION_CATALOG.find((e) => e.key === key)?.label ?? key;
      return { ok: false, message: `“${label}” is not included in this company's plan.` };
    }
  }

  const current = userAccessMap(target.role, rows);
  const next = normalizeUserAccessPatch(current, patch);
  const toWrite = accessMapDiff(current, next);
  for (const [key, enabled] of Object.entries(toWrite)) {
    if (enabled && !companyAllowsKey(key, orgPolicies)) {
      return { ok: false, message: "A required feature is not included in this company's plan." };
    }
  }
  if (!Object.keys(toWrite).length) return { ok: true };

  if (target.role === "admin" && !adminKeepsAccessControl(next)) {
    const [admins, allRows] = await Promise.all([
      runUnscoped(() => db.appUser.findMany({ where: { tenantId, role: "admin", active: true } })),
      runUnscoped(() => listTenantAccessRows(tenantId)),
    ]);
    const another = admins.some(
      (admin) =>
        admin.id !== target.id && adminKeepsAccessControl(userAccessMap("admin", allRows[admin.id] ?? [])),
    );
    if (!another) {
      return {
        ok: false,
        message: "At least one active admin must keep Access control. Give it to another admin first.",
      };
    }
  }

  await runUnscoped(() => setStaffAssignments(tenantId, userId, toWrite, actorId));
  invalidateUserPermissions(userId);
  return { ok: true };
}
