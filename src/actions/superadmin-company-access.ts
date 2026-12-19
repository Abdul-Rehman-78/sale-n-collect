"use server";

import {
  listCompanyUsers,
  resetCompanyUserPassword,
  saveCompanyFbrSetup,
  syncCompanyFbrReferenceData,
  testCompanyFbrSandboxCredentials,
  setCompanyUserRole,
  setPlatformUserActive,
  type PlatformActionResult,
} from "@/actions/platform";
import {
  inviteCompanyUser,
  resendCompanyUserInvitation,
  revokeCompanyUserInvitation,
  type InviteActionResult,
} from "@/actions/invitations";
import { performSetCompanyUserTags } from "@/lib/company-user-mutations";
import type { UserTagsInput } from "@/lib/user-tags";
import { revalidatePath } from "next/cache";
import { requireSuperadmin } from "@/lib/auth/session";
import { ROLES } from "@/lib/auth/roles";
import { PLATFORM_TENANT, runUnscoped } from "@/lib/tenant-scope";
import { db } from "@/lib/db";
import {
  filterCompanyAdminRows,
  filterCompanyTeamRows,
  isCompanyAdminRole,
  STAFF_MANAGED_BY_COMPANY_ADMIN,
  staffTargetRefusal,
} from "@/lib/company-admin-scope";
import { listUserInvitationsForTenant, type UserInvitationView } from "@/lib/user-invitations";
import { createEmailCenterStores } from "@/lib/email-center/store";
import { accessPolicyFromSettings, type CompanyAccessPolicy } from "@/components/superadmin/email-center/access-rules";
import {
  isConfigAccessMode,
  normalizeAiAccessInput,
  type CompanyAdminAiAccess,
  type ConfigAccessMode,
} from "@/lib/company-admin-config-access";
import {
  loadCompanyAdminAiAccess,
  saveCompanyAdminAiAccess,
} from "@/lib/company-admin-config-access-store";
import {
  loadCompanyWhatsAppConnection,
  setCompanyWhatsAppManagementMode,
} from "@/lib/whatsapp/company-connection";
import { revalidateSuperadminCompany } from "@/lib/superadmin/revalidate-company";
import { performDeleteCompanyUser } from "@/lib/company-user-mutations";
import { setCompanyLogoRequested } from "@/lib/app-settings";
import { getOrgPolicyMap, setOrgPolicies } from "@/lib/org-permission-store";
import { isPermissionKey } from "@/lib/permissions/catalog";
import {
  applyUserAccessPatch,
  loadUserAccessForTenant,
  type UserAccessLoad,
  type UserAccessWrite,
} from "@/lib/permissions/apply-user-access";

function rejectBadTenant(tenantId: string): string | null {
  const target = tenantId?.trim();
  if (!target) return "Company is required.";
  if (target === PLATFORM_TENANT) return "The platform tenant is not a company workspace.";
  return null;
}

async function assertCompanyTenant(tenantId: string): Promise<{ ok: false; message: string } | null> {
  const bad = rejectBadTenant(tenantId);
  if (bad) return { ok: false, message: bad };
  const company = await runUnscoped(() => db.company.findFirst({ where: { tenantId: tenantId.trim() } }));
  if (!company) return { ok: false, message: "Company not found." };
  return null;
}

/** Superadmin may only act on company admins. Staff stay with the company admin. */
async function assertAdminUser(
  tenantId: string,
  userId: string,
): Promise<{ ok: false; message: string } | null> {
  const user = await runUnscoped(() =>
    db.appUser.findFirst({ where: { id: userId.trim(), tenantId: tenantId.trim() } }),
  );
  if (!user) return { ok: false, message: "User not found." };
  const refusal = staffTargetRefusal(user.role);
  return refusal ? { ok: false, message: refusal } : null;
}

/** Superadmin may only act on invitations for company admins. */
async function assertAdminInvitation(
  tenantId: string,
  invitationId: string,
): Promise<{ ok: false; message: string } | null> {
  const rows = await runUnscoped(() => listUserInvitationsForTenant(tenantId.trim()));
  const invitation = rows.find((row) => row.id === invitationId.trim());
  if (!invitation) return { ok: false, message: "Invitation not found." };
  const refusal = staffTargetRefusal(invitation.role);
  return refusal ? { ok: false, message: refusal } : null;
}

