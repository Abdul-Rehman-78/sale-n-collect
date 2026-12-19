import "server-only";
import { invalidateUserPermissions } from "@/lib/permissions/resolve";
import { db } from "@/lib/db";
import { getSupabase } from "@/lib/supabase/server";
import type { PermissionKey } from "@/lib/permissions/catalog";
import {
  ALL_PERMISSION_KEYS,
  DEFAULT_ENABLED_PERMISSION_KEYS,
  DEFAULT_ORG_POLICY_ON_KEYS,
} from "@/lib/permissions/catalog";

export type OrgPermissionPolicyRow = {
  id: string;
  tenantId: string;
  permissionKey: string;
  enabled: boolean;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
};

export type UserPermissionAssignmentRow = {
  id: string;
  tenantId: string;
  userId: string;
  permissionKey: string;
  enabled: boolean;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
};

function nowIso() {
  return new Date().toISOString();
}

function isUniqueViolation(error: unknown) {
  if (!(error instanceof Error)) return false;
  const msg = error.message.toLowerCase();
  return msg.includes("23505") || msg.includes("duplicate") || msg.includes("unique");
}

async function listOrgPolicies(tenantId: string): Promise<OrgPermissionPolicyRow[]> {
  return db.orgPermissionPolicy.findMany({ where: { tenantId } });
}

async function listUserAssignments(tenantId: string, userId: string): Promise<UserPermissionAssignmentRow[]> {
  return db.userPermissionAssignment.findMany({ where: { tenantId, userId } });
}

const DEFAULT_ORG_POLICY_ON_SET = new Set<string>(DEFAULT_ORG_POLICY_ON_KEYS);
const DEFAULT_STAFF_ASSIGNMENT_ON_SET = new Set<string>([
  ...DEFAULT_ORG_POLICY_ON_KEYS,
  ...DEFAULT_ENABLED_PERMISSION_KEYS,
]);

export function defaultOrgPolicyMap(): Record<string, boolean> {
  const map: Record<string, boolean> = {};
  for (const key of ALL_PERMISSION_KEYS) {
    map[key] = DEFAULT_ORG_POLICY_ON_SET.has(key);
  }
  return map;
}

export async function getOrgPolicyMap(tenantId: string): Promise<Record<string, boolean>> {
  const map = defaultOrgPolicyMap();
  const rows = await listOrgPolicies(tenantId);
  for (const row of rows) {
    if (row.permissionKey in map) {
      map[row.permissionKey] = Boolean(row.enabled);
    }
  }
  return map;
}

export async function getStaffAssignmentMap(
  tenantId: string,
  userId: string,
): Promise<Record<string, boolean>> {
  const map: Record<string, boolean> = {};
  for (const key of ALL_PERMISSION_KEYS) {
    map[key] =
      key !== "collections.bank_statement.prepare" &&
      key !== "settings.usage.view" &&
      DEFAULT_STAFF_ASSIGNMENT_ON_SET.has(key);
  }
  const rows = await listUserAssignments(tenantId, userId);
  for (const row of rows) {
    if (row.permissionKey in map) {
      map[row.permissionKey] = Boolean(row.enabled);
    }
  }
  return map;
}

/** Raw assignment rows for one user, for the Access control page. */
export async function listUserAccessRows(
  tenantId: string,
  userId: string,
): Promise<{ permissionKey: string; enabled: boolean }[]> {
  const rows = await listUserAssignments(tenantId, userId);
  return rows.map((row) => ({ permissionKey: row.permissionKey, enabled: Boolean(row.enabled) }));
}

/** Every teammate's raw access rows for a company, in one query. */
export async function listTenantAccessRows(
  tenantId: string,
): Promise<Record<string, { permissionKey: string; enabled: boolean }[]>> {
  const rows: UserPermissionAssignmentRow[] = await db.userPermissionAssignment.findMany({
    where: { tenantId },
  });
  const byUser: Record<string, { permissionKey: string; enabled: boolean }[]> = {};
  for (const row of rows) {
    (byUser[row.userId] ??= []).push({ permissionKey: row.permissionKey, enabled: Boolean(row.enabled) });
  }
  return byUser;
}

