import "server-only";

import { invokeProvidersWithCredentialFailover } from "@/lib/llm/config/llm-credential-failover";
import type { LlmRuntimeProviderEntry } from "@/lib/llm/config/llm-provider-fields";
import { resolveLlmRuntimeProviders } from "@/lib/llm/config/resolve-purchase-import-chain";
import {
  buildCloudflareWorkersAiRunUrl,
  extractCloudflareWorkersAiText,
} from "@/lib/purchase-import/cloudflare-workers-ai";
import {
  consumeNameTranslationLimit,
  readNameTranslationLimit,
} from "@/lib/llm/name-translation-limit";

/** Fail over quickly when a provider is down so print/PDF SSR is not blocked. */
const TIMEOUT_MS = 12_000;
const MAX_SOURCE_LENGTH = 500;
const MAX_OUTPUT_LENGTH = 300;

export const NAME_TRANSLATION_SYSTEM_PROMPT = `You transliterate English business and product names into Arabic-script Urdu for Pakistani invoices.
Write the same English words in Urdu letters — do not translate the meaning into different Urdu words.
Example: "Steel pipe" → "سٹیل پائپ" (not "فولادی پائپ"). "Zain Traders" → "زین ٹریڈرز".
One English word → one Urdu-script word, same order. Do not summarize or add words.
Return ONLY the transliterated text. Keep SKUs, model codes, inch marks, and Western digits in Latin.
Do not add explanations, labels, quotes, or the English source name.`;

const OPENAI_CHAT_URL = "https://api.openai.com/v1/chat/completions";
const GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions";
const MISTRAL_CHAT_URL = "https://api.mistral.ai/v1/chat/completions";
const CEREBRAS_CHAT_URL = "https://api.cerebras.ai/v1/chat/completions";

export type NameTranslationEntityKind = "party" | "item";

export type NameTranslationErrorCode = "NO_LLM" | "LIMIT" | "INVALID" | "PROVIDER_ERROR";

export type NameTranslationResult =
  | { ok: true; text: string }
  | { ok: false; error: string; code: NameTranslationErrorCode };

function buildUserPrompt(sourceText: string, entityKind: NameTranslationEntityKind): string {
  const kindLabel = entityKind === "party" ? "business or customer/vendor name" : "product or item name";
  return `Transliterate this ${kindLabel} into Arabic-script Urdu (same English words in Urdu letters, not a meaning translation):\n\n${sourceText}`;
}

export function normalizeNameTranslationOutput(raw: string, sourceText: string): string | null {
  let text = raw.trim();
  if (!text) return null;
  const fenced = text.match(/^```(?:\w+)?\s*([\s\S]*?)```$/);
  if (fenced?.[1]) text = fenced[1].trim();
  text = text.replace(/^["'«»]+|["'«»]+$/g, "").trim();
  if (!text) return null;
  if (text.length > MAX_OUTPUT_LENGTH) {
    text = text.slice(0, MAX_OUTPUT_LENGTH).trim();
  }
  if (!text) return null;
  if (text.toLowerCase() === sourceText.toLowerCase()) return null;
  return text;
}

export function validateNameTranslationSource(sourceText: string): { ok: true; text: string } | { ok: false } {
  const text = sourceText.trim();
  if (!text || text.length > MAX_SOURCE_LENGTH) return { ok: false };
  return { ok: true, text };
}

async function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function extractOpenAiChatText(payload: {
  choices?: Array<{ message?: { content?: string | null } }>;
}): string {
  const content = payload.choices?.[0]?.message?.content;
  return typeof content === "string" ? content : "";
}

async function invokeOpenAiCompatibleChat(params: {
  endpoint: string;
  apiKey: string;
  model: string;
  system: string;
  user: string;
  cerebras?: boolean;
}): Promise<string> {
  const body: Record<string, unknown> = {
    model: params.model,
    messages: [
      { role: "system", content: params.system },
      { role: "user", content: params.user },
    ],
    max_tokens: 256,
    temperature: 0.2,
  };
  if (params.cerebras) {
    body.reasoning_effort = "none";
  }

  const response = await fetchWithTimeout(params.endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    const err = new Error(`Chat completion failed (${response.status}): ${detail.slice(0, 200)}`);
    (err as Error & { status: number }).status = response.status;
    throw err;
  }
  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string | null } }>;
  };
  const text = extractOpenAiChatText(payload);
  if (!text.trim()) {
    throw new Error("Chat completion returned empty content");
  }
  return text;
}

async function invokeGeminiNameTranslation(
  entry: LlmRuntimeProviderEntry,
  system: string,
  user: string
): Promise<string> {
  if (entry.credentials.provider !== "gemini") {
    throw new Error("Gemini credentials expected");
  }
  const apiKey = entry.credentials.apiKey?.trim();
  const model = entry.model?.trim() || "gemini-3.6-flash";
  if (!apiKey) throw new Error("Gemini API key missing");

  const response = await fetchWithTimeout(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ parts: [{ text: user }] }],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 256,
        },
      }),
    }
  );
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    const err = new Error(`Gemini name translation failed (${response.status}): ${detail.slice(0, 200)}`);
    (err as Error & { status: number }).status = response.status;
    throw err;
  }
  const payload = await response.json();
  const text =
    payload?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || "").join("") ||
    "";
  if (!text.trim()) {
    throw new Error("Gemini returned empty translation");
  }
  return text;
}

