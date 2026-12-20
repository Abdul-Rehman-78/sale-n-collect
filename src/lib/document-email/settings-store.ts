import "server-only";

import { getAppSetting, setAppSetting } from "@/lib/app-settings";
import { BILL_EMAIL_TEMPLATE_IDS } from "@/lib/document-email/bill-email";
import { DEFAULT_EMAIL_TEMPLATES, defaultTemplateFor } from "@/lib/document-email/defaults";
import type {
  DocumentEmailDocType,
  DocumentEmailTemplate,
  EmailAutomationRule,
  TenantEmailSettings,
} from "@/lib/document-email/types";
import { loadCompanyBankDetails } from "@/lib/company-bank-details-store";
import { loadCompanyMailDefaults } from "@/lib/email-center/company-defaults";
import { decryptLlmSecret } from "@/lib/security/llm-secrets-crypto";
import {
  DOCUMENT_EMAIL_TYPE_TO_TEMPLATE_ID,
  TEMPLATE_ID_TO_DOCUMENT_EMAIL_TYPE,
} from "@/lib/templates/catalog";
import { plainTextToHtmlBody } from "@/lib/templates/placeholders";
import {
  getTenantTemplateMatrix,
  resetTenantTemplateOverride,
  saveTenantTemplateOverride,
} from "@/lib/templates/service";
import { currentTenantId, PLATFORM_TENANT, requireTenantId, runUnscoped } from "@/lib/tenant-scope";
import { db } from "@/lib/db";

const SETTINGS_KEY = "document_email_settings_v1";
const RULES_KEY = "document_email_automation_v1";
const TEMPLATES_KEY = "document_email_templates_v1";

export const DEFAULT_EMAIL_SETTINGS: TenantEmailSettings = {
  senderName: "Amekit Sales and Collect",
  senderEmail: "",
  smtpHost: "",
  smtpPort: 587,
  smtpSecure: true,
  smtpUsername: "",
  replyTo: "",
  defaultCc: "",
  defaultBcc: "",
  signature: "",
  bankDetails: "",
  useResendApi: true,
};

/**
 * Legacy document email settings, with the sender fields owned by the email control center
 * (sender name, reply-to, default CC and BCC, signature, bank details) taken from the company's
 * settings row whenever that row exists. Automation and templates stay on the legacy store.
 */
export async function loadTenantEmailSettings(): Promise<TenantEmailSettings> {
  const legacy = await loadLegacyTenantEmailSettings();
  const tenantId = await requireTenantId("Email settings");
  const [company, companyBankDetails] = await Promise.all([
    loadCompanyMailDefaults(tenantId),
    loadCompanyBankDetails(tenantId).catch(() => ""),
  ]);
  if (!company) {
    return {
      ...legacy,
      bankDetails: companyBankDetails || legacy.bankDetails,
    };
  }
  return {
    ...legacy,
    senderName: company.senderName || legacy.senderName,
    replyTo: company.replyTo,
    defaultCc: company.defaultCc.join(", "),
    defaultBcc: company.defaultBcc.join(", "),
    signature: company.signature,
    bankDetails: companyBankDetails || company.bankDetails,
  };
}

async function loadLegacyTenantEmailSettings(): Promise<TenantEmailSettings> {
  const raw = await getAppSetting(SETTINGS_KEY);
  if (!raw) return { ...DEFAULT_EMAIL_SETTINGS };
  try {
    const parsed = JSON.parse(raw) as TenantEmailSettings;
    return { ...DEFAULT_EMAIL_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_EMAIL_SETTINGS };
  }
}

export function decryptSmtpPassword(settings: TenantEmailSettings): string {
  if (!settings.smtpPasswordEnc) return "";
  try {
    return decryptLlmSecret(settings.smtpPasswordEnc);
  } catch {
    return "";
  }
}

export async function loadAutomationRules(): Promise<EmailAutomationRule[]> {
  const raw = await getAppSetting(RULES_KEY);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as EmailAutomationRule[];
  } catch {
    return [];
  }
}

export async function saveAutomationRules(rules: EmailAutomationRule[]): Promise<void> {
  await setAppSetting(RULES_KEY, JSON.stringify(rules));
}

async function loadLegacyAppSettingTemplates(): Promise<
  Record<string, { subject: string; bodyHtml: string; bodyText: string }>
> {
  const raw = await getAppSetting(TEMPLATES_KEY);
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Record<
      string,
      { subject: string; bodyHtml: string; bodyText: string }
    >;
  } catch {
    return {};
  }
}

export async function loadCustomTemplates(): Promise<
  Record<string, { subject: string; bodyHtml: string; bodyText: string }>
