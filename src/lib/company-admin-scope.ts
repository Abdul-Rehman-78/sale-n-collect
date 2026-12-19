/**
 * Superadmin scope for company users. PURE, so the server guards and the superadmin UI share one rule.
 *
 * The superadmin manages company admins only: their login, their password, and their access.
 * Superadmin may inspect staff read-only in Team & access, while staff accounts and permissions
 * remain managed exclusively by the company admin (Maintain → Users / Access control).
 * Every superadmin write action checks the target role through `staffTargetRefusal` before it writes.
 */

import { ROLES } from "@/lib/auth/roles";

export const STAFF_MANAGED_BY_COMPANY_ADMIN = "Staff are managed by the company admin.";

export function isCompanyAdminRole(role: string | null | undefined): boolean {
  return role === ROLES.ADMIN;
}

export function isCompanyTeamRole(role: string | null | undefined): role is "admin" | "staff" {
  return role === ROLES.ADMIN || role === ROLES.STAFF;
}

/** Keeps company admin rows only. Superadmin write scope excludes staff. */
export function filterCompanyAdminRows<T extends { role: string }>(rows: readonly T[]): T[] {
  return rows.filter((row) => isCompanyAdminRole(row.role));
}

/** Keeps company admin and staff rows for read-only Team & access inspection. */
export function filterCompanyTeamRows<T extends { role: string }>(rows: readonly T[]): T[] {
  return rows.filter((row) => isCompanyTeamRole(row.role));
}

/** Orders admins before staff, then alphabetically by name or email within each role. */
export function sortCompanyTeamRows<T extends { role: string; name?: string; email?: string }>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => {
    const aRank = isCompanyAdminRole(a.role) ? 0 : 1;
    const bRank = isCompanyAdminRole(b.role) ? 0 : 1;
    if (aRank !== bRank) return aRank - bRank;
    return (a.name || a.email || "").localeCompare(b.name || b.email || "");
  });
}

/**
 * Returns the refusal message when a superadmin action may not touch a user or invitation with
 * this role, or `null` when it may. A missing role is refused too.
 */
export function staffTargetRefusal(role: string | null | undefined): string | null {
  return isCompanyAdminRole(role) ? null : STAFF_MANAGED_BY_COMPANY_ADMIN;
}
