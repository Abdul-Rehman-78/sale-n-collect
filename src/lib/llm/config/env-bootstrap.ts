import type { LlmProvider, LlmProviderCredentials } from "./llm-provider-fields";
import { serializeLlmProviderCredentialsList } from "./llm-provider-fields";

const ENV_BOOTSTRAP_PROVIDERS: Partial<Record<LlmProvider, () => string | null>> = {
  firecrawl: () => process.env.FIRECRAWL_API_KEY?.trim() || null,
  gemini: () => process.env.GEMINI_API_KEY?.trim() || null,
};

export function envBootstrapPlaintextForProvider(provider: LlmProvider): string | null {
  const read = ENV_BOOTSTRAP_PROVIDERS[provider];
  if (!read) {
    return null;
  }
  const apiKey = read();
  if (!apiKey) {
    return null;
  }
  return serializeLlmProviderCredentialsList([
    { provider, apiKey } as LlmProviderCredentials,
  ]);
}

export function isEnvBootstrapProvider(provider: LlmProvider): boolean {
  return provider in ENV_BOOTSTRAP_PROVIDERS;
}
