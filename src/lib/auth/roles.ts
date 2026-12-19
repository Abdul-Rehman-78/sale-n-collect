export const ROLES = {
  SUPERADMIN: "superadmin",
  ADMIN: "admin",
  STAFF: "staff",
} as const;

/** Roles a company can hold. Superadmin is platform-only and never company-scoped. */
export const COMPANY_ROLES = [ROLES.ADMIN, ROLES.STAFF] as const;

export type AppRole = (typeof ROLES)[keyof typeof ROLES];

export function isSuperadmin(role: string | undefined | null) {
  return role === ROLES.SUPERADMIN;
}

export function isAdmin(role: string | undefined | null) {
  return role === ROLES.ADMIN || isSuperadmin(role);
}

export function roleLabel(role: string) {
  if (role === ROLES.SUPERADMIN) return "Superadmin";
  if (role === ROLES.ADMIN) return "Admin";
  if (role === ROLES.STAFF) return "Staff";
  return role;
}

export function normalizeCompanyRole(role: string | undefined | null) {
  return String(role || "").trim().toLowerCase() === ROLES.STAFF ? ROLES.STAFF : ROLES.ADMIN;
}