> {
  const legacy = await loadLegacyAppSettingTemplates();
  const out: Record<string, { subject: string; bodyHtml: string; bodyText: string }> = {
    ...legacy,
  };

  try {
    const tenantId = await currentTenantId();
    if (tenantId && tenantId !== PLATFORM_TENANT) {
      const matrix = await getTenantTemplateMatrix(tenantId);
      for (const item of matrix) {
        const docType = TEMPLATE_ID_TO_DOCUMENT_EMAIL_TYPE[item.template.id];
        if (!docType) continue;
        // If either the platform master definition was updated by superadmin OR the tenant
        // saved an override in TenantTemplateConfig, surface it here.
        const def = item.effectiveDefinition;
        const subject =
          typeof def.subject === "string" && def.subject.trim()
            ? def.subject
            : defaultTemplateFor(docType).subject;
        const bodyText =
          typeof def.bodyText === "string" && def.bodyText.trim()
            ? def.bodyText
            : defaultTemplateFor(docType).bodyText;
        const bodyHtml =
          typeof def.bodyHtml === "string" && def.bodyHtml.trim()
            ? def.bodyHtml
            : plainTextToHtmlBody(bodyText);

        if (item.hasOverride || !out[docType]) {
          out[docType] = { subject, bodyHtml, bodyText };
        }
      }
    }
  } catch {
    // Graceful fallback when called outside a request or in isolated unit tests.
  }

  return out;
}

export async function saveCustomTemplate(
  documentType: string,
  template: { subject: string; bodyHtml: string; bodyText: string },
): Promise<void> {
  const all = await loadLegacyAppSettingTemplates();
  all[documentType] = template;
  await setAppSetting(TEMPLATES_KEY, JSON.stringify(all));

  const templateId =
    DOCUMENT_EMAIL_TYPE_TO_TEMPLATE_ID[documentType as DocumentEmailDocType];
  if (templateId) {
    try {
      const tenantId = await currentTenantId();
      if (tenantId && tenantId !== PLATFORM_TENANT) {
        await saveTenantTemplateOverride(tenantId, templateId, {
          documentType,
          subject: template.subject,
          bodyText: template.bodyText,
          bodyHtml: template.bodyHtml,
        });
      }
    } catch {
      // Keep AppSetting write authoritative if central table is unreachable in test mocks.
    }
  }
}

export async function resetCustomTemplate(documentType: DocumentEmailDocType): Promise<void> {
  const all = await loadLegacyAppSettingTemplates();
  delete all[documentType];
  await setAppSetting(TEMPLATES_KEY, JSON.stringify(all));

  const templateId = DOCUMENT_EMAIL_TYPE_TO_TEMPLATE_ID[documentType];
  if (templateId) {
    try {
      const tenantId = await currentTenantId();
      if (tenantId && tenantId !== PLATFORM_TENANT) {
        await resetTenantTemplateOverride(tenantId, templateId);
      }
    } catch {
      // Ignore in mocked test environments.
    }
  }
}

export type EffectiveDocumentEmailTemplateItem = DocumentEmailTemplate & {
  templateId: string;
  name: string;
  description: string;
  module: "sales" | "purchases";
  variables: string[];
  granted: boolean;
  /** Wording is owned by the platform (Lake City bill emails): shown, not editable by the company. */
  readOnly?: boolean;
  customized: boolean;
  defaultSubject: string;
  defaultBodyText: string;
};

/**
 * Returns all document email templates for a company tenant (resolved from
 * `PlatformTemplate` + `TenantTemplateConfig` + `document_email_templates_v1`).
 */
