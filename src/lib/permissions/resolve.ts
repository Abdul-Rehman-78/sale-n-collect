import "server-only";

import { cache } from "react";
import { isSuperadmin } from "@/lib/auth/roles";
import { traced } from "@/lib/db-trace";
import { meterCpu } from "@/lib/cpu-meter";
import { getSupabase } from "@/lib/supabase/server";
import {
  ALL_PERMISSION_KEYS,
  COMPANY_BASELINE_PERMISSION_KEYS,
  CORE_MODULE_PERMISSION_KEYS,
  CORE_MODULE_STAFF_AUTO_KEYS,
  DEFAULT_ENABLED_PERMISSION_KEYS,
  isPermissionKey,
  type PermissionKey,
} from "./catalog";
import type { ResolvedPermissions } from "./types";

export type PermissionUser = {
  id: string;
  role: "superadmin" | "admin" | "staff";
  tenantId: string;
  actingTenantId?: string | null;
};

export type { ResolvedPermissions };

const resolvePermissionsOncePerRequest = cache(
  (id: string, role: PermissionUser["role"], tenantId: string, actingTenantId: string | null) =>
    resolvePermissions({ id, role, tenantId, actingTenantId }),
);

// Cross-request cache for the org-policy/assignment reads only (never the session's active/
// sessionVersion check, which must always be fresh). A short TTL is enough to spare repeat polls
// (notification bell, WhatsApp inbox summary/realtime) the round trip without letting a permission
// change lag more than a few seconds. Keyed by the same tuple as the per-request cache() above, so
// an acting-tenant switch always misses into a fresh entry.
const PERMISSIONS_CACHE_TTL_MS = 4_000;
const PERMISSIONS_CACHE_MAX = 500;
const permissionsCache = new Map<string, { expiresAt: number; value: Promise<ResolvedPermissions> }>();

export function invalidateUserPermissions(userId?: string): void {
  for (const key of permissionsCache.keys()) {
    if (!userId || key.startsWith(`${userId}|`)) permissionsCache.delete(key);
  }
}

function permissionsCacheKey(user: PermissionUser): string {
  return `${user.id}|${user.role}|${user.tenantId}|${user.actingTenantId ?? ""}`;
}

/**
 * Same result as resolvePermissions, memoized for the current request so the
 * layout, page, and actions do not re-query org and assignment rows.
 */
export function resolvePermissionsForRequest(user: PermissionUser): Promise<ResolvedPermissions> {
  // Memoised per request, so cache hits are counted with near-zero CPU.
  return meterCpu("auth:permissions", () => resolvePermissionsAcrossRequests(user));
}

/**
 * Cross-request cache for the org-policy/assignment reads only (never the session's active/
 * sessionVersion check, which must always be fresh). A short TTL is enough to spare repeat polls
 * (notification bell, WhatsApp inbox summary/realtime) the round trip without letting a permission
 * change lag more than a few seconds. Keyed by the same tuple as resolvePermissionsOncePerRequest,
 * so an acting-tenant switch always misses into a fresh entry. Superadmin bypasses this entirely
 * (resolvePermissions never touches the DB for that role, so there is nothing to cache).
 */
function resolvePermissionsAcrossRequests(user: PermissionUser): Promise<ResolvedPermissions> {
  if (isSuperadmin(user.role)) {
    return resolvePermissionsOncePerRequest(user.id, user.role, user.tenantId, user.actingTenantId ?? null);
  }
  const key = permissionsCacheKey(user);
  const cached = permissionsCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const load = resolvePermissionsOncePerRequest(user.id, user.role, user.tenantId, user.actingTenantId ?? null);
  permissionsCache.set(key, { expiresAt: Date.now() + PERMISSIONS_CACHE_TTL_MS, value: load });
  load.catch(() => {
    if (permissionsCache.get(key)?.value === load) permissionsCache.delete(key);
  });
  if (permissionsCache.size > PERMISSIONS_CACHE_MAX) {
    const oldest = permissionsCache.keys().next().value;
    if (oldest !== undefined) permissionsCache.delete(oldest);
  }
  return load;
}

