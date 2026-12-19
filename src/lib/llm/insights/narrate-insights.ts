import "server-only";

import type {
  DeterministicInsightCard,
  InsightCardBullet,
  TenantInsightFacts,
} from "@/lib/analytics/insight-facts";
import { invokeProvidersWithCredentialFailover } from "@/lib/llm/config/llm-credential-failover";
import type { LlmRuntimeProviderEntry } from "@/lib/llm/config/llm-provider-fields";
import { resolveLlmRuntimeProviders } from "@/lib/llm/config/resolve-purchase-import-chain";
import {
  buildCloudflareWorkersAiRunUrl,
  extractCloudflareWorkersAiText,
} from "@/lib/purchase-import/cloudflare-workers-ai";

const INSIGHTS_NARRATION_TIMEOUT_MS = 45_000;

const OPENAI_CHAT_URL = "https://api.openai.com/v1/chat/completions";
const GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions";
const MISTRAL_CHAT_URL = "https://api.mistral.ai/v1/chat/completions";
const CEREBRAS_CHAT_URL = "https://api.cerebras.ai/v1/chat/completions";

type NarrationPayload = {
  summary?: string;
  bullets?: InsightCardBullet[];
};

function buildInsightsPrompt(facts: TenantInsightFacts, base: DeterministicInsightCard): string {
  return `You are a business analyst for a Pakistani SME ERP (FBR sales invoicing and purchases).
Polish the Highlights summary and up to 5 bullet points using ONLY the JSON facts below.
Use plain language for Pakistani SME owners; PKR amounts may be rounded.
Keep the same insight categories as the deterministic highlights — do not add bullets or split one fact into several.
Failed FBR counts are separate from awaitingFiscalization; do not double-count them as two backlog lines.
FBR queue counts are all-time open invoices; period metrics (grossPosted, fiscalizationRate) are for the selected period only.
Keep actionHref/actionLabel on bullets that already have them. Do not invent metrics, legal advice, or data not in the facts.

Facts JSON:
${JSON.stringify(facts)}

Current deterministic highlights (rewrite in place; same number of distinct topics):
${JSON.stringify({ summary: base.summary, bullets: base.bullets })}

Respond with ONLY valid JSON:
{"summary":"string","bullets":[{"text":"string","actionHref":"optional","actionLabel":"optional"}]}`;
}

function parseJsonFromModelText(text: string): NarrationPayload | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() || trimmed;
  try {
    const parsed = JSON.parse(candidate) as NarrationPayload;
    if (!parsed || typeof parsed !== "object") return null;
    return parsed;
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    try {
      return JSON.parse(candidate.slice(start, end + 1)) as NarrationPayload;
    } catch {
      return null;
    }
  }
}

/** Only same-origin relative paths are rendered as links (LLM output is untrusted). */
function isSafeActionHref(href: string): boolean {
  if (!href.startsWith("/") || href.startsWith("//")) return false;
  if (href.includes("\\") || href.includes(":")) return false;
  if (/\s/.test(href)) return false;
  return true;
}

function normalizeBullets(bullets: InsightCardBullet[] | undefined): InsightCardBullet[] {
  if (!bullets?.length) return [];
  return bullets
    .filter((b) => b && typeof b.text === "string" && b.text.trim())
    .map((b) => ({
      text: b.text.trim(),
      actionHref: b.actionHref?.trim() && isSafeActionHref(b.actionHref.trim()) ? b.actionHref.trim() : undefined,
      actionLabel: b.actionLabel?.trim() || undefined,
    }));
}

