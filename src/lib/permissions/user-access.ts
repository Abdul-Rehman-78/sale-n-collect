import {
  ALL_PERMISSION_KEYS,
  COMPANY_BASELINE_PERMISSION_KEYS,
  CORE_MODULE_PERMISSION_KEYS,
  CORE_MODULE_STAFF_AUTO_KEYS,
  DEFAULT_ENABLED_PERMISSION_KEYS,
  PERMISSION_CATALOG,
  type PermissionCatalogEntry,
  type PermissionKey,
} from "./catalog";
import { normalizeInvoiceReviewerAccess } from "./invoice-approval-access";

/**
 * Per-user access, feature by feature, for the Access control page.
 *
 * Staff are allow-listed: a key is on when its assignment row says so, or when the key is
 * granted automatically and has no row. Admins are deny-listed: every key is on unless a row
 * turns it off. Both mirror `resolvePermissions`.
 */

export type AccessRole = "admin" | "staff";
export type AccessRow = { permissionKey: string; enabled: boolean };

/** Keys an admin needs to keep the company able to manage access. */
export const ACCESS_ADMIN_GUARD_KEYS: readonly PermissionKey[] = [
  "settings.access.view" as PermissionKey,
  "settings.access.manage" as PermissionKey,
];

const STAFF_AUTO_KEYS = new Set<string>([
  ...CORE_MODULE_STAFF_AUTO_KEYS,
  ...DEFAULT_ENABLED_PERMISSION_KEYS,
  ...COMPANY_BASELINE_PERMISSION_KEYS,
]);

const ALWAYS_ON_FOR_COMPANY = new Set<string>([
  ...CORE_MODULE_PERMISSION_KEYS,
  ...COMPANY_BASELINE_PERMISSION_KEYS,
]);

const catalogByKey = new Map<string, PermissionCatalogEntry>(
  PERMISSION_CATALOG.map((entry) => [entry.key, entry]),
);

/** Whether the company itself has this feature, the way the resolver sees it. */
export function companyAllowsKey(key: string, orgPolicies: Record<string, boolean>): boolean {
  return Boolean(orgPolicies[key]) || ALWAYS_ON_FOR_COMPANY.has(key);
}

/** The user's own setting for every catalog key, before the company's plan is applied. */
export function userAccessMap(role: AccessRole, rows: readonly AccessRow[]): Record<string, boolean> {
  const map: Record<string, boolean> = {};
  for (const key of ALL_PERMISSION_KEYS) {
    map[key] = role === "admin" ? true : STAFF_AUTO_KEYS.has(key);
  }
  for (const row of rows) {
    if (row.permissionKey in map) map[row.permissionKey] = Boolean(row.enabled);
  }
  return map;
}

/**
 * Keeps screens and their actions consistent: turning a screen off turns its actions off,
 * and turning an action on turns its screen on. Turning a screen on leaves its actions as
 * they were, so an admin can open a screen read-only.
 */
export function normalizeUserAccessPatch(
  current: Record<string, boolean>,
  patch: Record<string, boolean>,
): Record<string, boolean> {
  const next = { ...current, ...patch };
  for (const [key, enabled] of Object.entries(patch)) {
    const entry = catalogByKey.get(key);
    if (!entry) continue;
    if (entry.kind === "view" && !enabled) {
      for (const child of PERMISSION_CATALOG) {
        if (child.parentViewKey === entry.key) next[child.key] = false;
      }
    }
    if (entry.kind === "action" && enabled && entry.parentViewKey) {
      next[entry.parentViewKey] = true;
    }
  }
  normalizeInvoiceReviewerAccess(next, patch);
  return next;
}

/** Keys whose value differs between two access maps. */
export function accessMapDiff(
  before: Record<string, boolean>,
  after: Record<string, boolean>,
): Record<string, boolean> {
  const patch: Record<string, boolean> = {};
  for (const key of ALL_PERMISSION_KEYS) {
    if (Boolean(before[key]) !== Boolean(after[key])) patch[key] = Boolean(after[key]);
  }
  return patch;
}

/** True when this admin can still open and change Access control. */
export function adminKeepsAccessControl(access: Record<string, boolean>): boolean {
  return ACCESS_ADMIN_GUARD_KEYS.every((key) => access[key] !== false);
}

export type AccessFeature = {
  view: PermissionCatalogEntry;
  actions: PermissionCatalogEntry[];
};

/** A module's screens, each with the actions that belong to it. */
export function accessFeaturesForModule(groupId: string): AccessFeature[] {
  const entries = PERMISSION_CATALOG.filter((entry) => entry.groupId === groupId);
  const features: AccessFeature[] = entries
    .filter((entry) => entry.kind === "view")
    .map((view) => ({
      view,
      actions: PERMISSION_CATALOG.filter((entry) => entry.parentViewKey === view.key),
    }));
  return features;
}

/** Short label for an action chip: "Sale Invoice — create" becomes "Create". */
export function accessActionLabel(entry: PermissionCatalogEntry): string {
  const parts = entry.label.split(" — ");
  const text = parts.length > 1 ? parts[parts.length - 1] : entry.label;
  return text.charAt(0).toUpperCase() + text.slice(1);
}