// Fail closed: only the exact Supabase/PostgREST "missing table" codes may
// trigger the pre-migration fallback. Loose message matching used to grant
// admins every permission whenever an unrelated error matched.
function isPermissionTablesMissing(error: { code?: string; message?: string }): boolean {
  return error.code === "42P01" || error.code === "PGRST205";
}

function fallbackWithoutPolicyTables(user: PermissionUser): ResolvedPermissions {
  if (user.role === "admin") {
    return { keys: new Set(ALL_PERMISSION_KEYS), isSuperadminBypass: false };
  }
  return { keys: new Set<PermissionKey>(), isSuperadminBypass: false };
}

function companyTenantId(user: PermissionUser): string | null {
  const acting = user.actingTenantId?.trim();
  if (acting && acting !== "platform") return acting;
  if (user.tenantId && user.tenantId !== "platform") return user.tenantId;
  return null;
}

export type PolicyRow = { permissionKey: string; enabled: boolean };

/** Pure permission resolver shared between direct queries and single-RTT context RPCs. */
export function computePermissionsFromRows(
  user: Pick<PermissionUser, "role" | "actingTenantId" | "tenantId">,
  policyRows: readonly PolicyRow[],
  assignmentRows: readonly PolicyRow[],
): ResolvedPermissions {
  if (isSuperadmin(user.role)) {
    const acting = user.actingTenantId?.trim();
    if (acting && acting !== "platform") {
      return { keys: new Set<PermissionKey>(), isSuperadminBypass: true };
    }
    return { keys: new Set<PermissionKey>(), isSuperadminBypass: false };
  }

  const tenantId = companyTenantId(user as PermissionUser);
  if (!tenantId) {
    return { keys: new Set<PermissionKey>(), isSuperadminBypass: false };
  }

  const orgEnabled = new Set<PermissionKey>();
  const orgRowKeys = new Set<string>();
  for (const row of policyRows) {
    orgRowKeys.add(row.permissionKey);
    if (row.enabled && isPermissionKey(row.permissionKey)) {
      orgEnabled.add(row.permissionKey);
    }
  }
  // Default-on keys (e.g. FBR audit trail) stay on for companies that predate the key.
  for (const key of DEFAULT_ENABLED_PERMISSION_KEYS) {
    if (!orgRowKeys.has(key)) orgEnabled.add(key);
  }
  if (!orgRowKeys.has("collections.bank_statement.prepare") && orgEnabled.has("collections.bank_statement.view" as PermissionKey)) {
    orgEnabled.add("collections.bank_statement.prepare" as PermissionKey);
  }
  if (orgEnabled.has("collections.view" as PermissionKey)) {
    for (const key of [
      "collections.recurring.view",
      "collections.recurring.manage",
      "collections.recurring.generate",
    ] as PermissionKey[]) {
      if (!orgRowKeys.has(key)) orgEnabled.add(key);
    }
  }
  for (const key of ['whatsapp.inbox.view', 'whatsapp.inbox.send'] as PermissionKey[]) {
    if (!orgRowKeys.has(key)) orgEnabled.add(key);
  }
  if (!orgRowKeys.has("settings.usage.view")) {
    orgEnabled.add("settings.usage.view" as PermissionKey);
  }
  // Core sales / purchases / settings are always available to company users.
  for (const key of CORE_MODULE_PERMISSION_KEYS) {
    orgEnabled.add(key);
  }
  for (const key of COMPANY_BASELINE_PERMISSION_KEYS) {
    orgEnabled.add(key);
  }

  if (user.role === "admin") {
    for (const row of assignmentRows) {
      if (!row.enabled && isPermissionKey(row.permissionKey)) orgEnabled.delete(row.permissionKey);
    }
    return { keys: orgEnabled, isSuperadminBypass: false };
  }

  if (user.role === "staff") {
    const keys = new Set<PermissionKey>();
    const assignedKeys = new Set<string>();
    for (const row of assignmentRows) {
      assignedKeys.add(row.permissionKey);
      if (
        row.enabled &&
        isPermissionKey(row.permissionKey) &&
        orgEnabled.has(row.permissionKey)
      ) {
        keys.add(row.permissionKey);
      }
    }
    // Default-on and core module keys apply without an explicit staff assignment row.
    for (const key of CORE_MODULE_STAFF_AUTO_KEYS) {
      if (!assignedKeys.has(key) && orgEnabled.has(key)) keys.add(key);
    }
    for (const key of DEFAULT_ENABLED_PERMISSION_KEYS) {
      if (!assignedKeys.has(key) && orgEnabled.has(key)) keys.add(key);
    }
    for (const key of COMPANY_BASELINE_PERMISSION_KEYS) {
      if (!assignedKeys.has(key) && orgEnabled.has(key)) keys.add(key);
    }
    return { keys, isSuperadminBypass: false };
  }

  return { keys: new Set<PermissionKey>(), isSuperadminBypass: false };
}