async function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), INSIGHTS_NARRATION_TIMEOUT_MS);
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
  prompt: string;
  cerebras?: boolean;
}): Promise<string> {
  const body: Record<string, unknown> = {
    model: params.model,
    messages: [{ role: "user", content: params.prompt }],
    max_tokens: 1024,
    temperature: 0.3,
    response_format: { type: "json_object" },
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
    throw new Error(`Chat completion failed (${response.status}): ${detail.slice(0, 200)}`);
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

async function invokeGeminiNarration(
  entry: LlmRuntimeProviderEntry,
  prompt: string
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
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.3,
          responseMimeType: "application/json",
        },
      }),
    }
  );
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Gemini narration failed (${response.status}): ${detail.slice(0, 200)}`);
  }
  const payload = await response.json();
  const text =
    payload?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || "").join("") ||
    "";
  if (!text.trim()) {
    throw new Error("Gemini returned empty narration");
  }
  return text;
}

async function invokeCloudflareNarration(
  entry: LlmRuntimeProviderEntry,
  prompt: string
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
      messages: [{ role: "user", content: `${prompt}\n\nReturn ONLY valid JSON.` }],
      max_tokens: 1024,
      temperature: 0.3,
    }),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Cloudflare narration failed (${response.status}): ${detail.slice(0, 200)}`);
  }
  const payload = await response.json();
  const text = extractCloudflareWorkersAiText(payload);
  if (!text.trim()) {
    throw new Error("Cloudflare returned empty narration");
  }
  return text;
}

async function invokeInsightsNarration(entry: LlmRuntimeProviderEntry, prompt: string): Promise<string> {
  const model = entry.model?.trim();
  if (!model) {
    throw new Error(`Model not configured for ${entry.provider}`);
  }

  switch (entry.provider) {
    case "gemini":
      return invokeGeminiNarration(entry, prompt);
    case "openai":
      if (entry.credentials.provider !== "openai") throw new Error("OpenAI credentials expected");
      return invokeOpenAiCompatibleChat({
        endpoint: OPENAI_CHAT_URL,
        apiKey: entry.credentials.apiKey,
        model,
        prompt,
      });
    case "groq":
      if (entry.credentials.provider !== "groq") throw new Error("Groq credentials expected");
      return invokeOpenAiCompatibleChat({
        endpoint: GROQ_CHAT_URL,
        apiKey: entry.credentials.apiKey,
        model,
        prompt,
      });
    case "mistral":
      if (entry.credentials.provider !== "mistral") throw new Error("Mistral credentials expected");
      return invokeOpenAiCompatibleChat({
        endpoint: MISTRAL_CHAT_URL,
        apiKey: entry.credentials.apiKey,
        model,
        prompt,
      });
    case "cerebras":
      if (entry.credentials.provider !== "cerebras") throw new Error("Cerebras credentials expected");
      return invokeOpenAiCompatibleChat({
        endpoint: CEREBRAS_CHAT_URL,
        apiKey: entry.credentials.apiKey,
        model,
        prompt,
        cerebras: true,
      });
    case "cloudflare_workers_ai":
      return invokeCloudflareNarration(entry, prompt);
    default:
      throw new Error(`Provider ${entry.provider} is not supported for Insights narration`);
  }
}

/** Returns null when no LLM chain is configured (caller keeps deterministic card). */
export async function narrateInsightCard(
  tenantId: string,
  facts: TenantInsightFacts,
  base: DeterministicInsightCard
): Promise<DeterministicInsightCard | null> {
  const providers = await resolveLlmRuntimeProviders(tenantId, "insights_narration");
  if (!providers.length) {
    return null;
  }

  const prompt = buildInsightsPrompt(facts, base);
  const { result: raw } = await invokeProvidersWithCredentialFailover({
    providers,
    logPrefix: "insights",
    invoke: (entry) => invokeInsightsNarration(entry, prompt),
  });

  const parsed = parseJsonFromModelText(raw);
  if (!parsed?.summary?.trim()) {
    return null;
  }

  const bullets = normalizeBullets(parsed.bullets);
  return {
    summary: parsed.summary.trim(),
    bullets: bullets.length ? bullets.slice(0, 5) : base.bullets,
    actions: base.actions,
    disclaimer: base.disclaimer,
  };
}
