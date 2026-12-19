"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { ROLES, normalizeCompanyRole } from "@/lib/auth/roles";
import { requireAdmin, requireSuperadmin } from "@/lib/auth/session";
import { nowIso, validateNtn, validateStrn } from "@/lib/format";
import { documentPayableAmount } from "@/lib/invoice-templates/utility-bill/payable-total";
import { sessionCookieOptions } from "@/lib/session-cookie";
import {
  ACTING_TENANT_COOKIE,
  PLATFORM_TENANT,
  runUnscoped,
  requireTenantId,
} from "@/lib/tenant-scope";
import {
  listApprovalRequests,
  resolveApprovalRequest,
  submitApprovalRequest,
  type ApprovalType,
  type ApprovalRequest,
  validateCompanyApprovalRequest,
} from "@/lib/platform-approvals";
import {
  revokeCompanyUserInvitation,
} from "@/actions/invitations";
import {
  getPlatformSettings,
  savePlatformSettings,
  type PlatformSettings,
} from "@/lib/platform-settings";
import { createCompanyAdmin, createCompanyTenant } from "@/lib/tenant-bootstrap";
import { getAvatarChoicesForUsers, getAvatarStylesForUsers, setUserPassword } from "@/lib/user-profile";
import { requireApprovalsSubmitPermission } from "@/lib/permissions/approvals-guard";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { validateNewPassword } from "@/lib/password-policy";
import { checkTeamSeatAvailable } from "@/lib/team-seats-server";
import { findSignupAvailabilityIssues } from "@/lib/signup-availability";
import { revalidateSuperadminCompany } from "@/lib/superadmin/revalidate-company";
import {
  performResetCompanyUserPassword,
  performSetCompanyUserActive,
  performSetCompanyUserRole,
  toCompanyUserRow,
} from "@/lib/company-user-mutations";
import {
  describeSandboxTokenProbe,
  sandboxCredentialProbeError,
  type SandboxCredentialProbe,
} from "@/lib/fbr-sandbox-probe";
import { selectActiveFbrConfig } from "@/lib/fbr-config";
import { resolvePersistedFbrEnvironment } from "@/lib/fbr-sandbox-access";
import { mergeSandboxTokenInputs } from "@/lib/fbr-sandbox-credential";
import { syncAllFbrReferenceData } from "@/lib/fbr-refdata";
import { DEFAULT_ASSIGNED_SCENARIOS } from "@/lib/fbr-scenarios";
import { resolveCompanyFbrDisplayEnvironment } from "@/lib/superadmin-company-ops";
import {
  ensureCompanyOnboardedDate,
  loadCompanyOps,
  saveCompanyOps,
} from "@/lib/superadmin/platform-company-ops-persist";
import { loadSuperadminDocumentStats } from "@/lib/superadmin/company-document-stats";
import {
  loadSuperadminFbrFlags,
  pickActiveFbrFlagRow,
  resolveCompanyFbrSignals,
} from "@/lib/superadmin/company-fbr-flags";
import { purgeCompanyTenantUnscoped } from "@/lib/superadmin/delete-company-tenant";
import { DELETE_COMPANY_CONFIRM_PHRASE } from "@/lib/superadmin/delete-company-account";

export type PlatformActionResult = { ok: true } | { ok: false; message: string };

const toAccountView = toCompanyUserRow;

/* ----------------------------------------------- FE-57 acting company switch */

/**
 * Open a company's ERP for support. The superadmin keeps its platform identity
 * and only borrows the company's tenant for data scoping.
 */
