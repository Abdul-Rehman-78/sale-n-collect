"use server";

import { parseUserTags } from "@/lib/user-tags";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { startSession } from "@/lib/auth/start-session";
import { db } from "@/lib/db";
import { acceptInvitationUrl } from "@/lib/app-url";
import { sendInvitationEmail } from "@/lib/email/send-invitation";
import { parsePkMobile } from "@/lib/phone-pk";
import { sanitizeAvatarChoice } from "@/lib/avatar-choice";
import { clearPlatformSetting, getPlatformSetting, setPlatformSetting } from "@/lib/app-settings";
import { ROLES, isAdmin, isSuperadmin } from "@/lib/auth/roles";
import { resolveInviteRole } from "@/lib/invite-role";
import { checkTeamSeatAvailable } from "@/lib/team-seats-server";
import { replaceStaffModuleRows, validateModulesForTenant } from "@/lib/team-modules-server";
import { requireAdmin, requireSession, requireSuperadmin } from "@/lib/auth/session";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { PermissionDeniedError } from "@/lib/permissions/require";
import { requireRequestPermission } from "@/lib/permissions/request-access";
import { createCompanyAdmin } from "@/lib/tenant-bootstrap";
import { PLATFORM_TENANT, runUnscoped } from "@/lib/tenant-scope";
import {
  createUserInvitation,
  findPendingInvitation,
  findUsableUserInvitation,
  invitationStatusMessage,
  listAllUserInvitations,
  listUserInvitationsForTenant,
  markUserInvitationAccepted,
  revokeUserInvitation,
  rotateUserInvitationToken,
  type UserInvitationRole,
  type UserInvitationView,
} from "@/lib/user-invitations";
import { newPasswordSchema } from "@/lib/password-policy";
import { getUserProfile, saveUserProfile, setUserPassword } from "@/lib/user-profile";
import { revalidateSuperadminCompany } from "@/lib/superadmin/revalidate-company";
import { getSupabase } from "@/lib/supabase/server";
import { isValidEmailAddress, type OnboardServerField } from "@/lib/onboard-teammate-validation";

export type InviteActionResult =
  | {
      ok: true;
      invitationId: string;
      acceptUrl: string;
      expiresAt: string;
      companyName: string;
      emailSent: boolean;
      emailWarning?: string;
      /** Set only when the WhatsApp notice failed. Email result is unaffected. */
      whatsappWarning?: string;
    }
  | { ok: false; message: string; field?: OnboardServerField };

const acceptSchema = z.object({
  name: z.string().trim().min(1, "Your name is required."),
  password: newPasswordSchema,
});

async function seedStaffBundleIfAvailable(userId: string, tenantId: string) {
  try {
    const mod = (await import("@/lib/permission-seed")) as {
      seedStaffBundle?: (userId: string, tenantId: string) => Promise<void>;
    };
    if (typeof mod.seedStaffBundle === "function") {
      await mod.seedStaffBundle(userId, tenantId);
    }
  } catch {
    // Schema seed module may not be merged yet.
  }
}

async function loadCompanyForTenant(tenantId: string) {
  return runUnscoped(() => db.company.findFirst({ where: { tenantId } }));
}

async function loadInvitationById(invitationId: string) {
  const id = invitationId.trim();
  if (!id) return null;
  const { data, error } = await getSupabase()
    .from("UserInvitation")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message || "Invitation lookup failed.");
  return data as { id: string; tenantId: string } | null;
}

async function emailTaken(email: string) {
  const normalized = email.trim().toLowerCase();
  const users = await runUnscoped(() => db.appUser.findMany({}));
  return users.find((u) => u.email.trim().toLowerCase() === normalized) ?? null;
}

async function assertCanInviteToTenant(tenantId: string, asSuperadmin: boolean) {
  const company = await loadCompanyForTenant(tenantId);
  if (!company) return { ok: false as const, message: "Company not found." };
  // Platform staff may invite into an inactive company (e.g. while creating it);
  // the invitation can only be accepted once the company is active.
  if (company.active === false && !asSuperadmin) {
    return { ok: false as const, message: "This company is inactive." };
  }
  if (!asSuperadmin) {
    try {
      await requireRequestPermission("settings.users.invite" as PermissionKey);
    } catch (error) {
      if (error instanceof PermissionDeniedError) {
        return { ok: false as const, message: error.message };
      }
      throw error;
    }
  }
  return { ok: true as const, company };
}

function invitationAvatarKey(invitationId: string) {
  return `invitation_avatar_${invitationId}`;
}