/**
 * Loads org policies and staff assignments for the user.
 *
 * Rules:
 * - Superadmin with acting company: bypass keys, data scoped to acting tenant.
 * - Admin: every catalog key whose org row is enabled, minus keys an assignment row turns off.
 * - Staff: intersection of org-enabled keys and user assignment rows.
 * - Missing org or assignment row denies.
 * - Before migration: staff denied; admin receives all catalog keys.
 */
export async function resolvePermissions(
  user: PermissionUser,
): Promise<ResolvedPermissions> {
  if (isSuperadmin(user.role)) {
    const acting = user.actingTenantId?.trim();
    if (acting && acting !== "platform") {
      return { keys: new Set<PermissionKey>(), isSuperadminBypass: true };
    }
    return { keys: new Set<PermissionKey>(), isSuperadminBypass: false };
  }

  const tenantId = companyTenantId(user);
  if (!tenantId) {
    return { keys: new Set<PermissionKey>(), isSuperadminBypass: false };
  }

  const sb = getSupabase();
  const needAssignments = user.role === "admin" || user.role === "staff";
  const [policyRes, assignmentRes] = await Promise.all([
    traced("OrgPermissionPolicy select", () =>
      sb.from("OrgPermissionPolicy").select("permissionKey, enabled").eq("tenantId", tenantId),
    ),
    needAssignments
      ? traced("UserPermissionAssignment select", () =>
          sb
            .from("UserPermissionAssignment")
            .select("permissionKey, enabled")
            .eq("userId", user.id)
            .eq("tenantId", tenantId),
        )
      : Promise.resolve({ data: [] as PolicyRow[], error: null }),
  ]);

  const { data: policyRows, error: policyError } = policyRes ?? { data: null, error: null };
  if (policyError) {
    if (isPermissionTablesMissing(policyError)) {
      return fallbackWithoutPolicyTables(user);
    }
    throw new Error(policyError.message || "Could not load org permissions");
  }

  const { data: assignmentRows, error: assignmentError } = assignmentRes ?? { data: null, error: null };
  if (assignmentError) {
    if (isPermissionTablesMissing(assignmentError)) {
      if (user.role === "staff") {
        return { keys: new Set<PermissionKey>(), isSuperadminBypass: false };
      }
      // Admin: ignore missing assignment table and keep org-enabled permissions.
      return computePermissionsFromRows(user, (policyRows ?? []) as PolicyRow[], []);
    }
    throw new Error(assignmentError.message || "Could not load user permissions");
  }

  return computePermissionsFromRows(
    user,
    (policyRows ?? []) as PolicyRow[],
    (assignmentRows ?? []) as PolicyRow[],
  );
}
