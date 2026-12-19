import { describe, expect, it, afterEach } from "vitest";

import { envBootstrapPlaintextForProvider } from "@/lib/llm/config/env-bootstrap";
import { parseLlmProviderCredentialsList } from "@/lib/llm/config/llm-provider-fields";

describe("env bootstrap", () => {
  const originalFirecrawl = process.env.FIRECRAWL_API_KEY;
  const originalGemini = process.env.GEMINI_API_KEY;

  afterEach(() => {
    if (originalFirecrawl === undefined) delete process.env.FIRECRAWL_API_KEY;
    else process.env.FIRECRAWL_API_KEY = originalFirecrawl;
    if (originalGemini === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalGemini;
  });

  it("builds canonical credential JSON for firecrawl and gemini env keys", () => {
    process.env.FIRECRAWL_API_KEY = "fc-from-env";
    process.env.GEMINI_API_KEY = "gem-from-env";

    const fc = envBootstrapPlaintextForProvider("firecrawl");
    const gem = envBootstrapPlaintextForProvider("gemini");

    expect(parseLlmProviderCredentialsList("firecrawl", fc!)).toEqual([
      { provider: "firecrawl", apiKey: "fc-from-env" },
    ]);
    expect(parseLlmProviderCredentialsList("gemini", gem!)).toEqual([
      { provider: "gemini", apiKey: "gem-from-env" },
    ]);
  });

  it("returns null for providers without env bootstrap", () => {
    delete process.env.FIRECRAWL_API_KEY;
    expect(envBootstrapPlaintextForProvider("openai")).toBeNull();
  });
});
