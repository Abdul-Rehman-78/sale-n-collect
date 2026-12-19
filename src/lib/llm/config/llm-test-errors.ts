import type { LlmTestErrorClass } from "./llm-test-types";

/** Pure error classification for the AI provider test suite (shared by server and UI). */

export type LlmTestErrorMeta = {
  label: string;
  hint: string;
  tone: "bad" | "warn" | "mute";
};

export const LLM_TEST_ERROR_META: Record<LlmTestErrorClass, LlmTestErrorMeta> = {
  key_rejected: {
    label: "Key rejected",
    hint: "Replace this key. It is wrong, revoked, or missing a permission.",
    tone: "bad",
  },
  model_not_found: {
    label: "Model not found",
    hint: "Pick another model for the capabilities that use it.",
    tone: "bad",
  },
  rate_limited: {
    label: "Rate limited",
    hint: "The key is valid but throttled. Limits are often per model; failover skips it until it recovers.",
    tone: "warn",
  },
  out_of_credit: {
    label: "Out of credit",
    hint: "Top up the account, or move the affected chains to another provider.",
    tone: "bad",
  },
  payload_rejected: {
    label: "Payload rejected",
    hint: "This model refused the probe request. Check it supports this kind of input.",
    tone: "warn",
  },
  provider_outage: {
    label: "Provider outage",
    hint: "Not a key problem. Retry in a minute and check the provider status page.",
    tone: "warn",
  },
  timeout: {
    label: "Too slow",
    hint: "The provider did not answer in time. Retry once before treating it as down.",
    tone: "warn",
  },
  unreachable: {
    label: "Unreachable",
    hint: "The server could not reach the provider. Check outbound access, then the status page.",
    tone: "mute",
  },
  unknown: {
    label: "Failed",
    hint: "The provider returned an unexpected answer. See the detail below.",
    tone: "mute",
  },
};

const MODEL_MISSING = /model[^"]{0,60}(not found|does not exist|decommissioned|not supported|unknown|invalid)|(unknown|invalid|unsupported) model|no such model/i;
const CREDIT = /insufficient[_ ]quota|billing|credit|payment required|exceeded your current quota/i;

export function parseRetryAfterSeconds(value: string | null | undefined): number | undefined {
  if (!value) {
    return undefined;
  }
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.ceil(seconds);
  }
  const date = Date.parse(value);
  if (Number.isFinite(date)) {
    return Math.max(0, Math.ceil((date - Date.now()) / 1000));
  }
  return undefined;
}

/** Classify an HTTP failure from a provider. `context` tells a 404 on a model from a 404 elsewhere. */
export function classifyLlmHttpFailure(params: {
  status: number;
  body?: string;
  context?: "auth" | "model";
}): LlmTestErrorClass {
  const { status } = params;
  const body = params.body ?? "";
  if (status === 401 || status === 403) {
    return "key_rejected";
  }
  if (status === 402) {
    return "out_of_credit";
  }
  if (status === 429) {
    return CREDIT.test(body) ? "out_of_credit" : "rate_limited";
  }
  if (status === 404) {
    return params.context === "auth" ? "unknown" : "model_not_found";
  }
  if (status === 400 || status === 422) {
    return MODEL_MISSING.test(body) ? "model_not_found" : "payload_rejected";
  }
  if (status >= 500) {
    return "provider_outage";
  }
  return "unknown";
}

/** Classify a thrown network error (timeout, DNS, connection reset). */
export function classifyLlmThrown(error: unknown): LlmTestErrorClass {
  const name = error instanceof Error ? error.name : "";
  const message = error instanceof Error ? error.message : String(error ?? "");
  if (name === "AbortError" || /timed out|timeout/i.test(message)) {
    return "timeout";
  }
  if (/ENOTFOUND|ECONNRESET|ECONNREFUSED|EAI_AGAIN|fetch failed|network|socket/i.test(message)) {
    return "unreachable";
  }
  return "unknown";
}

/** Short provider message pulled out of a JSON error body, falling back to trimmed text. */
export function extractProviderMessage(body: string, maxLength = 160): string {
  const text = body.trim();
  if (!text) {
    return "";
  }
  try {
    const parsed = JSON.parse(text) as {
      error?: string | { message?: string };
      message?: string;
      errors?: Array<{ message?: string }>;
    };
    const message =
      (typeof parsed.error === "string" ? parsed.error : parsed.error?.message) ??
      parsed.message ??
      parsed.errors?.[0]?.message;
    if (message) {
      return message.slice(0, maxLength);
    }
  } catch {
    /* not JSON */
  }
  return text.replace(/\s+/g, " ").slice(0, maxLength);
}

/** A passing run older than this is shown as stale. */
export const LLM_TEST_STALE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
