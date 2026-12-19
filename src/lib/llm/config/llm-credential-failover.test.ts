import { describe, expect, it, vi } from "vitest";

import type { LlmRuntimeProviderEntry } from "@/lib/llm/config/llm-provider-fields";
import {
  invokeProvidersWithCredentialFailover,
  isLlmGatewayRetryableError,
  isLlmRateLimitOrQuotaError,
} from "@/lib/llm/config/llm-credential-failover";

describe("llm credential failover", () => {
  function entry(provider: "openai" | "groq", keys: string[]): LlmRuntimeProviderEntry {
    const credentialsList = keys.map((apiKey) => ({ provider, apiKey }));
    return {
      provider,
      model: "gpt-4.1-mini",
      credentials: credentialsList[0]!,
      credentialsList,
    };
  }

  it("detects rate limit and gateway errors", () => {
    expect(isLlmRateLimitOrQuotaError({ status: 429 })).toBe(true);
    expect(isLlmGatewayRetryableError({ status: 503 })).toBe(true);
    expect(isLlmGatewayRetryableError({ status: 401 })).toBe(false);
    expect(isLlmGatewayRetryableError(new Error("Gemini name translation failed (503): unavailable"))).toBe(
      true,
    );
  });

  it("advances to next key on rate limit then next provider on auth error", async () => {
    const invoke = vi.fn(async (attempt: LlmRuntimeProviderEntry) => {
      const key =
        "apiKey" in attempt.credentials ? attempt.credentials.apiKey : "";
      if (key === "sk-1") {
        const err = new Error("rate limited");
        (err as Error & { status: number }).status = 429;
        throw err;
      }
      if (key === "sk-2") {
        const err = new Error("unauthorized");
        (err as Error & { status: number }).status = 401;
        throw err;
      }
      return `ok:${key}`;
    });

    const result = await invokeProvidersWithCredentialFailover({
      providers: [entry("openai", ["sk-1", "sk-2"]), entry("groq", ["gsk-1"])],
      logPrefix: "test",
      invoke,
    });

    expect(result).toEqual({
      result: "ok:gsk-1",
      provider: "groq",
      credentialIndex: 0,
    });
    expect(invoke).toHaveBeenCalledTimes(3);
  });

  it("retries once on gateway errors before advancing", async () => {
    let attempts = 0;
    const invoke = vi.fn(async () => {
      attempts += 1;
      if (attempts === 1) {
        const err = new Error("bad gateway");
        (err as Error & { status: number }).status = 502;
        throw err;
      }
      return "ok-after-retry";
    });

    const result = await invokeProvidersWithCredentialFailover({
      providers: [entry("openai", ["sk-1"])],
      logPrefix: "test",
      invoke,
    });

    expect(result.result).toBe("ok-after-retry");
    expect(invoke).toHaveBeenCalledTimes(2);
  });
});
