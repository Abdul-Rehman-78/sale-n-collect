import "server-only";

import type { CompanyEmailSettingsRow } from "@/lib/email-center/contracts";
import type { TenantEmailSettings } from "@/lib/document-email/types";
import { decryptLlmSecret } from "@/lib/security/llm-secrets-crypto";

/** AppSetting key that holds the legacy per-company document email settings JSON. */
export const LEGACY_EMAIL_SETTINGS_KEY = "document_email_settings_v1";

/** Actor recorded on rows written by the backfill. */
export const EMAIL_BACKFILL_ACTOR = "email-backfill";

const DEFAULT_SMTP_PORT = 587;
const DEFAULT_SYNC_LOOKBACK_MINUTES = 10080;

/** Plaintext SMTP credentials. Shape matches the SMTP reader in resolve-route. */
export type LegacySmtpCredentials = {
  host: string;
  port: number;
  secure: boolean;
  username: string;
  password: string;
};

/** Parses the raw AppSetting value. Returns null for empty or malformed JSON. */
export function parseLegacyTenantEmailSettings(raw: string): TenantEmailSettings | null {
  if (!raw.trim()) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
    return parsed as TenantEmailSettings;
  } catch {
    return null;
  }
}

/**
 * Splits the legacy comma or semicolon separated recipient string into a
 * trimmed, de-duplicated list. Entries without "@" are dropped.
 */
export function splitLegacyAddressList(value: string | null | undefined): string[] {
  if (!value) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of value.split(/[,;\s]+/)) {
    const address = part.trim();
    if (!address.includes("@")) continue;
    const key = address.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(address);
  }
  return out;
}

/**
 * Maps the legacy sender identity and rules onto the company settings row.
 * Pure: no database or secret access. The SMTP password is handled separately.
 */
export function mapLegacyTenantEmailSettings(
  legacy: TenantEmailSettings,
  tenantId: string,
  now: Date = new Date(),
): CompanyEmailSettingsRow {
  return {
    tenantId,
    managementMode: "admin_managed",
    allowGmailOAuth: true,
    allowReadyRouteSelection: true,
    senderName: legacy.senderName?.trim() ?? "",
    senderEmail: legacy.senderEmail?.trim() ?? "",
    replyTo: legacy.replyTo?.trim() ?? "",
    defaultCc: splitLegacyAddressList(legacy.defaultCc),
    defaultBcc: splitLegacyAddressList(legacy.defaultBcc),
    signature: legacy.signature ?? "",
    bankDetails: legacy.bankDetails ?? "",
    syncLookbackMinutes: DEFAULT_SYNC_LOOKBACK_MINUTES,
    syncKeywords: [],
    activeSendKey: "",
    updatedBy: EMAIL_BACKFILL_ACTOR,
    updatedAt: now.toISOString(),
  };
}

function normalizePort(value: unknown): number {
  const port = typeof value === "number" ? value : Number(value);
  return Number.isInteger(port) && port > 0 && port <= 65535 ? port : DEFAULT_SMTP_PORT;
}

/**
 * Decrypts the legacy SMTP password (plain encryptLlmSecret ciphertext) and
 * returns credentials ready for saveCompanyProviderCredentials. Returns null
 * when the host or the password ciphertext is missing. A ciphertext that does
 * not decrypt throws, so the caller can count it as a failure. The password is
 * never logged.
 */
export function mapLegacySmtpCredentials(legacy: TenantEmailSettings): LegacySmtpCredentials | null {
  const host = legacy.smtpHost?.trim() ?? "";
  const ciphertext = legacy.smtpPasswordEnc ?? "";
  if (!host || !ciphertext) return null;

  const password = decryptLlmSecret(ciphertext);
  if (!password) return null;

  const port = normalizePort(legacy.smtpPort);
  return {
    host,
    port,
    secure: legacy.smtpSecure === true,
    username: legacy.smtpUsername?.trim() ?? "",
    password,
  };
}