export async function openCompanyErp(tenantId: string): Promise<PlatformActionResult> {
  await requireSuperadmin();
  const target = tenantId.trim();
  if (!target || target === PLATFORM_TENANT) {
    return { ok: false, message: "Choose a company to open." };
  }

  const company = await runUnscoped(() => db.company.findFirst({ where: { tenantId: target } }));
  if (!company) return { ok: false, message: "Company not found." };

  const jar = await cookies();
  jar.set(ACTING_TENANT_COOKIE, target, sessionCookieOptions());
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function openCompanyErpAndRedirect(tenantId: string) {
  const result = await openCompanyErp(tenantId);
  if (!result.ok) throw new Error(result.message);
  redirect("/");
}

export async function closeCompanyErp() {
  await requireSuperadmin();
  const jar = await cookies();
  jar.delete(ACTING_TENANT_COOKIE);
  revalidatePath("/", "layout");
}

/** Server Action: remove acting cookie when it points at a deleted company. */
export async function clearActingTenantIfCompanyMissing(): Promise<void> {
  await requireSuperadmin();
  const jar = await cookies();
  const acting = jar.get(ACTING_TENANT_COOKIE)?.value?.trim();
  if (!acting || acting === PLATFORM_TENANT) return;

  const company = await runUnscoped(() => db.company.findFirst({ where: { tenantId: acting } }));
  if (!company) {
    jar.delete(ACTING_TENANT_COOKIE);
    revalidatePath("/", "layout");
  }
}

/* ------------------------------------------------- FE-59 company creation */

export type CreateCompanyInput = {
  name: string;
  ntn: string;
  strn?: string;
  address: string;
  province: string;
  email?: string;
  phone?: string;
  active?: boolean;
};

export type CreateCompanyResult =
  | { ok: true; tenantId: string; companyName: string; active: boolean }
  | { ok: false; message: string };

export async function createCompany(input: CreateCompanyInput): Promise<CreateCompanyResult> {
  await requireSuperadmin();

  const name = input.name?.trim();
  const ntn = input.ntn?.trim();
  const strn = input.strn?.trim() || "";
  const address = input.address?.trim();
  const province = input.province?.trim();

  if (!name) return { ok: false, message: "Company name is required." };
  if (!ntn || !validateNtn(ntn)) return { ok: false, message: "Enter a valid NTN (e.g. 1234567-8)." };
  if (strn && !validateStrn(strn)) return { ok: false, message: "STRN must be 13 digits." };
  if (!address) return { ok: false, message: "Business address is required for FBR invoicing." };
  if (!province) return { ok: false, message: "Province is required for FBR invoicing." };

  const issues = await runUnscoped(() =>
    findSignupAvailabilityIssues({
      ntn,
      strn,
    })
  );
  if (issues.length) return { ok: false, message: issues[0].message };

  const { tenantId } = await createCompanyTenant({
    companyName: name,
    ntn,
    strn,
    address,
    province,
    email: input.email,
    phone: input.phone,
    active: input.active !== false,
  });

  await ensureCompanyOnboardedDate(tenantId);

  revalidatePath("/superadmin/companies");
  return { ok: true, tenantId, companyName: name, active: input.active !== false };
}

export async function setCompanyActive(
  tenantId: string,
  active: boolean
): Promise<PlatformActionResult> {
  await requireSuperadmin();

  const company = await runUnscoped(() =>
    db.company.findFirst({ where: { tenantId: tenantId.trim() } })
  );
  if (!company) return { ok: false, message: "Company not found." };

  await runUnscoped(() => db.company.update({ where: { id: company.id }, data: { active } }));
  revalidatePath("/superadmin/companies");
  return { ok: true };
}

export async function deleteCompanyAccount(
  tenantId: string,
  confirmationPhrase: string
): Promise<PlatformActionResult> {
  await requireSuperadmin();

  const target = tenantId.trim();
  if (!target || target === PLATFORM_TENANT) {
    return { ok: false, message: "This account cannot be deleted." };
  }

  const normalized = confirmationPhrase.trim().toLowerCase();
  if (normalized !== DELETE_COMPANY_CONFIRM_PHRASE) {
    return { ok: false, message: `Type "${DELETE_COMPANY_CONFIRM_PHRASE}" to confirm deletion.` };
  }

  try {
    await purgeCompanyTenantUnscoped(target);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Deletion failed.";
    return { ok: false, message };
  }

  const jar = await cookies();
  const acting = jar.get(ACTING_TENANT_COOKIE)?.value?.trim();
  if (acting === target) {
    jar.set(ACTING_TENANT_COOKIE, "", { ...sessionCookieOptions(), maxAge: 0 });
  }

  revalidatePath("/superadmin/companies");
  return { ok: true };
}

/* ------------------------------------------------- FE-60 user management */

export async function listCompanyUsers(tenantId: string) {
  await requireSuperadmin();
  const target = tenantId.trim();
  if (!target) return [];

  const users = await runUnscoped(() => db.appUser.findMany({ where: { tenantId: target } }));
  const rows = users
    .filter((u) => u.role !== ROLES.SUPERADMIN)
    .sort((a, b) => a.email.localeCompare(b.email))
    .map(toAccountView);
  const ids = rows.map((row) => row.id);
  const [styles, choices] = await Promise.all([getAvatarStylesForUsers(ids), getAvatarChoicesForUsers(ids)]);
  return rows.map((row) => ({
    ...row,
    avatarStyle: styles.get(row.id) ?? row.avatarStyle,
    avatar: choices.get(row.id) ?? null,
  }));
}

export async function createCompanyUser(input: {
  tenantId: string;
  name: string;
  email: string;
  role: string;
  password: string;
}): Promise<PlatformActionResult> {
  await requireSuperadmin();

  const tenantId = input.tenantId?.trim();
  const email = input.email?.trim().toLowerCase();
  if (!tenantId) return { ok: false, message: "Choose a company for this user." };
  if (!email) return { ok: false, message: "Email is required." };
  const policyError = validateNewPassword(input.password || "");
  if (policyError) {
    return { ok: false, message: policyError };
  }

  const company = await runUnscoped(() => db.company.findFirst({ where: { tenantId } }));
  if (!company) return { ok: false, message: "Company not found." };

  const taken = await runUnscoped(() => db.appUser.findMany({}));
  if (taken.some((u) => u.email.trim().toLowerCase() === email)) {
    return { ok: false, message: "An account with this email already exists." };
  }

  const seat = await checkTeamSeatAvailable(tenantId, 1);
  if (!seat.ok) return { ok: false, message: seat.message };

  const user = await createCompanyAdmin({
    tenantId,
    name: input.name?.trim() || email,
    email,
    role: normalizeCompanyRole(input.role),
  });
  await setUserPassword(user.id, input.password);

  revalidateSuperadminCompany(tenantId);
  return { ok: true };
}

export async function resetCompanyUserPassword(
  tenantId: string,
  userId: string,
  password: string
): Promise<PlatformActionResult> {
  await requireSuperadmin();
  const scope = tenantId.trim();
  const result = await performResetCompanyUserPassword(scope, userId, password);
  if (!result.ok) return result;
  revalidateSuperadminCompany(scope);
  return { ok: true };
}

export async function setCompanyUserRole(
  tenantId: string,
  userId: string,
  role: string
): Promise<PlatformActionResult> {
  await requireSuperadmin();
  const scope = tenantId.trim();
  const result = await performSetCompanyUserRole(scope, userId, role);
  if (!result.ok) return result;
  revalidateSuperadminCompany(scope);
  return { ok: true };
}

export type SetPlatformUserActiveResult = PlatformActionResult;

export async function setPlatformUserActive(
  tenantId: string,
  userId: string,
  active: boolean
): Promise<SetPlatformUserActiveResult> {
  const actor = await requireSuperadmin();
  const scope = tenantId.trim();
  const result = await performSetCompanyUserActive({
    scope,
    userId,
    active,
    actorId: actor.id,
  });
  if (!result.ok) return result;
  revalidateSuperadminCompany(scope);
  return { ok: true };
}

/* --------------------------------------------------- FE-61 FBR setup */

export async function getCompanyFbrSetup(tenantId: string) {
  await requireSuperadmin();
  const target = tenantId.trim();
  if (!target) return null;

  const [ops, company, flagRows, statRows, recentDocuments] = await Promise.all([
    loadCompanyOps(target),
    runUnscoped(() => db.company.findFirst({ where: { tenantId: target }, select: "name,ntn" })),
    loadSuperadminFbrFlags(target),
    loadSuperadminDocumentStats(target),
    runUnscoped(() =>
      db.document.findMany({
        where: { tenantId: target },
        orderBy: { createdAt: "desc" },
        take: 40,
        select: "number,date,fbrStatus,fbrInvoiceNumber,grandTotal,totalPayable,invoiceTemplateId",
      }),
    ),
  ]);
  if (!company) return null;

  const flags = pickActiveFbrFlagRow(flagRows);
  const signals = resolveCompanyFbrSignals({
    flags,
    fiscalizedScenarioIds: statRows[0]?.fiscalizedScenarioIds ?? [],
    sandboxTestingDoneAt: ops.sandboxTestingDoneAt,
    productionLiveAt: ops.productionLiveAt,
  });
  const environment = resolveCompanyFbrDisplayEnvironment({
    fbrEnvironment: flags?.environment ?? "sandbox",
    productionTokenSaved: signals.productionTokenSaved,
    productionLiveAt: ops.productionLiveAt,
  });

  return {
    tenantId: target,
    companyName: company.name,
    ntn: company.ntn,
    environment,
    useSimulator: flags?.useSimulator ?? true,
    sandboxTokenSaved: signals.sandboxTokenSaved,
    productionTokenSaved: signals.productionTokenSaved,
    businessActivity: flags?.businessActivity ?? "",
    businessSector: flags?.businessSector ?? "",
    assignedScenarios: flags?.assignedScenarios ?? "",
    statlCheckEnabled: flags?.statlCheckEnabled ?? true,
    refDataSyncedAt: flags?.refDataSyncedAt ?? null,
    sandboxProgress: {
      total: signals.scenarioList.length,
      done: signals.doneIds.length,
      isDone: signals.sandboxProgressDone,
      remainingIds: signals.remainingIds,
    },
    scenarios: signals.scenarioList.map((id) => ({
      id,
      fiscalized: signals.doneIds.includes(id),
    })),
    recentPosts: recentDocuments
      .filter((doc) => doc.fbrStatus && doc.fbrStatus !== "draft")
      .slice(0, 10)
      .map((doc) => ({
        number: doc.number,
        date: doc.date,
        fbrStatus: doc.fbrStatus,
        fbrInvoiceNumber: doc.fbrInvoiceNumber || "",
        grandTotal: documentPayableAmount(doc),
      })),
    sandboxTestingDoneAt: ops.sandboxTestingDoneAt,
    productionLiveAt: ops.productionLiveAt,
  };
}

export async function saveCompanyFbrSetup(input: {
  tenantId: string;
  environment: "sandbox" | "production";
  sandboxToken?: string;
  productionToken?: string;
  useSimulator?: boolean;
  statlCheckEnabled?: boolean;
  businessActivity?: string;
  businessSector?: string;
  assignedScenarios?: string;
}): Promise<PlatformActionResult> {
  await requireSuperadmin();

  const tenantId = input.tenantId?.trim();
  if (!tenantId) return { ok: false, message: "Choose a company." };

  const company = await runUnscoped(() => db.company.findFirst({ where: { tenantId } }));
  if (!company) return { ok: false, message: "Company not found." };

  const assigned = input.assignedScenarios
    ?.split(",")
    .map((id) => id.trim())
    .filter(Boolean);

  return runUnscoped(async () => {
    const existingRows = await db.fbrConfig.findMany({ where: { tenantId } });
    const existing = selectActiveFbrConfig(existingRows);

    // Blank token fields leave the stored token untouched.
    const sandboxToken = input.sandboxToken?.trim();
    const productionToken = input.productionToken?.trim();
    const storedProduction =
      productionToken && !productionToken.startsWith("••") ? productionToken : undefined;
    const tenantProductionToken = storedProduction || existing?.productionToken?.trim() || "";
    const environment = resolvePersistedFbrEnvironment(input.environment, tenantProductionToken);
    if (environment === "sandbox" && assigned && assigned.length === 0) {
      return { ok: false, message: "Select at least one sandbox scenario." };
    }
    const nextSandbox = sandboxToken || existing?.sandboxToken || "";
    const hasSandboxToken = Boolean(nextSandbox.trim() || process.env.FBR_SANDBOX_TOKEN?.trim());
    const liveProductionToken =
      tenantProductionToken ||
      (environment === "production" ? process.env.FBR_PRODUCTION_TOKEN?.trim() || "" : "");
    const useSimulator =
      environment === "production" && liveProductionToken
        ? false
        : environment === "sandbox" && hasSandboxToken
          ? false
          : (input.useSimulator ?? false);

    const data = {
      environment,
      useSimulator,
      statlCheckEnabled: input.statlCheckEnabled ?? true,
      ...(sandboxToken ? { sandboxToken } : {}),
      ...(tenantProductionToken ? { productionToken: tenantProductionToken } : {}),
      ...(input.businessActivity !== undefined ? { businessActivity: input.businessActivity } : {}),
      ...(input.businessSector !== undefined ? { businessSector: input.businessSector } : {}),
      ...(assigned ? { assignedScenarios: assigned.join(",") } : {}),
      updatedAt: nowIso(),
    };

    if (existingRows.length) {
      for (const row of existingRows) {
        await db.fbrConfig.update({ where: { id: row.id }, data });
      }
    } else {
      await db.fbrConfig.create({
        data: {
          tenantId,
          businessActivity: input.businessActivity?.trim() || "Manufacturer",
          businessSector: input.businessSector?.trim() || "All Other Sectors",
          sandboxToken: sandboxToken || "",
          productionToken: storedProduction || "",
          assignedScenarios: assigned?.join(",") || DEFAULT_ASSIGNED_SCENARIOS.join(","),
          ...data,
        },
      });
    }

    if (tenantProductionToken) {
      try {
        const ops = await loadCompanyOps(tenantId);
        if (!ops.productionLiveAt?.trim()) {
          await saveCompanyOps(tenantId, { productionLiveAt: new Date().toISOString().slice(0, 10) });
        }
      } catch {
        // The token and production environment are already stored.
      }
    }

    revalidateSuperadminCompany(tenantId);
    revalidatePath("/maintain/fbr-settings");
    revalidatePath("/superadmin/companies");
    revalidatePath(`/superadmin/companies/${tenantId}`);
    return { ok: true } as const;
  });
}

export async function testCompanyFbrSandboxCredentials(
  tenantId: string,
  input: { postCredential: string; validateCredential: string },
): Promise<SandboxCredentialProbe> {
  await requireSuperadmin();
  const target = tenantId.trim();
  if (!target) {
    return { ok: false, message: "Choose a company.", details: "" };
  }

  let token = "";
  try {
    token = mergeSandboxTokenInputs(input.postCredential, input.validateCredential);
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Invalid sandbox credentials",
      details: "",
    };
  }

  if (!token) {
    const config = await runUnscoped(() => db.fbrConfig.findFirst({ where: { tenantId: target } }));
    token = config?.sandboxToken?.trim() || "";
  }

  if (!token) return sandboxCredentialProbeError(input.postCredential, input.validateCredential);
  return describeSandboxTokenProbe(token);
}