function whatsappWarningFrom(notice: { status: string; warning?: string }) {
  return notice.status === "failed" ? notice.warning : undefined;
}

export async function inviteCompanyUser(input: {
  tenantId: string;
  email: string;
  role?: string;
  /** Optional WhatsApp number (international E.164 or PK/SA local mobile). Blank skips WhatsApp. */
  phone?: string | null;
  /** Platform company create — skips settings.users.invite. */
  asPlatformBootstrap?: boolean;
  /** Staff module ids to grant on accept. Ignored for admin invites. */
  moduleIds?: string[];
  department?: string;
  roleTags?: string[];
  /** Avatar the inviter picked for the invitee. Applied to their profile when they accept. */
  avatar?: unknown;
}): Promise<InviteActionResult> {
  const tags = parseUserTags(input);
  if (!tags.ok) return tags;
  const email = input.email?.trim().toLowerCase();
  if (!isValidEmailAddress(email)) {
    return { ok: false, message: "Enter a valid email address, like name@company.com.", field: "email" };
  }

  const parsedPhone = parsePkMobile(input.phone);
  if (!parsedPhone.ok) {
    return { ok: false, message: parsedPhone.message, field: "phone" };
  }
  const phone = parsedPhone.blank ? null : parsedPhone.e164;

  const tenantId = input.tenantId?.trim();
  if (!tenantId) return { ok: false, message: "Company is required." };

  let asSuperadmin = Boolean(input.asPlatformBootstrap);
  let invitedBy = "platform";
  let callerCanGrantAdmin = true;

  if (!asSuperadmin) {
    const actor = await requireSession();
    invitedBy = actor.email;
    asSuperadmin = isSuperadmin(actor.role);
    callerCanGrantAdmin = isAdmin(actor.role);
    if (!asSuperadmin && actor.tenantId !== tenantId) {
      return { ok: false, message: "You can only invite users to your own company." };
    }
  } else {
    await requireSuperadmin();
  }

  const gate = await assertCanInviteToTenant(tenantId, asSuperadmin);
  if (!gate.ok) return gate;

  const existingUser = await emailTaken(email);
  if (existingUser) {
    if (existingUser.role === ROLES.SUPERADMIN || existingUser.tenantId === PLATFORM_TENANT) {
      return { ok: false, message: "This email belongs to a platform account.", field: "email" };
    }
    return { ok: false, message: "An account with this email already exists.", field: "email" };
  }

  const pending = await findPendingInvitation(tenantId, email);
  if (pending) {
    return { ok: false, message: "An invitation is already pending for this email.", field: "email" };
  }

  const roleResult = resolveInviteRole({
    requestedRole: input.role,
    callerCanGrantAdmin,
  });
  if (!roleResult.ok) return roleResult;
  const role: UserInvitationRole = roleResult.role;

  const seat = await checkTeamSeatAvailable(tenantId, 1);
  if (!seat.ok) return { ok: false, message: seat.message };

  let inviteModuleIds: string[] = [];
  if (role === "staff" && input.moduleIds?.length) {
    const modules = await validateModulesForTenant(tenantId, input.moduleIds);
    if (!modules.ok) return { ok: false, message: modules.message };
    inviteModuleIds = modules.moduleIds;
  }

  const { invitation, token } = await createUserInvitation({
    ...tags.tags,
    tenantId,
    email,
    role,
    invitedBy,
    phone,
    moduleIds: inviteModuleIds,
  });

  const avatarChoice = sanitizeAvatarChoice(input.avatar);
  if (avatarChoice) {
    // Best-effort: a failed write only means the invitee starts with the default face.
    try {
      await setPlatformSetting(invitationAvatarKey(invitation.id), JSON.stringify(avatarChoice));
    } catch {
      // Ignore.
    }
  }

  const acceptUrl = acceptInvitationUrl(token);
  const emailResult = await sendInvitationEmail({
    to: email,
    companyName: gate.company.name,
    acceptPath: `/accept-invitation/${token}`,
    expiresAt: invitation.expiresAt,
    phone,
    role,
    tenantId,
  });

  revalidateSuperadminCompany(tenantId);
  revalidatePath("/maintain/users");

  return {
    ok: true,
    invitationId: invitation.id,
    acceptUrl,
    expiresAt: invitation.expiresAt,
    companyName: gate.company.name,
    emailSent: emailResult.sent,
    emailWarning: emailResult.sent ? undefined : emailResult.warning,
    whatsappWarning: whatsappWarningFrom(emailResult.whatsapp),
  };
}

