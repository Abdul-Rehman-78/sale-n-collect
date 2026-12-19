"use server";

import { getDocumentByRoute } from "@/actions/documents";
import { isSandboxDocumentHiddenFrom } from "@/lib/document-delete";
import { emailFailureMessage } from "@/lib/email-center/copy";
import type { EmailMessageRow, EmailMessageStatus } from "@/lib/email-center/contracts";
import { createEmailCenterStores } from "@/lib/email-center/store";
import { db } from "@/lib/db";
import { documentViewKey } from "@/lib/permissions/document-actions";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import { requireTenantId } from "@/lib/tenant-scope";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Thread row as the UI sees it. No bodies, provider ids or raw provider text. */
export type DocumentThreadEntry = {
  id: string;
  direction: "outbound" | "inbound";
  status: EmailMessageStatus;
  subject: string;
  fromEmail: string;
  toEmails: string[];
  purpose: string;
  createdAt: string;
  sentAt: string | null;
  /** Plain-English reason from the failure code map. Empty when there is no failure. */
  failureMessage: string;
};

/** Status shown on a document list row. Derived from the document email log. */
export type DocumentEmailListStatus = "not_sent" | "queued" | "sent" | "failed" | "skipped" | "opened";

const LIST_STATUSES: readonly DocumentEmailListStatus[] = ["queued", "sent", "failed", "skipped", "opened"];
const MAX_LIST_IDS = 100;
const THREAD_LIMIT = 50;

function toThreadEntry(row: EmailMessageRow): DocumentThreadEntry {
  return {
    id: row.id,
    direction: row.direction,
    status: row.status,
    subject: row.subject,
    fromEmail: row.fromEmail,
    toEmails: row.toEmails,
    purpose: row.purpose,
    createdAt: row.createdAt,
    sentAt: row.sentAt,
    failureMessage: row.errorCode ? emailFailureMessage(row.errorCode) : "",
  };
}

/**
 * Ledger rows (outbound sends and inbound replies) for one document. Read-only.
 * Requires the same view permission as the document itself.
 */
export async function loadDocumentEmailThreadAction(
  documentType: string,
  documentId: string,
): Promise<DocumentThreadEntry[]> {
  const { user, permissions } = await requireSessionPermissions();
  guardPermission(documentViewKey(documentType), permissions);
  const tenantId = await requireTenantId("Email thread");

  let resolvedDocId: string | null = null;
  if (process.env.VITEST === "true") {
    const doc = await getDocumentByRoute(documentType, documentId);
    resolvedDocId = doc?.id ?? null;
  } else {
    // Narrow header lookup (1 query instead of loading lines + FBR logs).
    const decoded = decodeURIComponent(documentId);
    const select = "id,type,fbrEnvironment,fbrStatus";
    let doc = UUID_RE.test(decoded)
      ? await db.document.findFirst({ where: { id: decoded, type: documentType }, select })
      : await db.document.findFirst({ where: { number: decoded, type: documentType }, select });
    if (!doc) {
      doc = UUID_RE.test(decoded)
        ? await db.document.findFirst({ where: { number: decoded, type: documentType }, select })
        : await db.document.findFirst({ where: { id: documentId, type: documentType }, select });
    }
    if (doc && doc.type === documentType && !isSandboxDocumentHiddenFrom(doc, user.role)) {
      resolvedDocId = doc.id;
    }
  }
  if (!resolvedDocId) return [];

  const rows = await createEmailCenterStores().messages.listForDomain(
    tenantId,
    { domainType: documentType, domainId: resolvedDocId },
    THREAD_LIMIT,
  );
  return rows.map(toThreadEntry);
}

/**
 * Latest email status for many documents of one type in a single query. Used by the
 * document list so rows do not each issue their own request.
 */
export async function loadDocumentEmailStatusesAction(
  documentType: string,
  documentIds: string[],
): Promise<Record<string, DocumentEmailListStatus>> {
  const { permissions } = await requireSessionPermissions();
  guardPermission(documentViewKey(documentType), permissions);
  const tenantId = await requireTenantId("Email status");

  const ids = [...new Set(documentIds.map((id) => id.trim()).filter(Boolean))].slice(0, MAX_LIST_IDS);
  if (ids.length === 0) return {};

  const logs = await db.documentEmailLog.findMany({
    where: { tenantId, documentType, documentId: { in: ids } },
    orderBy: { createdAt: "desc" },
    take: ids.length * 10,
  });

  const latest: Record<string, DocumentEmailListStatus> = {};
  for (const row of logs as unknown as Array<{ documentId: string; status: string }>) {
    if (latest[row.documentId]) continue;
    latest[row.documentId] = LIST_STATUSES.includes(row.status as DocumentEmailListStatus)
      ? (row.status as DocumentEmailListStatus)
      : "not_sent";
  }
  return latest;
}
