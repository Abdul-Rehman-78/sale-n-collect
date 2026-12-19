import {
  countLlmProviderCredentials,
  extractCloudflareAccountIds,
  LLM_CAPABILITY_KEYS,
  LLM_PROVIDER_KEYS,
  type LlmCapability,
  type LlmCapabilityPriorities,
  type LlmProvider,
  type LlmProviderModelsMap,
  type LlmProviderSecretsMap,
  resolveCapabilityPriorityList,
} from "@/lib/llm/config/llm-provider-fields";
import { envBootstrapPlaintextForProvider, isEnvBootstrapProvider } from "@/lib/llm/config/env-bootstrap";
import { decryptLlmSecret } from "@/lib/security/llm-secrets-crypto";

export type LlmProviderSlotStatus = {
  index: number;
  configured: boolean;
};

export type LlmProviderViewStatus = {
  configured: boolean;
  credentialCount: number;
  envBacked: boolean;
  slots: LlmProviderSlotStatus[];
  accountId?: string;
  accountIds?: string[];
};

export type LlmSettingsView = {
  priorities: Record<LlmCapability, LlmProvider[]>;
  models: LlmProviderModelsMap;
  providers: Record<LlmProvider, LlmProviderViewStatus>;
  updatedAt: string | null;
  updatedBy: string | null;
  useAppDefaults?: boolean;
  effectiveScope: "app" | "company";
};

function emptyProviderStatus(): Record<LlmProvider, LlmProviderViewStatus> {
  const out: Record<LlmProvider, LlmProviderViewStatus> = {} as Record<
    LlmProvider,
    LlmProviderViewStatus
  >;
  for (const provider of LLM_PROVIDER_KEYS) {
    out[provider] = { configured: false, credentialCount: 0, envBacked: false, slots: [] };
  }
  return out;
}

export function buildEffectivePriorities(
  overrides: LlmCapabilityPriorities | null | undefined
): Record<LlmCapability, LlmProvider[]> {
  return Object.fromEntries(
    LLM_CAPABILITY_KEYS.map((capability) => [
      capability,
      resolveCapabilityPriorityList(capability, overrides),
    ])
  ) as Record<LlmCapability, LlmProvider[]>;
}

function buildSlots(credentialCount: number): LlmProviderSlotStatus[] {
  if (credentialCount <= 0) {
    return [];
  }
  return Array.from({ length: credentialCount }, (_, index) => ({
    index,
    configured: true,
  }));
}

export function redactProviderSecretsForView(
  secrets: LlmProviderSecretsMap | null | undefined
): Record<LlmProvider, LlmProviderViewStatus> {
  const status = emptyProviderStatus();

  for (const provider of LLM_PROVIDER_KEYS) {
    const ciphertext = secrets?.[provider]?.trim();

    if (ciphertext) {
      let credentialCount = 1;
      try {
        credentialCount = countLlmProviderCredentials(provider, decryptLlmSecret(ciphertext));
        if (credentialCount <= 0) {
          credentialCount = 1;
        }
      } catch {
        credentialCount = 1;
      }

      status[provider] = {
        configured: true,
        credentialCount,
        envBacked: false,
        slots: buildSlots(credentialCount),
      };

      if (provider === "cloudflare_workers_ai") {
        try {
          const decrypted = decryptLlmSecret(ciphertext);
          const accountIds = extractCloudflareAccountIds(decrypted).map((id) => id.trim());
          if (accountIds.length) {
            status[provider].accountIds = accountIds;
          }
          const accountId = accountIds[0] || null;
          if (accountId) {
            status[provider].accountId = accountId;
          }
        } catch {
          // configured remains true
        }
      }
      continue;
    }

    if (isEnvBootstrapProvider(provider) && envBootstrapPlaintextForProvider(provider)) {
      status[provider] = {
        configured: true,
        credentialCount: 1,
        envBacked: true,
        slots: [{ index: 0, configured: true }],
      };
      continue;
    }

    status[provider] = {
      configured: false,
      credentialCount: 0,
      envBacked: false,
      slots: [],
    };
  }

  return status;
}

export function assertViewHasNoSecrets(view: unknown): void {
  const json = JSON.stringify(view);
  if (
    json.includes("providerSecrets") ||
    json.includes('"apiKey"') ||
    json.includes('"apiToken"')
  ) {
    throw new Error("LLM settings view leaked secret material");
  }
}
