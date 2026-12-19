import "server-only";

import { createHash } from "node:crypto";

import {
  DEFAULT_LLM_PROVIDER_MODELS,
  LLM_CAPABILITY_KEYS,
  resolveProviderModel,
  type LlmCapability,
  type LlmProvider,
  type LlmProviderCredentials,
  type LlmProviderModelsMap,
} from "./llm-provider-fields";
import { isLlmProviderSupportedForCapability } from "./llm-provider-support-matrix";
import {
  classifyLlmHttpFailure,
  classifyLlmThrown,
  extractProviderMessage,
  LLM_TEST_ERROR_META,
  parseRetryAfterSeconds,
} from "./llm-test-errors";
import type {
  LlmProbeKind,
  LlmTestErrorClass,
  LlmTestLimits,
  LlmTestProbe,
  LlmTestStage,
  LlmTestSuiteResult,
} from "./llm-test-types";

/**
 * Staged provider test: authenticate, confirm models, send one real request per distinct
 * model and payload type, then read limits from the response headers. Pure test path: it
 * never writes credentials and never touches the runtime failover or circuit breaker.
 */

const AUTH_TIMEOUT_MS = 7_000;
const PROBE_TIMEOUT_MS = 10_000;

const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";
const OPENAI_COMPAT: Partial<Record<LlmProvider, { chat: string; models: string; audio?: string; label: string }>> = {
  openai: {
    label: "OpenAI",
    chat: "https://api.openai.com/v1/chat/completions",
    models: "https://api.openai.com/v1/models",
    audio: "https://api.openai.com/v1/audio/transcriptions",
  },
  groq: {
    label: "Groq",
    chat: "https://api.groq.com/openai/v1/chat/completions",
    models: "https://api.groq.com/openai/v1/models",
    audio: "https://api.groq.com/openai/v1/audio/transcriptions",
  },
  mistral: {
    label: "Mistral",
    chat: "https://api.mistral.ai/v1/chat/completions",
    models: "https://api.mistral.ai/v1/models",
  },
  cerebras: {
    label: "Cerebras",
    chat: "https://api.cerebras.ai/v1/chat/completions",
    models: "https://api.cerebras.ai/v1/models",
  },
};

const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function buildSilentWav(seconds: number): Buffer {
  const sampleRate = 16000;
  const samples = Math.round(sampleRate * seconds);
  const dataBytes = samples * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataBytes, 40);
  return buf;
}

const SILENT_WAV = buildSilentWav(1);

type HttpResult = {
  ok: boolean;
  status: number;
  ms: number;
  headers: Headers;
  text: string;
};

class ProbeNetworkError extends Error {
  readonly errorClass: LlmTestErrorClass;
  readonly ms: number;
  constructor(errorClass: LlmTestErrorClass, ms: number, message: string) {
    super(message);
    this.errorClass = errorClass;
    this.ms = ms;
  }
}

async function timedFetch(url: string, init: RequestInit, timeoutMs: number): Promise<HttpResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    const text = await response.text().catch(() => "");
    return {
      ok: response.ok,
      status: response.status,
      ms: Date.now() - startedAt,
      headers: response.headers,
      text,
    };
  } catch (error) {
    const ms = Date.now() - startedAt;
    const errorClass = classifyLlmThrown(error);
    throw new ProbeNetworkError(
      errorClass,
      ms,
      errorClass === "timeout"
        ? `No answer within ${Math.round(timeoutMs / 1000)}s`
        : error instanceof Error
          ? error.message
          : "Network error",
    );
  } finally {
    clearTimeout(timer);
  }
}

function readNumberHeader(headers: Headers, ...names: string[]): number | undefined {
  for (const name of names) {
    const raw = headers.get(name);
    if (raw === null) {
      continue;
    }
    const value = Number(raw);
    if (Number.isFinite(value)) {
      return value;
    }
  }
  return undefined;
}

