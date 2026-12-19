/**
 * Secret field changes for provider credentials (Replace / Keep current / Remove). PURE.
 *
 * Plaintext credentials exist only in server code. The UI sends a SecretChange per
 * field, the server merges it into the decrypted current payload, and the result
 * is encrypted again. The UI never receives a stored secret back.
 */

import { MAX_PLATFORM_FALLBACKS } from "@/lib/email-center/contracts";
import { FROM_NAME_MAX_LENGTH, isPublicMailDomain } from "@/lib/email-center/engine/from-identity";
import { readResendFallbacks } from "@/lib/email-center/engine/resolve-route";

export type SecretChange = { action: "keep" } | { action: "replace"; value: string } | { action: "remove" };

export type SecretChangeError = "value_required";

export type SecretResult = { ok: true; value: string | null } | { ok: false; error: SecretChangeError };

/** Applies one change to a single secret. Keep returns the current value; remove clears it. */
export function applySecretChange(current: string | null, change: SecretChange): SecretResult {
  if (change.action === "keep") return { ok: true, value: current };
  if (change.action === "remove") return { ok: true, value: null };
  const trimmed = change.value.trim();
  return trimmed ? { ok: true, value: trimmed } : { ok: false, error: "value_required" };
}

function stringValue(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/**
 * Resend keys typed in the "API keys" textarea, one per line. Lines are trimmed,
 * blanks dropped and duplicates removed, so the stored list never repeats a key.
 */
export function parseApiKeyLines(value: string): string[] {
  const seen = new Set<string>();
  const keys: string[] = [];
  for (const line of value.split(/\r?\n/)) {
    const key = line.trim();
    if (key && !seen.has(key)) {
      seen.add(key);
      keys.push(key);
    }
  }
  return keys;
}

/** Every stored Resend key from a decrypted payload (apiKeys, or the legacy single apiKey). */
export function currentApiKeys(payload: Record<string, unknown>): string[] {
  if (Array.isArray(payload.apiKeys)) {
    const keys = payload.apiKeys
      .map(stringValue)
      .filter((key): key is string => key !== null);
    if (keys.length > 0) return keys;
  }
  const legacy = stringValue(payload.apiKey);
  return legacy ? [legacy] : [];
}

/** Current Resend key from a decrypted payload (first entry of apiKeys, or the legacy apiKey). */
export function currentApiKey(payload: Record<string, unknown>): string | null {
  return currentApiKeys(payload)[0] ?? null;
}

/**
 * Applies a change to the Resend key list. Keep returns every stored key, remove
 * returns none, and replace takes the textarea lines (at least one is required).
 */
export function applyApiKeysChange(
  current: Record<string, unknown>,
  change: SecretChange,
): { ok: true; keys: string[] } | { ok: false; error: SecretChangeError } {
  if (change.action === "keep") return { ok: true, keys: currentApiKeys(current) };
  if (change.action === "remove") return { ok: true, keys: [] };
  const keys = parseApiKeyLines(change.value);
  return keys.length > 0 ? { ok: true, keys } : { ok: false, error: "value_required" };
}

export type CredentialBuild = { ok: true; payload: Record<string, unknown> } | { ok: false; missing: string[] };

export type SmtpCredentialInput = {
  host: string;
  port: number;
  secure: boolean;
  username: string;
  password: SecretChange;
  /** Optional From display name. See applyFromNameChange. */
  fromName?: string;
};

export type ResendSendCredentialInput = {
  apiKey: SecretChange;
  /** Optional. Remove or keep when no secret is stored leaves the field absent. */
  sendWebhookSecret: SecretChange;
  /** Optional From display name. See applyFromNameChange. */
  fromName?: string;
};

/** True when a From name change is absent (keep) or at most FROM_NAME_MAX_LENGTH characters once trimmed. */
export function fromNameIsValid(fromName: string | undefined): boolean {
  return fromName === undefined || [...fromName.trim()].length <= FROM_NAME_MAX_LENGTH;
}

/**
 * Applies the optional From display name to a platform send payload. Undefined keeps
 * the stored name, a blank value clears it, and anything else is stored trimmed.
 * Callers check fromNameIsValid first.
 */
export function applyFromNameChange(payload: Record<string, unknown>, fromName: string | undefined): void {
  if (fromName === undefined) return;
  const trimmed = fromName.trim();
  if (trimmed) payload.fromName = trimmed;
  else delete payload.fromName;
}

export type ResendReceivingCredentialInput = {
  apiKey: SecretChange;
  webhookSecret: SecretChange;
};

const RESEND_SEND_KEYS = ["apiKeys", "apiKey", "sendWebhookSecret"] as const;
const RESEND_RECEIVING_KEYS = ["apiKeys", "apiKey", "webhookSecret"] as const;
const SMTP_KEYS = ["host", "port", "secure", "username", "password"] as const;

/** Copy of the payload without the keys the form controls. Other keys are kept as they are. */
function withoutKeys(payload: Record<string, unknown>, keys: readonly string[]): Record<string, unknown> {
  const next: Record<string, unknown> = { ...payload };
  for (const key of keys) delete next[key];
  return next;
}

export function buildResendSendCredentials(
  current: Record<string, unknown>,
  input: ResendSendCredentialInput,
): CredentialBuild {
  const apiKeys = applyApiKeysChange(current, input.apiKey);
  const webhook = applySecretChange(stringValue(current.sendWebhookSecret), input.sendWebhookSecret);

  const missing: string[] = [];
  const keys = apiKeys.ok ? apiKeys.keys : [];
  // Remove clears the stored key list on purpose. The route then needs verification
  // again before it can send, so an empty list is saved as a draft only.
  const removingKeys = input.apiKey.action === "remove";
  const keysOk = keys.length > 0 || removingKeys;
  if (!keysOk) missing.push("apiKey");
  if (!webhook.ok) missing.push("sendWebhookSecret");
  const fromNameOk = fromNameIsValid(input.fromName);
  if (!fromNameOk) missing.push("fromName");
  if (!keysOk || !webhook.ok || !fromNameOk) return { ok: false, missing };

  const payload = withoutKeys(current, RESEND_SEND_KEYS);
  payload.apiKeys = keys;
  if (webhook.value) payload.sendWebhookSecret = webhook.value;
  applyFromNameChange(payload, input.fromName);
  return { ok: true, payload };
}

export function buildResendReceivingCredentials(
  current: Record<string, unknown>,
  input: ResendReceivingCredentialInput,
): CredentialBuild {
  const apiKeys = applyApiKeysChange(current, input.apiKey);
  const webhook = applySecretChange(stringValue(current.webhookSecret), input.webhookSecret);

  const missing: string[] = [];
  const keys = apiKeys.ok ? apiKeys.keys : [];
  const secret = webhook.ok ? webhook.value : null;
  // Remove clears the stored key or secret on purpose, so it needs no replacement value.
  // Replace with a blank value and keep with nothing stored still fail.
  const removingKey = input.apiKey.action === "remove";
  const removingSecret = input.webhookSecret.action === "remove";
  if (keys.length === 0 && !removingKey) missing.push("apiKey");
  if (!secret && !removingSecret) missing.push("webhookSecret");
  if (missing.length > 0) return { ok: false, missing };

  const payload = withoutKeys(current, RESEND_RECEIVING_KEYS);
  payload.apiKeys = keys;
  if (secret) payload.webhookSecret = secret;
  return { ok: true, payload };
}

export function buildSmtpCredentials(current: Record<string, unknown>, input: SmtpCredentialInput): CredentialBuild {
  const host = input.host.trim();
  const username = input.username.trim();
  const password = applySecretChange(stringValue(current.password), input.password);
  const secret = password.ok ? password.value : null;

  const missing: string[] = [];
  if (!host) missing.push("host");
  if (!username) missing.push("username");
  if (!Number.isInteger(input.port) || input.port < 1 || input.port > 65535) missing.push("port");
  if (!secret) missing.push("password");
  if (!fromNameIsValid(input.fromName)) missing.push("fromName");
  if (missing.length > 0 || !secret) return { ok: false, missing };

  const payload = withoutKeys(current, SMTP_KEYS);
  payload.host = host;
  payload.port = input.port;
  payload.secure = input.secure;
  payload.username = username;
  payload.password = secret;
  applyFromNameChange(payload, input.fromName);
  return { ok: true, payload };
}

/** Non-secret SMTP fields for display. The password is never included. */
export function smtpPublicFields(payload: Record<string, unknown>): {
  host: string;
  port: number | null;
  secure: boolean;
  username: string;
} {
  return {
    host: stringValue(payload.host) ?? "",
    port: typeof payload.port === "number" && Number.isInteger(payload.port) ? payload.port : null,
    secure: payload.secure === true,
    username: stringValue(payload.username) ?? "",
  };
}

/** Parses one SecretChange from untrusted input. Anything malformed is null. */
export function parseSecretChange(value: unknown): SecretChange | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (raw.action === "keep" || raw.action === "remove") return { action: raw.action };
  if (raw.action === "replace" && typeof raw.value === "string") return { action: "replace", value: raw.value };
  return null;
}

