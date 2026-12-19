import { PERMISSION_CATALOG, type PermissionKey } from "./catalog";

export type StaffModulePresetId =
  | "default"
  | "dashboard"
  | "sales"
  | "purchases"
  | "settings"
  | "all";

export const DEFAULT_STAFF_MODULE_PRESET: StaffModulePresetId = "default";

export const STAFF_MODULE_PRESET_OPTIONS: {
  value: StaffModulePresetId;
  label: string;
  shortLabel?: string;
}[] = [
  {
    value: "default",
    label: "Dashboard, Sales, Purchases & Settings",
    shortLabel: "Default access",
  },
  { value: "dashboard", label: "Dashboard" },
  { value: "sales", label: "Sales" },
  { value: "purchases", label: "Purchases" },
  { value: "settings", label: "Settings" },
  { value: "all", label: "All modules" },
];

const DEFAULT_PRESET_GROUP_IDS = ["main", "sales", "purchases", "settings"] as const;

function keysInGroups(
  groupIds: readonly string[],
  orgPolicies: Record<string, boolean>,
): PermissionKey[] {
  const groups = new Set(groupIds);
  return PERMISSION_CATALOG.filter((e) => groups.has(e.groupId) && orgPolicies[e.key]).map(
    (e) => e.key,
  );
}

export function keysForStaffModulePreset(
  presetId: StaffModulePresetId,
  orgPolicies: Record<string, boolean>,
): PermissionKey[] {
  switch (presetId) {
    case "dashboard":
      return keysInGroups(["main"], orgPolicies);
    case "sales":
      return keysInGroups(["sales"], orgPolicies);
    case "purchases":
      return keysInGroups(["purchases"], orgPolicies);
    case "settings":
      return keysInGroups(["settings"], orgPolicies);
    case "all":
      return PERMISSION_CATALOG.filter((e) => orgPolicies[e.key]).map((e) => e.key);
    case "default":
      return keysInGroups(DEFAULT_PRESET_GROUP_IDS, orgPolicies);
    default:
      return keysInGroups(DEFAULT_PRESET_GROUP_IDS, orgPolicies);
  }
}

export function isStaffModulePresetId(value: string): value is StaffModulePresetId {
  return STAFF_MODULE_PRESET_OPTIONS.some((o) => o.value === value);
}

/** High-level groups shown as checkboxes on the users table. */
export const USER_ROW_MODULE_GROUPS: { id: string; label: string; shortLabel: string }[] = [
  { id: "main", label: "Dashboard", shortLabel: "Dash" },
  { id: "sales", label: "Sales", shortLabel: "Sales" },
  { id: "purchases", label: "Purchases", shortLabel: "Purch." },
  { id: "collections", label: "Collections", shortLabel: "Coll." },
  { id: "settings", label: "Settings", shortLabel: "Set." },
];

export function isStaffModuleGroupEnabled(
  groupId: string,
  assignments: Record<string, boolean>,
  orgPolicies: Record<string, boolean>,
): boolean {
  const keys = PERMISSION_CATALOG.filter((e) => e.groupId === groupId && orgPolicies[e.key]);
  if (keys.length === 0) return false;
  return keys.every((e) => Boolean(assignments[e.key]));
}

export function patchForStaffModuleGroup(
  groupId: string,
  enabled: boolean,
  orgPolicies: Record<string, boolean>,
): Record<string, boolean> {
  const patch: Record<string, boolean> = {};
  for (const entry of PERMISSION_CATALOG) {
    if (entry.groupId === groupId && orgPolicies[entry.key]) {
      patch[entry.key] = enabled;
    }
  }
  return patch;
}

export function userRowModuleGroupAvailable(
  groupId: string,
  orgPolicies: Record<string, boolean>,
): boolean {
  return PERMISSION_CATALOG.some((e) => e.groupId === groupId && orgPolicies[e.key]);
}
