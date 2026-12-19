import { ROLES, normalizeCompanyRole } from "@/lib/auth/roles";
import type { UserInvitationRole } from "@/lib/user-invitations";

export type ResolveInviteRoleResult =
  | { ok: true; role: UserInvitationRole }
  | { ok: false; message: string };

/**
 * Decides which company role an invitation may grant.
 *
 * - Only a company admin (or platform bootstrap) may grant the admin role.
 * - A missing role defaults to admin for admins and to staff for everyone else, so a staff
 *   caller can never mint an admin by omitting the field.
 * - Any unrecognised role normalises to admin, so for a non-admin caller it is refused
 *   rather than silently granted.
 */
export function resolveInviteRole(input: {
  requestedRole?: string | null;
  callerCanGrantAdmin: boolean;
}): ResolveInviteRoleResult {
  const hasRequest = Boolean(input.requestedRole?.trim());
  const normalized = hasRequest
    ? normalizeCompanyRole(input.requestedRole)
    : input.callerCanGrantAdmin
      ? ROLES.ADMIN
      : ROLES.STAFF;

  if (normalized === ROLES.ADMIN && !input.callerCanGrantAdmin) {
    return { ok: false, message: "Only a company admin can invite another admin." };
  }

  return { ok: true, role: normalized === ROLES.STAFF ? "staff" : "admin" };
}
