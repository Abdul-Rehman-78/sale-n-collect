import "server-only";

import type { ProviderStore } from "@/lib/email-center/contracts";
import {
  decryptEmailCredentials,
  encryptEmailCredentials,
  fingerprintSecret,
} from "@/lib/email-center/secrets";

import {
  asBoolean,
  asText,
  EmailStoreError,
  isRecord,
  nowIso,
  requireTenant,
  resolveDb,
  throwOnDbError,
  toIsoOr,
  type EmailDb,
} from "./shared";

const COMPANY_TABLE = "CompanyEmailProvider";
const PLATFORM_TABLE = "PlatformEmailProvider";
const PROVIDERS = ["resend", "smtp", "smtp_outlook", "resend_receiving"] as const;

export type EmailProviderName = (typeof PROVIDERS)[number];

/**
 * Plaintext shape of a provider's credentials, encrypted at rest. Only the keys
 * below affect the masked view; transports may store additional fields.
 */
export type StoredProviderCredentials = {
  apiKeys?: unknown;
  password?: unknown;
  webhookSecret?: unknown;
  sendWebhookSecret?: unknown;
  [key: string]: unknown;
};

/** Presence flags for one provider row. Never carries plaintext or ciphertext. */
export type ProviderMaskedFlags = {
  hasApiKeys: boolean;
  apiKeyCount: number;
  hasSmtpPassword: boolean;
  hasWebhookSecret: boolean;
  hasSendWebhookSecret: boolean;
  fingerprint: string;
};

/** Masked provider row for the company and superadmin settings screens. */
export type ProviderView = ProviderMaskedFlags & {
  provider: string;
  enabled: boolean;
  usePlatformDefaults: boolean;
  updatedBy: string;
  updatedAt: string;
};

export type ProviderSecretRow = {
  encryptedCredentials: string;
  credentialFingerprint: string;
};

export type ProviderWriteOptions = {
  usePlatformDefaults: boolean;
  enabled: boolean;
  updatedBy: string;
};

export type PlatformProviderWriteOptions = {
  enabled: boolean;
  updatedBy: string;
};

function assertProvider(provider: string): EmailProviderName {
  if (!(PROVIDERS as readonly string[]).includes(provider)) {
    throw new EmailStoreError(`Unknown email provider: ${provider}`, "VALIDATION");
  }
  return provider as EmailProviderName;
}

function isNonEmptyString(value: unknown): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Presence-only view of a provider row. Decrypts server-side to count keys, then
 * discards the plaintext. An unreadable ciphertext reads as absent; the send path
 * fails loudly on the same row, so the masked view never hides a live send.
 */
export function maskProviderView(row: ProviderSecretRow): ProviderMaskedFlags {
  const absent: ProviderMaskedFlags = {
    hasApiKeys: false,
    apiKeyCount: 0,
    hasSmtpPassword: false,
    hasWebhookSecret: false,
    hasSendWebhookSecret: false,
    fingerprint: row.credentialFingerprint,
  };
  if (!row.encryptedCredentials) return absent;

  let decrypted: unknown;
  try {
    decrypted = decryptEmailCredentials<unknown>(row.encryptedCredentials);
  } catch {
    return absent;
  }
  const payload: Record<string, unknown> = isRecord(decrypted) ? decrypted : {};
  const apiKeys = Array.isArray(payload.apiKeys) ? payload.apiKeys.filter(isNonEmptyString) : [];

  return {
    hasApiKeys: apiKeys.length > 0,
    apiKeyCount: apiKeys.length,
    hasSmtpPassword: isNonEmptyString(payload.password),
    hasWebhookSecret: isNonEmptyString(payload.webhookSecret),
    hasSendWebhookSecret: isNonEmptyString(payload.sendWebhookSecret),
    fingerprint: row.credentialFingerprint,
  };
}

function decryptOrNull(ciphertext: string): unknown {
  return ciphertext ? decryptEmailCredentials<unknown>(ciphertext) : null;
}

/** Encrypts and stores one company provider. Plaintext is never written. */
export async function saveCompanyProviderCredentials(
  tenantId: string,
  provider: EmailProviderName,
  plaintextCredentials: StoredProviderCredentials,
  options: ProviderWriteOptions,
  client?: EmailDb,
): Promise<void> {
  const tenant = requireTenant(tenantId);
  const name = assertProvider(provider);
  const encryptedCredentials = encryptEmailCredentials(plaintextCredentials);
  const credentialFingerprint = await fingerprintSecret(JSON.stringify(plaintextCredentials));
  const { error } = await resolveDb(client)
    .from(COMPANY_TABLE)
    .upsert(
      {
        tenantId: tenant,
        provider: name,
        encryptedCredentials,
        keyVersion: 1,
        credentialFingerprint,
        usePlatformDefaults: options.usePlatformDefaults,
        enabled: options.enabled,
        updatedBy: options.updatedBy,
        updatedAt: nowIso(),
      },
      { onConflict: "tenantId,provider" },
    );
  throwOnDbError(error, "save company email provider");
}

