import "server-only";

import type { LlmCapability } from "@/lib/llm/config/llm-provider-fields";
import type { LlmRuntimeProviderEntry } from "@/lib/llm/config/llm-provider-fields";
import { resolveLlmRuntimeProviders } from "@/lib/llm/config/resolve-purchase-import-chain";

const ROUTING_CAPABILITIES: LlmCapability[] = ["insights_assistant", "insights_narration"];

/** LLM providers for ERP assistant routing + answer synthesis (assistant capability first). */
export async function resolveErpAssistantLlmProviders(
  tenantId: string
): Promise<LlmRuntimeProviderEntry[]> {
  const seen = new Set<string>();
  const merged: LlmRuntimeProviderEntry[] = [];

  for (const capability of ROUTING_CAPABILITIES) {
    const list = await resolveLlmRuntimeProviders(tenantId, capability);
    for (const entry of list) {
      const key = `${entry.provider}:${entry.model}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(entry);
    }
  }

  return merged;
}
