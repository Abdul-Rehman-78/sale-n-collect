import "server-only";

import { cookies } from "next/headers";
import { getDocumentByRoute } from "@/actions/documents";
import { resolveCompanyForDocument } from "@/lib/company-context";
import {
  billEmailTemplateIdFor,
  buildLakeCityBillSendHtml,
  lakeCityBillLogoDataUrl,
  lakeCityBillLogoAttachment,
  listGrantedBillEmailTemplates,
  referencesLakeCityBillLogo,
} from "@/lib/document-email/bill-email";
import { LAKE_CITY_BILL_LOGO_CID } from "@/lib/document-email/lake-city-bill-shell";
import { buildTemplateContext } from "@/lib/document-email/context";
import { defaultTemplateFor } from "@/lib/document-email/defaults";
import { buildEmailEventKey } from "@/lib/document-email/idempotency";
import {
  omitEmptyLines,
  plainTextToEmailHtml,
  renderTemplateBodyText,
  renderTemplateHtml,
  renderTemplateString,
} from "@/lib/document-email/placeholders";
import { parseRecipientList, resolvePrimaryRecipient } from "@/lib/document-email/recipients";
import { partyEmailList } from "@/lib/party-emails";
import type { DocumentFollowupEmailPackage } from "@/lib/document-email/followup-shell/types";
import {
  brandedSendResultFromLog,
  computeNextBackoffMs,
  createEmailLogRow,
  findEmailLogByEventKey,
  updateEmailLogStatus,
} from "@/lib/document-email/queue";
import { sendCompanyEmail } from "@/lib/email-center/send";
import {
  toEmailAttachments,
  type SendMailAttachment,
} from "@/lib/email/company-mail";
import { resolveCompanySendIdentity } from "@/lib/email/company-send-identity";
import {
  loadCustomTemplates,
  loadTenantEmailSettings,
} from "@/lib/document-email/settings-store";
import { buildSmartEmailSubject } from "@/lib/document-email/subject";
import type { DocumentEmailDocType, TenantEmailSettings } from "@/lib/document-email/types";
import { db } from "@/lib/db";
import { SESSION_COOKIE } from "@/lib/auth/session";
import { LOCALE_COOKIE } from "@/lib/i18n/locale";
import { buildPrintFileName } from "@/lib/document-print";
import { documentInvoiceHtmlHref, documentPrintEmbedHref, usesInvoiceTemplateBundle } from "@/lib/document-routes";
import { renderUtilityBillPdf } from "@/lib/invoice-templates/utility-bill/pdf";
import { appBaseUrlFromRequest } from "@/lib/app-base-url";
import { renderInvoicePdfWithChromium } from "@/lib/invoice-pdf-chromium";
import { systemPrintSessionCookie } from "@/lib/auth/system-print-session";
import { currentSystemActor } from "@/lib/system-context";
import { requireTenantId } from "@/lib/tenant-scope";
import { takePrewarmedPdf } from "@/lib/document-email/pdf-prewarm";

export type SendDocumentEmailInput = {
  documentType: string;
  documentId: string;
  to: string;
  cc?: string;
  bcc?: string;
  /** The CC was chosen by the sender in a dialog, so the company default CC is not added again. */
  ccExplicit?: boolean;
  /** Teammate From picked in the compose dialog. Ignored unless it differs from the company identity. */
  fromEmail?: string;
  subject: string;
  bodyHtml: string;
  bodyText: string;
  userId: string;
  manualResend?: boolean;
  /** Quota lane. Defaults to manual; the recurring scheduler passes automation. */
  lane?: DocumentEmailLane;
  /** Overrides the generated event key. Scheduled sends pass one key per attempt for idempotency. */
  eventKey?: string;
  /** Who is recorded as the sender in the log. Defaults to "manual". */
  sentByLabel?: string;
};

/** Lanes a document email can travel on. Retries from the queue run as automation. */
export type DocumentEmailLane = "manual" | "automation";

const MIN_INVOICE_PDF_BYTES = 2_000;

/**
 * Returns the teammate From to pass to the gateway, or undefined when the company identity
 * should apply. The company's own From (or the platform From) is never passed as an override.
 */
