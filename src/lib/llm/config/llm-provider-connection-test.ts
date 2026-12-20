import "server-only";

import type { LlmCapability, LlmProvider, LlmProviderCredentials, LlmProviderModelsMap } from "./llm-provider-fields";
import { resolveProviderModel } from "./llm-provider-fields";
import { isLlmProviderSupportedForCapability } from "./llm-provider-support-matrix";
import { llmBadRequest } from "./llm-settings-errors";

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta";
const OPENAI_CHAT_URL = "https://api.openai.com/v1/chat/completions";
const OPENAI_MODELS_URL = "https://api.openai.com/v1/models";
const GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_MODELS_URL = "https://api.groq.com/openai/v1/models";
const MISTRAL_CHAT_URL = "https://api.mistral.ai/v1/chat/completions";
const CEREBRAS_CHAT_URL = "https://api.cerebras.ai/v1/chat/completions";
const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
// Valid 16kHz mono 16-bit PCM WAV header + 20ms of silence for testing Cloudflare Whisper models.
const TINY_SILENT_WAV_BASE64 = (() => {
  const samples = 320;
  const dataBytes = samples * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(16000, 24);
  buf.writeUInt32LE(32000, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataBytes, 40);
  return buf.toString("base64");
})();

/** Keep connection tests snappy in the superadmin UI. */
export const LLM_CONNECTION_TEST_TIMEOUT_MS = 12_000;

export function resolveLlmConnectionTestModel(params: {
  provider: LlmProvider;
  capability: LlmCapability;
  models: LlmProviderModelsMap;
  modelOverride?: string | null;
}): string | null {
  const override = params.modelOverride?.trim();
  if (override) {
    return override;
  }
  return resolveProviderModel(params.provider, params.capability, params.models);
}

export function buildLlmConnectionTestSuccessMessage(params: {
  provider: LlmProvider;
  capability: LlmCapability;
  model: string | null;
  envBacked?: boolean;
}): string {
  const modelPart = params.model ? `Model "${params.model}"` : "Credentials";
  const envPart = params.envBacked ? " (environment key)" : "";
  return `${modelPart} verified for ${params.capability} via ${params.provider}${envPart}`;
}

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit,
  timeoutMs = LLM_CONNECTION_TEST_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(`Connection test timed out after ${Math.round(timeoutMs / 1000)}s`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function normalizeGeminiModelId(model: string): string {
  return model.trim().replace(/^models\//, "");
}

function extractChatCompletionText(payload: {
  choices?: Array<{ message?: { content?: string | null; reasoning?: string } }>;
}): string | null {
  const message = payload.choices?.[0]?.message;
  if (!message) {
    return null;
  }
  const content = typeof message.content === "string" ? message.content.trim() : "";
  if (content) {
    return content;
  }
  const reasoning = typeof message.reasoning === "string" ? message.reasoning.trim() : "";
  return reasoning || null;
}

async function testOpenAiCompatibleChat(params: {
  endpoint: string;
  apiKey: string;
  model: string;
  providerLabel: string;
  cerebras?: boolean;
}): Promise<void> {
  const body: Record<string, unknown> = {
    model: params.model,
    messages: [{ role: "user", content: "Reply with OK" }],
    max_tokens: params.cerebras ? 64 : 8,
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
    throw new Error(
      `${params.providerLabel} test failed (${response.status}): ${detail.slice(0, 200)}`,
    );
  }
  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string | null; reasoning?: string } }>;
  };
  if (!extractChatCompletionText(payload)) {
    throw new Error(`${params.providerLabel} test returned an empty completion`);
  }
}

async function testOpenAiCompatibleModelAccess(params: {
  modelsEndpoint: string;
  apiKey: string;
  model: string;
  providerLabel: string;
}): Promise<void> {
  const response = await fetchWithTimeout(
    `${params.modelsEndpoint}/${encodeURIComponent(params.model)}`,
    {
      method: "GET",
      headers: { Authorization: `Bearer ${params.apiKey}` },
    },
  );
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(
      `${params.providerLabel} audio model test failed (${response.status}): ${detail.slice(0, 200)}`,
    );
  }
}

