import {
  LLM_CAPABILITY_KEYS,
  LLM_CAPABILITY_LABELS,
  LLM_PROVIDER_LABELS,
  listLlmProvidersSupportingCapability,
  type LlmCapability,
  type LlmProvider,
} from "@/components/superadmin/llm/llm-ui-config";
import { LLM_TEST_ERROR_META, LLM_TEST_STALE_AFTER_MS } from "@/lib/llm/config/llm-test-errors";
import type { LlmTestSuiteResult } from "@/lib/llm/config/llm-test-types";

/** Pure derivations for the AI Providers page: key health, issues, outage simulation. */

export type Tone = "ok" | "warn" | "bad" | "mute" | "run";

export type KeyHealth = {
  tone: Tone;
  label: string;
  /** Single glyph so health never relies on colour alone. */
  mark: string;
};

export function runKey(provider: LlmProvider, credentialIndex: number): string {
  return `${provider}:${credentialIndex}`;
}

export function firstFailure(run: LlmTestSuiteResult) {
  const failedStage = run.stages.find((stage) => stage.status === "fail");
  const failedProbe = run.probes.find((probe) => probe.status === "fail");
  return { failedStage, failedProbe };
}

export function deriveKeyHealth(
  run: LlmTestSuiteResult | undefined,
  now: number,
  running = false,
): KeyHealth {
  if (running) {
    return { tone: "run", label: "Testing", mark: "…" };
  }
  if (!run) {
    return { tone: "mute", label: "Untested", mark: "–" };
  }
  if (run.summary === "fail") {
    const { failedProbe } = firstFailure(run);
    const meta = failedProbe?.errorClass ? LLM_TEST_ERROR_META[failedProbe.errorClass] : null;
    return { tone: "bad", label: meta ? `Failing · ${meta.label}` : "Failing", mark: "✕" };
  }
  if (run.summary === "partial") {
    return { tone: "warn", label: "Partly working", mark: "!" };
  }
  const age = now - Date.parse(run.ranAt);
  if (Number.isFinite(age) && age > LLM_TEST_STALE_AFTER_MS) {
    return { tone: "warn", label: "Stale", mark: "!" };
  }
  return { tone: "ok", label: "Passed", mark: "✓" };
}

export type ProviderHealth = { tone: Tone; label: string };

export function deriveProviderHealth(keys: KeyHealth[]): ProviderHealth {
  if (keys.length === 0) return { tone: "mute", label: "Not set up" };
  if (keys.some((key) => key.tone === "run")) return { tone: "run", label: "Testing" };
  const bad = keys.filter((key) => key.tone === "bad").length;
  if (bad === keys.length) return { tone: "bad", label: "Failing" };
  if (bad > 0) return { tone: "warn", label: "Degraded" };
  if (keys.every((key) => key.tone === "mute")) return { tone: "mute", label: "Untested" };
  if (keys.some((key) => key.tone === "warn" || key.tone === "mute")) return { tone: "warn", label: "Needs check" };
  return { tone: "ok", label: "Healthy" };
}

export function formatAge(iso: string | undefined, now: number): string {
  if (!iso) return "Never";
  const ms = now - Date.parse(iso);
  if (!Number.isFinite(ms) || ms < 0) return "Just now";
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"} ago`;
}

export function medianProbeLatency(runs: LlmTestSuiteResult[]): number | null {
  const values = runs
    .flatMap((run) => run.probes.filter((probe) => probe.status === "pass" && probe.ms !== null))
    .map((probe) => probe.ms as number)
    .sort((a, b) => a - b);
  if (!values.length) return null;
  const mid = Math.floor(values.length / 2);
  return values.length % 2 ? values[mid]! : Math.round((values[mid - 1]! + values[mid]!) / 2);
}

