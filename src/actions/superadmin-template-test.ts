"use server";

import { randomInt, randomBytes } from "node:crypto";
import { z } from "zod";
import { requireSuperadmin } from "@/lib/auth/session";
import { sendInvitationEmail } from "@/lib/email/send-invitation";
import { sendOnboardingWelcomeEmail } from "@/lib/email/send-onboarding-welcome";
import { sendPasswordChangedNotificationEmail, sendPasswordResetOtpEmail } from "@/lib/email/send-password-reset";
import { sendSignupOtpEmail } from "@/lib/email/send-signup-otp";
import { INVALID_MOBILE_MESSAGE, parsePkMobile } from "@/lib/phone-pk";
import { sendSystemMail } from "@/lib/email/company-mail";
import { buildBillEmailPreview, buildTemplatePreview, getWhatsAppCatalogApprovals } from "@/lib/superadmin/template-catalog";
import { lakeCityBillLogoAttachment } from "@/lib/document-email/bill-email";
import { LAKE_CITY_BILL_LOGO_CID } from "@/lib/document-email/lake-city-bill-shell";
import { resolveDocumentTemplateSample } from "@/lib/superadmin/template-catalog-list";
import {
  TEMPLATE_CATALOG,
  channelOfTemplate,
  type TemplateChannel,
  type MetaTemplateApproval,
  type TemplateId,
  type TemplatePreview,
  type TemplatePreviewSample,
} from "@/lib/superadmin/template-catalog-list";
import {
  sendDocumentWhatsAppWithFixturePdf,
  whatsappDocumentPdfFixtureBytes,
} from "@/lib/whatsapp/send-document";
import {
  clearMetaMessageTemplateCache,
  resolveWhatsAppBusinessAccountId,
  saveWhatsAppBusinessAccountId,
} from "@/lib/whatsapp/meta-message-templates";
import {
  sendAiHandoffWhatsApp,
  sendInviteWhatsApp,
  sendPasswordChangedWhatsApp,
  sendPasswordResetOtpWhatsApp,
  sendSignupOtpWhatsApp,
  sendWelcomeWhatsApp,
  type WhatsAppNotice,
} from "@/lib/whatsapp/client";
import {
  getPlatformTemplate,
  getTenantTemplateMatrix,
  resetTenantTemplateOverride,
  resolveEffectiveTemplate,
  savePlatformTemplateDefinition,
  saveTenantTemplateOverride,
  setTenantTemplateGrant,
  type TenantResolvedTemplate,
} from "@/lib/templates/service";
import {
  TEMPLATE_ID_TO_DOCUMENT_EMAIL_TYPE,
  TEMPLATE_ID_TO_LEGACY_MESSAGE_GRANT,
} from "@/lib/templates/catalog";
import {
  resetDocumentEmailTemplateForTenant,
  saveDocumentEmailTemplateForTenant,
} from "@/lib/document-email/settings-store";
import {
  getMessageTemplateGrants,
  setMessageTemplateGrants,
} from "@/lib/superadmin/message-template-grants";
import { setCollectionFlyerGrant } from "@/lib/superadmin/collection-flyer-grants";
import { db } from "@/lib/db";
import { PLATFORM_TENANT, runUnscoped } from "@/lib/tenant-scope";
import type { PlatformTemplate } from "@/types/database";
import { resolveCompanyForTenant } from "@/lib/company-context";
import { linkWhatsAppTemplateAccount } from "@/lib/whatsapp/template-account-links";
import type { WhatsAppTemplateAccountLink } from "@/lib/whatsapp/template-sync-types";

import { validateTemplateDraft, type TemplateDraftDefinition } from "@/lib/superadmin/template-draft";

const TEST_SEND_LIMIT = 10;
const TEST_SEND_WINDOW_MS = 60_000;
const testSendLog = new Map<string, number[]>();

/** Per-superadmin, in-process limiter. Each serverless instance keeps its own count. */
function withinRateLimit(userId: string): boolean {
  const now = Date.now();
  const recent = (testSendLog.get(userId) ?? []).filter((t) => now - t < TEST_SEND_WINDOW_MS);
  if (recent.length >= TEST_SEND_LIMIT) {
    testSendLog.set(userId, recent);
    return false;
  }
  recent.push(now);
  testSendLog.set(userId, recent);
  return true;
}

