export type ProviderAttemptTiming = {
  provider: string;
  model: string;
  durationMs: number;
  outcome: "success" | "failed";
};

export type WhatsAppAiTimingsMs = {
  preflight?: number;
  mediaExtraction?: number;
  embedding?: number;
  retrieval?: number;
  generation?: number;
  sourceRecheck?: number;
  sendReservation?: number;
  metaSend?: number;
  customerResponse?: number;
  endToEnd?: number;
  providerAttempts?: ProviderAttemptTiming[];
};

export type LatencyPercentiles = { p50: number | null; p95: number | null };
export type WhatsAppAiLatencySummary = {
  sampleCount: number;
  overall: LatencyPercentiles;
  stages: Record<"preflight" | "mediaExtraction" | "embedding" | "retrieval" | "generation" | "sourceRecheck" | "sendReservation" | "metaSend", LatencyPercentiles>;
  providers: Array<{ provider: string; model: string; attempts: number; successes: number; p50: number | null; p95: number | null }>;
};

export function elapsedMs(startedAt: number) {
  return Math.max(0, Math.round(performance.now() - startedAt));
}

function percentile(values: number[], percentileValue: number) {
  const sorted = values.filter((value) => Number.isFinite(value) && value >= 0).sort((a, b) => a - b);
  if (!sorted.length) return null;
  return sorted[Math.min(sorted.length - 1, Math.ceil((percentileValue / 100) * sorted.length) - 1)] ?? null;
}

export function summarizeWhatsAppAiLatency(rows: Array<{ status?: string; timingsMs?: unknown }>): WhatsAppAiLatencySummary {
  const completed = rows.filter((row) => (row.status === "answered" || row.status === "handed_off") && !!row.timingsMs && typeof row.timingsMs === "object")
    .map((row) => row.timingsMs as Record<string, unknown>);
  const responseValues = completed.map((timings) => timings.customerResponse).filter((value): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0);
  const valuesFor = (key: string) => completed.map((timings) => timings[key]).filter((value): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0);
  const makePercentiles = (values: number[]): LatencyPercentiles => ({ p50: percentile(values, 50), p95: percentile(values, 95) });
  const stageNames = ["preflight", "mediaExtraction", "embedding", "retrieval", "generation", "sourceRecheck", "sendReservation", "metaSend"] as const;
  const providers = new Map<string, { provider: string; model: string; attempts: number; durations: number[]; successes: number }>();
  for (const timings of completed) {
    if (!Array.isArray(timings.providerAttempts)) continue;
    for (const item of timings.providerAttempts) {
      if (!item || typeof item !== "object") continue;
      const attempt = item as Record<string, unknown>;
      if (typeof attempt.provider !== "string" || typeof attempt.model !== "string" || typeof attempt.durationMs !== "number" || !Number.isFinite(attempt.durationMs) || attempt.durationMs < 0) continue;
      const key = `${attempt.provider}\u0000${attempt.model}`;
      const current = providers.get(key) ?? { provider: attempt.provider, model: attempt.model, attempts: 0, durations: [], successes: 0 };
      current.attempts++;
      if (attempt.outcome === "success") {
        current.successes++;
        current.durations.push(attempt.durationMs);
      }
      providers.set(key, current);
    }
  }
  return {
    sampleCount: responseValues.length,
    overall: makePercentiles(responseValues),
    stages: Object.fromEntries(stageNames.map((name) => [name, makePercentiles(valuesFor(name))])) as WhatsAppAiLatencySummary["stages"],
    providers: [...providers.values()].map((item) => ({ provider: item.provider, model: item.model, attempts: item.attempts, successes: item.successes, ...makePercentiles(item.durations) })).sort((a, b) => (a.p50 ?? Number.POSITIVE_INFINITY) - (b.p50 ?? Number.POSITIVE_INFINITY)),
  };
}