export async function syncCompanyFbrReferenceData(tenantId: string): Promise<
  | { ok: true; provinces: number; uoms: number; saleTypeRates: number }
  | { ok: false; message: string }
> {
  await requireSuperadmin();
  const target = tenantId.trim();
  if (!target) return { ok: false, message: "Choose a company." };
  const company = await runUnscoped(() => db.company.findFirst({ where: { tenantId: target } }));
  if (!company) return { ok: false, message: "Company not found." };

  const result = await runUnscoped(() => syncAllFbrReferenceData());
  await runUnscoped(async () => {
    const existing = await db.fbrConfig.findFirst({ where: { tenantId: target } });
    if (!existing) return;
    await db.fbrConfig.update({
      where: { id: existing.id },
      data: { refDataSyncedAt: nowIso(), updatedAt: nowIso() },
    });
  });
  revalidateSuperadminCompany(target);
  return {
    ok: true,
    provinces: result.provinces,
    uoms: result.uoms,
    saleTypeRates: result.saleTypeRates,
  };
}

/* ------------------------------------------- FE-62 registration invitations */

/** @deprecated Use create company with an admin email, or inviteCompanyUser. */
export async function createCompanyInvitation(): Promise<PlatformActionResult> {
  await requireSuperadmin();
  return {
    ok: false,
    message: "Create a company from Companies and invite the first admin by email instead.",
  };
}

