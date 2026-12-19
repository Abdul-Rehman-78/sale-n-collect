import "server-only";

import { db } from "@/lib/db";
import { isDuplicateSendError } from "@/lib/document-email/idempotency";
import type { DocumentEmailStatus } from "@/lib/document-email/types";
import { requireTenantId } from "@/lib/tenant-scope";

export type DocumentEmailLogRow = {
  id: string;
  tenantId: string;
  documentType: string;
  documentId: string;
  eventKey: string;
  recipientTo: string;
  recipientCc: string;
  recipientBcc: string;
  fromEmail: string;
  subject: string;
  status: DocumentEmailStatus;
  errorMessage: string;
  attempts: number;
  maxAttempts: number;
  providerMessageId: string;
  sentByUserId: string | null;
  sentByLabel: string;
  createdAt: string;
  updatedAt: string;
  sentAt: string | null;
  nextAttemptAt: string | null;
  bodyHtml: string | null;
  bodyText: string | null;
  /** Id of the email ledger row (EmailMessage.id) that carried this send. Empty until sent. */
  emailMessageId?: string;
};

export async function createEmailLogRow(input: {
  documentType: string;
  documentId: string;
  eventKey: string;
  recipientTo: string;
  recipientCc: string;
  recipientBcc: string;
  fromEmail: string;
  subject: string;
  status: DocumentEmailStatus;
  errorMessage?: string;
  sentByUserId?: string | null;
  sentByLabel: string;
  bodyHtml?: string | null;
  bodyText?: string | null;
}): Promise<DocumentEmailLogRow | null> {
  const tenantId = await requireTenantId("DocumentEmailLog");
  const now = new Date().toISOString();
  const row = {
    documentType: input.documentType,
    documentId: input.documentId,
    eventKey: input.eventKey,
    recipientTo: input.recipientTo,
    recipientCc: input.recipientCc,
    recipientBcc: input.recipientBcc,
    fromEmail: input.fromEmail,
    subject: input.subject,
    status: input.status,
    errorMessage: input.errorMessage ?? "",
    attempts: 0,
    maxAttempts: 5,
    providerMessageId: "",
    sentByUserId: input.sentByUserId ?? null,
    sentByLabel: input.sentByLabel,
    createdAt: now,
    updatedAt: now,
    sentAt: null as string | null,
    nextAttemptAt: input.status === "queued" ? now : null,
    bodyHtml: input.bodyHtml ?? null,
    bodyText: input.bodyText ?? null,
  };

  try {
    const created = await db.documentEmailLog.create({ data: row });
    return created as DocumentEmailLogRow;
  } catch (error) {
    if (isDuplicateSendError(error instanceof Error ? error.message : String(error))) {
      return null;
    }
    throw error;
  }
}

export async function findEmailLogByEventKey(input: {
  documentType: string;
  documentId: string;
  eventKey: string;
}): Promise<DocumentEmailLogRow | null> {
  const tenantId = await requireTenantId("DocumentEmailLog");
  const row = await db.documentEmailLog.findFirst({
    where: {
      tenantId,
      documentType: input.documentType,
      documentId: input.documentId,
      eventKey: input.eventKey,
    },
  });
  return (row as DocumentEmailLogRow | undefined) ?? null;
}

export function brandedSendResultFromLog(log: DocumentEmailLogRow): {
  ok: boolean;
  message: string;
  logId: string;
} {
  if (log.status === "sent") {
    const withoutPdf =
      log.errorMessage === "Sent without PDF attachment (generation failed).";
    return {
      ok: true,
      message: withoutPdf
        ? "Email sent (PDF could not be attached)."
        : "Email sent with PDF attachment.",
      logId: log.id,
    };
  }
  if (log.status === "skipped") {
    return { ok: false, message: log.errorMessage || "Skipped – no email", logId: log.id };
  }
  if (log.status === "failed") {
    return { ok: false, message: log.errorMessage || "Email could not be sent.", logId: log.id };
  }
  return { ok: false, message: "This email is already being sent.", logId: log.id };
}

export async function updateEmailLogStatus(
  id: string,
  patch: Partial<{
    status: DocumentEmailStatus;
    errorMessage: string;
    attempts: number;
    providerMessageId: string;
    emailMessageId: string;
    sentAt: string | null;
    nextAttemptAt: string | null;
  }>
): Promise<void> {
  await db.documentEmailLog.update({
    where: { id },
    data: { ...patch, updatedAt: new Date().toISOString() },
  });
}

export async function listEmailLogsForDocument(documentType: string, documentId: string) {
  return db.documentEmailLog.findMany({
    where: { documentType, documentId },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
}

export async function latestEmailStatusForDocument(
  documentType: string,
  documentId: string
): Promise<DocumentEmailStatus | "not_sent"> {
  const rows = await db.documentEmailLog.findMany({
    where: { documentType, documentId },
    orderBy: { createdAt: "desc" },
    take: 1,
  });
  const row = rows[0] as DocumentEmailLogRow | undefined;
  if (!row) return "not_sent";
  return row.status;
}

export function computeNextBackoffMs(attempts: number): number {
  const base = 60_000;
  return Math.min(base * 2 ** attempts, 60 * 60 * 1000);
}
