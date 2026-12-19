import "server-only";

import { loadAppRow, loadCompanyRow } from "@/lib/llm/admin/llm-settings-data";
import {
  type LlmCapability,
  type LlmProviderCredentials,
  type LlmRuntimeProviderEntry,
  type PurchaseImportChainEntry,
  type PurchaseImportInvokeCredential,
} from "@/lib/llm/config/llm-provider-fields";
import { resolveLlmRuntimeConfigFromSettings } from "@/lib/llm/config/llm-provider-support-matrix";
import { LlmSettingsError } from "@/lib/llm/config/llm-settings-errors";
import { decryptLlmSecret } from "@/lib/security/llm-secrets-crypto";

export type PurchaseImportLlmCapability = LlmCapability;

/** @deprecated Use `PurchaseImportChainEntry` from llm-provider-fields. */
export type ResolvedPurchaseImportChainEntry = PurchaseImportChainEntry;

function toInvokeCredentials(list: LlmProviderCredentials[]): PurchaseImportInvokeCredential[] {
  return list.map((cred) => {
    if (cred.provider === "cloudflare_workers_ai") {
      return { accountId: cred.accountId, apiToken: cred.apiToken };
    }
    return { apiKey: cred.apiKey };
  });
}

export async function resolveLlmRuntimeProviders(
  tenantId: string,
  capability: LlmCapability
): Promise<LlmRuntimeProviderEntry[]> {
  const [appSettings, companySettings] = await Promise.all([
    loadAppRow(),
    loadCompanyRow(tenantId),
  ]);

  try {
    const resolved = resolveLlmRuntimeConfigFromSettings({
      capability,
      tenantId,
      appSettings,
      companySettings,
      decryptSecret: decryptLlmSecret,
    });
    return resolved.providers;
  } catch (err) {
    if (err instanceof LlmSettingsError) {
      return [];
    }
    throw err;
  }
}

export async function resolvePurchaseImportChain(
  tenantId: string,
  capability: PurchaseImportLlmCapability
): Promise<PurchaseImportChainEntry[]> {
  const providers = await resolveLlmRuntimeProviders(tenantId, capability);
  return providers.map((entry) => ({
    provider: entry.provider,
    model: entry.model,
    envBacked: entry.envBacked,
    credentials: toInvokeCredentials(entry.credentialsList),
  }));
}
