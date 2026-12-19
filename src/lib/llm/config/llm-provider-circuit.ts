import type { LlmRuntimeProviderEntry } from "./llm-provider-fields";

const DEGRADED_TTL_MS = 90_000;
const degradedUntilByProvider = new Map<string, number>();

/**
 * Records that a provider recently timed out (AbortError) or returned a 5xx gateway error,
 * so interactive endpoints can try healthy fallback providers first for the next 90 seconds.
 */
export function markLlmProviderDegraded(provider: string, ttlMs = DEGRADED_TTL_MS): void {
  degradedUntilByProvider.set(provider, Date.now() + ttlMs);
}

export function isLlmProviderDegraded(provider: string): boolean {
  const until = degradedUntilByProvider.get(provider);
  if (!until) return false;
  if (Date.now() >= until) {
    degradedUntilByProvider.delete(provider);
    return false;
  }
  return true;
}

/**
 * Keeps healthy providers in their configured Superadmin priority order while moving
 * recently-timed-out / 5xx providers to the end of the fallback list (never dropping them).
 */
export function prioritizeHealthyLlmProviders(
  providers: LlmRuntimeProviderEntry[],
): LlmRuntimeProviderEntry[] {
  if (providers.length <= 1) return providers;
  const healthy: LlmRuntimeProviderEntry[] = [];
  const degraded: LlmRuntimeProviderEntry[] = [];
  for (const entry of providers) {
    if (isLlmProviderDegraded(entry.provider)) degraded.push(entry);
    else healthy.push(entry);
  }
  return healthy.length > 0 ? [...healthy, ...degraded] : providers;
}
