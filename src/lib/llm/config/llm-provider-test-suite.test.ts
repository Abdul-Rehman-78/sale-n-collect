import { describe, expect, it } from "vitest";

import { planLlmProbes, probeKindForCapability } from "@/lib/llm/config/llm-provider-test-suite";

describe("planLlmProbes", () => {
  it("probes each distinct model and payload type once", () => {
    const { probes } = planLlmProbes({
      provider: "groq",
      models: { groq: { purchase_import_text: "openai/gpt-oss-20b", insights_narration: "openai/gpt-oss-20b" } },
    });
    const ids = probes.map((probe) => probe.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain("json|openai/gpt-oss-20b");
    expect(ids).toContain("text|openai/gpt-oss-20b");
    expect(ids).toContain("audio|whisper-large-v3-turbo");
    const text20b = probes.find((probe) => probe.id === "text|openai/gpt-oss-20b")!;
    expect(text20b.capabilities).toContain("insights_narration");
  });

  it("honours a capability filter", () => {
    const { probes } = planLlmProbes({
      provider: "groq",
      models: {},
      capabilities: ["whatsapp_voice_transcription"],
    });
    expect(probes).toHaveLength(1);
    expect(probes[0]?.kind).toBe("audio");
  });

  it("has no model probes for firecrawl", () => {
    expect(planLlmProbes({ provider: "firecrawl", models: {} }).probes).toEqual([]);
  });

  it("maps capabilities to payload kinds", () => {
    expect(probeKindForCapability("knowledge_embedding")).toBe("embedding");
    expect(probeKindForCapability("purchase_import_vision")).toBe("vision");
    expect(probeKindForCapability("hs_code_selection")).toBe("text");
  });
});
