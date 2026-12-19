import type { LlmProvider, LlmRuntimeProviderEntry } from "./llm-provider-fields";

const RATE_LIMIT_MESSAGE_PATTERNS: RegExp[] = [
  /\b429\b/,
  /rate[_ ]?limit/i,
  /too many requests/i,
  /insufficient[_ ]?quota/i,
  /quota[_ ]?exceeded/i,
  /resource[_ ]?exhausted/i,
  /tokens? per (min|day|minute|hour)/i,
  /RPM|TPM|RPD/i,
];

const GATEWAY_RETRY_STATUSES = new Set([502, 503, 504]);
const GATEWAY_RETRY_DELAY_MS = 1500;

function collectErrorText(error: unknown): string {
  if (error == null) {
    return "";
  }
  if (typeof error === "string") {
    return error;
  }
  if (error instanceof Error) {
    const parts = [error.message, error.name];
    const withStatus = error as Error & {
      status?: unknown;
      statusCode?: unknown;
      code?: unknown;
      error?: unknown;
      cause?: unknown;
    };
    if (withStatus.status != null) {
      parts.push(String(withStatus.status));
    }
    if (withStatus.statusCode != null) {
      parts.push(String(withStatus.statusCode));
    }
    if (withStatus.code != null) {
      parts.push(String(withStatus.code));
    }
    if (withStatus.error != null) {
      parts.push(collectErrorText(withStatus.error));
    }
    if (withStatus.cause != null) {
      parts.push(collectErrorText(withStatus.cause));
    }
    return parts.filter(Boolean).join(" ");
  }
  if (typeof error === "object") {
    const record = error as Record<string, unknown>;
    return [record.message, record.status, record.statusCode, record.code, record.error]
      .filter((value) => value != null)
      .map((value) => (typeof value === "string" ? value : JSON.stringify(value)))
      .join(" ");
  }
  return String(error);
}

function extractHttpStatus(error: unknown): number | null {
  if (!error || typeof error !== "object") {
    return null;
  }
  const record = error as {
    status?: unknown;
    statusCode?: unknown;
    response?: { status?: unknown };
  };
  for (const candidate of [record.status, record.statusCode, record.response?.status]) {
    if (typeof candidate === "number" && Number.isFinite(candidate)) {
      return candidate;
    }
    if (typeof candidate === "string" && /^\d+$/.test(candidate)) {
      return Number.parseInt(candidate, 10);
    }
  }
  if (error instanceof Error && error.message) {
    const fromParens = error.message.match(/\((\d{3})\)/);
    if (fromParens?.[1]) {
      return Number.parseInt(fromParens[1], 10);
    }
  }
  return null;
}

export function isLlmGatewayRetryableError(error: unknown): boolean {
  const status = extractHttpStatus(error);
  return status != null && GATEWAY_RETRY_STATUSES.has(status);
}

export function isLlmRateLimitOrQuotaError(error: unknown): boolean {
  const status = extractHttpStatus(error);
  if (status === 429) {
    return true;
  }

  const text = collectErrorText(error);
  if (!text.trim()) {
    return false;
  }

  if (/\b429\b/.test(text)) {
    return true;
  }

  const code =
    error && typeof error === "object" ? String((error as { code?: unknown }).code ?? "") : "";
  if (
    /insufficient_quota|rate_limit_exceeded|RATE_LIMIT|resource_exhausted/i.test(code) ||
    /insufficient_quota|rate_limit_exceeded|RATE_LIMIT|resource_exhausted/i.test(text)
  ) {
    return true;
  }

  return RATE_LIMIT_MESSAGE_PATTERNS.some((pattern) => pattern.test(text));
}

export interface InvokeWithCredentialFailoverResult<T> {
  result: T;
  provider: LlmProvider;
  credentialIndex: number;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * For each provider in order: try credentialsList[0..n]. Rate-limit advances to the next key.
 * Gateway 502/503/504 retries once on the same key after 1.5s. Other errors skip to the next provider.
 */
export async function invokeProvidersWithCredentialFailover<T>(params: {
  providers: LlmRuntimeProviderEntry[];
  logPrefix: string;
  invoke: (entry: LlmRuntimeProviderEntry) => Promise<T>;
}): Promise<InvokeWithCredentialFailoverResult<T>> {
  const { providers, logPrefix, invoke } = params;
  let lastError: unknown;

  for (let providerIndex = 0; providerIndex < providers.length; providerIndex++) {
    const baseEntry = providers[providerIndex]!;
    const list =
      baseEntry.credentialsList?.length > 0 ? baseEntry.credentialsList : [baseEntry.credentials];

    for (let credentialIndex = 0; credentialIndex < list.length; credentialIndex++) {
      const attempt: LlmRuntimeProviderEntry = {
        ...baseEntry,
        credentials: list[credentialIndex]!,
        credentialsList: list,
      };

      let gatewayRetried = false;
      while (true) {
        try {
          const result = await invoke(attempt);
          return {
            result,
            provider: baseEntry.provider,
            credentialIndex,
          };
        } catch (err) {
          lastError = err;
          const hasMoreKeys = credentialIndex < list.length - 1;
          const hasMoreProviders = providerIndex < providers.length - 1;

          if (isLlmGatewayRetryableError(err) && !gatewayRetried) {
            gatewayRetried = true;
            console.warn(
              `[${logPrefix}] ${baseEntry.provider} key[${credentialIndex}] gateway error, retrying once:`,
              err
            );
            await sleep(GATEWAY_RETRY_DELAY_MS);
            continue;
          }

          if (isLlmRateLimitOrQuotaError(err) && hasMoreKeys) {
            console.warn(
              `[${logPrefix}] ${baseEntry.provider} key[${credentialIndex}] rate-limited, trying key[${credentialIndex + 1}]:`,
              err
            );
            break;
          }

          if (hasMoreProviders) {
            console.warn(
              `[${logPrefix}] ${baseEntry.provider} failed, trying next provider:`,
              err
            );
          }
          break;
        }
      }
    }
  }

  throw lastError ?? new Error(`No LLM provider available for ${params.logPrefix}`);
}

export function nextCredentialAwareCandidateIndex(params: {
  candidates: ReadonlyArray<{ provider: string; credentialIndex?: number }>;
  currentIndex: number;
  error: unknown;
}): number | null {
  const { candidates, currentIndex, error } = params;
  if (currentIndex < 0 || currentIndex >= candidates.length - 1) {
    return null;
  }

  const current = candidates[currentIndex]!;
  if (isLlmRateLimitOrQuotaError(error)) {
    return currentIndex + 1;
  }

  for (let i = currentIndex + 1; i < candidates.length; i++) {
    if (candidates[i]!.provider !== current.provider) {
      return i;
    }
  }
  return null;
}
