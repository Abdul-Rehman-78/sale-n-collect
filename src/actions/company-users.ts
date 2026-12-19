"use server";

import { parseUserTags, type UserTagsInput } from "@/lib/user-tags";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { ROLES } from "@/lib/auth/roles";
import { requireAdmin, requireSession } from "@/lib/auth/session";
import {
  performResetCompanyUserPassword,
  performSetCompanyUserActive,
  performSetCompanyUserRole,
  performSetCompanyUserTags,
  toCompanyUserRow,
  type CompanyUserRow,
} from "@/lib/company-user-mutations";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { requireRequestPermission } from "@/lib/permissions/request-access";
import { requireTenantId, runUnscoped } from "@/lib/tenant-scope";
import {
  getAvatarChoicesForUsers,
  getAvatarStylesForUsers,
  saveUserProfile,
  setUserPassword,
} from "@/lib/user-profile";
import { DEFAULT_AVATAR_STYLE } from "@/lib/avatar-styles";
import { sanitizeAvatarChoice } from "@/lib/avatar-choice";
import { createCompanyAdmin } from "@/lib/tenant-bootstrap";
import { validateNewPassword } from "@/lib/password-policy";
import { checkTeamSeatAvailable } from "@/lib/team-seats-server";
import { replaceStaffModuleRows, validateModulesForTenant } from "@/lib/team-modules-server";
import {
  ONBOARD_NAME_MAX_LENGTH,
  isValidEmailAddress,
  type OnboardServerField,
} from "@/lib/onboard-teammate-validation";

/** `field` lets the onboard form put the message under the input it belongs to. */
export type CompanyUserActionResult =
  | { ok: true }
  | { ok: false; message: string; field?: OnboardServerField };

export type { CompanyUserRow };

async function requireTenantUsersPermission(key: PermissionKey) {
  await requireAdmin();
  await requireTenantId("AppUser");
  await requireRequestPermission(key);
}

export async function listCompanyUsersForTenant(): Promise<CompanyUserRow[]> {
  await requireTenantUsersPermission("settings.users.view" as PermissionKey);
  const tenantId = await requireTenantId("AppUser");

  const users = await runUnscoped(() => db.appUser.findMany({ where: { tenantId } }));
  const rows = users
    .filter((u) => u.role !== ROLES.SUPERADMIN)
    .sort((a, b) => a.name.localeCompare(b.name) || a.email.localeCompare(b.email))
    .map(toCompanyUserRow);
  const ids = rows.map((row) => row.id);
  const styles = await getAvatarStylesForUsers(ids);
  const choices = await getAvatarChoicesForUsers(ids);
  return rows.map((row) => ({
    ...row,
    avatarStyle: styles.get(row.id) ?? row.avatarStyle,
    avatar: choices.get(row.id) ?? null,
  }));
}

export async function setCompanyUserRoleForTenant(
  userId: string,
  role: string,
): Promise<CompanyUserActionResult> {
  await requireTenantUsersPermission("settings.users.update" as PermissionKey);
  const tenantId = await requireTenantId("AppUser");
  const result = await performSetCompanyUserRole(tenantId, userId, role);
  if (!result.ok) return result;
  revalidatePath("/maintain/users");
  return { ok: true };
}

export async function setCompanyUserActiveForTenant(
  userId: string,
  active: boolean,
): Promise<CompanyUserActionResult> {
  await requireTenantUsersPermission("settings.users.update" as PermissionKey);
  const actor = await requireSession();
  const tenantId = await requireTenantId("AppUser");
  const result = await performSetCompanyUserActive({
    scope: tenantId,
    userId,
    active,
    actorId: actor.id,
  });
  if (!result.ok) return result;
  revalidatePath("/maintain/users");
  return { ok: true };
}

export async function setCompanyUserTagsForTenant(userId: string, input: UserTagsInput): Promise<CompanyUserActionResult> {
  await requireTenantUsersPermission("settings.users.update" as PermissionKey);
  const tenantId = await requireTenantId("AppUser");
  const result = await performSetCompanyUserTags(tenantId, userId, input);
  if (!result.ok) return result;
  revalidatePath("/maintain/users");
  revalidatePath("/settings/access");
  return { ok: true };
}

