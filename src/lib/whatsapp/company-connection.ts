import "server-only";

import { normalizeDisplayPhone } from "@/lib/phone";
import { cacheMeterHooks } from "@/lib/cpu-meter";
import { createTtlCache } from "@/lib/ttl-cache";
import { mapWhatsAppErrorCode } from "@/lib/whatsapp/client";
import {
  applyOwnAccountTest,
  applyPlatformSource,
  applyPlatformTest,
  applyRemoveCompanyWhatsApp,
  assessCompanyWhatsAppWrite,
  canEditCompanyWhatsApp,
  emptyCompanyWhatsAppConnection,
  fingerprintAccessToken,
  resolveSendingAccount,
  validateOwnAccountFields,
  type CompanyWhatsAppConnection,
  type CompanyWhatsAppView,
  type WhatsAppAccountSource,
  type WhatsAppConnectionHealth,
  type WhatsAppManagementMode,
  type WhatsAppPhoneTestResult,
  type WhatsAppSendingAccount,
} from "@/lib/whatsapp/company-connection-rules";
export type { CompanyWhatsAppView } from "@/lib/whatsapp/company-connection-rules";
import {
  isPlatformWhatsAppEnabled,
  readPlatformWhatsAppCredentials,
  WHATSAPP_GRAPH_API_BASE,
} from "@/lib/whatsapp/platform-account";
import { LlmSecretsCryptoError, decryptLlmSecret, encryptLlmSecret } from "@/lib/security/llm-secrets-crypto";
import { getSupabase } from "@/lib/supabase/server";

const TABLE = "CompanyWhatsAppConnection";

export type CompanyWhatsAppActor = {
  id: string;
  role: string;
  tenantId: string;
};

export type SaveCompanyWhatsAppInput = {
  tenantId: string;
  managementMode?: WhatsAppManagementMode;
  accountSource: WhatsAppAccountSource;
  wabaId?: string;
  phoneNumberId?: string;
  displayPhoneNumber?: string;
  accessToken?: string;
};

type DbRow = {
  tenantId: string;
  managementMode: string;
  accountSource: string;
  wabaId: string | null;
  phoneNumberId: string | null;
  displayPhoneNumber: string | null;
  accessTokenEncrypted: string | null;
  keyVersion: number | null;
  credentialFingerprint: string | null;
  health: string | null;
  failureCode: string | null;
  failureMessage: string | null;
  lastVerifiedAt: string | null;
  connectedByUserId: string | null;
  updatedBy: string | null;
  createdAt: string | null;
  updatedAt: string | null;
};

function asMode(value: string | null | undefined): WhatsAppManagementMode {
  return value === "superadmin_managed" ? "superadmin_managed" : "admin_managed";
}

function asSource(value: string | null | undefined): WhatsAppAccountSource {
  return value === "own" ? "own" : "platform";
}

function asHealth(value: string | null | undefined): WhatsAppConnectionHealth {
  if (value === "ready" || value === "failing") return value;
  return "unknown";
}

/** Maps a CompanyWhatsAppConnection row (as returned by the ERP layout bundle) to the connection shape. */
export function connectionFromBundleRow(row: unknown): CompanyWhatsAppConnection | null {
  return row && typeof row === "object" ? fromDb(row as DbRow) : null;
}

function fromDb(row: DbRow): CompanyWhatsAppConnection {
  return {
    tenantId: row.tenantId,
    managementMode: asMode(row.managementMode),
    accountSource: asSource(row.accountSource),
    wabaId: row.wabaId ?? "",
    phoneNumberId: row.phoneNumberId ?? "",
    displayPhoneNumber: row.displayPhoneNumber ?? "",
    accessTokenEncrypted: row.accessTokenEncrypted ?? "",
    keyVersion: row.keyVersion ?? 1,
    credentialFingerprint: row.credentialFingerprint ?? "",
    health: asHealth(row.health),
    failureCode: row.failureCode ?? "",
    failureMessage: row.failureMessage ?? "",
    lastVerifiedAt: row.lastVerifiedAt ?? "",
    connectedByUserId: row.connectedByUserId,
    updatedBy: row.updatedBy,
    createdAt: row.createdAt ?? "",
    updatedAt: row.updatedAt ?? "",
  };
}

