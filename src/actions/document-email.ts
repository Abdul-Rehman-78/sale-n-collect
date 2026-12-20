"use server";

import { meterCpu } from "@/lib/cpu-meter";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { startPdfPrewarm } from "@/lib/document-email/pdf-prewarm";
import { requireSession } from "@/lib/auth/session";
import {
  buildLakeCityBillSendHtml,
  resolveGrantedBillEmailTemplateById,
} from "@/lib/document-email/bill-email";
import { composeDocumentEmailWithAi } from "@/lib/document-email/compose-ai";
import {
  buildDefaultEmailDraft,
  retryDocumentEmailLog,
  sendDocumentEmailNow,
} from "@/lib/document-email/send-document-email";
import {
  loadAutomationRules,
  saveAutomationRules,
  loadCustomTemplates,
  saveCustomTemplate,
  resetCustomTemplate,
} from "@/lib/document-email/settings-store";
import type { DocumentEmailDocType, EmailAutomationRule } from "@/lib/document-email/types";
import {
  latestEmailStatusForDocument,
  listEmailLogsForDocument,
} from "@/lib/document-email/queue";
import { loadCompanyMailDefaults } from "@/lib/email-center/company-defaults";
import { normalizeCcList, normalizeToList } from "@/lib/document-email/recipients";
import { sendCompanyEmail } from "@/lib/email-center/send";
import { toMailResult, type SendMailResult } from "@/lib/email/company-mail";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { currentTenantId, requireTenantId } from "@/lib/tenant-scope";

async function requireEmailPermission(action: "send" | "settings") {
  const { user, permissions } = await requireSessionPermissions();
  const key = (action === "settings" ? "settings.email.settings" : "settings.email.send") as PermissionKey;
  guardPermission(key, permissions);
  return user;
}

export async function getDocumentEmailDraft(documentType: string, documentId: string, templateChoice?: string) {
  await requireEmailPermission("send");
  return buildDefaultEmailDraft(documentType, documentId, undefined, templateChoice);
}

/** Called when the send dialog opens: renders the PDF in the background so Send does not wait for it. */
export async function prewarmDocumentEmailPdf(documentType: string, documentId: string): Promise<void> {
  await requireEmailPermission("send");
  const pending = await startPdfPrewarm(documentType, documentId);
  // after() keeps the render alive once the response is sent (a bare promise is frozen on serverless).
  if (pending) after(() => pending.pdf.then(() => undefined));
}

async function enhanceDocumentEmailWithAiImpl(documentType: string, documentId: string, templateChoice?: string) {
  const session = await requireEmailPermission("send");
  const tenantId = await currentTenantId();
  if (!tenantId) throw new Error("No company context.");
  const draft = await buildDefaultEmailDraft(documentType, documentId, undefined, templateChoice);
  const enhanced = await composeDocumentEmailWithAi({
    tenantId,
    documentSummary: `${documentType} ${draft.documentNumber} to ${draft.partyName}`,
    draftSubject: draft.subject,
    draftBody: draft.bodyText,
  });
  if (!enhanced) return draft;
  return {
    ...draft,
    subject: enhanced.subject,
    bodyText: enhanced.bodyText,
    bodyHtml: enhanced.bodyText.replace(/\n/g, "<br />\n"),
  };
}

