import "server-only";

import {
  EMAIL_LANES,
  MESSAGE_STATUSES,
  type EmailDomainRef,
  type EmailLane,
  type EmailMessageRow,
  type EmailMessageStatus,
  type MessageStore,
} from "@/lib/email-center/contracts";

import {
  asBoolean,
  asText,
  nowIso,
  pick,
  requireText,
  requireTenant,
  resolveDb,
  textArray,
  throwOnDbError,
  toIsoOr,
  toIsoOrNull,
  type EmailDb,
} from "./shared";

const TABLE = "EmailMessage";
const MAX_LIST_LIMIT = 200;
const LANE_VALUES: readonly (EmailLane | "")[] = ["", ...EMAIL_LANES];

export const COLUMNS = [
  "id",
  "tenantId",
  "direction",
  "lane",
  "purpose",
  "connectionKey",
  "provider",
  "status",
  "fromEmail",
  "toEmails",
  "ccEmails",
  "bccEmails",
  "subject",
  "providerMessageId",
  "rfcMessageId",
  "inReplyTo",
  "referencesHeader",
  "externalMessageId",
  "idempotencyKey",
  "domainType",
  "domainId",
  "usedPlatformFallback",
  "errorCode",
  "errorMessage",
  "sentByUserId",
  "sentAt",
  "statusUpdatedAt",
  "createdAt",
].join(", ");

export function fromDb(row: Record<string, unknown>): EmailMessageRow {
  return {
    id: asText(row.id),
    tenantId: asText(row.tenantId),
    direction: row.direction === "inbound" ? "inbound" : "outbound",
    lane: pick(row.lane, LANE_VALUES, ""),
    purpose: asText(row.purpose),
    connectionKey: asText(row.connectionKey),
    provider: asText(row.provider),
    status: pick<EmailMessageStatus>(row.status, MESSAGE_STATUSES, "queued"),
    fromEmail: asText(row.fromEmail),
    toEmails: textArray(row.toEmails),
    ccEmails: textArray(row.ccEmails),
    bccEmails: textArray(row.bccEmails),
    subject: asText(row.subject),
    providerMessageId: asText(row.providerMessageId),
    rfcMessageId: asText(row.rfcMessageId),
    inReplyTo: asText(row.inReplyTo),
    referencesHeader: asText(row.referencesHeader),
    externalMessageId: asText(row.externalMessageId),
    idempotencyKey: asText(row.idempotencyKey),
    domainType: asText(row.domainType),
    domainId: asText(row.domainId),
    usedPlatformFallback: asBoolean(row.usedPlatformFallback, false),
    errorCode: asText(row.errorCode),
    errorMessage: asText(row.errorMessage),
    sentByUserId: asText(row.sentByUserId),
    sentAt: toIsoOrNull(asText(row.sentAt)),
    statusUpdatedAt: toIsoOr(asText(row.statusUpdatedAt)),
    createdAt: toIsoOr(asText(row.createdAt)),
  };
}

function toDb(row: EmailMessageRow) {
  const now = nowIso();
  return {
    id: requireText(row.id, "message id"),
    tenantId: requireTenant(row.tenantId),
    direction: row.direction,
    lane: row.lane,
    purpose: row.purpose,
    connectionKey: row.connectionKey,
    provider: row.provider,
    status: row.status,
    fromEmail: row.fromEmail,
    toEmails: row.toEmails,
    ccEmails: row.ccEmails,
    bccEmails: row.bccEmails,
    subject: row.subject,
    providerMessageId: row.providerMessageId,
    rfcMessageId: row.rfcMessageId,
    inReplyTo: row.inReplyTo,
    referencesHeader: row.referencesHeader,
    externalMessageId: row.externalMessageId,
    idempotencyKey: row.idempotencyKey,
    domainType: row.domainType,
    domainId: row.domainId,
    usedPlatformFallback: row.usedPlatformFallback,
    errorCode: row.errorCode,
    errorMessage: row.errorMessage,
    sentByUserId: row.sentByUserId,
    sentAt: toIsoOrNull(row.sentAt),
    statusUpdatedAt: toIsoOr(row.statusUpdatedAt, now),
    createdAt: toIsoOr(row.createdAt, now),
    bodyHtml: row.bodyHtml ?? "",
    bodyText: row.bodyText ?? "",
    attachments: row.attachments ?? [],
  };
}

function clampLimit(limit: number): number {
  if (!Number.isFinite(limit)) return 50;
  return Math.min(MAX_LIST_LIMIT, Math.max(1, Math.floor(limit)));
}

export function createMessageStore(client?: EmailDb): MessageStore {
  const db = () => resolveDb(client);

  return {
    async findByIdempotencyKey(tenantId, idempotencyKey) {
      const tenant = requireTenant(tenantId);
      const key = typeof idempotencyKey === "string" ? idempotencyKey.trim() : "";
      if (!key) return null;
      const { data, error } = await db()
        .from(TABLE)
        .select(COLUMNS)
        .eq("tenantId", tenant)
        .eq("idempotencyKey", key)
        .maybeSingle();
      throwOnDbError(error, "load email message by idempotency key");
      return data ? fromDb(data as unknown as Record<string, unknown>) : null;
    },

    async insertMessage(row) {
      const { error } = await db().from(TABLE).insert(toDb(row));
      // A duplicate idempotency key surfaces as EmailStoreError with code 23505 (see isUniqueViolation).
      throwOnDbError(error, "insert email message");
    },

    async updateMessageStatus(tenantId, id, patch) {
      const tenant = requireTenant(tenantId);
      const messageId = requireText(id, "message id");
      const payload: Record<string, unknown> = {
        statusUpdatedAt: toIsoOr(patch.statusUpdatedAt, nowIso()),
      };
      if (patch.status !== undefined) payload.status = patch.status;
      if (patch.providerMessageId !== undefined) payload.providerMessageId = patch.providerMessageId;
      if (patch.errorCode !== undefined) payload.errorCode = patch.errorCode;
      if (patch.errorMessage !== undefined) payload.errorMessage = patch.errorMessage;
      if (patch.sentAt !== undefined) payload.sentAt = toIsoOrNull(patch.sentAt);
      if (patch.idempotencyKey !== undefined) payload.idempotencyKey = patch.idempotencyKey;

      const { error } = await db()
        .from(TABLE)
        .update(payload)
        .eq("tenantId", tenant)
        .eq("id", messageId);
      throwOnDbError(error, "update email message status");
    },

    async listForDomain(tenantId, ref: EmailDomainRef, limit) {
      const tenant = requireTenant(tenantId);
      const { data, error } = await db()
        .from(TABLE)
        .select(COLUMNS)
        .eq("tenantId", tenant)
        .eq("domainType", ref.domainType)
        .eq("domainId", ref.domainId)
        .order("createdAt", { ascending: false })
        .limit(clampLimit(limit));
      throwOnDbError(error, "list email messages for domain");
      const rows = Array.isArray(data) ? (data as unknown as Record<string, unknown>[]) : [];
      return rows.map(fromDb);
    },
  };
}