const templateIds = TEMPLATE_CATALOG.map((t) => t.id) as [TemplateId, ...TemplateId[]];

const sampleSchema = z.object({
  name: z.string().trim().max(80),
  companyName: z.string().trim().max(120),
  role: z.enum(["admin", "staff"]),
  documentNumber: z.string().trim().max(40).optional(),
  totalFormatted: z.string().trim().max(40).optional(),
  partyOrCompanyName: z.string().trim().max(120).optional(),
});

const testInputSchema = z.object({
  templateId: z.enum(templateIds),
  tenantId: z.string().trim().max(200).optional(),
  email: z.string().trim().email("Enter a valid email address.").or(z.literal("")).optional(),
  phone: z.string().optional(),
  sample: sampleSchema,
});

export type TemplateTestResult = {
  ok: boolean;
  channel: TemplateChannel;
  status: "sent" | "skipped" | "failed";
  message: string;
};

export async function linkSuperadminWhatsAppTemplate(input: { templateId: string; tenantId: string }): Promise<{ ok: true; link: WhatsAppTemplateAccountLink } | { ok: false; message: string }> {
  await requireSuperadmin();
  const parsed = z.object({ templateId: z.string().trim().min(1).max(100), tenantId: z.string().trim().min(1).max(200) }).safeParse(input);
  if (!parsed.success) return { ok: false, message: "Choose a valid template and company number." };
  try {
    return { ok: true, link: await linkWhatsAppTemplateAccount(parsed.data.templateId, parsed.data.tenantId) };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Could not link the WhatsApp number." };
  }
}

const SKIP_MESSAGES: Record<string, string> = {
  disabled: "WhatsApp is turned off for this template (WHATSAPP_ENABLED or its per-template flag).",
  unconfigured: "WhatsApp credentials are not set (WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID).",
  blank: "Enter a WhatsApp number.",
  invalid_phone: INVALID_MOBILE_MESSAGE,
  no_link_base: "WHATSAPP_LINK_URL_BASE must be an https origin.",
  company_not_ready: "This company's WhatsApp account is not ready.",
};

function fromWhatsApp(notice: WhatsAppNotice, to: string): TemplateTestResult {
  if (notice.status === "sent") {
    return { ok: true, channel: "whatsapp", status: "sent", message: `WhatsApp sent to ${to}.` };
  }
  if (notice.status === "skipped") {
    return {
      ok: false,
      channel: "whatsapp",
      status: "skipped",
      message: SKIP_MESSAGES[notice.reason] ?? "WhatsApp was skipped.",
    };
  }
  return { ok: false, channel: "whatsapp", status: "failed", message: notice.warning };
}

function fromEmail(result: { sent: true } | { sent: false; warning: string }, to: string): TemplateTestResult {
  if (result.sent) {
    return { ok: true, channel: "email", status: "sent", message: `Email sent to ${to}.` };
  }
  return { ok: false, channel: "email", status: "failed", message: result.warning };
}

export async function getWhatsAppTemplateApprovals(): Promise<Partial<Record<TemplateId, MetaTemplateApproval>>> {
  await requireSuperadmin();
  return getWhatsAppCatalogApprovals();
}

export async function getWhatsAppTemplateSyncStatus(): Promise<{ wabaConfigured: boolean }> {
  await requireSuperadmin();
  const wabaId = await resolveWhatsAppBusinessAccountId();
  return { wabaConfigured: Boolean(wabaId) };
}

/** Saves the WABA id from WhatsApp Manager so previews load approved template text from Meta. */
export async function saveWhatsAppBusinessAccountIdForPlatform(wabaId: string): Promise<{ ok: true }> {
  await requireSuperadmin();
  await saveWhatsAppBusinessAccountId(wabaId);
  return { ok: true };
}

/** Clears the Meta template cache so the next preview refetches from Graph API. */
export async function refreshWhatsAppTemplatesFromMeta(): Promise<{ ok: true }> {
  await requireSuperadmin();
  clearMetaMessageTemplateCache();
  return { ok: true };
}