async function invokeCloudflareNameTranslation(
  entry: LlmRuntimeProviderEntry,
  system: string,
  user: string
): Promise<string> {
  if (entry.credentials.provider !== "cloudflare_workers_ai") {
    throw new Error("Cloudflare credentials expected");
  }
  const { accountId, apiToken } = entry.credentials;
  const model = entry.model?.trim() || "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
  const url = buildCloudflareWorkersAiRunUrl(accountId, model);
  const response = await fetchWithTimeout(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      max_tokens: 256,
      temperature: 0.2,
    }),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    const err = new Error(`Cloudflare name translation failed (${response.status}): ${detail.slice(0, 200)}`);
    (err as Error & { status: number }).status = response.status;
    throw err;
  }
  const payload = await response.json();
  const text = extractCloudflareWorkersAiText(payload);
  if (!text.trim()) {
    throw new Error("Cloudflare returned empty translation");
  }
  return text;
}

export async function invokeNameTranslationProvider(
  entry: LlmRuntimeProviderEntry,
  system: string,
  user: string
): Promise<string> {
  const model = entry.model?.trim();
  if (!model) {
    throw new Error(`Model not configured for ${entry.provider}`);
  }

  switch (entry.provider) {
    case "gemini":
      return invokeGeminiNameTranslation(entry, system, user);
    case "openai":
      if (entry.credentials.provider !== "openai") throw new Error("OpenAI credentials expected");
      return invokeOpenAiCompatibleChat({
        endpoint: OPENAI_CHAT_URL,
        apiKey: entry.credentials.apiKey,
        model,
        system,
        user,
      });
    case "groq":
      if (entry.credentials.provider !== "groq") throw new Error("Groq credentials expected");
      return invokeOpenAiCompatibleChat({
        endpoint: GROQ_CHAT_URL,
        apiKey: entry.credentials.apiKey,
        model,
        system,
        user,
      });
    case "mistral":
      if (entry.credentials.provider !== "mistral") throw new Error("Mistral credentials expected");
      return invokeOpenAiCompatibleChat({
        endpoint: MISTRAL_CHAT_URL,
        apiKey: entry.credentials.apiKey,
        model,
        system,
        user,
      });
    case "cerebras":
      if (entry.credentials.provider !== "cerebras") throw new Error("Cerebras credentials expected");
      return invokeOpenAiCompatibleChat({
        endpoint: CEREBRAS_CHAT_URL,
        apiKey: entry.credentials.apiKey,
        model,
        system,
        user,
        cerebras: true,
      });
    case "cloudflare_workers_ai":
      return invokeCloudflareNameTranslation(entry, system, user);
    default:
      throw new Error(`Provider ${entry.provider} is not supported for name translation`);
  }
}

export async function invokeNameTranslationLlm(
  tenantId: string,
  sourceText: string,
  entityKind: NameTranslationEntityKind
): Promise<{ ok: true; text: string } | { ok: false; code: "NO_LLM" | "PROVIDER_ERROR" }> {
  const providers = await resolveLlmRuntimeProviders(tenantId, "name_translation");
  if (!providers.length) {
    return { ok: false, code: "NO_LLM" };
  }

  const user = buildUserPrompt(sourceText, entityKind);
  try {
    const { result: raw } = await invokeProvidersWithCredentialFailover({
      providers,
      logPrefix: "name-translation",
      invoke: (entry) =>
        invokeNameTranslationProvider(entry, NAME_TRANSLATION_SYSTEM_PROMPT, user),
    });
    const normalized = normalizeNameTranslationOutput(raw, sourceText);
    if (!normalized) {
      return { ok: false, code: "PROVIDER_ERROR" };
    }
    return { ok: true, text: normalized };
  } catch {
    return { ok: false, code: "PROVIDER_ERROR" };
  }
}

export async function translateDisplayNameForTenant(
  tenantId: string,
  input: { sourceText: string; entityKind: NameTranslationEntityKind }
): Promise<NameTranslationResult> {
  const validated = validateNameTranslationSource(input.sourceText);
  if (!validated.ok) {
    return { ok: false, error: "Enter a name to translate (up to 500 characters).", code: "INVALID" };
  }

  const gate = await readNameTranslationLimit();
  if (!gate.allowed) {
    return {
      ok: false,
      error: "Daily name translation limit reached for this company. Try again tomorrow.",
      code: "LIMIT",
    };
  }

  const llm = await invokeNameTranslationLlm(tenantId, validated.text, input.entityKind);
  if (!llm.ok) {
    if (llm.code === "NO_LLM") {
      return {
        ok: false,
        error: "Name translation is not configured. Ask your administrator to set up AI providers.",
        code: "NO_LLM",
      };
    }
    return {
      ok: false,
      error: "Translation failed. Try again or enter Urdu manually.",
      code: "PROVIDER_ERROR",
    };
  }

  await consumeNameTranslationLimit();
  return { ok: true, text: llm.text };
}
