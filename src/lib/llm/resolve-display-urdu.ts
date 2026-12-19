import "server-only";

import {
  translateDisplayNameForTenant,
  validateNameTranslationSource,
  type NameTranslationEntityKind,
} from "@/lib/llm/name-translation";
import { getCachedUrduPhrase, putUrduPhraseCache } from "@/lib/llm/urdu-phrase-cache";

export type ResolveDisplayUrduSource = "cache" | "llm" | "none";

export type ResolveDisplayUrduResult = {
  text: string;
  source: ResolveDisplayUrduSource;
  /** Set when the LLM branch failed due to quota or configuration. */
  code?: "NO_LLM" | "LIMIT" | "PROVIDER_ERROR";
};

export async function resolveDisplayUrdu(
  tenantId: string,
  english: string,
  entityKind: NameTranslationEntityKind,
): Promise<ResolveDisplayUrduResult> {
  const validated = validateNameTranslationSource(english);
  if (!validated.ok) {
    return { text: "", source: "none" };
  }

  const cached = await getCachedUrduPhrase(tenantId, validated.text);
  if (cached) {
    return { text: cached, source: "cache" };
  }

  const llm = await translateDisplayNameForTenant(tenantId, {
    sourceText: validated.text,
    entityKind,
  });
  if (!llm.ok) {
    return { text: "", source: "none", code: llm.code === "INVALID" ? undefined : llm.code };
  }

  await putUrduPhraseCache(tenantId, validated.text, llm.text);
  return { text: llm.text, source: "llm" };
}