function readLimits(headers: Headers): LlmTestLimits {
  const limits: LlmTestLimits = {};
  const requestsRemaining = readNumberHeader(headers, "x-ratelimit-remaining-requests");
  const requestsLimit = readNumberHeader(headers, "x-ratelimit-limit-requests");
  const tokensRemaining = readNumberHeader(headers, "x-ratelimit-remaining-tokens");
  const tokensLimit = readNumberHeader(headers, "x-ratelimit-limit-tokens");
  if (requestsRemaining !== undefined) limits.requestsRemaining = requestsRemaining;
  if (requestsLimit !== undefined) limits.requestsLimit = requestsLimit;
  if (tokensRemaining !== undefined) limits.tokensRemaining = tokensRemaining;
  if (tokensLimit !== undefined) limits.tokensLimit = tokensLimit;
  const retry = parseRetryAfterSeconds(headers.get("retry-after"));
  if (retry !== undefined) limits.retryAfterSec = retry;
  return limits;
}

function mergeLimits(target: LlmTestLimits, next: LlmTestLimits): LlmTestLimits {
  // Keep the tightest headroom seen across every response.
  const merged: LlmTestLimits = { ...target };
  const pickLower = (a: number | undefined, b: number | undefined) =>
    a === undefined ? b : b === undefined ? a : Math.min(a, b);
  merged.requestsRemaining = pickLower(target.requestsRemaining, next.requestsRemaining);
  merged.tokensRemaining = pickLower(target.tokensRemaining, next.tokensRemaining);
  merged.requestsLimit = next.requestsLimit ?? target.requestsLimit;
  merged.tokensLimit = next.tokensLimit ?? target.tokensLimit;
  merged.retryAfterSec = pickLower(target.retryAfterSec, next.retryAfterSec);
  if (next.creditsRemaining !== undefined) merged.creditsRemaining = next.creditsRemaining;
  return Object.fromEntries(
    Object.entries(merged).filter(([, value]) => value !== undefined),
  ) as LlmTestLimits;
}

export function keyHintFor(credentials: LlmProviderCredentials): string | null {
  const secret = credentials.provider === "cloudflare_workers_ai" ? credentials.apiToken : credentials.apiKey;
  const trimmed = secret?.trim() ?? "";
  return trimmed.length >= 8 ? trimmed.slice(-4) : null;
}

export function fingerprintFor(credentials: LlmProviderCredentials): string {
  const secret =
    credentials.provider === "cloudflare_workers_ai"
      ? `${credentials.accountId}:${credentials.apiToken}`
      : credentials.apiKey;
  return createHash("sha256").update(secret).digest("hex").slice(0, 12);
}

export function probeKindForCapability(capability: LlmCapability): LlmProbeKind {
  switch (capability) {
    case "purchase_import_text":
      return "json";
    case "purchase_import_vision":
    case "whatsapp_media_vision":
      return "vision";
    case "knowledge_embedding":
      return "embedding";
    case "whatsapp_voice_transcription":
      return "audio";
    default:
      return "text";
  }
}

export type PlannedProbe = {
  id: string;
  kind: LlmProbeKind;
  model: string;
  capabilities: LlmCapability[];
};

/** One probe per distinct model and payload type across the capabilities in scope. */
export function planLlmProbes(params: {
  provider: LlmProvider;
  models: LlmProviderModelsMap;
  capabilities?: LlmCapability[];
}): { probes: PlannedProbe[]; unconfigured: LlmCapability[] } {
  const wanted = params.capabilities?.length ? new Set(params.capabilities) : null;
  const groups = new Map<string, PlannedProbe>();
  const unconfigured: LlmCapability[] = [];

  for (const capability of LLM_CAPABILITY_KEYS) {
    if (wanted && !wanted.has(capability)) {
      continue;
    }
    if (!isLlmProviderSupportedForCapability(params.provider, capability)) {
      continue;
    }
    if (params.provider === "firecrawl") {
      continue;
    }
    const model = resolveProviderModel(params.provider, capability, params.models);
    if (!model) {
      unconfigured.push(capability);
      continue;
    }
    const kind = probeKindForCapability(capability);
    const id = `${kind}|${model}`;
    const existing = groups.get(id);
    if (existing) {
      existing.capabilities.push(capability);
    } else {
      groups.set(id, { id, kind, model, capabilities: [capability] });
    }
  }
  return { probes: [...groups.values()], unconfigured };
}

type ProbeOutcome = { ms: number; detail: string; headers: Headers };