/* ------------------------------------------------------------------ */
/* Backup Resend accounts (platform Resend route)                      */
/* ------------------------------------------------------------------ */

/**
 * One row of the "Fallback accounts" editor. `source` is the position of this account in the
 * stored list (null for a new one); Keep reads the stored key and webhook secret from there.
 * The array order is the priority order. A stored account left out of the list is removed.
 */
export type ResendFallbackSlotInput = {
  source: number | null;
  fromEmail: string;
  fromName?: string;
  apiKey: SecretChange;
  sendWebhookSecret: SecretChange;
};

export type FallbackBuild =
  | {
      ok: true;
      payload: Record<string, unknown>;
      /** Positions (in the saved list) of accounts whose key or From address is new or changed. They get probed. */
      changed: number[];
    }
  | { ok: false; missing: string[] };

const FALLBACK_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Builds the platform Resend credentials with the backup accounts replaced. Everything else on the
 * payload (primary keys, webhook secret, From name) is kept as it is. PURE.
 */
export function buildResendFallbacks(
  current: Record<string, unknown>,
  slots: readonly ResendFallbackSlotInput[],
): FallbackBuild {
  if (slots.length > MAX_PLATFORM_FALLBACKS) return { ok: false, missing: ["fallbacks_max"] };
  const stored = readResendFallbacks(current);
  const primaryKeys = new Set(currentApiKeys(current));
  const seenKeys = new Set<string>();
  const accounts: Array<Record<string, unknown>> = [];
  const changed: number[] = [];
  const missing: string[] = [];

  slots.forEach((slot, index) => {
    const before = slot.source !== null ? stored[slot.source] : undefined;
    const fromEmail = slot.fromEmail.trim();
    if (!FALLBACK_EMAIL.test(fromEmail) || isPublicMailDomain(fromEmail)) missing.push(`fallback_${index}_fromEmail`);
    if (!fromNameIsValid(slot.fromName)) missing.push(`fallback_${index}_fromName`);

    const key = applySecretChange(before?.apiKeys[0] ?? null, slot.apiKey);
    const apiKey = key.ok ? key.value : null;
    if (!apiKey) missing.push(`fallback_${index}_apiKey`);
    else if (primaryKeys.has(apiKey) || seenKeys.has(apiKey)) missing.push(`fallback_${index}_duplicateKey`);
    else seenKeys.add(apiKey);

    const secret = applySecretChange(before?.sendWebhookSecret ?? null, slot.sendWebhookSecret);
    if (!secret.ok) missing.push(`fallback_${index}_sendWebhookSecret`);

    const name = (slot.fromName === undefined ? before?.fromName : slot.fromName.trim()) ?? "";
    if (!apiKey || missing.length > 0) return;
    accounts.push({
      // A kept key keeps every key the account already had (a swapped-in main account may hold several).
      apiKeys: slot.apiKey.action === "keep" && before?.apiKeys.includes(apiKey) ? before.apiKeys : [apiKey],
      fromEmail,
      ...(name ? { fromName: name } : {}),
      ...(secret.ok && secret.value ? { sendWebhookSecret: secret.value } : {}),
    });
    if (!before || before.apiKeys[0] !== apiKey || before.fromEmail.toLowerCase() !== fromEmail.toLowerCase()) {
      changed.push(accounts.length - 1);
    }
  });

  if (missing.length > 0) return { ok: false, missing };
  const payload: Record<string, unknown> = { ...current };
  if (accounts.length > 0) payload.fallbacks = accounts;
  else delete payload.fallbacks;
  return { ok: true, payload, changed };
}

/** Parses the fallback editor rows from untrusted input. Anything malformed is null (the whole save is refused). */
export function parseFallbackSlots(value: unknown): ResendFallbackSlotInput[] | null {
  if (!Array.isArray(value)) return null;
  const slots: ResendFallbackSlotInput[] = [];
  for (const entry of value) {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) return null;
    const raw = entry as Record<string, unknown>;
    const source = raw.source === null || raw.source === undefined ? null : raw.source;
    if (source !== null && (typeof source !== "number" || !Number.isInteger(source) || source < 0)) return null;
    slots.push({
      source,
      fromEmail: typeof raw.fromEmail === "string" ? raw.fromEmail : "",
      fromName: typeof raw.fromName === "string" ? raw.fromName : undefined,
      apiKey: parseSecretChange(raw.apiKey) ?? { action: "keep" },
      sendWebhookSecret: parseSecretChange(raw.sendWebhookSecret) ?? { action: "keep" },
    });
  }
  return slots;
}