async function testOpenAiChat(apiKey: string, model: string): Promise<void> {
  await testOpenAiCompatibleChat({
    endpoint: OPENAI_CHAT_URL,
    apiKey,
    model,
    providerLabel: "OpenAI",
  });
}

function buildCloudflareWorkersAiRunUrl(accountId: string, modelId: string): string {
  const normalizedModel = modelId.trim().replace(/^\/+/, "");
  return `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
    accountId.trim(),
  )}/ai/run/${normalizedModel}`;
}

async function testCloudflareWorkersAiModel(params: {
  accountId: string;
  apiToken: string;
  model: string;
  capability: LlmCapability;
}): Promise<void> {
  const url = buildCloudflareWorkersAiRunUrl(params.accountId, params.model);
  const isVision =
    params.capability === "purchase_import_vision" ||
    params.capability === "whatsapp_media_vision";
  const isEmbedding = params.capability === "knowledge_embedding";
  const isAudio = params.capability === "whatsapp_voice_transcription";
  const body = isEmbedding
    ? { text: ["Amekit Sales and Collect WhatsApp knowledge embedding connection test"] }
    : isAudio
    ? { audio: TINY_SILENT_WAV_BASE64 }
    : isVision
    ? {
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: "Describe this image in one word." },
              {
                type: "image_url",
                image_url: { url: `data:image/png;base64,${TINY_PNG_BASE64}` },
              },
            ],
          },
        ],
        max_tokens: 8,
      }
    : {
        messages: [{ role: "user", content: "Reply with OK" }],
        max_tokens: 8,
      };

  const response = await fetchWithTimeout(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.apiToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Cloudflare test failed (${response.status}): ${detail.slice(0, 200)}`);
  }
  if (isEmbedding) {
    const payload = await response.json() as { data?: unknown[]; result?: { data?: unknown[] } };
    const vectors = payload.result?.data ?? payload.data;
    const vector = Array.isArray(vectors?.[0]) ? vectors[0] : vectors;
    if (!Array.isArray(vector) || vector.length !== 768 || vector.some((value) => typeof value !== "number" || !Number.isFinite(value))) {
      throw new Error("Cloudflare knowledge embedding test returned an invalid 768-dimensional vector.");
    }
  }
}

/** Validates API key and that the configured model id is known to Gemini (no generation call). */
async function testGeminiApiKeyAndModel(apiKey: string, model: string): Promise<void> {
  const modelId = normalizeGeminiModelId(model);
  if (modelId.includes("embedding")) {
    const response = await fetchWithTimeout(`${GEMINI_API_BASE}/models/${encodeURIComponent(modelId)}:embedContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({ model: `models/${modelId}`, content: { parts: [{ text: "knowledge embedding connection test" }] }, outputDimensionality: 768 }),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`Gemini embedding test failed (${response.status}): ${detail.slice(0, 200)}`);
    }
    const payload = await response.json() as { embedding?: { values?: unknown[] } };
    if (payload.embedding?.values?.length !== 768) throw new Error("Gemini embedding test returned an invalid vector.");
    return;
  }
  const url = `${GEMINI_API_BASE}/models/${encodeURIComponent(modelId)}`;
  const response = await fetchWithTimeout(url, {
    method: "GET",
    headers: { "x-goog-api-key": apiKey },
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Gemini test failed (${response.status}): ${detail.slice(0, 200)}`);
  }
}

async function testFirecrawlAuth(apiKey: string): Promise<void> {
  const response = await fetchWithTimeout("https://api.firecrawl.dev/v2/team/credit-usage", {
    method: "GET",
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Firecrawl test failed (${response.status}): ${detail.slice(0, 200)}`);
  }
}

