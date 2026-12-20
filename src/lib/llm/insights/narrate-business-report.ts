import "server-only";

import { z } from "zod";
import type { BusinessReportModel } from "@/lib/analytics/business-report-model";
import { invokeProvidersWithCredentialFailover } from "@/lib/llm/config/llm-credential-failover";
import type { LlmRuntimeProviderEntry } from "@/lib/llm/config/llm-provider-fields";
import { resolveLlmRuntimeProviders } from "@/lib/llm/config/resolve-purchase-import-chain";
import {
  buildCloudflareWorkersAiRunUrl,
  extractCloudflareWorkersAiText,
} from "@/lib/purchase-import/cloudflare-workers-ai";

const REPORT_NARRATION_TIMEOUT_MS = 60_000;
const OPENAI_CHAT_URL = "https://api.openai.com/v1/chat/completions";
const GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions";
const MISTRAL_CHAT_URL = "https://api.mistral.ai/v1/chat/completions";
const CEREBRAS_CHAT_URL = "https://api.cerebras.ai/v1/chat/completions";

export const businessReportNarrationSchema = z.object({
  executiveSummary: z.string().min(1),
  highlights: z.array(z.string()).max(8),
  risks: z.array(z.string()).max(6),
  recommendedActions: z.array(z.string()).max(5),
});

export type BusinessReportNarration = z.infer<typeof businessReportNarrationSchema>;

function redactedReportJson(model: BusinessReportModel) {
  return JSON.stringify({
    meta: model.meta,
    executive: {
      highlights: model.executive.highlights,
      periodDeltas: model.executive.periodDeltas,
    },
    sales: model.sales,
    fbr: model.fbr
      ? {
          ...model.fbr,
          appendix: model.fbr.appendix.slice(0, 20),
        }
      : null,
    purchases: model.purchases
      ? {
          ...model.purchases,
          openPos: model.purchases.openPos.slice(0, 20),
          grnWithoutPiList: model.purchases.grnWithoutPiList.slice(0, 20),
        }
      : null,
    snapshot: model.snapshot,
  });
}

function buildReportPrompt(model: BusinessReportModel): string {
  return `You are a business analyst for a Pakistani SME using Amekit Sales and Collect (FBR digital invoicing and purchases).
Write an executive summary for a downloadable business analysis report using ONLY the JSON facts below.
Use plain language for Pakistani SME owners; PKR amounts may be rounded.
FBR open-queue metrics are all-time; period KPIs use the report date range only.
Do not invent metrics, legal advice, or data not in the facts.

Report facts JSON:
${redactedReportJson(model)}

Respond with ONLY valid JSON matching this schema:
{"executiveSummary":"2-3 paragraphs as one string","highlights":["up to 5 strings"],"risks":["up to 4 strings"],"recommendedActions":["up to 5 prioritized actions"]}`;
}

function parseJsonFromModelText(text: string): unknown | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() || trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    try {
      return JSON.parse(candidate.slice(start, end + 1));
    } catch {
      return null;
    }
  }
}

async function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REPORT_NARRATION_TIMEOUT_MS);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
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
    max_tokens: 2048,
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
  const content = payload.choices?.[0]?.message?.content;
  return typeof content === "string" ? content : "";
}

async function invokeGemini(entry: LlmRuntimeProviderEntry, prompt: string): Promise<string> {
  if (entry.credentials.provider !== "gemini") throw new Error("Gemini credentials expected");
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
        generationConfig: { temperature: 0.3, responseMimeType: "application/json" },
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
  if (!text.trim()) throw new Error("Gemini returned empty narration");
  return text;
}

async function invokeCloudflare(entry: LlmRuntimeProviderEntry, prompt: string): Promise<string> {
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
      max_tokens: 2048,
      temperature: 0.3,
    }),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Cloudflare narration failed (${response.status}): ${detail.slice(0, 200)}`);
  }
  const payload = await response.json();
  const text = extractCloudflareWorkersAiText(payload);
  if (!text.trim()) throw new Error("Cloudflare returned empty narration");
  return text;
}

async function invokeReportNarration(entry: LlmRuntimeProviderEntry, prompt: string): Promise<string> {
  const model = entry.model?.trim();
  if (!model) throw new Error(`Model not configured for ${entry.provider}`);

  switch (entry.provider) {
    case "gemini":
      return invokeGemini(entry, prompt);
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
      return invokeCloudflare(entry, prompt);
    default:
      throw new Error(`Provider ${entry.provider} is not supported for business report narration`);
  }
}

/** Returns null when no LLM chain is configured or validation fails. */
export async function narrateBusinessReport(
  tenantId: string,
  model: BusinessReportModel
): Promise<BusinessReportNarration | null> {
  const providers = await resolveLlmRuntimeProviders(tenantId, "business_report_narration");
  if (!providers.length) return null;

  const prompt = buildReportPrompt(model);
  const { result: raw } = await invokeProvidersWithCredentialFailover({
    providers,
    logPrefix: "business-report",
    invoke: (entry) => invokeReportNarration(entry, prompt),
  });

  const parsed = parseJsonFromModelText(raw);
  const validated = businessReportNarrationSchema.safeParse(parsed);
  if (!validated.success) return null;
  return validated.data;
}