function toDb(row: CompanyWhatsAppConnection) {
  return {
    tenantId: row.tenantId,
    managementMode: row.managementMode,
    accountSource: row.accountSource,
    wabaId: row.wabaId,
    phoneNumberId: row.phoneNumberId,
    displayPhoneNumber: row.displayPhoneNumber,
    accessTokenEncrypted: row.accessTokenEncrypted,
    keyVersion: row.keyVersion,
    credentialFingerprint: row.credentialFingerprint,
    health: row.health,
    failureCode: row.failureCode,
    failureMessage: row.failureMessage,
    lastVerifiedAt: row.lastVerifiedAt,
    connectedByUserId: row.connectedByUserId,
    updatedBy: row.updatedBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function loadCompanyWhatsAppConnection(
  tenantId: string,
): Promise<CompanyWhatsAppConnection | null> {
  const { data, error } = await getSupabase()
    .from(TABLE)
    .select(
      "tenantId, managementMode, accountSource, wabaId, phoneNumberId, displayPhoneNumber, accessTokenEncrypted, keyVersion, credentialFingerprint, health, failureCode, failureMessage, lastVerifiedAt, connectedByUserId, updatedBy, createdAt, updatedAt",
    )
    .eq("tenantId", tenantId)
    .maybeSingle();
  if (error) throw error;
  return data ? fromDb(data as DbRow) : null;
}

// The ERP layout reads the connection on every navigation only to decide whether the inbox is available.
// This instance clears its entry on every write here; other instances catch up within the TTL.
const connectionReadCache = createTtlCache<CompanyWhatsAppConnection | null>(10_000, 500, Date.now, cacheMeterHooks("wa-connection"));

/** Same row as loadCompanyWhatsAppConnection, reused for a few seconds. Send paths must use the uncached loader. */
export function loadCompanyWhatsAppConnectionCached(tenantId: string): Promise<CompanyWhatsAppConnection | null> {
  return connectionReadCache.get(tenantId, () => loadCompanyWhatsAppConnection(tenantId));
}

async function upsertCompanyWhatsAppConnection(row: CompanyWhatsAppConnection): Promise<void> {
  connectionReadCache.invalidate(row.tenantId);
  const { error } = await getSupabase().from(TABLE).upsert(toDb(row), { onConflict: "tenantId" });
  connectionReadCache.invalidate(row.tenantId);
  if (error) throw error;
}

export async function testWhatsAppPhoneNumber(args: {
  accessToken: string;
  phoneNumberId: string;
  fetchImpl?: typeof fetch;
}): Promise<WhatsAppPhoneTestResult> {
  const fetchImpl = args.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl(
      `${WHATSAPP_GRAPH_API_BASE}/${encodeURIComponent(args.phoneNumberId)}?fields=display_phone_number,verified_name`,
      { headers: { Authorization: `Bearer ${args.accessToken}` } },
    );
    let body: {
      display_phone_number?: string;
      error?: { code?: number };
    } = {};
    try {
      body = (await response.json()) as typeof body;
    } catch {
      body = {};
    }
    if (!response.ok || body.error) {
      const code = String(body.error?.code ?? response.status);
      console.warn(JSON.stringify({ event: "whatsapp_connection_test_failed", code }));
      return { ok: false, code, message: mapWhatsAppErrorCode(body.error?.code) };
    }
    const display = body.display_phone_number?.trim() || null;
    return { ok: true, displayPhoneNumber: display };
  } catch {
    console.warn(JSON.stringify({ event: "whatsapp_connection_test_failed", code: "exception" }));
    return { ok: false, code: "exception", message: "WhatsApp connection test failed." };
  }
}

const PLATFORM_PHONE_TTL_MS = 5 * 60 * 1000;
let platformPhoneCache: { value: string | null; expiresAt: number } | undefined;

export async function lookupPlatformDisplayPhone(
  fetchImpl?: typeof fetch,
): Promise<string | null> {
  const credentials = readPlatformWhatsAppCredentials();
  if (!credentials) return null;
  if (!fetchImpl && platformPhoneCache && platformPhoneCache.expiresAt > Date.now()) {
    return platformPhoneCache.value;
  }
  const result = await testWhatsAppPhoneNumber({ ...credentials, fetchImpl });
  const value = result.ok ? result.displayPhoneNumber : null;
  if (!fetchImpl) {
    platformPhoneCache = { value, expiresAt: Date.now() + PLATFORM_PHONE_TTL_MS };
  }
  return value;
}

function toView(
  tenantId: string,
  row: CompanyWhatsAppConnection | null,
  role: string,
  platformDisplayPhoneNumber: string | null,
): CompanyWhatsAppView {
  const managementMode = row?.managementMode ?? "admin_managed";
  return {
    canEdit: canEditCompanyWhatsApp(role, managementMode),
    managementMode,
    accountSource: row?.accountSource ?? "platform",
    wabaId: row?.wabaId ?? "",
    phoneNumberId: row?.phoneNumberId ?? "",
    displayPhoneNumber: row?.displayPhoneNumber ?? "",
    hasCredentials: Boolean(row?.accessTokenEncrypted),
    health: row?.health ?? "unknown",
    failureCode: row?.failureCode ?? "",
    failureMessage: row?.failureMessage ?? "",
    lastVerifiedAt: row?.lastVerifiedAt ?? "",
    updatedAt: row?.updatedAt ?? "",
    platformDisplayPhoneNumber,
  };
}

export async function loadCompanyWhatsAppView(
  tenantId: string,
  role: string,
  fetchImpl?: typeof fetch,
): Promise<CompanyWhatsAppView> {
  const row = await loadCompanyWhatsAppConnection(tenantId);
  const platformDisplayPhoneNumber =
    !row || row.accountSource === "platform" ? await lookupPlatformDisplayPhone(fetchImpl) : null;
  return toView(tenantId, row, role, platformDisplayPhoneNumber);
}

function decryptStoredToken(row: CompanyWhatsAppConnection | null): {
  token: string | null;
  failed: boolean;
} {
  if (!row?.accessTokenEncrypted) return { token: null, failed: false };
  try {
    const token = decryptLlmSecret(row.accessTokenEncrypted).trim();
    return { token: token || null, failed: !token };
  } catch {
    return { token: null, failed: true };
  }
}

export async function resolveCompanyWhatsAppSendingAccount(
  tenantId: string,
): Promise<WhatsAppSendingAccount> {
  try {
    const row = await loadCompanyWhatsAppConnection(tenantId);
    return resolveCompanyWhatsAppSendingAccountFromRow(tenantId, row);
  } catch {
    console.warn(JSON.stringify({ event: "whatsapp_resolve_failed", tenantId, code: "load" }));
    return { status: "skipped", reason: "unconfigured" };
  }
}

export function resolveCompanyWhatsAppSendingAccountFromRow(
  tenantId: string,
  row: CompanyWhatsAppConnection | null,
): WhatsAppSendingAccount {
  const decrypted = decryptStoredToken(row);
  if (decrypted.failed) {
    console.warn(JSON.stringify({ event: "whatsapp_resolve_failed", tenantId, code: "decrypt" }));
  }
  return resolveSendingAccount({
    tenantId,
    row,
    platformEnabled: isPlatformWhatsAppEnabled(),
    platformCredentials: readPlatformWhatsAppCredentials(),
    decryptedToken: decrypted.token,
    decryptFailed: decrypted.failed,
  });
}

export async function deleteCompanyWhatsAppConnection(tenantId: string): Promise<void> {
  const { error } = await getSupabase().from(TABLE).delete().eq("tenantId", tenantId);
  connectionReadCache.invalidate(tenantId);
  if (error) throw error;
}

function writeGate(
  actor: CompanyWhatsAppActor,
  targetTenantId: string,
  managementMode: WhatsAppManagementMode,
) {
  return assessCompanyWhatsAppWrite({
    role: actor.role,
    sessionTenantId: actor.tenantId,
    targetTenantId,
    managementMode,
  });
}

function applyMode(
  row: CompanyWhatsAppConnection,
  actor: CompanyWhatsAppActor,
  mode: WhatsAppManagementMode | undefined,
): CompanyWhatsAppConnection {
  if (actor.role !== "superadmin" || !mode) return row;
  if (mode !== "admin_managed" && mode !== "superadmin_managed") return row;
  return { ...row, managementMode: mode };
}

async function viewAfterWrite(
  actor: CompanyWhatsAppActor,
  row: CompanyWhatsAppConnection,
  fetchImpl?: typeof fetch,
): Promise<CompanyWhatsAppView> {
  const platformDisplayPhoneNumber =
    row.accountSource === "platform" ? await lookupPlatformDisplayPhone(fetchImpl) : null;
  return toView(row.tenantId, row, actor.role, platformDisplayPhoneNumber);
}

export async function saveCompanyWhatsAppForActor(
  actor: CompanyWhatsAppActor,
  input: SaveCompanyWhatsAppInput,
  fetchImpl?: typeof fetch,
): Promise<{ ok: true; view: CompanyWhatsAppView } | { ok: false; message: string; view?: CompanyWhatsAppView }> {
  const target = input.tenantId.trim();
  const existing = target && target !== "platform" ? await loadCompanyWhatsAppConnection(target) : null;
  const gate = writeGate(actor, target, existing?.managementMode ?? "admin_managed");
  if (!gate.ok) return gate;

  const now = new Date().toISOString();
  let row = applyMode(existing ?? emptyCompanyWhatsAppConnection(target, now), actor, input.managementMode);

  if (input.accountSource === "platform") {
    row = applyPlatformSource(row, now, actor.id);
    await upsertCompanyWhatsAppConnection(row);
    return { ok: true, view: await viewAfterWrite(actor, row, fetchImpl) };
  }

  if ((input.phoneNumberId ?? "").trim() === process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()) {
    return { ok: false, message: "Use a separate company-owned WhatsApp number." };
  }
  const { data: duplicate, error: duplicateError } = await getSupabase().from(TABLE).select("tenantId").eq("accountSource", "own").eq("phoneNumberId", (input.phoneNumberId ?? "").trim()).neq("tenantId", target).limit(1);
  if (duplicateError) throw duplicateError;
  if (duplicate?.length) return { ok: false, message: "This WhatsApp number is already connected to another company." };
  const stored = decryptStoredToken(existing);
  const submitted = input.accessToken?.trim() ?? "";
  const token = submitted || stored.token || "";
  const fields = validateOwnAccountFields({
    wabaId: input.wabaId ?? "",
    phoneNumberId: input.phoneNumberId ?? "",
    hasToken: Boolean(token),
  });
  if (!fields.ok) return fields;

  const displayPhone = normalizeDisplayPhone(input.displayPhoneNumber ?? "");
  if (!displayPhone.ok) return displayPhone;

  let encrypted = existing?.accessTokenEncrypted ?? "";
  let fingerprint = existing?.credentialFingerprint ?? "";
  if (submitted) {
    try {
      encrypted = encryptLlmSecret(submitted);
      fingerprint = fingerprintAccessToken(submitted);
    } catch (error) {
      if (error instanceof LlmSecretsCryptoError) {
        return { ok: false, message: "WhatsApp secret storage is not configured." };
      }
      throw error;
    }
  } else if (stored.failed || !stored.token) {
    return { ok: false, message: "Enter the permanent system user access token." };
  }

  const test = await testWhatsAppPhoneNumber({
    accessToken: token,
    phoneNumberId: (input.phoneNumberId ?? "").trim(),
    fetchImpl,
  });
  row = applyOwnAccountTest(row, {
    wabaId: (input.wabaId ?? "").trim(),
    phoneNumberId: (input.phoneNumberId ?? "").trim(),
    displayPhoneNumber: displayPhone.value,
    accessTokenEncrypted: encrypted,
    credentialFingerprint: fingerprint,
    test,
    now,
    userId: actor.id,
  });
  await upsertCompanyWhatsAppConnection(row);
  const view = await viewAfterWrite(actor, row, fetchImpl);
  if (!test.ok) return { ok: false, message: test.message, view };
  return { ok: true, view };
}

/**
 * Superadmin access setting: who may change this company's WhatsApp. Writes only the mode, so
 * the account source and credentials stay as they are.
 */
export async function setCompanyWhatsAppManagementMode(
  actor: CompanyWhatsAppActor,
  tenantId: string,
  mode: WhatsAppManagementMode,
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (actor.role !== "superadmin") {
    return { ok: false, message: "Only the platform can change WhatsApp access." };
  }
  const target = tenantId.trim();
  if (!target || target === "platform") {
    return { ok: false, message: "Choose a company before saving WhatsApp." };
  }
  if (mode !== "admin_managed" && mode !== "superadmin_managed") {
    return { ok: false, message: "Choose a valid WhatsApp access mode." };
  }
  const existing = await loadCompanyWhatsAppConnection(target);
  const now = new Date().toISOString();
  const base = existing ?? emptyCompanyWhatsAppConnection(target, now);
  await upsertCompanyWhatsAppConnection({ ...base, managementMode: mode, updatedBy: actor.id, updatedAt: now });
  return { ok: true };
}

export async function testCompanyWhatsAppForActor(
  actor: CompanyWhatsAppActor,
  tenantId: string,
  fetchImpl?: typeof fetch,
): Promise<{ ok: true; view: CompanyWhatsAppView } | { ok: false; message: string; view?: CompanyWhatsAppView }> {
  const target = tenantId.trim();
  const existing = target && target !== "platform" ? await loadCompanyWhatsAppConnection(target) : null;
  const gate = writeGate(actor, target, existing?.managementMode ?? "admin_managed");
  if (!gate.ok) return gate;

  const now = new Date().toISOString();
  const base = existing ?? emptyCompanyWhatsAppConnection(target, now);
  if (base.accountSource !== "own") {
    const credentials = readPlatformWhatsAppCredentials();
    if (!credentials) return { ok: false, message: "WhatsApp is not configured." };
    const test = await testWhatsAppPhoneNumber({ ...credentials, fetchImpl });
    const row = applyPlatformTest(base, test, now, actor.id);
    await upsertCompanyWhatsAppConnection(row);
    const view = await viewAfterWrite(actor, row, fetchImpl);
    if (!test.ok) return { ok: false, message: test.message, view };
    return { ok: true, view };
  }

  const stored = decryptStoredToken(base);
  if (!stored.token || !base.phoneNumberId) {
    return { ok: false, message: "This company's WhatsApp account is not ready." };
  }
  const test = await testWhatsAppPhoneNumber({
    accessToken: stored.token,
    phoneNumberId: base.phoneNumberId,
    fetchImpl,
  });
  const row = applyOwnAccountTest(base, {
    wabaId: base.wabaId,
    phoneNumberId: base.phoneNumberId,
    displayPhoneNumber: base.displayPhoneNumber,
    accessTokenEncrypted: base.accessTokenEncrypted,
    credentialFingerprint: base.credentialFingerprint,
    test,
    now,
    userId: actor.id,
  });
  await upsertCompanyWhatsAppConnection(row);
  const view = await viewAfterWrite(actor, row, fetchImpl);
  if (!test.ok) return { ok: false, message: test.message, view };
  return { ok: true, view };
}

export async function removeCompanyWhatsAppForActor(
  actor: CompanyWhatsAppActor,
  tenantId: string,
  fetchImpl?: typeof fetch,
): Promise<{ ok: true; view: CompanyWhatsAppView } | { ok: false; message: string }> {
  const target = tenantId.trim();
  const existing = target && target !== "platform" ? await loadCompanyWhatsAppConnection(target) : null;
  const gate = writeGate(actor, target, existing?.managementMode ?? "admin_managed");
  if (!gate.ok) return gate;
  const now = new Date().toISOString();
  const row = applyRemoveCompanyWhatsApp(
    existing ?? emptyCompanyWhatsAppConnection(target, now),
    now,
    actor.id,
  );
  await upsertCompanyWhatsAppConnection(row);
  return { ok: true, view: await viewAfterWrite(actor, row, fetchImpl) };
}

export async function revealCompanyWhatsAppTokenForActor(
  actor: CompanyWhatsAppActor,
  tenantId: string,
  password: string,
  verifyPassword: (userId: string, password: string) => Promise<boolean>,
): Promise<{ ok: true; accessToken: string } | { ok: false; message: string }> {
  const target = tenantId.trim();
  const existing = target && target !== "platform" ? await loadCompanyWhatsAppConnection(target) : null;
  const gate = writeGate(actor, target, existing?.managementMode ?? "admin_managed");
  if (!gate.ok) return gate;
  const passwordOk = await verifyPassword(actor.id, password);
  if (!passwordOk) return { ok: false, message: "Password is incorrect." };
  const stored = decryptStoredToken(existing);
  if (!stored.token) return { ok: false, message: "No WhatsApp access token is saved." };
  return { ok: true, accessToken: stored.token };
}
