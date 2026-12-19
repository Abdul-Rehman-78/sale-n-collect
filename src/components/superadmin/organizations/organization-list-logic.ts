/**
 * Organizations tab: search, health filter and the monogram for each card. PURE.
 *
 * Health filter rules (an organization can match more than one):
 * - ready: the active send route is ready.
 * - pending: the active send route is waiting (verifying, pending approval or
 *   needs verification), or the organization has connections but no active send route.
 * - attention: the active send route is not ready, or an inbound address is legacy
 *   (approved with no reviewer, so it needs review).
 * - legacy: an inbound address is legacy.
 */

import type { ConnectionHealth } from "@/lib/email-center/contracts";
import type { OrganizationListRow } from "@/components/superadmin/email-center/view-types";

export const ORG_HEALTH_FILTERS = ["all", "attention", "ready", "pending", "legacy"] as const;
export type OrgHealthFilter = (typeof ORG_HEALTH_FILTERS)[number];

export function parseOrgHealthFilter(value: string | null | undefined): OrgHealthFilter {
  const normalized = typeof value === "string" ? value.trim().toLowerCase() : "";
  return (ORG_HEALTH_FILTERS as readonly string[]).includes(normalized) ? (normalized as OrgHealthFilter) : "all";
}

const PENDING_HEALTH: readonly ConnectionHealth[] = ["verifying", "pending_approval", "needs_verification"];

export function matchesOrgHealth(row: OrganizationListRow, filter: OrgHealthFilter): boolean {
  const health = row.activeSendHealth;
  switch (filter) {
    case "all":
      return true;
    case "ready":
      return health === "ready";
    case "pending":
      return (health !== null && PENDING_HEALTH.includes(health)) || (health === null && row.hasConnections);
    case "legacy":
      return row.legacyInboundCount > 0;
    case "attention":
      return (health !== null && health !== "ready") || row.legacyInboundCount > 0;
  }
}

/** Case-insensitive match on the organization name or its slug (the tenant id). */
export function matchesOrgQuery(row: OrganizationListRow, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return row.companyName.toLowerCase().includes(needle) || row.tenantId.toLowerCase().includes(needle);
}

export function filterOrganizations(
  rows: readonly OrganizationListRow[],
  input: { query: string; health: OrgHealthFilter },
): OrganizationListRow[] {
  return rows.filter((row) => matchesOrgQuery(row, input.query) && matchesOrgHealth(row, input.health));
}

/** One or two letters for the logo tile, taken from the first words of the name. */
export function orgMonogram(name: string, fallback: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const source = words.length > 0 ? words : fallback.trim().split(/\s+/).filter(Boolean);
  if (source.length === 0) return "?";
  if (source.length === 1) return source[0].slice(0, 2).toUpperCase();
  return `${source[0][0] ?? ""}${source[1][0] ?? ""}`.toUpperCase();
}