export async function revokeCompanyInvitation(
  tenantId: string,
  id: string,
): Promise<PlatformActionResult> {
  return revokeCompanyUserInvitation(tenantId, id);
}

/* ------------------------------------------------ FE-63 platform settings */

export async function getPlatformSettingsForConsole() {
  await requireSuperadmin();
  return getPlatformSettings();
}

export async function savePlatformSettingsAction(
  input: Partial<PlatformSettings>
): Promise<PlatformActionResult> {
  await requireSuperadmin();
  await savePlatformSettings(input);
  revalidatePath("/superadmin/settings");
  return { ok: true };
}

/* ------------------------------------------------------------- approvals */

export async function approvePlatformRequest(id: string, status: "approved" | "rejected", reviewNote?: string): Promise<ApprovalActionResult> {
  const actor = await requireSuperadmin();
  try {
    const request = await resolveApprovalRequest(id, status, actor.email, reviewNote);
    if (!request) return { ok: false, message: "Request not found." };
    revalidatePath("/superadmin/approvals");
    revalidatePath("/superadmin/companies");
    revalidatePath("/settings/approvals");
    return { ok: true, request };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Decision could not be saved." };
  }
}

export async function approvePlatformRequestAction(id: string, status: "approved" | "rejected", reviewNote?: string) {
  await approvePlatformRequest(id, status, reviewNote);
}

export type ApprovalActionResult = { ok: true; request: ApprovalRequest; alreadyPending?: boolean } | { ok: false; message: string };

export async function submitCompanyApprovalRequest(type: ApprovalType, note?: string): Promise<ApprovalActionResult> {
  const user = await requireAdmin();
  const { permissions } = await requireSessionPermissions();
  try {
    guardPermission("settings.approvals.view" as PermissionKey, permissions);
    requireApprovalsSubmitPermission(permissions);
    const validation = validateCompanyApprovalRequest(type);
    if (!validation.ok) return validation;
    const tenantId = await requireTenantId("Company");
    const company = await db.company.findFirst({ where: { tenantId } });
    if (!company) return { ok: false, message: "Company not found." };
    const existing = (await listApprovalRequests()).find((row) => row.companyId === company.id && row.type === type && row.status === "pending");
    const request = await submitApprovalRequest({ type, companyId: company.id, companyName: company.name, initiatedBy: user.name, initiatedByEmail: user.email, note });
    revalidatePath("/settings/approvals");
    revalidatePath("/superadmin/approvals");
    return { ok: true, request, alreadyPending: Boolean(existing) };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Request could not be submitted. Try again." };
  }
}
