import "server-only";

import { readResendApiKeys, readResendFallbacks } from "@/lib/email-center/engine/resolve-route";
import { platformSendAccounts, type PlatformSendAccount } from "@/lib/email-center/engine/resend-accounts";
import { createSendDeps } from "@/lib/email-center/send";
import { createResendExhaustionStore } from "@/lib/email-center/store/resend-exhaustion-store";
import { createEmailCenterStores } from "@/lib/email-center/store";

/** The main account's own From address, stored when a backup was made the main account. */
export function mainFromEmail(credentials: unknown): string {
  const raw = credentials && typeof credentials === "object" ? (credentials as Record<string, unknown>).fromEmail : null;
  return typeof raw === "string" ? raw.trim() : "";
}

/**
 * The address platform-routed mail goes out from right now: the account in use (a backup when the main
 * one is out of quota), else the platform default from EMAIL_FROM.
 */
export async function platformSendingFromEmail(): Promise<string> {
  const accounts = await loadPlatformSendAccounts();
  return accounts.find((account) => account.inUse)?.fromEmail || createSendDeps().platformFromEmail;
}

/**
 * The platform Resend accounts in sending order, with the one in use marked. Empty when the platform
 * has no saved Resend key. A failed read of the quota memory counts as nothing exhausted.
 */
export async function loadPlatformSendAccounts(): Promise<PlatformSendAccount[]> {
  try {
    const row = await createEmailCenterStores().providers.getPlatformProviderCredentials("resend");
    const apiKeys = row?.enabled ? readResendApiKeys(row.credentials) : [];
    if (!row || apiKeys.length === 0) return [];
    const marks = await createResendExhaustionStore().load().catch(() => ({}) as Record<string, string>);
    return platformSendAccounts({
      primary: {
        apiKeys,
        fromEmail: mainFromEmail(row.credentials) || createSendDeps().platformFromEmail,
      },
      fallbacks: readResendFallbacks(row.credentials),
      marks,
      nowMs: Date.now(),
    });
  } catch {
    return [];
  }
}