/** Encrypts and stores one platform-owned provider (superadmin "Platform Service"). */
export async function savePlatformProviderCredentials(
  provider: EmailProviderName,
  plaintextCredentials: StoredProviderCredentials,
  options: PlatformProviderWriteOptions,
  client?: EmailDb,
): Promise<void> {
  const name = assertProvider(provider);
  const encryptedCredentials = encryptEmailCredentials(plaintextCredentials);
  const credentialFingerprint = await fingerprintSecret(JSON.stringify(plaintextCredentials));
  const { error } = await resolveDb(client)
    .from(PLATFORM_TABLE)
    .upsert(
      {
        provider: name,
        encryptedCredentials,
        keyVersion: 1,
        credentialFingerprint,
        enabled: options.enabled,
        updatedBy: options.updatedBy,
        updatedAt: nowIso(),
      },
      { onConflict: "provider" },
    );
  throwOnDbError(error, "save platform email provider");
}

const COMPANY_VIEW_COLUMNS =
  "provider, encryptedCredentials, credentialFingerprint, usePlatformDefaults, enabled, updatedBy, updatedAt";
const PLATFORM_VIEW_COLUMNS = "provider, encryptedCredentials, credentialFingerprint, enabled, updatedBy, updatedAt";

function toView(row: Record<string, unknown>, usePlatformDefaults: boolean): ProviderView {
  return {
    ...maskProviderView({
      encryptedCredentials: asText(row.encryptedCredentials),
      credentialFingerprint: asText(row.credentialFingerprint),
    }),
    provider: asText(row.provider),
    enabled: asBoolean(row.enabled, true),
    usePlatformDefaults,
    updatedBy: asText(row.updatedBy),
    updatedAt: toIsoOr(asText(row.updatedAt)),
  };
}

/** Masked company provider rows for one tenant. Never returns credentials. */
export async function loadCompanyProviderViews(tenantId: string, client?: EmailDb): Promise<ProviderView[]> {
  const tenant = requireTenant(tenantId);
  const { data, error } = await resolveDb(client)
    .from(COMPANY_TABLE)
    .select(COMPANY_VIEW_COLUMNS)
    .eq("tenantId", tenant)
    .order("provider", { ascending: true });
  throwOnDbError(error, "load company email provider views");
  const rows = Array.isArray(data) ? (data as unknown as Record<string, unknown>[]) : [];
  return rows.map((row) => toView(row, asBoolean(row.usePlatformDefaults, true)));
}

/** Masked platform provider rows for the superadmin screen. Never returns credentials. */
export async function loadPlatformProviderViews(client?: EmailDb): Promise<ProviderView[]> {
  const { data, error } = await resolveDb(client)
    .from(PLATFORM_TABLE)
    .select(PLATFORM_VIEW_COLUMNS)
    .order("provider", { ascending: true });
  throwOnDbError(error, "load platform email provider views");
  const rows = Array.isArray(data) ? (data as unknown as Record<string, unknown>[]) : [];
  return rows.map((row) => toView(row, false));
}

export function createProviderStore(client?: EmailDb): ProviderStore {
  const db = () => resolveDb(client);

  return {
    async getCompanyProviderCredentials(tenantId, provider) {
      const tenant = requireTenant(tenantId);
      const name = assertProvider(provider);
      const { data, error } = await db()
        .from(COMPANY_TABLE)
        .select("usePlatformDefaults, enabled, encryptedCredentials")
        .eq("tenantId", tenant)
        .eq("provider", name)
        .maybeSingle();
      throwOnDbError(error, "load company email provider");
      if (!data) return null;
      const row = data as unknown as Record<string, unknown>;
      return {
        usePlatformDefaults: asBoolean(row.usePlatformDefaults, true),
        enabled: asBoolean(row.enabled, true),
        credentials: decryptOrNull(asText(row.encryptedCredentials)),
      };
    },

    async getPlatformProviderCredentials(provider) {
      // Platform rows have no tenant column; they are keyed by provider only.
      const name = assertProvider(provider);
      const { data, error } = await db()
        .from(PLATFORM_TABLE)
        .select("enabled, encryptedCredentials")
        .eq("provider", name)
        .maybeSingle();
      throwOnDbError(error, "load platform email provider");
      if (!data) return null;
      const row = data as unknown as Record<string, unknown>;
      return {
        enabled: asBoolean(row.enabled, true),
        credentials: decryptOrNull(asText(row.encryptedCredentials)),
      };
    },
  };
}
