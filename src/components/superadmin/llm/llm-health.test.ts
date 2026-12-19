import { describe, expect, it } from "vitest";

import {
  buildIssues,
  deriveKeyHealth,
  deriveProviderHealth,
  formatAge,
  simulateOutage,
  unprobedCapabilities,
} from "@/components/superadmin/llm/llm-health";
import { resolveAllCapabilityPriorities } from "@/components/superadmin/llm/llm-ui-config";
import {
  classifyLlmHttpFailure,
  classifyLlmThrown,
  extractProviderMessage,
  parseRetryAfterSeconds,
} from "@/lib/llm/config/llm-test-errors";
import type { LlmTestSuiteResult } from "@/lib/llm/config/llm-test-types";

const NOW = Date.parse("2026-11-20T12:00:00Z");

function run(partial: Partial<LlmTestSuiteResult> = {}): LlmTestSuiteResult {
  return {
    provider: "groq",
    credentialIndex: 0,
    draft: false,
    envBacked: false,
    keyHint: "3f9a",
    summary: "pass",
    stages: [],
    probes: [],
    limits: {},
    durationMs: 900,
    ranAt: "2026-11-20T11:50:00Z",
    ...partial,
  };
}

describe("llm test error classification", () => {
  it("maps statuses to labels", () => {
    expect(classifyLlmHttpFailure({ status: 401 })).toBe("key_rejected");
    expect(classifyLlmHttpFailure({ status: 403 })).toBe("key_rejected");
    expect(classifyLlmHttpFailure({ status: 429, body: "Rate limit reached" })).toBe("rate_limited");
    expect(classifyLlmHttpFailure({ status: 429, body: '{"error":{"code":"insufficient_quota"}}' })).toBe(
      "out_of_credit",
    );
    expect(classifyLlmHttpFailure({ status: 402 })).toBe("out_of_credit");
    expect(classifyLlmHttpFailure({ status: 404, context: "model" })).toBe("model_not_found");
    expect(classifyLlmHttpFailure({ status: 404, context: "auth" })).toBe("unknown");
    expect(classifyLlmHttpFailure({ status: 400, body: "The model `foo` does not exist" })).toBe(
      "model_not_found",
    );
    expect(classifyLlmHttpFailure({ status: 400, body: "bad field" })).toBe("payload_rejected");
    expect(classifyLlmHttpFailure({ status: 503 })).toBe("provider_outage");
  });

  it("classifies thrown network errors", () => {
    const abort = new Error("aborted");
    abort.name = "AbortError";
    expect(classifyLlmThrown(abort)).toBe("timeout");
    expect(classifyLlmThrown(new Error("getaddrinfo ENOTFOUND api.groq.com"))).toBe("unreachable");
    expect(classifyLlmThrown(new Error("weird"))).toBe("unknown");
  });

  it("extracts provider messages and retry-after", () => {
    expect(extractProviderMessage('{"error":{"message":"Rate limit reached"}}')).toBe("Rate limit reached");
    expect(extractProviderMessage("  plain   text ")).toBe("plain text");
    expect(parseRetryAfterSeconds("41")).toBe(41);
    expect(parseRetryAfterSeconds(null)).toBeUndefined();
  });
});

describe("key and provider health", () => {
  it("derives tones from the latest run", () => {
    expect(deriveKeyHealth(undefined, NOW).label).toBe("Untested");
    expect(deriveKeyHealth(run(), NOW).tone).toBe("ok");
    expect(deriveKeyHealth(run({ summary: "partial" }), NOW).tone).toBe("warn");
    expect(deriveKeyHealth(run({ summary: "fail" }), NOW).tone).toBe("bad");
    expect(deriveKeyHealth(run({ ranAt: "2026-11-01T00:00:00Z" }), NOW).label).toBe("Stale");
    expect(deriveKeyHealth(undefined, NOW, true).tone).toBe("run");
  });

  it("rolls keys up to a provider chip", () => {
    const ok = deriveKeyHealth(run(), NOW);
    const bad = deriveKeyHealth(run({ summary: "fail" }), NOW);
    const none = deriveKeyHealth(undefined, NOW);
    expect(deriveProviderHealth([]).label).toBe("Not set up");
    expect(deriveProviderHealth([ok, ok]).label).toBe("Healthy");
    expect(deriveProviderHealth([ok, bad]).label).toBe("Degraded");
    expect(deriveProviderHealth([bad]).label).toBe("Failing");
    expect(deriveProviderHealth([none]).label).toBe("Untested");
    expect(deriveProviderHealth([ok, none]).label).toBe("Needs check");
  });

  it("formats ages", () => {
    expect(formatAge("2026-11-20T11:50:00Z", NOW)).toBe("10 min ago");
    expect(formatAge("2026-11-19T11:00:00Z", NOW)).toBe("1 day ago");
    expect(formatAge(undefined, NOW)).toBe("Never");
  });
});

describe("issues", () => {
  const chains = resolveAllCapabilityPriorities({});

  it("flags untested keys, failing keys and unprobed capabilities", () => {
    const issues = buildIssues({
      providers: [
        { provider: "groq", configured: true, keyCount: 2 },
        { provider: "gemini", configured: true, keyCount: 1 },
      ],
      runs: {
        "groq:0": run({
          probes: [
            { id: "p", kind: "text", model: "m", capabilities: ["insights_narration"], status: "pass", ms: 300, detail: "" },
          ],
        }),
      },
      chains,
      now: NOW,
      historyAvailable: true,
    });
    const ids = issues.map((issue) => issue.id);
    expect(ids).toContain("untested:groq:1");
    expect(ids).toContain("untested:gemini:0");
    expect(ids).toContain("gap:groq");
  });

  it("puts failing keys first", () => {
    const issues = buildIssues({
      providers: [{ provider: "groq", configured: true, keyCount: 2 }],
      runs: {
        "groq:0": run({ summary: "fail", probes: [{ id: "p", kind: "text", model: "m", capabilities: [], status: "fail", ms: 1, detail: "", errorClass: "rate_limited" }] }),
      },
      chains,
      now: NOW,
      historyAvailable: true,
    });
    expect(issues[0]?.tone).toBe("bad");
    expect(issues[0]?.title).toContain("Rate limited");
  });

  it("counts capabilities no passing probe covered", () => {
    expect(unprobedCapabilities("firecrawl", [])).toEqual([]);
    expect(unprobedCapabilities("groq", []).length).toBeGreaterThan(0);
  });
});

describe("outage simulation", () => {
  const chains = resolveAllCapabilityPriorities({});

  it("reroutes to the next healthy provider", () => {
    const sim = simulateOutage(chains, { gemini: true });
    const narration = sim.rows.find((row) => row.capability === "insights_narration")!;
    expect(narration.serving).not.toBe("gemini");
    expect(narration.rerouted).toBe(true);
    expect(sim.anyDown).toBe(true);
  });

  it("reports unserved capabilities when a whole chain is down", () => {
    const sim = simulateOutage(chains, { gemini: true, cloudflare_workers_ai: true });
    expect(sim.rows.find((row) => row.capability === "knowledge_embedding")?.serving).toBeNull();
    expect(sim.unserved).toBeGreaterThan(0);
  });

  it("changes nothing when nothing is down", () => {
    const sim = simulateOutage(chains, {});
    expect(sim.rerouted).toBe(0);
    expect(sim.unserved).toBe(0);
    expect(sim.anyDown).toBe(false);
  });
});