export type LlmConnectionTestResult =
  | { ok: true; model: string | null; message: string }
  | { ok: false; message: string };

export async function runLlmProviderConnectionTest(params: {
  provider: LlmProvider;
  capability: LlmCapability;
  credentials: LlmProviderCredentials;
  model: string | null;
  envBacked?: boolean;
}): Promise<string> {
  const { provider, capability, credentials, model, envBacked } = params;

  if (!isLlmProviderSupportedForCapability(provider, capability)) {
    return llmBadRequest(
      `Provider "${provider}" does not support "${capability}" in this release`,
    );
  }

  if (provider === "firecrawl") {
    if (credentials.provider !== "firecrawl") {
      throw new Error("Invalid Firecrawl credentials");
    }
    await testFirecrawlAuth(credentials.apiKey);
    return buildLlmConnectionTestSuccessMessage({
      provider,
      capability,
      model: null,
      envBacked,
    });
  }

  if (!model?.trim()) {
    return llmBadRequest(
      `No model configured for provider "${provider}" and capability "${capability}". Set a model before testing.`,
    );
  }

  const effectiveModel = model.trim();

  if (provider === "openai") {
    if (credentials.provider !== "openai") {
      throw new Error("Invalid OpenAI credentials");
    }
    if (capability === "whatsapp_voice_transcription") {
      await testOpenAiCompatibleModelAccess({
        modelsEndpoint: OPENAI_MODELS_URL,
        apiKey: credentials.apiKey,
        model: effectiveModel,
        providerLabel: "OpenAI",
      });
    } else {
      await testOpenAiChat(credentials.apiKey, effectiveModel);
    }
  } else if (provider === "gemini") {
    if (credentials.provider !== "gemini") {
      throw new Error("Invalid Gemini credentials");
    }
    await testGeminiApiKeyAndModel(credentials.apiKey, effectiveModel);
  } else if (provider === "groq") {
    if (credentials.provider !== "groq") {
      throw new Error("Invalid Groq credentials");
    }
    if (capability === "whatsapp_voice_transcription") {
      await testOpenAiCompatibleModelAccess({
        modelsEndpoint: GROQ_MODELS_URL,
        apiKey: credentials.apiKey,
        model: effectiveModel,
        providerLabel: "Groq",
      });
    } else {
      await testOpenAiCompatibleChat({
        endpoint: GROQ_CHAT_URL,
        apiKey: credentials.apiKey,
        model: effectiveModel,
        providerLabel: "Groq",
      });
    }
  } else if (provider === "mistral") {
    if (credentials.provider !== "mistral") {
      throw new Error("Invalid Mistral credentials");
    }
    await testOpenAiCompatibleChat({
      endpoint: MISTRAL_CHAT_URL,
      apiKey: credentials.apiKey,
      model: effectiveModel,
      providerLabel: "Mistral",
    });
  } else if (provider === "cerebras") {
    if (credentials.provider !== "cerebras") {
      throw new Error("Invalid Cerebras credentials");
    }
    await testOpenAiCompatibleChat({
      endpoint: CEREBRAS_CHAT_URL,
      apiKey: credentials.apiKey,
      model: effectiveModel,
      providerLabel: "Cerebras",
      cerebras: true,
    });
  } else if (provider === "cloudflare_workers_ai") {
    if (credentials.provider !== "cloudflare_workers_ai") {
      throw new Error("Invalid Cloudflare credentials");
    }
    await testCloudflareWorkersAiModel({
      accountId: credentials.accountId,
      apiToken: credentials.apiToken,
      model: effectiveModel,
      capability,
    });
  } else {
    return llmBadRequest(`Unsupported provider "${provider}"`);
  }

  return buildLlmConnectionTestSuccessMessage({
    provider,
    capability,
    model: effectiveModel,
    envBacked,
  });
}