async function assertInvitationAdminForTenant(tenantId: string) {
  const actor = await requireSession();
  const scope = tenantId.trim();
  if (!scope) return { ok: false as const, message: "Company is required." };
  const asSuperadmin = isSuperadmin(actor.role);
  if (!asSuperadmin) {
    if (actor.tenantId !== scope) {
      return { ok: false as const, message: "You can only manage invitations for your company." };
    }
    try {
      await requireRequestPermission("settings.users.invite" as PermissionKey);
    } catch (error) {
      if (error instanceof PermissionDeniedError) {
        return { ok: false as const, message: error.message };
      }
      throw error;
    }
  }
  return { ok: true as const, scope, asSuperadmin };
}

export async function resendCompanyUserInvitation(
  tenantId: string,
  invitationId: string,
): Promise<InviteActionResult> {
  const gate = await assertInvitationAdminForTenant(tenantId);
  if (!gate.ok) return gate;
  const scope = gate.scope;

  const existing = await loadInvitationById(invitationId);
  if (!existing) return { ok: false, message: "Invitation not found." };
  if (existing.tenantId !== scope) {
    return { ok: false, message: "This invitation does not belong to the selected company." };
  }

  const rotated = await rotateUserInvitationToken(invitationId.trim());
  if (!rotated) return { ok: false, message: "Invitation not found." };

  const { invitation, token } = rotated;
  const company = await loadCompanyForTenant(invitation.tenantId);
  if (!company) return { ok: false, message: "Company not found." };

  const acceptUrl = acceptInvitationUrl(token);
  const emailResult = await sendInvitationEmail({
    to: invitation.email,
    companyName: company.name,
    acceptPath: `/accept-invitation/${token}`,
    expiresAt: invitation.expiresAt,
    phone: invitation.phone,
    role: invitation.role,
    tenantId: invitation.tenantId,
  });

  revalidateSuperadminCompany(scope);
  revalidatePath("/maintain/users");
  return {
    ok: true,
    invitationId: invitation.id,
    acceptUrl,
    expiresAt: invitation.expiresAt,
    companyName: company.name,
    emailSent: emailResult.sent,
    emailWarning: emailResult.sent ? undefined : emailResult.warning,
    whatsappWarning: whatsappWarningFrom(emailResult.whatsapp),
  };
}

export async function revokeCompanyUserInvitation(
  tenantId: string,
  invitationId: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const gate = await assertInvitationAdminForTenant(tenantId);
  if (!gate.ok) return gate;
  const scope = gate.scope;

  const existing = await loadInvitationById(invitationId);
  if (!existing) return { ok: false, message: "Invitation not found." };
  if (existing.tenantId !== scope) {
    return { ok: false, message: "This invitation does not belong to the selected company." };
  }

  const row = await revokeUserInvitation(invitationId.trim());
  if (!row) return { ok: false, message: "Invitation not found." };
  if (row.status === "accepted") {
    return { ok: false, message: "This invitation was already accepted." };
  }
  revalidateSuperadminCompany(scope);
  revalidatePath("/maintain/users");
  return { ok: true };
}

export async function listPlatformUserInvitations(): Promise<UserInvitationView[]> {
  await requireSuperadmin();
  const [rows, companies] = await Promise.all([
    listAllUserInvitations(),
    runUnscoped(() => db.company.findMany()),
  ]);
  const nameByTenant = new Map(companies.map((c) => [c.tenantId, c.name]));
  return rows.map((row) => ({
    id: row.id,
    tenantId: row.tenantId,
    email: row.email,
    role: row.role,
    status: row.status,
    phone: row.phone ?? null,
    expiresAt: row.expiresAt,
    invitedBy: row.invitedBy,
    acceptedAt: row.acceptedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    companyName: nameByTenant.get(row.tenantId),
    expired: row.status === "pending" && new Date(row.expiresAt).getTime() < Date.now(),
  }));
}

export async function listTenantUserInvitations(tenantId: string) {
  const actor = await requireAdmin();
  const target = tenantId.trim();
  if (!isSuperadmin(actor.role) && actor.tenantId !== target) {
    throw new PermissionDeniedError("settings.users.invite" as PermissionKey);
  }
  await requireRequestPermission("settings.users.invite" as PermissionKey);
  const rows = await listUserInvitationsForTenant(target);
  return rows.map((row) => ({
    id: row.id,
    tenantId: row.tenantId,
    email: row.email,
    role: row.role,
    status: row.status,
    phone: row.phone ?? null,
    expiresAt: row.expiresAt,
    invitedBy: row.invitedBy,
    acceptedAt: row.acceptedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    expired: row.status === "pending" && new Date(row.expiresAt).getTime() < Date.now(),
  }));
}