export async function resetCompanyUserPasswordForTenant(
  userId: string,
  password: string,
): Promise<CompanyUserActionResult> {
  await requireTenantUsersPermission("settings.users.reset_password" as PermissionKey);
  const tenantId = await requireTenantId("AppUser");
  const result = await performResetCompanyUserPassword(tenantId, userId, password);
  if (!result.ok) return result;
  revalidatePath("/maintain/users");
  return { ok: true };
}

/**
 * Admin creates a staff member directly with a temporary password. By default the member must
 * change it on first sign-in; the admin can opt out. Counts against the company's team seat allowance.
 */
export async function createCompanyTeamMemberForTenant(input: {
  name: string;
  email: string;
  department?: string;
  roleTags?: string[];
  password: string;
  moduleIds: string[];
  /** Avatar picked in the onboard card. Invalid values are ignored and the default face is kept. */
  avatar?: unknown;
  /** Defaults to true. When false, the member can use the temporary password without changing it. */
  requirePasswordChange?: boolean;
}): Promise<CompanyUserActionResult> {
  await requireTenantUsersPermission("settings.users.invite" as PermissionKey);
  const actor = await requireSession();
  const tenantId = await requireTenantId("AppUser");

  const tags = parseUserTags(input);
  if (!tags.ok) return tags;
  const name = input.name?.trim() ?? "";
  const email = input.email?.trim().toLowerCase() ?? "";
  if (!name) return { ok: false, message: "Enter the teammate's display name.", field: "name" };
  if (name.length > ONBOARD_NAME_MAX_LENGTH) {
    return {
      ok: false,
      message: `Keep the name under ${ONBOARD_NAME_MAX_LENGTH} characters.`,
      field: "name",
    };
  }
  if (!isValidEmailAddress(email)) {
    return { ok: false, message: "Enter a valid email address, like name@company.com.", field: "email" };
  }

  const passwordError = validateNewPassword(input.password ?? "");
  if (passwordError) return { ok: false, message: passwordError, field: "password" };

  const modules = await validateModulesForTenant(tenantId, input.moduleIds ?? []);
  if (!modules.ok) return { ok: false, message: modules.message, field: "modules" };

  const existing = await runUnscoped(() => db.appUser.findMany({}));
  if (existing.some((u) => u.email.trim().toLowerCase() === email)) {
    return { ok: false, message: "An account with this email already exists.", field: "email" };
  }

  const seat = await checkTeamSeatAvailable(tenantId, 1);
  if (!seat.ok) return { ok: false, message: seat.message };

  const user = await createCompanyAdmin({ tenantId, name, email, role: ROLES.STAFF });
  try {
    await runUnscoped(() => db.appUser.update({ where: { id: user.id }, data: tags.tags }));
    await setUserPassword(user.id, input.password);
    const avatar = sanitizeAvatarChoice(input.avatar);
    if (avatar) {
      await saveUserProfile(user.id, { phone: "", avatarStyle: DEFAULT_AVATAR_STYLE, avatar });
    }
    if (input.requirePasswordChange !== false) {
      await runUnscoped(() =>
        db.appUser.update({ where: { id: user.id }, data: { mustChangePassword: true } }),
      );
    }
    await replaceStaffModuleRows({
      tenantId,
      userId: user.id,
      moduleIds: modules.moduleIds,
      updatedBy: actor.email,
    });
  } catch (error) {
    // Remove the half-created login so the same email can be retried instead of reading as "already exists".
    console.error("createCompanyTeamMemberForTenant: rolling back partial account", error);
    await runUnscoped(() => db.appUser.deleteMany({ where: { id: user.id } })).catch((cleanupError) => {
      console.error("createCompanyTeamMemberForTenant: rollback failed", cleanupError);
    });
    return { ok: false, message: "The account could not be created. Please try again." };
  }

  revalidatePath("/maintain/users");
  return { ok: true };
}
