import "server-only";

import { randomUUID } from "node:crypto";

import type { ConnectionCapability, ConnectionStateRow } from "@/lib/email-center/contracts";
import { decryptEmailCredentials, encryptEmailCredentials, fingerprintSecret } from "@/lib/email-center/secrets";
import { emailFailureMessage } from "@/lib/email-center/copy";
import { createConnectionStateStore } from "@/lib/email-center/store/connection-state-store";
import {
  asText,
  nowIso,
  requireText,
  resolveDb,
  throwOnDbError,
  type EmailDb,
} from "@/lib/email-center/store/shared";

import { GMAIL_OAUTH_PROVIDER } from "./config";
import { revokeGoogleGrant } from "./google";

const TABLE = "EmailOauthConnection";
const PROVIDER = GMAIL_OAUTH_PROVIDER;

/** The two readiness rows a Gmail grant feeds. Both share one OAuth connection. */
export const GMAIL_CONNECTION_KEYS = ["gmail_send", "gmail_mailbox"] as const;
export type GmailConnectionKey = (typeof GMAIL_CONNECTION_KEYS)[number];

const CAPABILITIES: Record<GmailConnectionKey, ConnectionCapability[]> = {
  gmail_send: ["send"],
  gmail_mailbox: ["mailbox_read"],
};

export function isGmailConnectionKey(value: string): value is GmailConnectionKey {
  return (GMAIL_CONNECTION_KEYS as readonly string[]).includes(value);
}

/** Who performed a change, for the audit columns. */
export type EmailOauthActor = {
  userId: string;
  email: string;
};

/** Tokens from a successful grant. accessTokenExpiresAt is epoch milliseconds. */
export type GmailTokenSet = {
  refreshToken: string;
  accessToken: string;
  accessTokenExpiresAt: number;
};

export type StoredGmailTokens = {
  connectionId: string;
  accountEmail: string;
  scopes: string[];
  refreshToken: string;
  accessToken: string | null;
  /** Epoch milliseconds, or null when no access token is stored. */
  accessTokenExpiresAt: number | null;
};

function emptyStateRow(tenantId: string, connectionKey: GmailConnectionKey): ConnectionStateRow {
  return {
    tenantId,
    connectionKey,
    capabilities: CAPABILITIES[connectionKey],
    active: false,
    health: "not_configured",
    failureCode: "",
    failureMessage: "",
    credentialFingerprint: "",
    redactedIdentity: "",
    outboundIdentityEmail: "",
    outboundIdentityName: "",
    replyToEmail: "",
    outboundIdentityVerifiedAt: null,
    deliveryInboxEmail: "",
    currentDiagnosticToken: null,
    diagnosticStartedAt: null,
    diagnosticExpiresAt: null,
    deliveryCodeHash: "",
    deliveryCodeExpiresAt: null,
    diagnosticStages: [],
    lastVerifiedAt: null,
    updatedByEmail: "",
    updatedAt: nowIso(),
  };
}