export async function loadEffectiveDocumentEmailTemplates(
  explicitTenantId?: string,
): Promise<EffectiveDocumentEmailTemplateItem[]> {
  const tenantId = explicitTenantId?.trim() || (await currentTenantId()) || "";
  const legacyCustom = await loadLegacyAppSettingTemplates();
  const matrix =
    tenantId && tenantId !== PLATFORM_TENANT
      ? await getTenantTemplateMatrix(tenantId)
      : [];
  const matrixByTplId = new Map(matrix.map((m) => [m.template.id, m]));

  const billItems: EffectiveDocumentEmailTemplateItem[] = BILL_EMAIL_TEMPLATE_IDS.flatMap((templateId): EffectiveDocumentEmailTemplateItem[] => {
    const resolved = matrixByTplId.get(templateId);
    if (!resolved || !resolved.granted) return [];
    const def = resolved.effectiveDefinition;
    const subject = typeof def.subject === "string" ? def.subject : "";
    const bodyText = typeof def.bodyText === "string" ? def.bodyText : "";
    return [
      {
        id: templateId,
        templateId,
        // Keyed by template id: these are picked by bill type, not by document type.
        documentType: templateId as DocumentEmailDocType,
        name: resolved.template.name,
        description: resolved.template.description,
        module: "sales",
        variables: resolved.template.variables,
        granted: true,
        readOnly: true,
        customized: false,
        subject,
        bodyText,
        bodyHtml: plainTextToHtmlBody(bodyText),
        defaultSubject: subject,
        defaultBodyText: bodyText,
      },
    ];
  });

  const documentItems = DEFAULT_EMAIL_TEMPLATES.map((defTpl): EffectiveDocumentEmailTemplateItem => {
    const templateId = DOCUMENT_EMAIL_TYPE_TO_TEMPLATE_ID[defTpl.documentType];
    const resolved = matrixByTplId.get(templateId);
    const masterDef = resolved?.template.definition ?? {};
    const defaultSubject =
      typeof masterDef.subject === "string" && masterDef.subject.trim()
        ? masterDef.subject
        : defTpl.subject;
    const defaultBodyText =
      typeof masterDef.bodyText === "string" && masterDef.bodyText.trim()
        ? masterDef.bodyText
        : defTpl.bodyText;

    const legacyEntry = legacyCustom[defTpl.documentType];
    const hasCentralOverride = Boolean(resolved?.hasOverride);
    const hasLegacyOverride = Boolean(
      legacyEntry &&
        (legacyEntry.subject !== defaultSubject ||
          legacyEntry.bodyText !== defaultBodyText),
    );

    const effDef = resolved?.effectiveDefinition ?? {};
    const subject = hasCentralOverride
      ? typeof effDef.subject === "string"
        ? effDef.subject
        : defaultSubject
      : legacyEntry?.subject || defaultSubject;
    const bodyText = hasCentralOverride
      ? typeof effDef.bodyText === "string"
        ? effDef.bodyText
        : defaultBodyText
      : legacyEntry?.bodyText || defaultBodyText;
    const bodyHtml = plainTextToHtmlBody(bodyText);

    return {
      id: templateId,
      templateId,
      documentType: defTpl.documentType,
      name: resolved?.template.name ?? defTpl.documentType,
      description: resolved?.template.description ?? "",
      module:
        resolved?.template.module === "purchases" ? "purchases" : "sales",
      variables: resolved?.template.variables ?? [],
      granted: resolved ? resolved.granted : true,
      customized: hasCentralOverride || hasLegacyOverride,
      subject,
      bodyText,
      bodyHtml,
      defaultSubject,
      defaultBodyText,
    };
  });
  return [...documentItems, ...billItems];
}

/**
 * Updates `document_email_templates_v1` AppSetting for an explicit tenant
 * (used when Superadmin saves a tenant template override from the control plane).
 */
export async function saveDocumentEmailTemplateForTenant(
  tenantId: string,
  documentType: DocumentEmailDocType,
  subject: string,
  bodyText: string,
): Promise<void> {
  const target = tenantId.trim();
  if (!target || target === PLATFORM_TENANT) return;
  const bodyHtml = plainTextToHtmlBody(bodyText);
  await runUnscoped(async () => {
    const existing = await db.appSetting.findFirst({
      where: { tenantId: target, key: TEMPLATES_KEY },
    });
    let current: Record<string, { subject: string; bodyHtml: string; bodyText: string }> = {};
    if (existing?.value) {
      try {
        current = JSON.parse(existing.value) as typeof current;
      } catch {
        current = {};
      }
    }
    current[documentType] = { subject, bodyHtml, bodyText };
    const value = JSON.stringify(current);
    if (existing) {
      await db.appSetting.update({ where: { id: existing.id }, data: { value } });
    } else {
      await db.appSetting.create({
        data: { tenantId: target, key: TEMPLATES_KEY, value },
      });
    }
  });
}

/**
 * Removes a document type entry from `document_email_templates_v1` for an explicit tenant
 * (used when Superadmin resets a tenant override back to the Platform Master default).
 */
export async function resetDocumentEmailTemplateForTenant(
  tenantId: string,
  documentType: DocumentEmailDocType,
): Promise<void> {
  const target = tenantId.trim();
  if (!target || target === PLATFORM_TENANT) return;
  await runUnscoped(async () => {
    const existing = await db.appSetting.findFirst({
      where: { tenantId: target, key: TEMPLATES_KEY },
    });
    if (!existing?.value) return;
    let current: Record<string, { subject: string; bodyHtml: string; bodyText: string }> = {};
    try {
      current = JSON.parse(existing.value) as typeof current;
    } catch {
      return;
    }
    if (!Object.prototype.hasOwnProperty.call(current, documentType)) return;
    delete current[documentType];
    await db.appSetting.update({
      where: { id: existing.id },
      data: { value: JSON.stringify(current) },
    });
  });
}
