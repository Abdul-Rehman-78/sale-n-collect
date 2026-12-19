import { PERMISSION_CATALOG, type PermissionKey } from "./catalog";

const catalogByKey = new Map(PERMISSION_CATALOG.map((e) => [e.key, e]));

/**
 * Enforces view/action pairing for org policy writes.
 * View on enables all child actions; view off disables them; action on enables parent view.
 */
export function normalizeOrgPermissionPatch(
  current: Record<string, boolean>,
  patch: Record<string, boolean>,
): Record<string, boolean> {
  const next = { ...current, ...patch };

  for (const [key, enabled] of Object.entries(patch)) {
    const entry = catalogByKey.get(key as PermissionKey);
    if (!entry) continue;

    if (entry.kind === "view") {
      for (const child of PERMISSION_CATALOG) {
        if (child.parentViewKey === entry.key) {
          next[child.key] = enabled;
        }
      }
    }

    if (entry.kind === "action" && enabled && entry.parentViewKey) {
      next[entry.parentViewKey] = true;
    }
  }

  return next;
}

export function keysForGroup(groupId: string): PermissionKey[] {
  return PERMISSION_CATALOG.filter((e) => e.groupId === groupId).map((e) => e.key);
}

export function patchForGroup(
  groupId: string,
  enabled: boolean,
  current: Record<string, boolean>,
): Record<string, boolean> {
  const patch: Record<string, boolean> = {};
  for (const key of keysForGroup(groupId)) {
    patch[key] = enabled;
  }
  return normalizeOrgPermissionPatch(current, patch);
}
