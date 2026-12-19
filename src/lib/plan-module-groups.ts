/**
 * How the superadmin Plans editor groups module (permission group) ids for display.
 *
 * Grouping is presentation only: it never changes which modules a plan grants. Ids that are not
 * listed in a group fall into "Other", so a new catalog module still shows up in the editor.
 */

export type PlanModuleGroupId = "core" | "finance" | "operations" | "other";

export type PlanModuleGroup = {
  id: PlanModuleGroupId;
  title: string;
  moduleIds: string[];
};

const GROUP_DEFINITIONS: ReadonlyArray<{ id: Exclude<PlanModuleGroupId, "other">; title: string; moduleIds: readonly string[] }> = [
  {
    id: "core",
    title: "Core",
    moduleIds: ["main", "sales", "purchases", "store", "maintain"],
  },
  {
    id: "finance",
    title: "Finance and insight",
    moduleIds: ["collections", "insights", "cash", "journal", "assets", "reports"],
  },
  {
    id: "operations",
    title: "Operations",
    moduleIds: ["salary", "email", "whatsapp", "settings"],
  },
];

/** Modules whose screens are still marked "Launching soon" in the ERP. */
export const PLAN_MODULES_LAUNCHING_SOON: ReadonlySet<string> = new Set(["journal", "assets", "reports"]);

/**
 * Splits module ids into display groups, keeping the order the ids were passed in.
 * Empty groups are kept so every known group always renders; "Other" appears only when needed.
 */
export function groupPlanModules(moduleIds: readonly string[]): PlanModuleGroup[] {
  const groupOf = new Map<string, PlanModuleGroupId>();
  for (const group of GROUP_DEFINITIONS) {
    for (const id of group.moduleIds) groupOf.set(id, group.id);
  }

  const buckets = new Map<PlanModuleGroupId, string[]>();
  for (const id of moduleIds) {
    const groupId = groupOf.get(id) ?? "other";
    const bucket = buckets.get(groupId);
    if (bucket) bucket.push(id);
    else buckets.set(groupId, [id]);
  }

  const groups: PlanModuleGroup[] = GROUP_DEFINITIONS.map((group) => ({
    id: group.id,
    title: group.title,
    moduleIds: buckets.get(group.id) ?? [],
  }));

  const other = buckets.get("other");
  if (other && other.length > 0) {
    groups.push({ id: "other", title: "Other", moduleIds: other });
  }
  return groups;
}