async function upsertOrgPolicy(
  tenantId: string,
  permissionKey: PermissionKey,
  enabled: boolean,
  updatedBy: string | null,
) {
  const ts = nowIso();
  const existing = await db.orgPermissionPolicy.findFirst({
    where: { tenantId, permissionKey },
  });
  if (existing) {
    await db.orgPermissionPolicy.update({
      where: { id: existing.id },
      data: { enabled, updatedBy, updatedAt: ts },
    });
    return;
  }
  try {
    await db.orgPermissionPolicy.create({
      data: {
        tenantId,
        permissionKey,
        enabled,
        updatedBy,
        createdAt: ts,
        updatedAt: ts,
      },
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const raced = await db.orgPermissionPolicy.findFirst({
      where: { tenantId, permissionKey },
    });
    if (!raced) throw error;
    await db.orgPermissionPolicy.update({
      where: { id: raced.id },
      data: { enabled, updatedBy, updatedAt: ts },
    });
  }
}

async function upsertAssignment(
  tenantId: string,
  userId: string,
  permissionKey: PermissionKey,
  enabled: boolean,
  updatedBy: string | null,
) {
  const ts = nowIso();
  const existing = await db.userPermissionAssignment.findFirst({
    where: { tenantId, userId, permissionKey },
  });
  if (existing) {
    await db.userPermissionAssignment.update({
      where: { id: existing.id },
      data: { enabled, updatedBy, updatedAt: ts },
    });
    return;
  }
  try {
    await db.userPermissionAssignment.create({
      data: {
        tenantId,
        userId,
        permissionKey,
        enabled,
        updatedBy,
        createdAt: ts,
        updatedAt: ts,
      },
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const raced = await db.userPermissionAssignment.findFirst({
      where: { tenantId, userId, permissionKey },
    });
    if (!raced) throw error;
    await db.userPermissionAssignment.update({
      where: { id: raced.id },
      data: { enabled, updatedBy, updatedAt: ts },
    });
  }
}

export async function setOrgPolicies(
  tenantId: string,
  updates: Record<string, boolean>,
  updatedBy: string | null,
) {
  for (const [key, enabled] of Object.entries(updates)) {
    await upsertOrgPolicy(tenantId, key as PermissionKey, enabled, updatedBy);
  }
}

export async function setAllOrgPolicies(
  tenantId: string,
  enabled: boolean,
  updatedBy: string | null,
) {
  const ts = nowIso();
  await db.orgPermissionPolicy.updateMany({
    where: { tenantId },
    data: { enabled, updatedBy, updatedAt: ts },
  });
  const existing = await listOrgPolicies(tenantId);
  const missing = ALL_PERMISSION_KEYS.filter(
    (key) => !existing.some((r) => r.permissionKey === key),
  );
  if (missing.length) {
    const patch: Record<string, boolean> = {};
    for (const key of missing) patch[key] = enabled;
    await setOrgPolicies(tenantId, patch, updatedBy);
  }
}

export async function setStaffAssignments(
  tenantId: string,
  userId: string,
  updates: Record<string, boolean>,
  updatedBy: string | null,
) {
  const entries = Object.entries(updates);
  if (!entries.length) return;
  const ts = nowIso();
  // One round trip: the (userId, permissionKey) unique index makes this an upsert.
  const { error } = await getSupabase()
    .from("UserPermissionAssignment")
    .upsert(
      entries.map(([permissionKey, enabled]) => ({
        id: crypto.randomUUID(),
        tenantId,
        userId,
        permissionKey,
        enabled,
        updatedBy,
        createdAt: ts,
        updatedAt: ts,
      })),
      { onConflict: "userId,permissionKey" },
    );
  if (error) throw new Error(error.message);
  invalidateUserPermissions(userId);
}