function toInvitationViews(
  rows: Awaited<ReturnType<typeof listUserInvitationsForTenant>>,
  companyName: string | undefined,
): UserInvitationView[] {
  const now = Date.now();
  return rows.map((row) => ({
    id: row.id,
    tenantId: row.tenantId,
    email: row.email,
    role: row.role,
    status: row.status,
    expiresAt: row.expiresAt,
    invitedBy: row.invitedBy,
    acceptedAt: row.acceptedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    companyName,
    expired: row.status === "pending" && new Date(row.expiresAt).getTime() < now,
  }));
}

async function loadTenantInvitationsAndCompanyName(tenantId: string) {
  const target = tenantId.trim();
  return runUnscoped(async () => {
    const [rows, company] = await Promise.all([
      listUserInvitationsForTenant(target),
      db.company.findFirst({ where: { tenantId: target } }),
    ]);
    return { rows, companyName: company?.name };
  });
}

export async function listCompanyInvitationsForSuperadmin(
  tenantId: string,
): Promise<UserInvitationView[]> {
  await requireSuperadmin();
  const gate = await assertCompanyTenant(tenantId);
  if (gate) return [];

  const { rows, companyName } = await loadTenantInvitationsAndCompanyName(tenantId);
  return toInvitationViews(filterCompanyAdminRows(rows), companyName);
}

/** Read-only list of both admin and staff invitations for the superadmin Team & access tab. */
export async function listCompanyTeamInvitationsForSuperadmin(
  tenantId: string,
): Promise<UserInvitationView[]> {
  await requireSuperadmin();
  const gate = await assertCompanyTenant(tenantId);
  if (gate) return [];

  const { rows, companyName } = await loadTenantInvitationsAndCompanyName(tenantId);
  const teamRows = filterCompanyTeamRows(rows).sort((a, b) => {
    const aRank = isCompanyAdminRole(a.role) ? 0 : 1;
    const bRank = isCompanyAdminRole(b.role) ? 0 : 1;
    return aRank - bRank;
  });
  return toInvitationViews(teamRows, companyName);
}

export async function inviteCompanyUserForSuperadmin(input: {
  tenantId: string;
  email: string;
  role: "admin" | "staff";
  phone?: string;
  department?: string;
  roleTags?: string[];
  avatar?: unknown;
}): Promise<InviteActionResult> {
  await requireSuperadmin();
  const gate = await assertCompanyTenant(input.tenantId);
  if (gate) return gate;
  if (input.role !== ROLES.ADMIN) return { ok: false, message: STAFF_MANAGED_BY_COMPANY_ADMIN };

  return inviteCompanyUser({
    tenantId: input.tenantId.trim(),
    email: input.email,
    role: input.role,
    phone: input.phone,
    department: input.department,
    roleTags: input.roleTags,
    avatar: input.avatar,
    asPlatformBootstrap: true,
  });
}

export async function resendCompanyInvitationForSuperadmin(
  tenantId: string,
  invitationId: string,
): Promise<InviteActionResult> {
  await requireSuperadmin();
  const gate = await assertCompanyTenant(tenantId);
  if (gate) return gate;
  const adminGate = await assertAdminInvitation(tenantId, invitationId);
  if (adminGate) return adminGate;

  return resendCompanyUserInvitation(tenantId.trim(), invitationId);
}

export async function revokeCompanyInvitationForSuperadmin(
  tenantId: string,
  invitationId: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  await requireSuperadmin();
  const gate = await assertCompanyTenant(tenantId);
  if (gate) return gate;
  const adminGate = await assertAdminInvitation(tenantId, invitationId);
  if (adminGate) return adminGate;

  return revokeCompanyUserInvitation(tenantId.trim(), invitationId);
}

export async function setCompanyUserRoleForSuperadmin(
  tenantId: string,
  userId: string,
  role: string,
): Promise<PlatformActionResult> {
  await requireSuperadmin();
  const gate = await assertCompanyTenant(tenantId);
  if (gate) return gate;
  // Role changes stay admin-only: the superadmin cannot turn an admin into staff or the reverse.
  if (role !== ROLES.ADMIN) return { ok: false, message: STAFF_MANAGED_BY_COMPANY_ADMIN };
  const adminGate = await assertAdminUser(tenantId, userId);
  if (adminGate) return adminGate;

  return setCompanyUserRole(tenantId.trim(), userId, role);
}