/** Preview for the selected template (optionally scoped to a specific company tenant). Superadmin only. */
export async function getTemplatePreview(
  templateId: TemplateId,
  sample: TemplatePreviewSample,
  tenantId?: string | null,
  draftDefinition?: TemplateDraftDefinition,
): Promise<TemplatePreview> {
  await requireSuperadmin();
  if (!templateIds.includes(templateId)) throw new Error("Unknown template.");
  const safeSample = sampleSchema.parse(sample);
  return await buildTemplatePreview(templateId, safeSample, { tenantId, draftDefinition: draftDefinition ? validateTemplateDraft(templateId, draftDefinition, Boolean(tenantId)) : undefined });
}

/** Loads the master PlatformTemplate definition for the selected template in Superadmin. */
export async function getMasterTemplateDetails(templateId: string): Promise<PlatformTemplate | null> {
  await requireSuperadmin();
  return await getPlatformTemplate(templateId);
}

/** Saves master PlatformTemplate overrides (subject, headline, bodyText, heading, description, companyEditable). */
export async function saveMasterTemplateDetails(input: {
  id: string;
  description?: string;
  subject?: string;
  headline?: string;
  bodyText?: string;
  heading?: string;
  companyEditable?: boolean;
}): Promise<{ ok: boolean; message: string; template?: PlatformTemplate }> {
  await requireSuperadmin();
  try {
    const existing = await getPlatformTemplate(input.id);
    if (!existing) {
      return { ok: false, message: "Template not found in master catalog." };
    }
    const nextDef: Record<string, unknown> = { ...existing.definition };
    if (input.subject !== undefined) nextDef.subject = input.subject.trim();
    if (input.headline !== undefined) nextDef.headline = input.headline.trim();
    if (input.bodyText !== undefined) nextDef.bodyText = input.bodyText;
    if (input.heading !== undefined) nextDef.heading = input.heading.trim();

    const updated = await savePlatformTemplateDefinition({
      id: input.id,
      description: input.description,
      definition: nextDef,
      companyEditable: input.companyEditable,
    });
    return { ok: true, message: "Master template saved.", template: updated };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Could not save master template.",
    };
  }
}

/** Loads the unified template governance matrix for a company in Superadmin -> Companies -> Templates. */
export async function getSuperadminCompanyTemplateMatrix(
  tenantId: string,
): Promise<TenantResolvedTemplate[]> {
  await requireSuperadmin();
  return await getTenantTemplateMatrix(tenantId);
}

async function syncLegacyGrantStoreForTemplate(
  tenantId: string,
  templateId: string,
  granted: boolean,
): Promise<void> {
  if (templateId === "inv_col_flyer_mab") {
    await setCollectionFlyerGrant(tenantId, granted ? "mab-consultancy" : null).catch(() => {});
    return;
  }
  const legacyKey = TEMPLATE_ID_TO_LEGACY_MESSAGE_GRANT[templateId];
  if (legacyKey) {
    try {
      const current = await getMessageTemplateGrants(tenantId);
      const next = new Set(current);
      if (granted) next.add(legacyKey);
      else next.delete(legacyKey);
      await setMessageTemplateGrants(tenantId, [...next]);
    } catch {
      /* best effort sync */
    }
  }
}

/** Updates a template grant for a company in Superadmin -> Companies -> Templates or /superadmin/templates. */
export async function setSuperadminCompanyTemplateGrant(input: {
  tenantId: string;
  templateId: string;
  granted: boolean;
}): Promise<{ ok: boolean; message?: string }> {
  const user = await requireSuperadmin();
  try {
    await setTenantTemplateGrant(
      input.tenantId,
      input.templateId,
      input.granted,
      user.id,
    );
    await syncLegacyGrantStoreForTemplate(input.tenantId, input.templateId, input.granted);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Could not update template access.",
    };
  }
}

export type SuperadminTemplateOrgSummary = {
  tenantId: string;
  companyName: string;
  ntn: string;
  strn: string;
};

