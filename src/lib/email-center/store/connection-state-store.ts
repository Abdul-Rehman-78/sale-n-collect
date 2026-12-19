import "server-only";

import {
  CONNECTION_CAPABILITIES,
  CONNECTION_HEALTH,
  type ConnectionCapability,
  type ConnectionHealth,
  type ConnectionStateRow,
  type ConnectionStateStore,
  type DiagnosticStage,
} from "@/lib/email-center/contracts";

import {
  asText,
  isRecord,
  nowIso,
  pick,
  requireText,
  requireTenant,
  resolveDb,
  textArray,
  throwOnDbError,
  toIsoOrNull,
  toIsoOr,
  type EmailDb,
} from "./shared";

const TABLE = "EmailConnectionState";
const ACTIVATE_FUNCTION = "email_activate_send_route";
const STAGE_STATUSES = ["pending", "running", "passed", "failed"] as const;

/**
 * Columns the contract exposes. mailboxHostHint, mailboxUsernameHint and
 * outboundIdentityRouteFingerprint exist in the table but are not in the contract,
 * so this store neither reads nor writes them (upserts leave them untouched).
 */
const COLUMNS = [
  "tenantId",
  "connectionKey",
  "capabilities",
  "active",
  "health",
  "failureCode",
  "failureMessage",
  "credentialFingerprint",
  "redactedIdentity",
  "outboundIdentityEmail",
  "outboundIdentityName",
  "replyToEmail",
  "outboundIdentityVerifiedAt",
  "deliveryInboxEmail",
  "currentDiagnosticToken",
  "diagnosticStartedAt",
  "diagnosticExpiresAt",
  "deliveryCodeHash",
  "deliveryCodeExpiresAt",
  "diagnosticStages",
  "lastVerifiedAt",
  "updatedByEmail",
  "updatedAt",
].join(", ");

function parseStages(value: unknown): DiagnosticStage[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).map((stage) => ({
    id: asText(stage.id),
    status: pick(stage.status, STAGE_STATUSES, "pending"),
    ...(typeof stage.message === "string" ? { message: stage.message } : {}),
    ...(typeof stage.attempts === "number" ? { attempts: stage.attempts } : {}),
    checkedAt: toIsoOr(asText(stage.checkedAt)),
  }));
}

function fromDb(row: Record<string, unknown>): ConnectionStateRow {
  return {
    tenantId: asText(row.tenantId),
    connectionKey: asText(row.connectionKey),
    capabilities: textArray(row.capabilities).filter((item): item is ConnectionCapability =>
      (CONNECTION_CAPABILITIES as readonly string[]).includes(item),
    ),
    active: row.active === true,
    health: pick<ConnectionHealth>(row.health, CONNECTION_HEALTH, "not_configured"),
    failureCode: asText(row.failureCode),
    failureMessage: asText(row.failureMessage),
    credentialFingerprint: asText(row.credentialFingerprint),
    redactedIdentity: asText(row.redactedIdentity),
    outboundIdentityEmail: asText(row.outboundIdentityEmail),
    outboundIdentityName: asText(row.outboundIdentityName),
    replyToEmail: asText(row.replyToEmail),
    outboundIdentityVerifiedAt: toIsoOrNull(asText(row.outboundIdentityVerifiedAt)),
    deliveryInboxEmail: asText(row.deliveryInboxEmail),
    currentDiagnosticToken: typeof row.currentDiagnosticToken === "string" ? row.currentDiagnosticToken : null,
    diagnosticStartedAt: toIsoOrNull(asText(row.diagnosticStartedAt)),
    diagnosticExpiresAt: toIsoOrNull(asText(row.diagnosticExpiresAt)),
    deliveryCodeHash: asText(row.deliveryCodeHash),
    deliveryCodeExpiresAt: toIsoOrNull(asText(row.deliveryCodeExpiresAt)),
    diagnosticStages: parseStages(row.diagnosticStages),
    lastVerifiedAt: toIsoOrNull(asText(row.lastVerifiedAt)),
    updatedByEmail: asText(row.updatedByEmail),
    updatedAt: toIsoOr(asText(row.updatedAt)),
  };
}