export type AcceptInvitationDetails =
  | { ok: true; email: string; companyName: string; role: UserInvitationRole; expiresAt: string }
  | { ok: false; message: string };

export async function getAcceptInvitationDetails(token: string): Promise<AcceptInvitationDetails> {
  const lookup = await findUsableUserInvitation(token);
  if (!lookup.ok) {
    return { ok: false, message: invitationStatusMessage(lookup.reason) };
  }

  const company = await loadCompanyForTenant(lookup.invitation.tenantId);
  if (!company || company.active === false) {
    return { ok: false, message: invitationStatusMessage("company_inactive") };
  }

  return {
    ok: true,
    email: lookup.invitation.email,
    companyName: company.name,
    role: lookup.invitation.role,
    expiresAt: lookup.invitation.expiresAt,
  };
}

export type CompleteAcceptInvitationResult =
  | { ok: true }
  | { ok: false; message: string; field?: "name" | "password" };

export async function completeAcceptInvitation(input: {
  token: string;
  name: string;
  password: string;
}): Promise<CompleteAcceptInvitationResult> {
  const lookup = await findUsableUserInvitation(input.token);
  if (!lookup.ok) {
    return { ok: false, message: invitationStatusMessage(lookup.reason) };
  }

  const invitation = lookup.invitation;
  const company = await loadCompanyForTenant(invitation.tenantId);
  if (!company || company.active === false) {
    return { ok: false, message: invitationStatusMessage("company_inactive") };
  }

  const parsed = acceptSchema.safeParse({
    name: input.name,
    password: input.password,
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = issue?.path[0];
    return {
      ok: false,
      field: field === "name" || field === "password" ? field : undefined,
      message: issue?.message || "Check the details and try again.",
    };
  }

  const existingUser = await emailTaken(invitation.email);
  if (existingUser) {
    return { ok: false, message: "An account with this email already exists. Sign in instead." };
  }

  // Re-check modules against the current plan: it may have changed since the invite was sent.
  let acceptModuleIds: string[] = [];
  if (invitation.role === "staff" && invitation.moduleIds?.length) {
    const modules = await validateModulesForTenant(invitation.tenantId, invitation.moduleIds);
    if (!modules.ok) return { ok: false, message: modules.message };
    acceptModuleIds = modules.moduleIds;
  }

  const tags = parseUserTags(invitation);
  if (!tags.ok) return tags;
  const user = await createCompanyAdmin({
    tenantId: invitation.tenantId,
    name: parsed.data.name,
    email: invitation.email,
    role: invitation.role,
  });
  await runUnscoped(() => db.appUser.update({ where: { id: user.id }, data: tags.tags }));
  await setUserPassword(user.id, parsed.data.password);

  if (acceptModuleIds.length > 0) {
    await replaceStaffModuleRows({
      tenantId: invitation.tenantId,
      userId: user.id,
      moduleIds: acceptModuleIds,
      updatedBy: invitation.invitedBy,
    });
  }

  // Keep the invited mobile on the profile so later password-reset WhatsApp copies work.
  // Best-effort: a profile write failure must not block acceptance.
  const invitedPhone = parsePkMobile(invitation.phone);
  if (invitedPhone.ok && !invitedPhone.blank) {
    try {
      const profile = await getUserProfile(user.id);
      await saveUserProfile(user.id, { ...profile, phone: invitedPhone.e164 });
    } catch {
      // Phone is optional; ignore.
    }
  }

  try {
    const rawAvatar = await getPlatformSetting(invitationAvatarKey(invitation.id));
    const avatar = rawAvatar ? sanitizeAvatarChoice(JSON.parse(rawAvatar)) : null;
    if (avatar) {
      const profile = await getUserProfile(user.id);
      await saveUserProfile(user.id, { ...profile, avatar });
    }
    if (rawAvatar) await clearPlatformSetting(invitationAvatarKey(invitation.id));
  } catch {
    // Avatar is cosmetic; never block acceptance.
  }

  await markUserInvitationAccepted(invitation.id);

  if (invitation.role === "staff") {
    await seedStaffBundleIfAvailable(user.id, invitation.tenantId);
  }

  await startSession(user);
  redirect("/");
}