function toEpochOrNull(value: unknown): number | null {
  if (typeof value !== "string" || !value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Stores a new active Gmail grant. Any previous active row is revoked first (the partial unique
 * index allows one active row per tenant and provider). Tokens are encrypted before they reach
 * the database. Consent already proves the account, so both gmail readiness rows are ready at once,
 * with the Google account as the verified From identity. No verification run or code is needed.
 */
export async function saveGmailConnection(
  tenantId: string,
  tokens: GmailTokenSet,
  accountEmail: string,
  scopes: readonly string[],
  actor: EmailOauthActor,
  client?: EmailDb,
): Promise<void> {
  const tenant = requireText(tenantId, "tenantId");
  const email = requireText(accountEmail, "accountEmail").toLowerCase();
  const refreshToken = requireText(tokens.refreshToken, "refreshToken");
  const accessToken = requireText(tokens.accessToken, "accessToken");
  const db = resolveDb(client);
  const now = nowIso();

  const { error: revokeError } = await db
    .from(TABLE)
    .update({
      status: "revoked",
      revokedAt: now,
      updatedAt: now,
      refreshTokenEncrypted: "",
      accessTokenEncrypted: "",
      accessTokenExpiresAt: null,
    })
    .eq("tenantId", tenant)
    .eq("provider", PROVIDER)
    .eq("status", "active");
  throwOnDbError(revokeError, "revoke previous Gmail connection");

  const { error: insertError } = await db.from(TABLE).insert({
    id: randomUUID(),
    tenantId: tenant,
    provider: PROVIDER,
    refreshTokenEncrypted: encryptEmailCredentials(refreshToken),
    accessTokenEncrypted: encryptEmailCredentials(accessToken),
    accessTokenExpiresAt: new Date(tokens.accessTokenExpiresAt).toISOString(),
    accountEmail: email,
    accountLabel: "",
    scopes: [...scopes],
    status: "active",
    connectedByEmail: actor.email.trim().toLowerCase(),
    connectedAt: now,
    updatedAt: now,
  });
  throwOnDbError(insertError, "save Gmail connection");

  const states = createConnectionStateStore(db);
  const fingerprint = await fingerprintSecret(refreshToken);
  for (const connectionKey of GMAIL_CONNECTION_KEYS) {
    const existing = await states.getConnectionState(tenant, connectionKey);
    await states.upsertConnectionState({
      ...(existing ?? emptyStateRow(tenant, connectionKey)),
      capabilities: CAPABILITIES[connectionKey],
      health: "ready",
      failureCode: "",
      failureMessage: "",
      credentialFingerprint: fingerprint,
      redactedIdentity: email,
      outboundIdentityEmail: email,
      outboundIdentityVerifiedAt: now,
      lastVerifiedAt: now,
      currentDiagnosticToken: null,
      diagnosticStartedAt: null,
      diagnosticExpiresAt: null,
      diagnosticStages: [],
      updatedByEmail: actor.email,
      updatedAt: now,
    });
  }
}

/**
 * Disconnects Gmail: Google is asked to revoke the grant (best-effort: a failure is logged and
 * the local grant is still cleared), every Gmail token is cleared, the active row is revoked, and
 * both readiness rows return to not_configured with active=false. Returns true when an active
 * grant existed.
 */
export async function disconnectGmail(tenantId: string, actor: EmailOauthActor, client?: EmailDb): Promise<boolean> {
  const tenant = requireText(tenantId, "tenantId");
  const db = resolveDb(client);
  const now = nowIso();

  // Revoke is best-effort: an unreadable grant must not block the local disconnect.
  let stored: StoredGmailTokens | null = null;
  try {
    stored = await loadGmailTokens(tenant, db);
  } catch {
    stored = null;
  }
  if (stored) {
    const revoked = await revokeGoogleGrant(stored.refreshToken);
    if (!revoked) console.warn("[email-center/oauth] Google grant revoke was not confirmed; local grant cleared");
  }

  const { data, error } = await db
    .from(TABLE)
    .update({
      status: "revoked",
      revokedAt: now,
      updatedAt: now,
      refreshTokenEncrypted: "",
      accessTokenEncrypted: "",
      accessTokenExpiresAt: null,
    })
    .eq("tenantId", tenant)
    .eq("provider", PROVIDER)
    .eq("status", "active")
    .select("id");
  throwOnDbError(error, "disconnect Gmail connection");
  const hadActive = Array.isArray(data) && data.length > 0;

  const { error: clearError } = await db
    .from(TABLE)
    .update({ refreshTokenEncrypted: "", accessTokenEncrypted: "", accessTokenExpiresAt: null, updatedAt: now })
    .eq("tenantId", tenant)
    .eq("provider", PROVIDER);
  throwOnDbError(clearError, "clear Gmail tokens");

  const states = createConnectionStateStore(db);
  for (const connectionKey of GMAIL_CONNECTION_KEYS) {
    const existing = await states.getConnectionState(tenant, connectionKey);
    await states.upsertConnectionState({
      ...(existing ?? emptyStateRow(tenant, connectionKey)),
      active: false,
      health: "not_configured",
      failureCode: "",
      failureMessage: "",
      credentialFingerprint: "",
      redactedIdentity: "",
      outboundIdentityVerifiedAt: null,
      lastVerifiedAt: null,
      currentDiagnosticToken: null,
      updatedByEmail: actor.email,
      updatedAt: now,
    });
  }
  return hadActive;
}

/** Decrypted Gmail tokens for the tenant's active grant, or null when there is none. */
export async function loadGmailTokens(tenantId: string, client?: EmailDb): Promise<StoredGmailTokens | null> {
  const tenant = requireText(tenantId, "tenantId");
  const db = resolveDb(client);
  const { data, error } = await db
    .from(TABLE)
    .select("id, accountEmail, scopes, refreshTokenEncrypted, accessTokenEncrypted, accessTokenExpiresAt")
    .eq("tenantId", tenant)
    .eq("provider", PROVIDER)
    .eq("status", "active")
    .maybeSingle();
  throwOnDbError(error, "load Gmail connection");
  if (!data) return null;

  const row = data as unknown as Record<string, unknown>;
  const refreshCipher = asText(row.refreshTokenEncrypted);
  if (!refreshCipher) return null;
  const accessCipher = asText(row.accessTokenEncrypted);

  return {
    connectionId: asText(row.id),
    accountEmail: asText(row.accountEmail),
    scopes: Array.isArray(row.scopes) ? row.scopes.filter((item): item is string => typeof item === "string") : [],
    refreshToken: decryptEmailCredentials<string>(refreshCipher),
    accessToken: accessCipher ? decryptEmailCredentials<string>(accessCipher) : null,
    accessTokenExpiresAt: toEpochOrNull(row.accessTokenExpiresAt),
  };
}

/** Persists a freshly minted access token, and a rotated refresh token when Google returned one. */
export async function saveRefreshedGmailTokens(
  input: { tenantId: string; connectionId: string; accessToken: string; accessTokenExpiresAt: number; refreshToken?: string },
  client?: EmailDb,
): Promise<void> {
  const tenant = requireText(input.tenantId, "tenantId");
  const db = resolveDb(client);
  const { error } = await db
    .from(TABLE)
    .update({
      accessTokenEncrypted: encryptEmailCredentials(input.accessToken),
      accessTokenExpiresAt: new Date(input.accessTokenExpiresAt).toISOString(),
      ...(input.refreshToken ? { refreshTokenEncrypted: encryptEmailCredentials(input.refreshToken) } : {}),
      updatedAt: nowIso(),
    })
    .eq("id", input.connectionId)
    .eq("tenantId", tenant)
    .eq("status", "active");
  throwOnDbError(error, "save refreshed Gmail token");
}

/**
 * Google rejected the grant (revoked, expired, or password changed). The stored grant is revoked
 * and both Gmail readiness rows become blocked with AUTH_EXPIRED until the user reconnects.
 */
export async function markGmailAuthExpired(tenantId: string, client?: EmailDb): Promise<void> {
  const tenant = requireText(tenantId, "tenantId");
  const db = resolveDb(client);
  const now = nowIso();

  const { error } = await db
    .from(TABLE)
    .update({
      status: "revoked",
      revokedAt: now,
      updatedAt: now,
      refreshTokenEncrypted: "",
      accessTokenEncrypted: "",
      accessTokenExpiresAt: null,
    })
    .eq("tenantId", tenant)
    .eq("provider", PROVIDER)
    .eq("status", "active");
  throwOnDbError(error, "expire Gmail connection");

  const states = createConnectionStateStore(db);
  const failureMessage = emailFailureMessage("AUTH_EXPIRED");
  for (const connectionKey of GMAIL_CONNECTION_KEYS) {
    const existing = await states.getConnectionState(tenant, connectionKey);
    await states.upsertConnectionState({
      ...(existing ?? emptyStateRow(tenant, connectionKey)),
      health: "blocked",
      failureCode: "AUTH_EXPIRED",
      failureMessage,
      updatedByEmail: "system",
      updatedAt: now,
    });
  }
}
