import { parseUserTags, type UserTagsInput } from "@/lib/user-tags";
import { invalidateSessionUser } from "@/lib/auth/request-session";
import { db } from "@/lib/db";
import { ROLES, normalizeCompanyRole } from "@/lib/auth/roles";
import { assertLastActiveAdmin } from "@/lib/permissions/last-admin";
import { bumpUserSessionVersion } from "@/lib/session-version";
import { sendPasswordChangedNotificationEmail } from "@/lib/email/send-password-reset";
import { validateNewPassword } from "@/lib/password-policy";
import { getUserProfile, setUserPassword } from "@/lib/user-profile";
import { DEFAULT_AVATAR_STYLE, type AvatarStyleId } from "@/lib/avatar-styles";
import type { AvatarChoice } from "@/lib/avatar-choice";
import { checkTeamSeatAvailable } from "@/lib/team-seats-server";

import { runUnscoped } from "@/lib/tenant-scope";

export type CompanyUserRow = {
  id: string;
  name: string;
  email: string;
  role: string;
  tenantId: string;
  active: boolean;
  department?: string;
  roleTags?: string[];
  avatarStyle: AvatarStyleId;
  /** Onboarding avatar choice; null or absent keeps the default face. */
  avatar?: AvatarChoice | null;
};

export function toCompanyUserRow(u: {
  id: string;
  name: string;
  email: string;
  role: string;
  tenantId: string;
  active: boolean;
  department?: string;
  roleTags?: string[];
}): CompanyUserRow {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    tenantId: u.tenantId,
    active: u.active,
    department: u.department ?? "",
    roleTags: u.roleTags ?? [],
    avatarStyle: DEFAULT_AVATAR_STYLE,
  };
}

export type ScopedUserResult =
  | { ok: true; user: NonNullable<Awaited<ReturnType<typeof loadScopedUser>>> }
  | { ok: false; message: string };

async function loadScopedUser(scope: string, userId: string) {
  const target = await runUnscoped(() => db.appUser.findUnique({ where: { id: userId } }));
  if (!target) return null;
  if (target.role === ROLES.SUPERADMIN) return null;
  if (target.tenantId !== scope) return null;
  return target;
}

export async function assertScopedCompanyUser(
  scope: string,
  userId: string,
): Promise<ScopedUserResult> {
  const trimmedScope = scope.trim();
  if (!trimmedScope) return { ok: false, message: "Company is required." };
  if (!userId?.trim()) return { ok: false, message: "User id is required." };

  const target = await loadScopedUser(trimmedScope, userId);
  if (!target) return { ok: false, message: "User not found." };
  return { ok: true, user: target };
}

export async function performResetCompanyUserPassword(
  scope: string,
  userId: string,
  password: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const policyError = validateNewPassword(password || "");
  if (policyError) {
    return { ok: false, message: policyError };
  }

  const scoped = await assertScopedCompanyUser(scope, userId);
  if (!scoped.ok) return scoped;

  await setUserPassword(scoped.user.id, password);
  await bumpUserSessionVersion(scoped.user.id);
  const profile = await getUserProfile(scoped.user.id);
  void sendPasswordChangedNotificationEmail({
    to: scoped.user.email,
    changedByAdmin: true,
    phone: profile.phone,
    name: scoped.user.name,
    tenantId: scoped.user.tenantId,
  });
  return { ok: true };
}

export async function performSetCompanyUserRole(
  scope: string,
  userId: string,
  role: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const scoped = await assertScopedCompanyUser(scope, userId);
  if (!scoped.ok) return scoped;

  const nextRole = normalizeCompanyRole(role);
  try {
    await runUnscoped(async () => {
      await assertLastActiveAdmin(scope.trim(), userId, { role: nextRole });
      await db.appUser.update({ where: { id: userId }, data: { role: nextRole } });
      invalidateSessionUser(userId);
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not update role.";
    return { ok: false, message };
  }

  await bumpUserSessionVersion(userId);
  return { ok: true };
}

/** Company-scoped descriptive tags, independent of system role and access. */
export async function performSetCompanyUserTags(scope: string, userId: string, input: UserTagsInput) {
  const scoped = await assertScopedCompanyUser(scope, userId);
  if (!scoped.ok) return scoped;
  const parsed = parseUserTags(input);
  if (!parsed.ok) return parsed;
  await runUnscoped(() => db.appUser.update({ where: { id: scoped.user.id }, data: parsed.tags }));
  return { ok: true as const };
}

export async function performSetCompanyUserActive(input: {
  scope: string;
  userId: string;
  active: boolean;
  actorId: string;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  const { scope, userId, active, actorId } = input;
  const trimmedScope = scope.trim();
  if (!trimmedScope) return { ok: false, message: "Company is required." };
  if (!userId?.trim()) return { ok: false, message: "User id is required." };

  if (actorId === userId && !active) {
    return { ok: false, message: "You cannot deactivate your own account." };
  }

  const target = await runUnscoped(() => db.appUser.findUnique({ where: { id: userId } }));
  if (!target) return { ok: false, message: "User not found." };

  if (target.role === ROLES.SUPERADMIN) {
    if (!active) {
      return { ok: false, message: "The platform superadmin account cannot be deactivated." };
    }
    return { ok: false, message: "The superadmin role cannot be changed here." };
  }
  if (target.tenantId !== trimmedScope) {
    return { ok: false, message: "This user does not belong to the selected company." };
  }

  if (!active) {
    try {
      await runUnscoped(() => assertLastActiveAdmin(trimmedScope, userId, { active: false }));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not update account.";
      return { ok: false, message };
    }
  }

  // Reactivating an inactive member takes a seat back, so it counts against the allowance.
  if (active && target.active === false) {
    const seat = await checkTeamSeatAvailable(trimmedScope, 1);
    if (!seat.ok) return { ok: false, message: seat.message };
  }

  await runUnscoped(() => db.appUser.update({ where: { id: userId }, data: { active } }));
  invalidateSessionUser(userId);
  if (!active) await bumpUserSessionVersion(userId);
  return { ok: true };
}

/**
 * Permanently removes a company admin or staff login. Only the superadmin may call this (checked by the caller).
 * Permission assignments are removed with the account. The last active admin cannot be deleted.
 */
export async function performDeleteCompanyUser(input: {
  scope: string;
  userId: string;
  actorId: string;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  const { scope, userId, actorId } = input;
  const trimmedScope = scope.trim();
  if (!trimmedScope) return { ok: false, message: "Company is required." };
  if (!userId?.trim()) return { ok: false, message: "User id is required." };
  if (actorId === userId) return { ok: false, message: "You cannot delete your own account." };

  const scoped = await assertScopedCompanyUser(trimmedScope, userId);
  if (!scoped.ok) return scoped;

  try {
    await runUnscoped(() => assertLastActiveAdmin(trimmedScope, userId, { active: false }));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not delete account.";
    return { ok: false, message };
  }

  // Sign the account out everywhere before the row goes.
  await bumpUserSessionVersion(userId);
  await runUnscoped(async () => {
    await db.userPermissionAssignment.deleteMany({ where: { userId } });
    await db.appUser.deleteMany({ where: { id: userId, tenantId: trimmedScope } });
  });
  invalidateSessionUser(userId);
  return { ok: true };
}