export async function setCompanyUserActiveForSuperadmin(
  tenantId: string,
  userId: string,
  active: boolean,
): Promise<PlatformActionResult> {
  await requireSuperadmin();
  const gate = await assertCompanyTenant(tenantId);
  if (gate) return gate;
  const adminGate = await assertAdminUser(tenantId, userId);
  if (adminGate) return adminGate;

  return setPlatformUserActive(tenantId.trim(), userId, active);
}

/** Superadmin only: permanently deletes a company admin or staff login. Sales and purchase records stay. */
export async function deleteCompanyUserForSuperadmin(
  tenantId: string,
  userId: string,
): Promise<PlatformActionResult> {
  const actor = await requireSuperadmin();
  const gate = await assertCompanyTenant(tenantId);
  if (gate) return gate;

  const result = await performDeleteCompanyUser({ scope: tenantId, userId, actorId: actor.id });
  if (result.ok) revalidateSuperadminCompany(tenantId.trim());
  return result;
}

export async function resetCompanyUserPasswordForSuperadmin(
  tenantId: string,
  userId: string,
  password: string,
): Promise<PlatformActionResult> {
  await requireSuperadmin();
  const gate = await assertCompanyTenant(tenantId);
  if (gate) return gate;
  const adminGate = await assertAdminUser(tenantId, userId);
  if (adminGate) return adminGate;

  return resetCompanyUserPassword(tenantId.trim(), userId, password);
}

export { listCompanyUsers };

/**
 * Saves a company's feature set from the Team & access tab. The client has already applied the
 * view/action pairing rules, so the patch is written as is (only changed keys are stored).
 */