class ProbeHttpFailure extends Error {
  readonly status: number;
  readonly body: string;
  readonly ms: number;
  readonly headers: Headers;
  constructor(result: HttpResult, label: string) {
    super(`${label} returned ${result.status}`);
    this.status = result.status;
    this.body = result.text;
    this.ms = result.ms;
    this.headers = result.headers;
  }
}

function completionText(payload: {
  choices?: Array<{ message?: { content?: string | null; reasoning?: string } }>;
}): string {
  const message = payload.choices?.[0]?.message;
  const content = typeof message?.content === "string" ? message.content.trim() : "";
  if (content) return content;
  return typeof message?.reasoning === "string" ? message.reasoning.trim() : "";
}

function safeJson<T>(text: string): T | null {
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

async function probeOpenAiCompatible(
  provider: LlmProvider,
  apiKey: string,
  probe: PlannedProbe,
): Promise<ProbeOutcome> {
  const config = OPENAI_COMPAT[provider]!;
  const headers = { Authorization: `Bearer ${apiKey}` };

  if (probe.kind === "audio") {
    if (!config.audio) {
      throw new ProbeNetworkError("payload_rejected", 0, `${config.label} audio is not supported`);
    }
    const form = new FormData();
    form.append("model", probe.model);
    form.append("file", new Blob([new Uint8Array(SILENT_WAV)], { type: "audio/wav" }), "probe.wav");
    const result = await timedFetch(config.audio, { method: "POST", headers, body: form }, PROBE_TIMEOUT_MS);
    if (!result.ok) throw new ProbeHttpFailure(result, config.label);
    return { ms: result.ms, headers: result.headers, detail: "Transcription endpoint accepted a 1 second clip" };
  }

  const cerebras = provider === "cerebras";
  const messages =
    probe.kind === "vision"
      ? [
          {
            role: "user",
            content: [
              { type: "text", text: "Describe this image in one word." },
              { type: "image_url", image_url: { url: `data:image/png;base64,${TINY_PNG_BASE64}` } },
            ],
          },
        ]
      : [
          {
            role: "user",
            content: probe.kind === "json" ? 'Reply with only this JSON: {"ok":true}' : "Reply with OK",
          },
        ];
  const body: Record<string, unknown> = {
    model: probe.model,
    messages,
    max_tokens: probe.kind === "json" ? 128 : cerebras ? 64 : 16,
  };
  if (cerebras) body.reasoning_effort = "none";

  const result = await timedFetch(
    config.chat,
    { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(body) },
    PROBE_TIMEOUT_MS,
  );
  if (!result.ok) throw new ProbeHttpFailure(result, config.label);
  const text = completionText(safeJson(result.text) ?? {});
  if (!text) {
    throw new ProbeNetworkError("unknown", result.ms, `${config.label} returned an empty completion`);
  }
  let detail = "Answered";
  if (probe.kind === "json") {
    const parsed = safeJson<{ ok?: boolean }>(text.replace(/^```(?:json)?|```$/g, "").trim());
    detail = parsed?.ok === true ? "Returned valid JSON" : "Answered, but not strict JSON";
  }
  return { ms: result.ms, headers: result.headers, detail };
}

async function probeGemini(apiKey: string, probe: PlannedProbe): Promise<ProbeOutcome> {
  const modelId = probe.model.trim().replace(/^models\//, "");
  const headers = { "Content-Type": "application/json", "x-goog-api-key": apiKey };
  const modelUrl = `${GEMINI_BASE}/models/${encodeURIComponent(modelId)}`;

  if (probe.kind === "embedding") {
    const result = await timedFetch(
      `${modelUrl}:embedContent`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: `models/${modelId}`,
          content: { parts: [{ text: "connection probe" }] },
          outputDimensionality: 768,
        }),
      },
      PROBE_TIMEOUT_MS,
    );
    if (!result.ok) throw new ProbeHttpFailure(result, "Gemini");
    const values = safeJson<{ embedding?: { values?: unknown[] } }>(result.text)?.embedding?.values;
    if (values?.length !== 768) {
      throw new ProbeNetworkError("unknown", result.ms, "Gemini returned an invalid embedding vector");
    }
    return { ms: result.ms, headers: result.headers, detail: "Returned a 768 number vector" };
  }

  const parts: Array<Record<string, unknown>> =
    probe.kind === "vision"
      ? [
          { text: "Describe this image in one word." },
          { inlineData: { mimeType: "image/png", data: TINY_PNG_BASE64 } },
        ]
      : probe.kind === "audio"
        ? [
            { text: "Transcribe this audio. If it is silent, say nothing." },
            { inlineData: { mimeType: "audio/wav", data: SILENT_WAV.toString("base64") } },
          ]
        : [{ text: probe.kind === "json" ? 'Reply with only this JSON: {"ok":true}' : "Reply with OK" }];

  const result = await timedFetch(
    `${modelUrl}:generateContent`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({ contents: [{ parts }], generationConfig: { maxOutputTokens: 64 } }),
    },
    PROBE_TIMEOUT_MS,
  );
  if (!result.ok) throw new ProbeHttpFailure(result, "Gemini");
  const candidate = safeJson<{
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> }; finishReason?: string }>;
  }>(result.text)?.candidates?.[0];
  const text = candidate?.content?.parts?.map((part) => part.text ?? "").join("").trim() ?? "";
  if (!candidate) {
    throw new ProbeNetworkError("unknown", result.ms, "Gemini returned no candidates");
  }
  return {
    ms: result.ms,
    headers: result.headers,
    detail: text ? "Answered" : "Accepted the request (reply used the token budget)",
  };
}

