import "server-only";

import { invokeProvidersWithCredentialFailover } from "@/lib/llm/config/llm-credential-failover";
import { resolveLlmRuntimeProviders } from "@/lib/llm/config/resolve-purchase-import-chain";
import { invokeNameTranslationProvider } from "@/lib/llm/name-translation";

/**
 * AI only chooses between tariff lines already found in the FBR HS reference (built from hscodes_fbr.pdf).
 * It never writes a code, so the result can only be a code that exists in that reference.
 */
export const HS_SELECTION_SYSTEM_PROMPT = `You match product names to lines of the official Pakistan FBR (PCT) tariff used on sales tax invoices.
You receive one product name and a numbered list of candidate tariff lines (HS code | description) taken from the official tariff.
Pick the single candidate whose description is the correct classification for the product. Consider the material, form and use of the product.
Reply with the candidate number only, for example: 3
If no candidate is a correct classification, reply with: 0`;

export type HsSelectionCandidate = { hsCode: string; description: string };

export function buildHsSelectionUserPrompt(itemName: string, candidates: HsSelectionCandidate[]): string {
  const list = candidates.map((row, index) => `${index + 1}. ${row.hsCode} | ${row.description}`).join("\n");
  return `Product name: ${itemName}\n\nCandidates:\n${list}\n\nAnswer with the candidate number only.`;
}

/** Returns the zero-based candidate index, or null when the reply is not a valid candidate number. */
export function parseHsSelectionReply(raw: string, candidateCount: number): number | null {
  const match = raw.trim().match(/^\D*(\d{1,3})(?!\d)/);
  if (!match) return null;
  const choice = Number(match[1]);
  if (!Number.isInteger(choice) || choice < 1 || choice > candidateCount) return null;
  return choice - 1;
}

const MAX_CACHE_ENTRIES = 500;
const selectionCache = new Map<string, string>();

function rememberSelection(key: string, hsCode: string) {
  if (selectionCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = selectionCache.keys().next().value;
    if (oldest !== undefined) selectionCache.delete(oldest);
  }
  selectionCache.set(key, hsCode);
}

/**
 * Asks the tenant's configured AI provider to pick one of the candidate tariff lines.
 * Returns null when no provider is configured, the call fails, or the reply is not a candidate.
 * Callers fall back to the deterministic match in that case.
 */
export async function selectHsCodeWithAi(
  tenantId: string,
  itemName: string,
  candidates: HsSelectionCandidate[],
): Promise<string | null> {
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0].hsCode;

  const cacheKey = `${tenantId}\u0001${itemName.toLowerCase()}\u0001${candidates.map((row) => row.hsCode).join(",")}`;
  const cached = selectionCache.get(cacheKey);
  if (cached) return cached;

  try {
    const providers = await resolveLlmRuntimeProviders(tenantId, "hs_code_selection");
    if (!providers.length) return null;
    const user = buildHsSelectionUserPrompt(itemName, candidates);
    const { result: raw } = await invokeProvidersWithCredentialFailover({
      providers,
      logPrefix: "hs-code-selection",
      invoke: (entry) => invokeNameTranslationProvider(entry, HS_SELECTION_SYSTEM_PROMPT, user),
    });
    const index = parseHsSelectionReply(raw, candidates.length);
    if (index === null) return null;
    const hsCode = candidates[index].hsCode;
    rememberSelection(cacheKey, hsCode);
    return hsCode;
  } catch {
    return null;
  }
}