export async function saveCompanyFeaturesForSuperadmin(
  tenantId: string,
  patch: Record<string, boolean>,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const actor = await requireSuperadmin();
  const gate = await assertCompanyTenant(tenantId);
  if (gate) return gate;
  for (const key of Object.keys(patch)) {
    if (!isPermissionKey(key)) return { ok: false, message: `Unknown permission: ${key}` };
  }
  try {
    const tid = tenantId.trim();
    const current = await runUnscoped(() => getOrgPolicyMap(tid));
    const toWrite: Record<string, boolean> = {};
    for (const [key, enabled] of Object.entries(patch)) {
      if (Boolean(current[key]) !== Boolean(enabled)) toWrite[key] = Boolean(enabled);
    }
    if (Object.keys(toWrite).length) {
      await runUnscoped(() => setOrgPolicies(tid, toWrite, actor.id));
      revalidateSuperadminCompany(tid);
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Could not save features." };
  }
}

/** One company admin's own access, feature by feature, for the superadmin Team & access tab. */
export async function getCompanyAdminAccessMapForSuperadmin(
  tenantId: string,
  userId: string,
): Promise<UserAccessLoad> {
  await requireSuperadmin();
  const gate = await assertCompanyTenant(tenantId);
  if (gate) return gate;
  const adminGate = await assertAdminUser(tenantId, userId);
  if (adminGate) return adminGate;
  return loadUserAccessForTenant(tenantId.trim(), userId.trim());
}

/** Read-only access lookup for any company teammate (admin or staff) in Team & access. */
export async function getCompanyMemberAccessMapForSuperadmin(
  tenantId: string,
  userId: string,
): Promise<UserAccessLoad> {
  await requireSuperadmin();
  const gate = await assertCompanyTenant(tenantId);
  if (gate) return gate;
  return loadUserAccessForTenant(tenantId.trim(), userId.trim());
}

/** Turns features on or off for one company admin. Bounded by the company's plan. */
export async function updateCompanyAdminAccessForSuperadmin(
  tenantId: string,
  userId: string,
  patch: Record<string, boolean>,
): Promise<UserAccessWrite> {
  const actor = await requireSuperadmin();
  const gate = await assertCompanyTenant(tenantId);
  if (gate) return gate;
  const adminGate = await assertAdminUser(tenantId, userId);
  if (adminGate) return adminGate;
  try {
    const result = await applyUserAccessPatch({
      tenantId: tenantId.trim(),
      actorId: actor.id,
      userId: userId.trim(),
      patch,
      allowSelf: true,
      adminsOnly: true,
    });
    if (result.ok) revalidateSuperadminCompany(tenantId.trim());
    return result;
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Could not save access." };
  }
}

export async function saveCompanyFbrSetupForSuperadmin(
  tenantId: string,
  input: {
    environment: "sandbox" | "production";
    sandboxToken?: string;
    productionToken?: string;
    useSimulator?: boolean;
    statlCheckEnabled?: boolean;
    businessActivity?: string;
    businessSector?: string;
    assignedScenarios?: string;
  },
): Promise<PlatformActionResult> {
  await requireSuperadmin();
  const gate = await assertCompanyTenant(tenantId);
  if (gate) return gate;

  return saveCompanyFbrSetup({ tenantId: tenantId.trim(), ...input });
}

export async function testCompanyFbrSandboxForSuperadmin(
  tenantId: string,
  input: { postCredential: string; validateCredential: string },
) {
  await requireSuperadmin();
  const gate = await assertCompanyTenant(tenantId);
  if (gate) return { ok: false as const, message: gate.message, details: "" };
  return testCompanyFbrSandboxCredentials(tenantId, input);
}

export async function syncCompanyFbrReferenceForSuperadmin(tenantId: string) {
  await requireSuperadmin();
  const gate = await assertCompanyTenant(tenantId);
  if (gate) return gate;
  return syncCompanyFbrReferenceData(tenantId);
}

/* ------------------------------------------------------------------ */
/* Company admin access: Email, WhatsApp and AI (who may change them)  */
/* ------------------------------------------------------------------ */

export type CompanyAdminAccessView = {
  email: CompanyAccessPolicy & { storedAt: string | null; storedBy: string };
  whatsapp: { managementMode: ConfigAccessMode };
  ai: CompanyAdminAiAccess;
};

/** Stored access for every area the company admin may configure. Missing rows read as admin-managed. */
export async function loadCompanyAdminAccessForSuperadmin(
  tenantId: string,
): Promise<CompanyAdminAccessView | { ok: false; message: string }> {
  await requireSuperadmin();
  const gate = await assertCompanyTenant(tenantId);
  if (gate) return gate;
  const tid = tenantId.trim();

  const [emailSettings, whatsapp, ai] = await runUnscoped(() =>
    Promise.all([
      createEmailCenterStores().settings.getCompanySettings(tid),
      loadCompanyWhatsAppConnection(tid),
      loadCompanyAdminAiAccess(tid),
    ]),
  );
  const access = accessPolicyFromSettings(emailSettings);
  const whatsappMode: ConfigAccessMode =
    whatsapp?.managementMode === "superadmin_managed" ? "superadmin_managed" : "admin_managed";
  return {
    email: {
      ...access,
      storedAt: emailSettings?.updatedAt ?? null,
      storedBy: emailSettings?.updatedBy ?? "",
    },
    whatsapp: { managementMode: whatsappMode },
    ai,
  };
}

export async function saveCompanyWhatsAppAccessForSuperadmin(
  tenantId: string,
  mode: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const actor = await requireSuperadmin();
  const gate = await assertCompanyTenant(tenantId);
  if (gate) return gate;
  if (!isConfigAccessMode(mode)) return { ok: false, message: "Choose a valid WhatsApp access mode." };

  const result = await setCompanyWhatsAppManagementMode(
    { id: actor.id, role: actor.role, tenantId: PLATFORM_TENANT },
    tenantId.trim(),
    mode,
  );
  if (result.ok) revalidateSuperadminCompany(tenantId.trim());
  return result;
}

export async function saveCompanyAiAccessForSuperadmin(
  tenantId: string,
  input: unknown,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const actor = await requireSuperadmin();
  const gate = await assertCompanyTenant(tenantId);
  if (gate) return gate;
  const normalized = normalizeAiAccessInput(input);
  if (!normalized.ok) return normalized;

  await saveCompanyAdminAiAccess(tenantId.trim(), normalized.value, actor.email);
  revalidateSuperadminCompany(tenantId.trim());
  return { ok: true };
}


/** Superadmin only: asks the company to upload its logo (or cancels the request). */
export async function requestCompanyLogoForSuperadmin(
  tenantId: string,
  requested: boolean,
): Promise<PlatformActionResult> {
  await requireSuperadmin();
  const gate = await assertCompanyTenant(tenantId);
  if (gate) return gate;

  await runUnscoped(() => setCompanyLogoRequested(tenantId.trim(), requested));
  revalidateSuperadminCompany(tenantId.trim());
  return { ok: true };
}

export async function setCompanyUserTagsForSuperadmin(tenantId: string, userId: string, input: UserTagsInput) {
  await requireSuperadmin();
  const gate = await assertCompanyTenant(tenantId);
  if (gate) return gate;
  const result = await performSetCompanyUserTags(tenantId, userId, input);
  if (result.ok) revalidatePath(`/superadmin/companies/${encodeURIComponent(tenantId)}`);
  return result;
}