async function probeCloudflare(
  credentials: Extract<LlmProviderCredentials, { provider: "cloudflare_workers_ai" }>,
  probe: PlannedProbe,
): Promise<ProbeOutcome> {
  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
    credentials.accountId.trim(),
  )}/ai/run/${probe.model.trim().replace(/^\/+/, "")}`;
  const body =
    probe.kind === "embedding"
      ? { text: ["connection probe"] }
      : probe.kind === "audio"
        ? { audio: SILENT_WAV.toString("base64") }
        : probe.kind === "vision"
          ? {
              messages: [
                {
                  role: "user",
                  content: [
                    { type: "text", text: "Describe this image in one word." },
                    { type: "image_url", image_url: { url: `data:image/png;base64,${TINY_PNG_BASE64}` } },
                  ],
                },
              ],
              max_tokens: 16,
            }
          : {
              messages: [
                {
                  role: "user",
                  content: probe.kind === "json" ? 'Reply with only this JSON: {"ok":true}' : "Reply with OK",
                },
              ],
              max_tokens: probe.kind === "json" ? 64 : 16,
            };

  const result = await timedFetch(
    url,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${credentials.apiToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    PROBE_TIMEOUT_MS,
  );
  if (!result.ok) throw new ProbeHttpFailure(result, "Cloudflare");
  if (probe.kind === "embedding") {
    const payload = safeJson<{ data?: unknown[]; result?: { data?: unknown[] } }>(result.text);
    const vectors = payload?.result?.data ?? payload?.data;
    const vector = Array.isArray(vectors?.[0]) ? (vectors![0] as unknown[]) : vectors;
    if (!Array.isArray(vector) || vector.length !== 768) {
      throw new ProbeNetworkError("unknown", result.ms, "Cloudflare returned an invalid embedding vector");
    }
    return { ms: result.ms, headers: result.headers, detail: "Returned a 768 number vector" };
  }
  return { ms: result.ms, headers: result.headers, detail: "Answered" };
}

async function runOneProbe(
  provider: LlmProvider,
  credentials: LlmProviderCredentials,
  planned: PlannedProbe,
): Promise<{ probe: LlmTestProbe; headers: Headers | null }> {
  const base = {
    id: planned.id,
    kind: planned.kind,
    model: planned.model,
    capabilities: planned.capabilities,
  };
  try {
    let outcome: ProbeOutcome;
    if (provider === "gemini" && credentials.provider === "gemini") {
      outcome = await probeGemini(credentials.apiKey, planned);
    } else if (provider === "cloudflare_workers_ai" && credentials.provider === "cloudflare_workers_ai") {
      outcome = await probeCloudflare(credentials, planned);
    } else if (OPENAI_COMPAT[provider] && credentials.provider !== "cloudflare_workers_ai") {
      outcome = await probeOpenAiCompatible(provider, credentials.apiKey, planned);
    } else {
      throw new ProbeNetworkError("unknown", 0, "Credentials do not match this provider");
    }
    return {
      headers: outcome.headers,
      probe: { ...base, status: "pass", ms: outcome.ms, detail: outcome.detail },
    };
  } catch (error) {
    if (error instanceof ProbeHttpFailure) {
      const errorClass = classifyLlmHttpFailure({ status: error.status, body: error.body, context: "model" });
      const message = extractProviderMessage(error.body);
      return {
        headers: error.headers,
        probe: {
          ...base,
          status: "fail",
          ms: error.ms,
          detail: message || LLM_TEST_ERROR_META[errorClass].label,
          errorClass,
          httpStatus: error.status,
          retryAfterSec: parseRetryAfterSeconds(error.headers.get("retry-after")),
        },
      };
    }
    if (error instanceof ProbeNetworkError) {
      return {
        headers: null,
        probe: { ...base, status: "fail", ms: error.ms || null, detail: error.message, errorClass: error.errorClass },
      };
    }
    return {
      headers: null,
      probe: {
        ...base,
        status: "fail",
        ms: null,
        detail: error instanceof Error ? error.message : "Probe failed",
        errorClass: classifyLlmThrown(error),
      },
    };
  }
}

type AuthOutcome = {
  stage: LlmTestStage;
  headers: Headers | null;
  /** Model ids the provider says exist, when it lists them. */
  modelIds: Set<string> | null;
  creditsRemaining?: number;
  failedClass?: LlmTestErrorClass;
};

async function authenticate(provider: LlmProvider, credentials: LlmProviderCredentials): Promise<AuthOutcome | null> {
  let url: string;
  let headers: Record<string, string>;
  const compat = OPENAI_COMPAT[provider];

  if (provider === "firecrawl" && credentials.provider === "firecrawl") {
    url = "https://api.firecrawl.dev/v2/team/credit-usage";
    headers = { Authorization: `Bearer ${credentials.apiKey}` };
  } else if (provider === "gemini" && credentials.provider === "gemini") {
    url = `${GEMINI_BASE}/models?pageSize=1`;
    headers = { "x-goog-api-key": credentials.apiKey };
  } else if (compat && credentials.provider !== "cloudflare_workers_ai") {
    url = compat.models;
    headers = { Authorization: `Bearer ${credentials.apiKey}` };
  } else {
    // Cloudflare has no cheap model list for task tokens; its probes prove the token instead.
    return null;
  }

  try {
    const result = await timedFetch(url, { method: "GET", headers }, AUTH_TIMEOUT_MS);
    if (!result.ok) {
      const errorClass = classifyLlmHttpFailure({ status: result.status, body: result.text, context: "auth" });
      const message = extractProviderMessage(result.text);
      return {
        headers: result.headers,
        modelIds: null,
        failedClass: errorClass,
        stage: {
          id: "auth",
          status: "fail",
          ms: result.ms,
          detail: `${LLM_TEST_ERROR_META[errorClass].label} (${result.status})${message ? `: ${message}` : ""}`,
        },
      };
    }
    const payload = safeJson<{
      data?: Array<{ id?: string }> | { remaining_credits?: number; remainingCredits?: number };
      remaining_credits?: number;
    }>(result.text);
    let modelIds: Set<string> | null = null;
    if (Array.isArray(payload?.data)) {
      modelIds = new Set(payload.data.map((entry) => entry.id ?? "").filter(Boolean));
    }
    const creditSource = !Array.isArray(payload?.data) ? payload?.data : undefined;
    const creditsRemaining =
      creditSource?.remaining_credits ?? creditSource?.remainingCredits ?? payload?.remaining_credits;
    return {
      headers: result.headers,
      modelIds,
      creditsRemaining: typeof creditsRemaining === "number" ? creditsRemaining : undefined,
      stage: {
        id: "auth",
        status: "pass",
        ms: result.ms,
        detail:
          typeof creditsRemaining === "number"
            ? `Key accepted, ${creditsRemaining.toLocaleString("en-US")} credits left`
            : "Key accepted",
      },
    };
  } catch (error) {
    const errorClass = error instanceof ProbeNetworkError ? error.errorClass : classifyLlmThrown(error);
    return {
      headers: null,
      modelIds: null,
      failedClass: errorClass,
      stage: {
        id: "auth",
        status: "fail",
        ms: error instanceof ProbeNetworkError ? error.ms : null,
        detail: `${LLM_TEST_ERROR_META[errorClass].label}: ${error instanceof Error ? error.message : "request failed"}`,
      },
    };
  }
}

function skipped(id: LlmTestStage["id"], detail: string): LlmTestStage {
  return { id, status: "skipped", ms: null, detail };
}

function buildModelsStage(params: {
  probes: LlmTestProbe[];
  modelIds: Set<string> | null;
  unconfigured: LlmCapability[];
}): LlmTestStage {
  const models = new Map<string, { listed: boolean; passed: boolean; missing: boolean }>();
  for (const probe of params.probes) {
    const entry = models.get(probe.model) ?? {
      listed: params.modelIds ? params.modelIds.has(probe.model.replace(/^models\//, "")) : false,
      passed: false,
      missing: false,
    };
    if (probe.status === "pass") entry.passed = true;
    if (probe.errorClass === "model_not_found") entry.missing = true;
    models.set(probe.model, entry);
  }
  if (models.size === 0) {
    return skipped("models", "No models to check");
  }
  const missing = [...models.entries()].filter(([, v]) => v.missing).map(([name]) => name);
  const confirmed = [...models.values()].filter((v) => v.listed || v.passed).length;
  const total = models.size;
  if (missing.length) {
    return { id: "models", status: "fail", ms: null, detail: `Not found: ${missing.join(", ")}` };
  }
  const note = params.unconfigured.length ? `, ${params.unconfigured.length} capabilities have no model set` : "";
  if (confirmed < total) {
    return {
      id: "models",
      status: "warn",
      ms: null,
      detail: `${confirmed} of ${total} models confirmed${note}`,
    };
  }
  return { id: "models", status: "pass", ms: null, detail: `${confirmed} of ${total} models confirmed${note}` };
}

function buildLimitsStage(limits: LlmTestLimits, probes: LlmTestProbe[]): LlmTestStage {
  const parts: string[] = [];
  if (limits.requestsRemaining !== undefined) {
    parts.push(
      limits.requestsLimit !== undefined
        ? `${limits.requestsRemaining.toLocaleString("en-US")} of ${limits.requestsLimit.toLocaleString("en-US")} requests left`
        : `${limits.requestsRemaining.toLocaleString("en-US")} requests left`,
    );
  }
  if (limits.tokensRemaining !== undefined) {
    parts.push(
      limits.tokensLimit !== undefined
        ? `${limits.tokensRemaining.toLocaleString("en-US")} of ${limits.tokensLimit.toLocaleString("en-US")} tokens left`
        : `${limits.tokensRemaining.toLocaleString("en-US")} tokens left`,
    );
  }
  if (limits.creditsRemaining !== undefined) {
    parts.push(`${limits.creditsRemaining.toLocaleString("en-US")} credits left`);
  }
  const throttled = probes.find((probe) => probe.errorClass === "rate_limited");
  if (throttled) {
    const retry = throttled.retryAfterSec ?? limits.retryAfterSec;
    return {
      id: "limits",
      status: "warn",
      ms: null,
      detail: `Throttled${retry !== undefined ? `, retry in ${retry}s` : ""}${parts.length ? `. ${parts.join(" · ")}` : ""}`,
    };
  }
  if (!parts.length) {
    return skipped("limits", "This provider sends no limit headers");
  }
  const lowRequests =
    limits.requestsRemaining !== undefined && limits.requestsLimit
      ? limits.requestsRemaining / limits.requestsLimit < 0.1
      : false;
  const lowTokens =
    limits.tokensRemaining !== undefined && limits.tokensLimit
      ? limits.tokensRemaining / limits.tokensLimit < 0.1
      : false;
  return {
    id: "limits",
    status: lowRequests || lowTokens ? "warn" : "pass",
    ms: null,
    detail: parts.join(" · "),
  };
}

export async function runLlmProviderTestSuite(params: {
  provider: LlmProvider;
  credentials: LlmProviderCredentials;
  credentialIndex: number | null;
  models: LlmProviderModelsMap;
  capabilities?: LlmCapability[];
  draft: boolean;
  envBacked: boolean;
}): Promise<LlmTestSuiteResult> {
  const startedAt = Date.now();
  const { provider, credentials } = params;
  const header = {
    provider,
    credentialIndex: params.credentialIndex,
    draft: params.draft,
    envBacked: params.envBacked,
    keyHint: keyHintFor(credentials),
    ranAt: new Date().toISOString(),
  };

  const auth = await authenticate(provider, credentials);
  let limits: LlmTestLimits = {};
  if (auth?.headers) limits = mergeLimits(limits, readLimits(auth.headers));
  if (auth?.creditsRemaining !== undefined) limits = mergeLimits(limits, { creditsRemaining: auth.creditsRemaining });

  // A rejected key makes every later stage meaningless, so stop there.
  if (auth?.stage.status === "fail" && (auth.failedClass === "key_rejected" || auth.failedClass === "unreachable")) {
    return {
      ...header,
      summary: "fail",
      stages: [
        auth.stage,
        skipped("models", "Skipped: the key was not accepted"),
        skipped("probes", "Skipped: the key was not accepted"),
        skipped("limits", "Skipped: the key was not accepted"),
      ],
      probes: [],
      limits,
      durationMs: Date.now() - startedAt,
    };
  }

  const plan = planLlmProbes({ provider, models: params.models, capabilities: params.capabilities });
  const outcomes = await Promise.all(plan.probes.map((planned) => runOneProbe(provider, credentials, planned)));
  const probes = outcomes.map((outcome) => outcome.probe);
  for (const outcome of outcomes) {
    if (outcome.headers) limits = mergeLimits(limits, readLimits(outcome.headers));
  }

  let authStage = auth?.stage;
  if (!authStage) {
    // Providers without a cheap auth call: judge the key by whether any probe got past authentication.
    const rejected = probes.length > 0 && probes.every((probe) => probe.errorClass === "key_rejected");
    const reachedProvider = probes.some((probe) => probe.status === "pass" || probe.httpStatus !== undefined);
    authStage = rejected
      ? { id: "auth", status: "fail", ms: null, detail: `${LLM_TEST_ERROR_META.key_rejected.label}: every probe was refused` }
      : reachedProvider
        ? { id: "auth", status: "pass", ms: null, detail: "Token accepted (confirmed by the probes)" }
        : { id: "auth", status: "warn", ms: null, detail: "Could not confirm the token: no probe reached the provider" };
  }

  const modelsStage = auth?.stage.status === "fail"
    ? skipped("models", "Skipped: authentication failed")
    : buildModelsStage({ probes, modelIds: auth?.modelIds ?? null, unconfigured: plan.unconfigured });

  const failedProbes = probes.filter((probe) => probe.status === "fail");
  const passedProbes = probes.filter((probe) => probe.status === "pass");
  const probesStage: LlmTestStage = !probes.length
    ? skipped(
        "probes",
        provider === "firecrawl" ? "Firecrawl is checked by its credit lookup only" : "No models are set for this provider",
      )
    : {
        id: "probes",
        status: failedProbes.length === 0 ? "pass" : "fail",
        ms: Math.max(...probes.map((probe) => probe.ms ?? 0)) || null,
        detail:
          failedProbes.length === 0
            ? `${passedProbes.length} of ${probes.length} probes passed`
            : `${failedProbes.length} of ${probes.length} probes failed`,
      };

  const limitsStage = buildLimitsStage(limits, probes);
  const stages = [authStage, modelsStage, probesStage, limitsStage];

  let summary: LlmTestSuiteResult["summary"];
  if (authStage.status === "fail") {
    summary = "fail";
  } else if (probes.length && passedProbes.length === 0) {
    summary = "fail";
  } else if (failedProbes.length > 0 || modelsStage.status === "fail") {
    summary = "partial";
  } else {
    summary = "pass";
  }

  return {
    ...header,
    summary,
    stages,
    probes,
    limits,
    durationMs: Date.now() - startedAt,
  };
}

/** Default model for a capability, for display next to saved overrides. */
export function defaultModelFor(provider: LlmProvider, capability: LlmCapability): string | null {
  return DEFAULT_LLM_PROVIDER_MODELS[provider][capability]?.trim() || null;
}
