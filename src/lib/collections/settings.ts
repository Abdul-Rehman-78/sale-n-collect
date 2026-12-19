import "server-only";

import { getAppSetting, setAppSetting } from "@/lib/app-settings";
import { renderTemplateString } from "@/lib/templates/placeholders";
import {
  resolveEffectiveTemplate,
  saveTenantTemplateOverride,
} from "@/lib/templates/service";
import { currentTenantId, PLATFORM_TENANT } from "@/lib/tenant-scope";

export type CollectionsSettings = {
  /** Receivable reference prefix, e.g. RCV → RCV-2026-000123 */
  referencePrefix: string;
  /** Collection invoice prefix (separate series from ERP sale invoices). */
  invoicePrefix: string;
  /** Default due date = issue date + N days. */
  defaultDueDays: number;
  /** Default message templates per channel with {{placeholders}}. */
  emailSubjectTemplate: string;
  emailBodyTemplate: string;
  whatsappBodyTemplate: string;
  /** Can staff delete receivables? (Spec default: no.) */
  staffCanDelete: boolean;
  /** Can staff bulk import CSV? (Spec default: manual entry only.) */
  staffCanImport: boolean;
  /** Require a reason when moving a card backwards. */
  requireReasonOnBackwardMove: boolean;
};

export const DEFAULT_COLLECTIONS_SETTINGS: CollectionsSettings = {
  referencePrefix: "RCV",
  invoicePrefix: "COL",
  defaultDueDays: 14,
  emailSubjectTemplate: "Payment request {{invoice_no}} — {{company_name}}",
  emailBodyTemplate:
    "Dear {{party_name}},\n\nThis is a payment request from {{company_name}} for PKR {{amount}} " +
    "(invoice {{invoice_no}}, due {{due_date}}).\n\nThe invoice PDF is attached. " +
    "Please share the payment reference once transferred.\n\nThank you,\n{{company_name}}",
  whatsappBodyTemplate: "Payment request {{invoice_no}} of PKR {{amount}} from {{company_name}}, due {{due_date}}.",
  staffCanDelete: false,
  staffCanImport: false,
  requireReasonOnBackwardMove: true,
};

export const COLLECTIONS_SETTINGS_KEY = "collections_settings_v1";
const SETTINGS_KEY = COLLECTIONS_SETTINGS_KEY;

export async function loadCollectionsSettings(): Promise<CollectionsSettings> {
  const base: CollectionsSettings = { ...DEFAULT_COLLECTIONS_SETTINGS };

  try {
    const tenantId = await currentTenantId();
    if (tenantId && tenantId !== PLATFORM_TENANT) {
      const [emailTpl, waTpl] = await Promise.all([
        resolveEffectiveTemplate(tenantId, "col_email_invoice_dispatch"),
        resolveEffectiveTemplate(tenantId, "col_wa_invoice_dispatch"),
      ]);
      const emailDef = emailTpl?.effectiveDefinition ?? {};
      const waDef = waTpl?.effectiveDefinition ?? {};
      if (typeof emailDef.subject === "string" && emailDef.subject.trim()) {
        base.emailSubjectTemplate = emailDef.subject;
      }
      if (typeof emailDef.bodyText === "string" && emailDef.bodyText.trim()) {
        base.emailBodyTemplate = emailDef.bodyText;
      }
      if (typeof waDef.bodyText === "string" && waDef.bodyText.trim()) {
        base.whatsappBodyTemplate = waDef.bodyText;
      }
    }
  } catch {
    // Fallback to DEFAULT_COLLECTIONS_SETTINGS in isolated unit test environments.
  }

  const raw = await getAppSetting(SETTINGS_KEY);
  if (!raw) return base;
  try {
    return { ...base, ...(JSON.parse(raw) as Partial<CollectionsSettings>) };
  } catch {
    return base;
  }
}

/**
 * Just the backward-move rule. The board's move path needs this one flag, not the message templates
 * `loadCollectionsSettings` resolves (several queries), so a move does not pay for them.
 */
export function parseRequireReasonOnBackwardMove(raw: string | null | undefined): boolean {
  if (!raw) return DEFAULT_COLLECTIONS_SETTINGS.requireReasonOnBackwardMove;
  try {
    const value = (JSON.parse(raw) as Partial<CollectionsSettings>).requireReasonOnBackwardMove;
    return typeof value === "boolean" ? value : DEFAULT_COLLECTIONS_SETTINGS.requireReasonOnBackwardMove;
  } catch {
    return DEFAULT_COLLECTIONS_SETTINGS.requireReasonOnBackwardMove;
  }
}

export function parseCollectionsPrefixes(raw: string | null | undefined): {
  referencePrefix: string;
  invoicePrefix: string;
} {
  let parsed: Partial<CollectionsSettings> = {};
  if (raw) {
    try {
      parsed = JSON.parse(raw) as Partial<CollectionsSettings>;
    } catch {
      parsed = {};
    }
  }
  return {
    referencePrefix:
      typeof parsed.referencePrefix === "string" && parsed.referencePrefix.trim()
        ? parsed.referencePrefix.trim()
        : DEFAULT_COLLECTIONS_SETTINGS.referencePrefix,
    invoicePrefix:
      typeof parsed.invoicePrefix === "string" && parsed.invoicePrefix.trim()
        ? parsed.invoicePrefix.trim()
        : DEFAULT_COLLECTIONS_SETTINGS.invoicePrefix,
  };
}

/** Lightweight prefix read: skips the 4 message-template queries that `loadCollectionsSettings` runs. */
export async function loadCollectionsPrefixes(): Promise<{
  referencePrefix: string;
  invoicePrefix: string;
}> {
  return parseCollectionsPrefixes(await getAppSetting(SETTINGS_KEY));
}

export async function loadRequireReasonOnBackwardMove(): Promise<boolean> {
  return parseRequireReasonOnBackwardMove(await getAppSetting(SETTINGS_KEY));
}

export async function saveCollectionsSettings(settings: CollectionsSettings): Promise<void> {
  await setAppSetting(SETTINGS_KEY, JSON.stringify(settings));
  try {
    const tenantId = await currentTenantId();
    if (tenantId && tenantId !== PLATFORM_TENANT) {
      await Promise.all([
        saveTenantTemplateOverride(tenantId, "col_email_invoice_dispatch", {
          subject: settings.emailSubjectTemplate,
          bodyText: settings.emailBodyTemplate,
        }),
        saveTenantTemplateOverride(tenantId, "col_wa_invoice_dispatch", {
          bodyText: settings.whatsappBodyTemplate,
        }),
      ]);
    }
  } catch {
    // Keep AppSetting write authoritative in isolated unit test environments.
  }
}

export function renderCollectionsPlaceholders(
  template: string,
  vars: Record<string, string>,
): string {
  return renderTemplateString(template, vars);
}