/** Lists all organizations for the /superadmin/templates scope selector and assignment matrix. */
export async function listSuperadminTemplateOrganizations(): Promise<SuperadminTemplateOrgSummary[]> {
  await requireSuperadmin();
  const companies = await runUnscoped(() =>
    db.company.findMany({ orderBy: { name: "asc" }, select: "id,tenantId,name,ntn,strn" }),
  );
  return companies.map((c) => ({
    tenantId: c.tenantId,
    companyName: c.name || c.id,
    ntn: c.ntn || "",
    strn: c.strn || "",
  }));
}

/** Lightweight access counts for the selected template, without loading assignment details. */
export async function getTemplateAssignmentCounts(templateId: string): Promise<{ granted: number; total: number }> {
  await requireSuperadmin();
  const [tpl, companies, configs] = await Promise.all([
    getPlatformTemplate(templateId),
    runUnscoped(() => db.company.findMany({ select: "id,tenantId" })),
    runUnscoped(() => db.tenantTemplateConfig.findMany({ where: { templateId }, select: "tenantId,granted" })),
  ]);
  const byTenant = new Map(configs.map((cfg) => [cfg.tenantId, cfg.granted]));
  const targets = companies.filter((c) => c.tenantId !== PLATFORM_TENANT);
  return { total: targets.length, granted: targets.filter((c) => byTenant.get(c.tenantId) ?? (tpl?.grantPolicy === "default_granted")).length };
}

export type TemplateCompanyAssignmentRow = {
  avatarIndex: number;
  tenantId: string;
  companyName: string;
  ntn: string;
  granted: boolean;
  hasOverride: boolean;
  updatedAt: string | null;
};

/** Returns per-company assignment & override status across all organizations for a single templateId. */
export async function getTemplateCompanyAssignments(
  templateId: string,
): Promise<TemplateCompanyAssignmentRow[]> {
  await requireSuperadmin();
  const [tpl, companies, configs] = await Promise.all([
    getPlatformTemplate(templateId),
    runUnscoped(() => db.company.findMany({ select: "id,tenantId,name,ntn,strn,email,phone,active" })),
    runUnscoped(() => db.tenantTemplateConfig.findMany({ where: { templateId } })),
  ]);

  const defaultGranted = tpl?.grantPolicy === "default_granted";
  const configByTenant = new Map(configs.map((c) => [c.tenantId, c]));

  return companies.filter(c => c.tenantId !== PLATFORM_TENANT).map((c, avatarIndex) => {
    const cfg = configByTenant.get(c.tenantId);
    const granted = cfg ? cfg.granted : defaultGranted;
    const hasOverride = Boolean(
      cfg?.overrideDefinition && Object.keys(cfg.overrideDefinition).length > 0,
    );
    return {
      avatarIndex,
      tenantId: c.tenantId,
      companyName: c.name || c.id,
      ntn: c.ntn || "",
      granted,
      hasOverride,
      updatedAt: cfg?.updatedAt ?? null,
    };
  }).sort((a, b) => a.companyName.localeCompare(b.companyName));
}

/** Bulk-grants or bulk-revokes a template across multiple companies. */
export async function bulkSetTemplateCompanyGrants(input: {
  templateId: string;
  tenantIds: string[];
  granted: boolean;
}): Promise<{ ok: boolean; message: string }> {
  const user = await requireSuperadmin();
  try {
    await Promise.all(
      input.tenantIds.map(async (tenantId) => {
        await setTenantTemplateGrant(tenantId, input.templateId, input.granted, user.id);
        await syncLegacyGrantStoreForTemplate(tenantId, input.templateId, input.granted);
      }),
    );
    return {
      ok: true,
      message: input.granted
        ? `Granted to ${input.tenantIds.length} organization(s).`
        : `Revoked from ${input.tenantIds.length} organization(s).`,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Bulk update failed.",
    };
  }
}

export type SuperadminTenantTemplateDetail = {
  resolved: TenantResolvedTemplate | null;
  customItems: {
    id: string;
    name: string;
    sublabel: string;
    isDefault?: boolean;
  }[];
};

