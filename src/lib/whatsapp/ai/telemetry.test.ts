import { describe, expect, it } from "vitest";
import { summarizeWhatsAppAiLatency } from "./telemetry";

describe("WhatsApp AI latency summary", () => {
  it("summarizes completed inbound runs and provider attempts without treating unfinished runs as samples", () => {
    const result = summarizeWhatsAppAiLatency([
      { status: "answered", timingsMs: { customerResponse: 100, generation: 60, providerAttempts: [{ provider: "groq", model: "fast", durationMs: 55, outcome: "success" }] } },
      { status: "handed_off", timingsMs: { customerResponse: 200, generation: 100, providerAttempts: [{ provider: "openai", model: "small", durationMs: 40, outcome: "failed" }, { provider: "groq", model: "fast", durationMs: 95, outcome: "success" }] } },
      { status: "answered", timingsMs: { generation: 70 } },
      { status: "processing", timingsMs: { customerResponse: 50, generation: 20 } },
      { status: "failed", timingsMs: { customerResponse: 1 } },
    ]);
    expect(result.sampleCount).toBe(2);
    expect(result.overall).toEqual({ p50: 100, p95: 200 });
    expect(result.stages.generation).toEqual({ p50: 70, p95: 100 });
    expect(result.providers).toEqual([
      { provider: "groq", model: "fast", attempts: 2, successes: 2, p50: 55, p95: 95 },
      { provider: "openai", model: "small", attempts: 1, successes: 0, p50: null, p95: null },
    ]);
  });

  it("returns null percentiles when no completed timing samples exist", () => {
    const result = summarizeWhatsAppAiLatency([{ status: "received", timingsMs: null }]);
    expect(result.sampleCount).toBe(0);
    expect(result.overall).toEqual({ p50: null, p95: null });
    expect(result.providers).toEqual([]);
  });
});
