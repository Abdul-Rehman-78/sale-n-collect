import { decryptEmailCredentials } from "@/lib/email-center/secrets";
import { getSupabaseServiceRole } from "@/lib/supabase/server";

/**
 * Signing secrets for inbound provider webhooks, read from encrypted provider
 * credentials. A tenant id reads CompanyEmailProvider; "platform" reads
 * PlatformEmailProvider.
 *
 * A company endpoint answers null when its row is missing, disabled, or set to
 * inherit platform defaults. Platform secrets never verify a company endpoint.
 */

export const PLATFORM_WEBHOOK_TENANT = "platform";

type ProviderRow = {
  encryptedCredentials: string;
  enabled: boolean;
  usePlatformDefaults?: boolean;
};

async function readProviderCredentials(
  tenantId: string,
  provider: "resend" | "resend_receiving",
): Promise<Record<string, unknown> | null> {
  const db = getSupabaseServiceRole();
  const isPlatform = tenantId === PLATFORM_WEBHOOK_TENANT;

  const query = isPlatform
    ? db
        .from("PlatformEmailProvider")
        .select('"encryptedCredentials", enabled')
        .eq("provider", provider)
        .maybeSingle()
    : db
        .from("CompanyEmailProvider")
        .select('"encryptedCredentials", enabled, "usePlatformDefaults"')
        .eq("tenantId", tenantId)
        .eq("provider", provider)
        .maybeSingle();

  const { data, error } = await query;
  if (error) throw new Error(`Provider credential lookup failed: ${error.message}`);
  const row = data as ProviderRow | null;
  if (!row || !row.enabled) return null;
  if (!isPlatform && row.usePlatformDefaults) return null;
  if (!row.encryptedCredentials) return null;

  try {
    const parsed = decryptEmailCredentials<unknown>(row.encryptedCredentials);
    return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    // Undecryptable credentials are treated as unset. Never surface the ciphertext.
    return null;
  }
}

function nonEmptySecret(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

/** Svix signing secret for the Resend send-event endpoint of a tenant (or "platform"). */
export async function resolveSendWebhookSecret(tenantId: string): Promise<string | null> {
  const credentials = await readProviderCredentials(tenantId, "resend");
  return nonEmptySecret(credentials?.sendWebhookSecret);
}

/**
 * Every Svix signing secret that may sign a send event for a tenant (or "platform"): the saved
 * secret first, then, for the platform only, the secret of each backup Resend account. Each Resend
 * account signs its own webhooks, so an event from a backup account verifies with its own secret.
 */
export async function resolveSendWebhookSecrets(tenantId: string): Promise<string[]> {
  const credentials = await readProviderCredentials(tenantId, "resend");
  const secrets: string[] = [];
  const primary = nonEmptySecret(credentials?.sendWebhookSecret);
  if (primary) secrets.push(primary);
  if (tenantId === PLATFORM_WEBHOOK_TENANT && Array.isArray(credentials?.fallbacks)) {
    for (const entry of credentials.fallbacks) {
      const secret =
        entry && typeof entry === "object" ? nonEmptySecret((entry as Record<string, unknown>).sendWebhookSecret) : null;
      if (secret && !secrets.includes(secret)) secrets.push(secret);
    }
  }
  return secrets;
}

/** Svix signing secret for the Resend receiving endpoint of a tenant (or "platform"). */
export async function resolveReceivingWebhookSecret(tenantId: string): Promise<string | null> {
  const credentials = await readProviderCredentials(tenantId, "resend_receiving");
  return nonEmptySecret(credentials?.webhookSecret);
}

/**
 * Resend API keys for a tenant's send transport. Used only to fetch the body of
 * a received email. Falls back to the platform key when the company inherits
 * platform defaults.
 */
export async function resolveResendApiKeys(tenantId: string): Promise<string[]> {
  const own = await readProviderCredentials(tenantId, "resend");
  const keys = Array.isArray(own?.apiKeys) ? own.apiKeys : [];
  const usable = keys.map(nonEmptySecret).filter((key): key is string => key !== null);
  if (usable.length > 0 || tenantId === PLATFORM_WEBHOOK_TENANT) return usable;

  const platform = await readProviderCredentials(PLATFORM_WEBHOOK_TENANT, "resend");
  const platformKeys = Array.isArray(platform?.apiKeys) ? platform.apiKeys : [];
  return platformKeys.map(nonEmptySecret).filter((key): key is string => key !== null);
}