export function teammateFromOverride(candidate: string | undefined, companyFrom: string): string | undefined {
  const value = candidate?.trim() ?? "";
  if (!value || !value.includes("@")) return undefined;
  if (value.toLowerCase() === companyFrom.trim().toLowerCase()) return undefined;
  return value;
}

/** Idempotency key per log row and attempt: a replay of the same attempt returns the original result, a retry is a new send. */
export function documentEmailIdempotencyKey(logId: string, attemptNumber: number): string {
  return `document-email:${logId}:${attemptNumber}`;
}

export async function loadDocumentPdfAttachment(
  documentType: string,
  doc: { id: string; number: string; invoiceTemplateId?: string | null },
  partyName: string,
) {
  // A scheduled run has no browser cookie. It renders with a cookie signed for an admin of the same company.
  const system = currentSystemActor();
  const jar = system ? null : await cookies();
  const sessionRaw = system
    ? await systemPrintSessionCookie(system.tenantId)
    : jar?.get(SESSION_COOKIE)?.value;
  if (!sessionRaw) {
    console.error("[document-email] Invoice PDF skipped: missing session cookie");
    return null;
  }
  const baseUrl = appBaseUrlFromRequest();
  const printUrl = `${baseUrl}${documentPrintEmbedHref(documentType, doc)}`;
  try {
    const localeRaw = jar?.get(LOCALE_COOKIE)?.value;
    let pdf: Buffer | null;
    if (usesInvoiceTemplateBundle(doc)) {
      const rendered = await renderUtilityBillPdf(
        `${baseUrl}${documentInvoiceHtmlHref(documentType, doc)}`,
        sessionRaw,
        localeRaw,
      );
      if (!rendered.ok) {
        console.error("[document-email] Bill PDF rejected", rendered.message);
        return null;
      }
      pdf = rendered.pdf;
    } else {
      pdf = await renderInvoicePdfWithChromium(printUrl, sessionRaw, localeRaw);
    }
    if (!pdf?.length || pdf.length < MIN_INVOICE_PDF_BYTES) {
      console.error("[document-email] Invoice PDF render too small", pdf?.length ?? 0);
      return null;
    }
    const fileName = `${buildPrintFileName(doc.number || "Document", partyName)}.pdf`;
    return {
      filename: fileName,
      content: Buffer.from(pdf),
      contentType: "application/pdf",
    };
  } catch (error) {
    console.error(
      "[document-email] Invoice PDF generation failed",
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}

export async function sendDocumentEmailNow(input: SendDocumentEmailInput): Promise<{
  ok: boolean;
  status: string;
  message: string;
  logId?: string;
}> {
  const eventKey =
    input.eventKey ??
    buildEmailEventKey({
      trigger: "manual",
      manualResend: input.manualResend ?? true,
      userId: input.userId,
    });
  const sentByLabel = input.sentByLabel ?? "manual";
  const lane = input.lane ?? "manual";
  const tenantId = await requireTenantId("DocumentEmailLog");

  const resolved = resolvePrimaryRecipient(null, input.to);
  if (resolved.skipped) {
    const log = await createEmailLogRow({
      documentType: input.documentType,
      documentId: input.documentId,
      eventKey,
      recipientTo: "",
      recipientCc: "",
      recipientBcc: "",
      fromEmail: input.fromEmail ?? "",
      subject: input.subject,
      status: "skipped",
      errorMessage: resolved.reason ?? "Skipped – no email",
      sentByUserId: input.userId,
      sentByLabel,
    });
    return { ok: false, status: "skipped", message: resolved.reason ?? "Skipped – no email", logId: log?.id };
  }

  const [settings, identity] = await Promise.all([
    loadTenantEmailSettings(),
    resolveCompanySendIdentity({ tenantId }),
  ]);
  const fromOverride = teammateFromOverride(input.fromEmail, identity.from);

  const log = await createEmailLogRow({
    documentType: input.documentType,
    documentId: input.documentId,
    eventKey,
    recipientTo: resolved.to.join(", "),
    recipientCc: input.ccExplicit ? (input.cc ?? "") : (input.cc ?? settings.defaultCc),
    recipientBcc: input.bcc ?? settings.defaultBcc,
    fromEmail: fromOverride ?? identity.from,
    subject: input.subject,
    status: "queued",
    sentByUserId: input.userId,
    sentByLabel,
    bodyHtml: input.bodyHtml,
    bodyText: input.bodyText,
  });

  if (!log) {
    return { ok: false, status: "skipped", message: "This document was already emailed for this event." };
  }

  const delivery = await deliverDocumentEmail({
    tenantId,
    lane,
    sentByUserId: input.userId,
    fromOverride,
    logId: log.id,
    documentType: input.documentType,
    documentId: input.documentId,
    to: resolved.to,
    cc: input.ccExplicit ? (input.cc ?? "") : (input.cc ?? settings.defaultCc),
    ccExplicit: input.ccExplicit,
    bcc: input.bcc ?? settings.defaultBcc,
    subject: input.subject,
    bodyHtml: input.bodyHtml,
    bodyText: input.bodyText,
    attemptsBase: 0,
  });
  return { ...delivery, logId: log.id };
}

export type SendBrandedDocumentEmailPreload = {
  doc: { id: string; number: string; partyId?: string | null };
  partyName?: string;
  settings?: TenantEmailSettings;
  pdfAttachment?: { filename: string; content: Buffer } | null;
};

export async function sendBrandedDocumentEmailNow(input: {
  tenantId: string;
  userId: string;
  eventKey: string;
  documentType: string;
  documentId: string;
  to: string;
  cc: string;
  /** Default true: the dialog chose the CC. */
  ccExplicit?: boolean;
  bcc: string;
  fromLogEmail: string;
  emailPackage: DocumentFollowupEmailPackage;
  preload?: SendBrandedDocumentEmailPreload;
}): Promise<{ ok: boolean; message: string; logId?: string }> {
  const doc =
    input.preload?.doc ??
    (await getDocumentByRoute(input.documentType, input.documentId));
  if (!doc) {
    return { ok: false, message: "Document not found." };
  }

  const resolved = resolvePrimaryRecipient(null, input.to);
  if (resolved.skipped) {
    return { ok: false, message: resolved.reason ?? "Skipped – no email" };
  }

  const existingBeforeSend = await findEmailLogByEventKey({
    documentType: input.documentType,
    documentId: input.documentId,
    eventKey: input.eventKey,
  });
  if (existingBeforeSend) {
    const replay = brandedSendResultFromLog(existingBeforeSend);
    return { ok: replay.ok, message: replay.message, logId: replay.logId };
  }

  const pkg = input.emailPackage;
  const log = await createEmailLogRow({
    documentType: input.documentType,
    documentId: input.documentId,
    eventKey: input.eventKey,
    recipientTo: resolved.to.join(", "),
    recipientCc: input.cc,
    recipientBcc: input.bcc,
    fromEmail: input.fromLogEmail,
    subject: pkg.subject,
    status: "queued",
    sentByUserId: input.userId,
    sentByLabel: "manual",
    bodyHtml: pkg.html || null,
    bodyText: pkg.text,
  });

  if (!log) {
    const existing = await findEmailLogByEventKey({
      documentType: input.documentType,
      documentId: input.documentId,
      eventKey: input.eventKey,
    });
    if (existing) {
      const replay = brandedSendResultFromLog(existing);
      return { ok: replay.ok, message: replay.message, logId: replay.logId };
    }
    return { ok: false, message: "This document was already emailed for this event." };
  }

  const delivery = await deliverDocumentEmail({
    tenantId: input.tenantId,
    lane: "manual",
    sentByUserId: input.userId,
    logId: log.id,
    documentType: input.documentType,
    documentId: input.documentId,
    to: resolved.to,
    cc: input.cc,
    ccExplicit: input.ccExplicit ?? true,
    bcc: input.bcc,
    subject: pkg.subject,
    bodyHtml: pkg.html,
    bodyText: pkg.text,
    inlineAttachments: pkg.attachments,
    attemptsBase: 0,
    doc: input.preload?.doc ?? { id: doc.id, number: doc.number, partyId: doc.partyId },
    partyName: input.preload?.partyName,
    settings: input.preload?.settings,
    pdfAttachment: input.preload?.pdfAttachment,
  });
  return { ok: delivery.ok, message: delivery.message, logId: log.id };
}

/**
 * Sends one document email through the gateway and settles the domain log row.
 * The gateway owns From, Reply-To, suppression and quota. This function owns the
 * DocumentEmailLog state (status, attempts, backoff) and links the ledger id.
 */
export async function deliverDocumentEmail(input: {
  tenantId: string;
  lane: DocumentEmailLane;
  sentByUserId?: string;
  /** Teammate From only. Leave undefined to use the company identity. */
  fromOverride?: string;
  logId: string;
  documentType: string;
  documentId: string;
  to: string[];
  cc?: string;
  /** Skip the company default CC in the gateway: `cc` is already the final list. */
  ccExplicit?: boolean;
  bcc?: string;
  subject: string;
  bodyHtml: string;
  bodyText: string;
  inlineAttachments?: SendMailAttachment[];
  attemptsBase?: number;
  doc?: { id: string; number: string; partyId?: string | null };
  partyName?: string;
  settings?: TenantEmailSettings;
  pdfAttachment?: { filename: string; content: Buffer } | null;
}): Promise<{ ok: boolean; status: string; message: string }> {
  const settings = input.settings ?? (await loadTenantEmailSettings());

  let doc = input.doc;
  if (!doc) {
    const loaded = await getDocumentByRoute(input.documentType, input.documentId);
    if (!loaded) {
      await updateEmailLogStatus(input.logId, { status: "failed", errorMessage: "Document not found" });
      return { ok: false, status: "failed", message: "Document not found" };
    }
    doc = loaded;
  }

  let partyName = input.partyName;
  if (partyName === undefined) {
    const party = doc.partyId ? await db.party.findFirst({ where: { id: doc.partyId } }) : null;
    partyName = party?.name ?? "";
  }

  let attachment = input.pdfAttachment ?? null;
  if (!attachment) {
    // The dialog renders the PDF while it is open; reuse it when the document has not changed since.
    attachment =
      (await takePrewarmedPdf(input.tenantId, input.documentType, doc as { id: string; updatedAt?: string | null })) ??
      (await loadDocumentPdfAttachment(input.documentType, doc, partyName));
  }
  const attemptNumber = (input.attemptsBase ?? 0) + 1;

  const mailAttachments: SendMailAttachment[] = [...(input.inlineAttachments ?? [])];
  // The Lake City bill email shows its logo as an inline cid: image. Attach it whenever the HTML uses it,
  // so a retry from the stored HTML carries the logo too.
  if (
    referencesLakeCityBillLogo(input.bodyHtml) &&
    !mailAttachments.some((item) => item.contentId === LAKE_CITY_BILL_LOGO_CID)
  ) {
    mailAttachments.push(await lakeCityBillLogoAttachment());
  }
  if (attachment) {
    mailAttachments.push(attachment);
  }

  const result = await sendCompanyEmail({
    tenantId: input.tenantId,
    lane: input.lane,
    purpose: "document",
    to: input.to,
    // Company default CC and BCC are added by the gateway, once, for every company send.
    cc: parseRecipientList(input.cc ?? ""),
    ccMode: input.ccExplicit ? "explicit" : "defaults",
    bcc: parseRecipientList(input.bcc ?? ""),
    subject: input.subject,
    text: input.bodyText,
    html: input.bodyHtml,
    attachments: toEmailAttachments(mailAttachments),
    fromOverride: input.fromOverride,
    domain: { domainType: input.documentType, domainId: doc.id },
    idempotencyKey: documentEmailIdempotencyKey(input.logId, attemptNumber),
    sentByUserId: input.sentByUserId,
  });

  if (result.ok) {
    const skippedNote = result.droppedSuppressed?.length
      ? `Not sent to suppressed address: ${result.droppedSuppressed.join(", ")}.`
      : "";
    await updateEmailLogStatus(input.logId, {
      status: "sent",
      providerMessageId: result.providerMessageId,
      emailMessageId: result.messageId,
      sentAt: new Date().toISOString(),
      attempts: attemptNumber,
      errorMessage: [attachment ? "" : "Sent without PDF attachment (generation failed).", skippedNote].filter(Boolean).join(" "),
      nextAttemptAt: null,
    });
    return {
      ok: true,
      status: "sent",
      message: `${attachment ? "Email sent with PDF attachment." : "Email sent (PDF could not be attached)."}${skippedNote ? ` ${skippedNote}` : ""}`,
    };
  }

  await updateEmailLogStatus(input.logId, {
    status: "failed",
    errorMessage: result.message,
    emailMessageId: result.messageId ?? "",
    attempts: attemptNumber,
    nextAttemptAt: new Date(Date.now() + computeNextBackoffMs(attemptNumber)).toISOString(),
  });
  return { ok: false, status: "failed", message: result.message };
}

/**
 * Re-sends a failed or queued log row. A user clicking retry is the manual lane; the
 * queue processor passes "automation".
 */
export async function retryDocumentEmailLog(
  logId: string,
  lane: DocumentEmailLane = "manual",
): Promise<{ ok: boolean; message: string }> {
  const log = await db.documentEmailLog.findFirst({ where: { id: logId } });
  if (!log) throw new Error("Email log not found.");
  if (log.status !== "failed" && log.status !== "queued") {
    throw new Error("Only failed or queued emails can be retried.");
  }
  if (log.attempts >= log.maxAttempts) {
    throw new Error("Maximum retry attempts reached.");
  }

  const storedHtml = log.bodyHtml;
  const storedText = log.bodyText;
  const draft =
    storedHtml != null || storedText != null
      ? null
      : await buildDefaultEmailDraft(log.documentType, log.documentId, log.tenantId);
  const to = parseRecipientList(log.recipientTo);
  const recipients = to.length > 0 ? to : parseRecipientList(draft?.to ?? "");
  if (recipients.length === 0) {
    await updateEmailLogStatus(logId, {
      status: "skipped",
      errorMessage: "Skipped – no email",
    });
    return { ok: false, message: "Skipped – no email" };
  }

  const bodyHtml = storedHtml != null ? storedHtml : draft!.bodyHtml;
  const bodyText = storedText != null ? storedText : draft!.bodyText;
  const identity = await resolveCompanySendIdentity({ tenantId: log.tenantId });
  const fromOverride = teammateFromOverride(log.fromEmail, identity.from);
  const subject = log.subject || draft?.subject || "";

  await updateEmailLogStatus(logId, { status: "queued", errorMessage: "" });
  const result = await deliverDocumentEmail({
    tenantId: log.tenantId,
    lane,
    sentByUserId: log.sentByUserId ?? undefined,
    fromOverride,
    logId,
    documentType: log.documentType,
    documentId: log.documentId,
    to: recipients,
    // The log row holds the CC that was chosen for this email, so a retry repeats it as is.
    cc: log.recipientCc,
    ccExplicit: true,
    bcc: log.recipientBcc,
    subject,
    bodyHtml,
    bodyText,
    attemptsBase: log.attempts,
  });
  return { ok: result.ok, message: result.message };
}

export async function processDocumentEmailQueue(limit = 10): Promise<number> {
  const now = new Date().toISOString();
  const due = await db.documentEmailLog.findMany({
    where: { status: "failed" },
    orderBy: { nextAttemptAt: "asc" },
    take: limit * 3,
  });
  let processed = 0;
  for (const row of due) {
    if (processed >= limit) break;
    if (row.attempts >= row.maxAttempts) continue;
    if (row.nextAttemptAt && row.nextAttemptAt > now) continue;
    await retryDocumentEmailLog(row.id, "automation");
    processed += 1;
  }
  return processed;
}

/** Template choice in the send dialog: "standard" is the normal invoice wording, otherwise a bill template id. */
export const STANDARD_EMAIL_TEMPLATE = "standard";

export async function buildDefaultEmailDraft(
  documentType: string,
  documentId: string,
  tenantId?: string,
  /** undefined picks by bill type; "standard" forces the normal wording; a bill template id forces that one. */
  templateChoice?: string,
) {
  const isInvoice = documentType === "sale_invoice";
  // Everything that does not depend on the document starts now, so the dialog does not wait on a chain of
  // database round trips.
  const settingsPromise = loadTenantEmailSettings();
  const customPromise = loadCustomTemplates();
  const tenantPromise = tenantId ? Promise.resolve(tenantId) : requireTenantId("Document");
  const grantedPromise = isInvoice
    ? tenantPromise.then((id) => listGrantedBillEmailTemplates(id))
    : Promise.resolve([]);

  const doc = await getDocumentByRoute(documentType, documentId);
  if (!doc) throw new Error("Document not found.");
  const [company, party, lines] = await Promise.all([
    resolveCompanyForDocument(doc),
    doc.partyId ? db.party.findFirst({ where: { id: doc.partyId } }) : Promise.resolve(null),
    db.documentLine.findMany({ where: { documentId: doc.id } }),
  ]);
  if (!company) throw new Error("Company not found.");
  const [settings, custom, resolvedTenantId, granted] = await Promise.all([
    settingsPromise,
    customPromise,
    tenantPromise,
    grantedPromise,
  ]);
  // A granted Lake City electricity or rental bill template replaces the sale invoice wording for that bill.
  const chosenId =
    templateChoice === STANDARD_EMAIL_TEMPLATE ? null : templateChoice || billEmailTemplateIdFor(doc.invoiceTemplateId);
  const billTemplate = isInvoice && chosenId ? (granted.find((item) => item.templateId === chosenId) ?? null) : null;
  const templateOptions = granted;
  const identityPromise = resolveCompanySendIdentity({ tenantId: resolvedTenantId, companyName: company.name });
  const base = billTemplate
    ? { subject: billTemplate.subject, bodyText: billTemplate.bodyText, bodyHtml: "" }
    : (custom[documentType] ?? defaultTemplateFor(documentType as DocumentEmailDocType));

  const ctx = buildTemplateContext({
    company,
    party,
    doc,
    lines,
    // Lake City bill wording already carries the company name, so no company-name fallback there.
    signature: billTemplate ? settings.signature : settings.signature || company.name,
    bankDetails: settings.bankDetails,
  });

  const subjectFromTemplate = omitEmptyLines(renderTemplateString(base.subject, ctx));
  const subject =
    !billTemplate && (documentType === "sale_invoice" || documentType === "sale_invoice_nontax")
      ? buildSmartEmailSubject(ctx, doc)
      : subjectFromTemplate;
  const bodyText = omitEmptyLines(renderTemplateBodyText(base.bodyText, ctx));
  const htmlTemplate = base.bodyHtml.replace(/\{\{items_table\}\}/g, ctx.items_table ?? "");
  const renderedHtml = renderTemplateHtml(htmlTemplate, ctx);
  const bodyHtml = billTemplate
    ? buildLakeCityBillSendHtml(bodyText, subject)
    : renderedHtml.includes("<table")
      ? renderedHtml
      : plainTextToEmailHtml(bodyText);

  const identity = await identityPromise;

  return {
    to: partyEmailList(party).join(", "),
    /** The client's saved addresses as a list, for the recipient checklist. */
    toOptions: partyEmailList(party),
    /** Company default CC, for the send dialog to pre-fill. */
    defaultCc: parseRecipientList(settings.defaultCc),
    fromEmail: identity.from,
    replyTo: identity.replyTo,
    subject,
    bodyHtml,
    bodyText,
    partyName: party?.name ?? "",
    documentNumber: doc.number,
    totalFormatted: ctx.total_amount ?? "",
    /** The template in use: a bill template id, or "standard". */
    templateId: billTemplate?.templateId ?? STANDARD_EMAIL_TEMPLATE,
    /** Bill templates granted to the company, offered next to the standard wording (sale invoices only). */
    /** Logo for the in-dialog preview; sent as a data URL because the preview frame has no session. */
    logoDataUrl: templateOptions.length ? await lakeCityBillLogoDataUrl() : "",
    templateOptions: templateOptions.map((item) => ({ id: item.templateId, name: item.name ?? item.templateId })),
  };
}
