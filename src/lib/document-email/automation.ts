import "server-only";

import { buildDefaultEmailDraft, deliverDocumentEmail } from "@/lib/document-email/send-document-email";
import { buildEmailEventKey } from "@/lib/document-email/idempotency";
import { createEmailLogRow } from "@/lib/document-email/queue";
import { resolvePrimaryRecipient } from "@/lib/document-email/recipients";
import { loadAutomationRules, loadTenantEmailSettings } from "@/lib/document-email/settings-store";
import type { DocumentEmailDocType, EmailAutomationTrigger } from "@/lib/document-email/types";
import { db } from "@/lib/db";
import { getDocumentByRoute } from "@/actions/documents";
import { requireTenantId } from "@/lib/tenant-scope";

export async function maybeEnqueueDocumentEmail(params: {
  documentType: string;
  documentId: string;
  trigger: EmailAutomationTrigger;
}): Promise<void> {
  const rules = await loadAutomationRules();
  const rule = rules.find(
    (r) => r.documentType === params.documentType && r.enabled && r.trigger === params.trigger
  );
  if (!rule || rule.trigger === "manual_only") return;

  await sendAutomatedDocumentEmail({
    documentType: params.documentType as DocumentEmailDocType,
    documentId: params.documentId,
    trigger: params.trigger,
  });
}

/** Automatic send on post or FBR fiscalize. Automation lane: quota-governed, never falls back to the platform. */
export async function sendAutomatedDocumentEmail(params: {
  documentType: DocumentEmailDocType;
  documentId: string;
  trigger: EmailAutomationTrigger;
}): Promise<void> {
  const doc = await getDocumentByRoute(params.documentType, params.documentId);
  if (!doc) return;

  const tenantId = await requireTenantId("DocumentEmailLog");
  const party = doc.partyId ? await db.party.findFirst({ where: { id: doc.partyId } }) : null;
  const draft = await buildDefaultEmailDraft(params.documentType, doc.id, tenantId);
  const resolved = resolvePrimaryRecipient(party?.email, draft.to);

  const eventKey = buildEmailEventKey({ trigger: params.trigger });
  const settings = await loadTenantEmailSettings();

  if (resolved.skipped) {
    await createEmailLogRow({
      documentType: params.documentType,
      documentId: doc.id,
      eventKey,
      recipientTo: "",
      recipientCc: settings.defaultCc,
      recipientBcc: settings.defaultBcc,
      fromEmail: draft.fromEmail,
      subject: draft.subject,
      status: "skipped",
      errorMessage: resolved.reason ?? "Skipped – no email",
      sentByUserId: null,
      sentByLabel: "automation",
      bodyHtml: draft.bodyHtml,
      bodyText: draft.bodyText,
    });
    return;
  }

  const log = await createEmailLogRow({
    documentType: params.documentType,
    documentId: doc.id,
    eventKey,
    recipientTo: resolved.to.join(", "),
    recipientCc: settings.defaultCc,
    recipientBcc: settings.defaultBcc,
    fromEmail: draft.fromEmail,
    subject: draft.subject,
    status: "queued",
    sentByUserId: null,
    sentByLabel: "automation",
    bodyHtml: draft.bodyHtml,
    bodyText: draft.bodyText,
  });
  if (!log) return;

  await deliverDocumentEmail({
    tenantId,
    lane: "automation",
    logId: log.id,
    documentType: params.documentType,
    documentId: doc.id,
    to: resolved.to,
    cc: settings.defaultCc,
    bcc: settings.defaultBcc,
    subject: draft.subject,
    bodyHtml: draft.bodyHtml,
    bodyText: draft.bodyText,
  });
}