/** Loads the resolved template and any custom templates created by that organization in the same domain. */
export async function getTenantTemplateDetailForSuperadmin(input: {
  tenantId: string;
  templateId: string;
}): Promise<SuperadminTenantTemplateDetail> {
  await requireSuperadmin();
  const resolvedPromise = resolveEffectiveTemplate(input.tenantId, input.templateId);
  const customItems: SuperadminTenantTemplateDetail["customItems"] = [];

  try {
    if (input.templateId === "inv_fbr_tax_standard") {
      const printFormats = await runUnscoped(() =>
        db.printFormat.findMany({
          where: { tenantId: input.tenantId },
          orderBy: { name: "asc" },
        }),
      );
      for (const pf of printFormats) {
        customItems.push({
          id: pf.id,
          name: pf.name,
          sublabel: "Saved Print Format (Sale Invoice)",
        });
      }
    } else if (input.templateId.startsWith("inv_col_") && input.templateId !== "inv_col_flyer_mab") {
      const colTemplates = await runUnscoped(() =>
        db.collectionTemplate.findMany({
          where: { tenantId: input.tenantId },
          orderBy: { name: "asc" },
        }),
      );
      for (const ct of colTemplates) {
        customItems.push({
          id: ct.id,
          name: ct.name,
          sublabel: `Custom Collection Layout (${ct.type})`,
          isDefault: ct.isDefault,
        });
      }
    } else if (input.templateId.startsWith("col_email_")) {
      const emailRows = await runUnscoped(() =>
        db.emailBillingTemplate.findMany({
          where: { tenantId: input.tenantId },
          orderBy: { name: "asc" },
        }),
      );
      for (const row of emailRows) {
        customItems.push({
          id: row.id,
          name: row.name,
          sublabel: `Collections Email — ${row.subject}`,
          isDefault: row.isDefault,
        });
      }
    } else if (input.templateId === "col_wa_invoice_dispatch" || input.templateId.startsWith("wa_")) {
      const waRows = await runUnscoped(() =>
        db.whatsAppBillingTemplate.findMany({
          where: { tenantId: input.tenantId },
          orderBy: { name: "asc" },
        }),
      );
      for (const row of waRows) {
        customItems.push({
          id: row.id,
          name: row.name,
          sublabel: `WhatsApp Billing (${row.metaTemplateName || row.language})`,
          isDefault: row.isDefault,
        });
      }
    }
  } catch {
    /* ignore optional custom list errors */
  }

  return { resolved: await resolvedPromise, customItems };
}

/** Saves an organization-specific template override from Superadmin. */
export async function saveSuperadminTenantTemplateOverride(input: {
  tenantId: string;
  templateId: string;
  subject?: string;
  bodyText?: string;
  heading?: string;
  accentColor?: string;
}): Promise<{ ok: boolean; message: string }> {
  const user = await requireSuperadmin();
  try {
    const resolved = await resolveEffectiveTemplate(input.tenantId, input.templateId);
    if (!resolved) {
      return { ok: false, message: "Template not found." };
    }
    const baseCustom: Record<string, unknown> = { ...(resolved.overrideDefinition ?? {}) };
    if (input.subject !== undefined) baseCustom.subject = input.subject.trim();
    if (input.bodyText !== undefined) baseCustom.bodyText = input.bodyText;
    if (input.heading !== undefined) baseCustom.heading = input.heading.trim();
    if (input.accentColor !== undefined) baseCustom.accentColor = input.accentColor.trim();

    await saveTenantTemplateOverride(
      input.tenantId,
      input.templateId,
      baseCustom,
      user.id,
    );

    const docType = TEMPLATE_ID_TO_DOCUMENT_EMAIL_TYPE[input.templateId];
    if (docType && input.subject !== undefined && input.bodyText !== undefined) {
      await saveDocumentEmailTemplateForTenant(
        input.tenantId,
        docType,
        input.subject.trim(),
        input.bodyText,
      ).catch(() => {});
    }

    return { ok: true, message: "Organization template override saved." };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Could not save organization override.",
    };
  }
}