async function sendDocumentEmailActionImpl(input: {
  documentType: string;
  documentId: string;
  to: string;
  /** CC list chosen in the compose dialog. When present it is final: default CC is not re-added. */
  ccList?: string[];
  fromEmail?: string;
  subject: string;
  bodyHtml: string;
  bodyText: string;
  /** Template chosen in the dialog: a bill template id, or "standard". Decides the email layout. */
  templateId?: string;
}) {
  const session = await requireEmailPermission("send");
  const { ccList, templateId, ...rest } = input;
  const billTemplate = templateId
    ? await resolveGrantedBillEmailTemplateById(await requireTenantId("Email"), templateId)
    : null;
  // The Lake City layout is built here from the text, so the email matches the preview.
  if (billTemplate) rest.bodyHtml = buildLakeCityBillSendHtml(rest.bodyText, rest.subject);
  const toChecked = normalizeToList(input.to);
  if (!toChecked.ok) return { ok: false, status: "skipped", message: toChecked.message };
  rest.to = toChecked.to.join(", ");
  let ccFields: { cc: string; ccExplicit: true } | Record<string, never> = {};
  if (ccList) {
    const checked = normalizeCcList(ccList, toChecked.to);
    if (!checked.ok) return { ok: false, status: "skipped", message: checked.message };
    ccFields = { cc: checked.cc.join(", "), ccExplicit: true };
  }
  const result = await sendDocumentEmailNow({
    ...rest,
    ...ccFields,
    userId: session.id,
    manualResend: true,
  });
  revalidatePath(`/docs/${input.documentType}`);
  return result;
}

/**
 * The company's default CC, for send dialogs outside the document editors (collections). Any
 * signed-in company user can read it: the dialog shows it before the email goes out.
 */
export async function getCompanyDefaultCc(): Promise<string[]> {
  await requireSession();
  const tenantId = await currentTenantId();
  if (!tenantId) return [];
  const defaults = await loadCompanyMailDefaults(tenantId);
  return [...(defaults?.defaultCc ?? [])];
}

export async function getDocumentEmailStatus(documentType: string, documentId: string) {
  await requireSession();
  return latestEmailStatusForDocument(documentType, documentId);
}

export async function getDocumentEmailLogs(documentType: string, documentId: string) {
  await requireEmailPermission("send");
  return listEmailLogsForDocument(documentType, documentId);
}

export async function retryFailedDocumentEmail(logId: string) {
  await requireEmailPermission("send");
  return retryDocumentEmailLog(logId);
}

export async function loadEmailAutomationRulesAction(): Promise<EmailAutomationRule[]> {
  await requireEmailPermission("settings");
  return loadAutomationRules();
}

export async function saveEmailAutomationRulesAction(rules: EmailAutomationRule[]) {
  await requireEmailPermission("settings");
  await saveAutomationRules(rules);
  return { ok: true };
}

export async function loadEmailTemplateAction(documentType: string) {
  await requireEmailPermission("settings");
  const custom = await loadCustomTemplates();
  return custom[documentType] ?? null;
}

export async function saveEmailTemplateAction(
  documentType: string,
  template: { subject: string; bodyHtml: string; bodyText: string }
) {
  await requireEmailPermission("settings");
  await saveCustomTemplate(documentType, template);
  revalidatePath("/settings/email");
  return { ok: true };
}

export async function resetEmailTemplateAction(documentType: DocumentEmailDocType) {
  await requireEmailPermission("settings");
  await resetCustomTemplate(documentType);
  revalidatePath("/settings/email");
  return { ok: true };
}

export async function sendTestEmailAction(to: string): Promise<SendMailResult> {
  const user = await requireEmailPermission("settings");
  const tenantId = await requireTenantId("Email settings");
  const result = await sendCompanyEmail({
    tenantId,
    lane: "manual",
    purpose: "test",
    to,
    subject: "Amekit Sales and Collect — test email",
    text: "This is a test message from your Amekit Sales and Collect email settings.",
    html: "<p>This is a test message from your <strong>Amekit Sales and Collect</strong> email settings.</p>",
    sentByUserId: user.id,
  });
  return toMailResult(result);
}

export async function sendDocumentEmailAction(...args: Parameters<typeof sendDocumentEmailActionImpl>): ReturnType<typeof sendDocumentEmailActionImpl> {
  return meterCpu("action:document-email.sendDocumentEmailAction", () => sendDocumentEmailActionImpl(...args));
}

export async function enhanceDocumentEmailWithAi(...args: Parameters<typeof enhanceDocumentEmailWithAiImpl>): ReturnType<typeof enhanceDocumentEmailWithAiImpl> {
  return meterCpu("action:document-email.enhanceDocumentEmailWithAi", () => enhanceDocumentEmailWithAiImpl(...args));
}