function toDb(row: ConnectionStateRow) {
  return {
    tenantId: row.tenantId,
    connectionKey: row.connectionKey,
    capabilities: row.capabilities,
    active: row.active,
    health: row.health,
    failureCode: row.failureCode,
    failureMessage: row.failureMessage,
    credentialFingerprint: row.credentialFingerprint,
    redactedIdentity: row.redactedIdentity,
    outboundIdentityEmail: row.outboundIdentityEmail,
    outboundIdentityName: row.outboundIdentityName,
    replyToEmail: row.replyToEmail,
    outboundIdentityVerifiedAt: toIsoOrNull(row.outboundIdentityVerifiedAt),
    deliveryInboxEmail: row.deliveryInboxEmail,
    currentDiagnosticToken: row.currentDiagnosticToken,
    diagnosticStartedAt: toIsoOrNull(row.diagnosticStartedAt),
    diagnosticExpiresAt: toIsoOrNull(row.diagnosticExpiresAt),
    deliveryCodeHash: row.deliveryCodeHash,
    deliveryCodeExpiresAt: toIsoOrNull(row.deliveryCodeExpiresAt),
    diagnosticStages: row.diagnosticStages,
    lastVerifiedAt: toIsoOrNull(row.lastVerifiedAt),
    updatedByEmail: row.updatedByEmail,
    updatedAt: toIsoOr(row.updatedAt, nowIso()),
  };
}

/**
 * Mailbox route rows (gmail_mailbox and imap_mailbox:<id>) across every tenant, in the two
 * health states a sync can serve. Used by the scheduled tick only; callers filter further.
 */
export async function listMailboxRouteStates(client?: EmailDb): Promise<ConnectionStateRow[]> {
  const { data, error } = await resolveDb(client)
    .from(TABLE)
    .select(COLUMNS)
    .in("health", ["ready", "verifying"])
    .or("connectionKey.eq.gmail_mailbox,connectionKey.like.imap_mailbox:*")
    .order("tenantId", { ascending: true });
  throwOnDbError(error, "list mailbox route states");
  const rows = Array.isArray(data) ? (data as unknown as Record<string, unknown>[]) : [];
  return rows.map(fromDb);
}

export function createConnectionStateStore(client?: EmailDb): ConnectionStateStore {
  const db = () => resolveDb(client);

  return {
    async getConnectionState(tenantId, connectionKey) {
      const tenant = requireTenant(tenantId);
      const key = requireText(connectionKey, "connectionKey");
      const { data, error } = await db()
        .from(TABLE)
        .select(COLUMNS)
        .eq("tenantId", tenant)
        .eq("connectionKey", key)
        .maybeSingle();
      throwOnDbError(error, "load email connection state");
      return data ? fromDb(data as unknown as Record<string, unknown>) : null;
    },

    async listConnectionStates(tenantId) {
      const tenant = requireTenant(tenantId);
      const { data, error } = await db()
        .from(TABLE)
        .select(COLUMNS)
        .eq("tenantId", tenant)
        .order("connectionKey", { ascending: true });
      throwOnDbError(error, "list email connection states");
      const rows = Array.isArray(data) ? (data as unknown as Record<string, unknown>[]) : [];
      return rows.map(fromDb);
    },

    async upsertConnectionState(row) {
      const tenant = requireTenant(row.tenantId);
      const key = requireText(row.connectionKey, "connectionKey");
      const { error } = await db()
        .from(TABLE)
        .upsert({ ...toDb(row), tenantId: tenant, connectionKey: key }, { onConflict: "tenantId,connectionKey" });
      throwOnDbError(error, "save email connection state");
    },

    async activateSendRoute(tenantId, connectionKey) {
      const tenant = requireTenant(tenantId);
      const key = requireText(connectionKey, "connectionKey");
      // One transaction in Postgres: deactivates the other send routes and activates the target.
      const { error } = await db().rpc(ACTIVATE_FUNCTION, {
        p_tenant: tenant,
        p_connection_key: key,
      });
      throwOnDbError(error, "activate email send route");
    },
  };
}
