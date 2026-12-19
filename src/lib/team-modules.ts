import {
  COMPANY_BASELINE_PERMISSION_KEYS,
  CORE_MODULE_STAFF_AUTO_KEYS,
  DEFAULT_ENABLED_PERMISSION_KEYS,
  PERMISSION_CATALOG,
  type PermissionKey,
} from "@/lib/permissions/catalog";

/**
 * Module-level access for team members (staff).
 *
 * An admin toggles whole permission groups ("modules") per member. Only modules the company's
 * plan enables can be granted. Team management (settings.users.*) and delete actions are never
 * granted through a module toggle; they stay admin-only.
 */

/** Keys a module toggle never grants. Admins keep these through their role. */
export function isModuleGrantableKey(key: string): boolean {
  if (key.startsWith("settings.users.")) return false;
  if (key.endsWith(".delete")) return false;
  return true;
}

/** Display names and order for the module (permission group) ids. Unknown ids fall back to the id. */
const MODULE_LABELS: Record<string, string> = {
  main: "Dashboard",
  sales: "Sales",
  purchases: "Purchases",
  store: "Store",
  maintain: "Maintain",
  collections: "Collections",
  insights: "Insights",
  cash: "Cash",
  journal: "Journal",
  salary: "Salary & HR",
  assets: "Fixed assets",
  reports: "Reports",
  email: "Email",
  whatsapp: "WhatsApp",
  settings: "Settings",
};

export function moduleLabel(id: string): string {
  return MODULE_LABELS[id] ?? id.charAt(0).toUpperCase() + id.slice(1);
}

/** Module ids in display order: known modules in MODULE_LABELS order, then any others alphabetically. */
export function orderedModuleIds(ids: readonly string[] = allModuleIds()): string[] {
  const rank = new Map(Object.keys(MODULE_LABELS).map((id, index) => [id, index]));
  return [...ids].sort(
    (a, b) => (rank.get(a) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b) ?? Number.MAX_SAFE_INTEGER) || a.localeCompare(b),
  );
}

/**
 * Modules not yet built out (their screens are "Launching soon" or missing).
 * They are hidden from the plan and company module pickers and rejected by the server.
 * Remove an id here once its module is ready.
 */
const UNAVAILABLE_MODULE_IDS: ReadonlySet<string> = new Set(["cash", "journal", "assets", "reports", "store"]);

/** Every available module (permission group) id in the catalog, in catalog order. */
export function allModuleIds(): string[] {
  const seen = new Set<string>();
  for (const entry of PERMISSION_CATALOG) {
    if (!UNAVAILABLE_MODULE_IDS.has(entry.groupId)) seen.add(entry.groupId);
  }
  return [...seen];
}

/** Maps legacy module ids (e.g. `"inventory"` merged into `"maintain"`) and filters to currently available modules. */
export function normalizeAvailableModuleIds(ids: readonly string[]): string[] {
  const available = new Set(allModuleIds());
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const raw of ids) {
    const trimmed = raw.trim();
    const mapped = trimmed === "inventory" ? "maintain" : trimmed;
    if (!mapped || !available.has(mapped) || seen.has(mapped)) continue;
    seen.add(mapped);
    normalized.push(mapped);
  }
  return normalized;
}

/** Permission keys a set of module ids grants, excluding admin-only keys. */
export function permissionKeysForModules(moduleIds: readonly string[]): PermissionKey[] {
  const wanted = new Set(moduleIds);
  return PERMISSION_CATALOG.filter(
    (entry) => wanted.has(entry.groupId) && isModuleGrantableKey(entry.key),
  ).map((entry) => entry.key);
}

export type AssignmentRow = { permissionKey: PermissionKey; enabled: boolean };

/**
 * Explicit assignment rows that make a staff member's access exactly match `moduleIds`.
 *
 * The resolver grants core and default-on keys to staff with no explicit row. So every
 * auto-granted key outside the chosen modules gets an explicit `enabled: false` row. Keys
 * outside those auto lists default to deny and need no row.
 */
export function assignmentRowsForModules(moduleIds: readonly string[]): AssignmentRow[] {
  const enabled = new Set<string>(permissionKeysForModules(moduleIds));
  for (const key of COMPANY_BASELINE_PERMISSION_KEYS) enabled.add(key);

  const autoGranted = new Set<string>([
    ...CORE_MODULE_STAFF_AUTO_KEYS,
    ...DEFAULT_ENABLED_PERMISSION_KEYS,
    ...COMPANY_BASELINE_PERMISSION_KEYS,
  ]);

  const rows = new Map<string, AssignmentRow>();
  for (const key of enabled) {
    rows.set(key, { permissionKey: key as PermissionKey, enabled: true });
  }
  for (const key of autoGranted) {
    if (!rows.has(key)) rows.set(key, { permissionKey: key as PermissionKey, enabled: false });
  }
  return [...rows.values()];
}

/**
 * Org-level policy map a plan materialises: every catalog key in the plan's modules is on,
 * everything else is off. Team management stays on for every plan, so an admin can always
 * manage their own company's team.
 */
export function orgPolicyPatchForModules(moduleIds: readonly string[]): Record<string, boolean> {
  const wanted = new Set(moduleIds.map((id) => (id === "inventory" ? "maintain" : id)));
  const patch: Record<string, boolean> = {};
  for (const entry of PERMISSION_CATALOG) {
    const key = entry.key as string;
    const inPlan = wanted.has(entry.groupId);
    patch[key] = inPlan || key.startsWith("settings.users.");
  }
  return patch;
}

/** Module ids in `requested` that the plan does not include. Empty = all allowed. */
export function modulesOutsidePlan(
  requested: readonly string[],
  planModuleIds: readonly string[],
): string[] {
  const allowed = new Set(planModuleIds);
  return requested.filter((id) => !allowed.has(id));
}
