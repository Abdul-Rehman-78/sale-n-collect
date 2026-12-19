import { PERMISSION_CATALOG, type PermissionCatalogEntry } from "./catalog";

export type FeatureGroupState = "on" | "partial" | "off";

export type FeatureGroupSummary = {
  id: string;
  entries: PermissionCatalogEntry[];
  enabled: number;
  total: number;
  state: FeatureGroupState;
};

/**
 * Per-group feature counts for a company's org policy map. Every catalog key in a group
 * counts, including admin-only keys, because org policies toggle them all.
 */
export function featureGroupSummaries(
  moduleIds: readonly string[],
  policies: Record<string, boolean>,
): FeatureGroupSummary[] {
  return moduleIds.map((id) => {
    const entries = PERMISSION_CATALOG.filter((entry) => entry.groupId === id);
    const enabled = entries.filter((entry) => Boolean(policies[entry.key])).length;
    const state: FeatureGroupState =
      enabled === 0 ? "off" : enabled === entries.length ? "on" : "partial";
    return { id, entries, enabled, total: entries.length, state };
  });
}