/** Resets an organization's custom template override back to the Platform Master default. */
export async function resetSuperadminTenantTemplateOverride(input: {
  tenantId: string;
  templateId: string;
}): Promise<{ ok: boolean; message: string }> {
  const user = await requireSuperadmin();
  try {
    await resetTenantTemplateOverride(input.tenantId, input.templateId, user.id);
    const docType = TEMPLATE_ID_TO_DOCUMENT_EMAIL_TYPE[input.templateId];
    if (docType) {
      await resetDocumentEmailTemplateForTenant(input.tenantId, docType).catch(() => {});
    }
    return { ok: true, message: "Reverted organization template to Platform Master default." };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Could not reset organization override.",
    };
  }
}

/**
 * Sends one real test message through the production sender for the chosen template.
 * Superadmin only. Test sends use a fresh 6-digit code and a dummy invitation token,
 * so no OTP or invitation row is stored.
 */
export async function sendTemplateTest(input: unknown): Promise<TemplateTestResult> {
  const user = await requireSuperadmin();

  const parsed = testInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, channel: "email", status: "failed", message: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { templateId, sample } = parsed.data;
  const channel = channelOfTemplate(templateId);
  const tenantId = parsed.data.tenantId || undefined;
  if (tenantId && channel === "whatsapp") {
    const company = await resolveCompanyForTenant(tenantId);
    if (!company) return { ok: false, channel, status: "failed", message: "Company not found." };
    if (!["wa_signup_otp", "wa_password_reset_otp", "wa_password_changed"].includes(templateId)) {
      const resolved = await resolveEffectiveTemplate(tenantId, templateId);
      if (!resolved?.granted) return { ok: false, channel, status: "failed", message: "This template is not enabled for the company." };
    }
  }

  if (!withinRateLimit(user.id)) {
    return {
      ok: false,
      channel,
      status: "failed",
      message: `Too many test sends. Wait a minute and try again (limit ${TEST_SEND_LIMIT} per minute).`,
    };
  }

  const code = String(randomInt(100000, 1000000));
  const name = sample.name || "there";
  const companyName = sample.companyName || "your company";
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  try {
    if (channel === "email") {
      const to = parsed.data.email?.trim() ?? "";
      if (!to) {
        return { ok: false, channel, status: "failed", message: "Enter a recipient email address." };
      }
      switch (templateId) {
        case "email_signup_otp": {
          const outcome = await sendSignupOtpEmail(to, code);
          return outcome.delivered
            ? { ok: true, channel, status: "sent", message: `Email sent to ${to}.` }
            : { ok: false, channel, status: "failed", message: outcome.warning ?? "Email was not delivered (dev mode)." };
        }
        case "email_invitation":
          return fromEmail(
            await sendInvitationEmail({
              to,
              companyName,
              acceptPath: `/accept-invitation/test-${randomBytes(8).toString("hex")}`,
              expiresAt,
              role: sample.role,
            }),
            to,
          );
        case "email_password_reset_otp":
          return fromEmail(await sendPasswordResetOtpEmail({ to, code, expiresInMinutes: 10 }), to);
        case "email_password_changed":
          return fromEmail(await sendPasswordChangedNotificationEmail({ to, name }), to);
        case "email_welcome":
          return fromEmail(await sendOnboardingWelcomeEmail({ to, name, companyName }), to);
        case "email_welcome_pending":
          return fromEmail(
            await sendOnboardingWelcomeEmail({ to, name, companyName, pendingApproval: true }),
            to,
          );
        case "doc_email_bill_electricity":
        case "doc_email_bill_rental": {
          // The test mail carries the logo inline (cid:), the way a real bill email does.
          const bill = await buildBillEmailPreview(templateId, sample, null, null, undefined, `cid:${LAKE_CITY_BILL_LOGO_CID}`);
          return fromEmail(
            await sendSystemMail({
              purpose: "superadmin_template_test",
              to,
              subject: bill.subject,
              html: bill.html,
              text: bill.text,
              attachments: [await lakeCityBillLogoAttachment()],
            }),
            to,
          );
        }
        case "email_document_followup":
        case "email_document_followup_isp":
        case "doc_email_sale_invoice":
        case "doc_email_sale_invoice_nontax":
        case "doc_email_sale_quotation":
        case "doc_email_sale_order":
        case "doc_email_delivery_challan":
        case "doc_email_credit_note":
        case "doc_email_debit_note":
        case "doc_email_payment_reminder":
        case "doc_email_payment_receipt":
        case "doc_email_purchase_order":
        case "doc_email_purchase_invoice":
        case "col_email_first_notice":
        case "col_email_friendly_reminder":
        case "col_email_overdue_notice":
        case "col_email_final_notice":
        case "col_email_invoice_dispatch": {
          const preview = await buildTemplatePreview(templateId, sample);
          if (preview.channel !== "email") {
            return { ok: false, channel, status: "failed", message: "Preview failed." };
          }
          return fromEmail(
            await sendSystemMail({
              purpose: "superadmin_template_test",
              to,
              subject: preview.subject,
              html: preview.html,
              text: preview.text,
            }),
            to,
          );
        }
      }
    }

    if (channel === "invoice") {
      return {
        ok: false,
        channel,
        status: "skipped",
        message: "Invoice templates render directly to print and PDF. Use the live preview above.",
      };
    }

    const phone = parsePkMobile(parsed.data.phone);
    if (!phone.ok) {
      return { ok: false, channel, status: "failed", message: phone.message };
    }
    if (phone.blank) {
      return { ok: false, channel, status: "failed", message: "Enter a WhatsApp number." };
    }
    const to = phone.e164;

    switch (templateId) {
      case "wa_signup_otp":
        return fromWhatsApp(await sendSignupOtpWhatsApp(to, code), to);
      case "wa_password_reset_otp":
        return fromWhatsApp(await sendPasswordResetOtpWhatsApp(to, code), to);
      case "wa_invite":
        return fromWhatsApp(
          await sendInviteWhatsApp({
            phone: to,
            companyName,
            role: sample.role,
            token: `test-${randomBytes(8).toString("hex")}`,
            tenantId,
          }),
          to,
        );
      case "wa_password_changed":
        return fromWhatsApp(await sendPasswordChangedWhatsApp({ phone: to, name, companyName }), to);
      case "wa_welcome":
        return fromWhatsApp(await sendWelcomeWhatsApp({ phone: to, name, companyName, tenantId }), to);
      case "wa_document_pdf": {
        const doc = resolveDocumentTemplateSample(sample);
        const filename = `${doc.documentNumber.replace(/[^\w.-]+/g, "_") || "document"}.pdf`;
        const wa = await sendDocumentWhatsAppWithFixturePdf({
          phone: to,
          pdf: whatsappDocumentPdfFixtureBytes(`Sample ${doc.documentNumber}`),
          filename,
          label: "Tax invoice",
          documentNumber: doc.documentNumber,
          companyName: doc.partyOrCompanyName,
          totalFormatted: doc.totalFormatted,
          tenantId,
        });
        if (wa.ok) {
          return { ok: true, channel: "whatsapp", status: "sent", message: `WhatsApp sent to ${to}.` };
        }
        return { ok: false, channel: "whatsapp", status: "failed", message: wa.message };
      }
      case "wa_party_document":
        return {
          ok: false,
          channel: "whatsapp",
          status: "failed",
          message: "Send erp_party_document from Customers or Vendors.",
        };
      case "wa_party_document_first_notice":
        return {
          ok: false,
          channel: "whatsapp",
          status: "failed",
          message: "Send erp_party_document_first_notice from WhatsApp Billing.",
        };
      case "wa_payment_thanks":
      case "wa_payment_thanks_partial":
      case "wa_payment_thanks_ur":
      case "wa_payment_thanks_partial_ur":
        return {
          ok: false,
          channel: "whatsapp",
          status: "failed",
          message: "Send the payment thank-you templates by confirming a payment in Collections.",
        };
      case "wa_ai_handoff":
        return fromWhatsApp(await sendAiHandoffWhatsApp({ phone: to, contactName: name, customerName: companyName, reason: "The customer asked for a person to help.", conversationId: "test", tenantId }), to);
      case "col_wa_invoice_dispatch":
        return {
          ok: false,
          channel: "whatsapp",
          status: "skipped",
          message: "Send Collections invoice WhatsApp dispatch from Pending Cash List.",
        };
    }

    return { ok: false, channel, status: "failed", message: "Unknown template." };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Test send failed.";
    return { ok: false, channel, status: "failed", message };
  }
}