export function formatMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "–";
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`;
}

/** Capabilities a provider serves that no passing run has actually probed. */
export function unprobedCapabilities(
  provider: LlmProvider,
  runs: LlmTestSuiteResult[],
): LlmCapability[] {
  const covered = new Set<LlmCapability>();
  for (const run of runs) {
    for (const probe of run.probes) {
      if (probe.status === "pass") {
        for (const capability of probe.capabilities) covered.add(capability);
      }
    }
  }
  return LLM_CAPABILITY_KEYS.filter(
    (capability) =>
      provider !== "firecrawl" &&
      listLlmProvidersSupportingCapability(capability).includes(provider) &&
      !covered.has(capability),
  );
}

export type Issue = {
  id: string;
  tone: "bad" | "warn" | "mute";
  tag: string;
  title: string;
  detail: string;
  /** What the action button does. The page maps it to a handler. */
  action:
    | { kind: "test-key"; provider: LlmProvider; index: number; label: string }
    | { kind: "test-provider"; provider: LlmProvider; label: string }
    | { kind: "open-provider"; provider: LlmProvider; label: string }
    | { kind: "open-routing"; label: string };
};

export type ProviderSnapshot = {
  provider: LlmProvider;
  configured: boolean;
  keyCount: number;
};

export function buildIssues(params: {
  providers: ProviderSnapshot[];
  runs: Record<string, LlmTestSuiteResult>;
  chains: Record<LlmCapability, LlmProvider[]>;
  now: number;
  historyAvailable: boolean;
}): Issue[] {
  const issues: Issue[] = [];
  const configured = params.providers.filter((p) => p.configured);

  for (const entry of configured) {
    const name = LLM_PROVIDER_LABELS[entry.provider];
    const providerRuns: LlmTestSuiteResult[] = [];

    for (let index = 0; index < Math.max(1, entry.keyCount); index += 1) {
      const run = params.runs[runKey(entry.provider, index)];
      const keyLabel = entry.keyCount > 1 ? `${name} key ${index + 1}` : `${name} key`;
      if (!run) {
        issues.push({
          id: `untested:${entry.provider}:${index}`,
          tone: "mute",
          tag: "Untested",
          title: `${keyLabel} has never been tested`,
          detail: "A bad key only shows up during an outage. Test it now while nothing depends on it.",
          action: { kind: "test-key", provider: entry.provider, index, label: "Test key" },
        });
        continue;
      }
      providerRuns.push(run);
      const health = deriveKeyHealth(run, params.now);
      if (run.summary === "fail" || run.summary === "partial") {
        const { failedStage, failedProbe } = firstFailure(run);
        const meta = failedProbe?.errorClass ? LLM_TEST_ERROR_META[failedProbe.errorClass] : null;
        issues.push({
          id: `failing:${entry.provider}:${index}`,
          tone: run.summary === "fail" ? "bad" : "warn",
          tag: run.summary === "fail" ? "Failing" : "Partial",
          title: `${keyLabel}: ${meta?.label ?? (failedStage ? "authentication failed" : "some probes failed")}`,
          detail: meta?.hint ?? failedStage?.detail ?? "Open the key to see which probe failed.",
          action: { kind: "open-provider", provider: entry.provider, label: "Inspect" },
        });
      } else if (health.label === "Stale") {
        issues.push({
          id: `stale:${entry.provider}:${index}`,
          tone: "warn",
          tag: "Stale",
          title: `${keyLabel} not verified in ${formatAge(run.ranAt, params.now).replace(" ago", "")}`,
          detail: "Keys can be revoked without warning. Re-verify to be sure it still works.",
          action: { kind: "test-key", provider: entry.provider, index, label: "Verify now" },
        });
      }
    }

    if (providerRuns.length > 0) {
      const gaps = unprobedCapabilities(entry.provider, providerRuns);
      if (gaps.length > 0) {
        issues.push({
          id: `gap:${entry.provider}`,
          tone: "warn",
          tag: "Gap",
          title: `${gaps.length} ${gaps.length === 1 ? "capability" : "capabilities"} on ${name} never probed`,
          detail: `${gaps
            .slice(0, 3)
            .map((capability) => LLM_CAPABILITY_LABELS[capability])
            .join(", ")}${gaps.length > 3 ? " and more" : ""}. A key can pass for one model and fail for another.`,
          action: { kind: "test-provider", provider: entry.provider, label: "Run all probes" },
        });
      }
    }
  }

  const thin = LLM_CAPABILITY_KEYS.filter((capability) => params.chains[capability].length === 1);
  if (thin.length > 0) {
    issues.push({
      id: "single-provider",
      tone: "warn",
      tag: "Risk",
      title: `${thin.length} ${thin.length === 1 ? "capability depends" : "capabilities depend"} on a single provider`,
      detail: `${thin
        .slice(0, 3)
        .map((capability) => LLM_CAPABILITY_LABELS[capability])
        .join(", ")}${thin.length > 3 ? " and more" : ""}. One outage would stop them.`,
      action: { kind: "open-routing", label: "Open routing" },
    });
  }

  const order = { bad: 0, warn: 1, mute: 2 } as const;
  return issues.sort((a, b) => order[a.tone] - order[b.tone]);
}

export type SimulatedRow = {
  capability: LlmCapability;
  chain: Array<{ provider: LlmProvider; down: boolean; serves: boolean }>;
  healthyCount: number;
  serving: LlmProvider | null;
  rerouted: boolean;
};

export type OutageSimulation = {
  rows: SimulatedRow[];
  rerouted: number;
  onLast: number;
  unserved: number;
  anyDown: boolean;
};

export function simulateOutage(
  chains: Record<LlmCapability, LlmProvider[]>,
  down: Partial<Record<LlmProvider, boolean>>,
): OutageSimulation {
  let rerouted = 0;
  let onLast = 0;
  let unserved = 0;
  const anyDown = Object.values(down).some(Boolean);

  const rows = LLM_CAPABILITY_KEYS.map((capability) => {
    const chain = chains[capability];
    const healthy = chain.filter((provider) => !down[provider]);
    const serving = healthy[0] ?? null;
    const didReroute = serving !== null && serving !== chain[0];
    if (serving === null) unserved += 1;
    else if (didReroute) rerouted += 1;
    if (healthy.length === 1) onLast += 1;
    return {
      capability,
      chain: chain.map((provider) => ({
        provider,
        down: Boolean(down[provider]),
        serves: provider === serving,
      })),
      healthyCount: healthy.length,
      serving,
      rerouted: didReroute,
    };
  });

  return { rows, rerouted, onLast, unserved, anyDown };
}
