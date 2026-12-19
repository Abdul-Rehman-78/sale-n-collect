import { afterEach, describe, expect, it, vi } from "vitest";
import { runPurchaseImportProviderChain } from "@/lib/purchase-import/invoke";
import type { PurchaseImportChainEntry } from "@/lib/llm/config/llm-provider-fields";

const sampleJson = {
  vendorName: "Acme",
  lines: [{ description: "Bolt", qty: 1, rate: 10, amount: 10 }],
};

describe("purchase import provider failover", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("advances to the next credential on HTTP 429", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        text: async () => "rate limit exceeded",
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: JSON.stringify(sampleJson) }] } }],
        }),
      });
    vi.stubGlobal("fetch", fetchMock);

    const chain: PurchaseImportChainEntry[] = [
      {
        provider: "gemini",
        model: "gemini-2.0-flash",
        credentials: [{ apiKey: "primary" }, { apiKey: "fallback" }],
      },
    ];

    const { provider, result } = await runPurchaseImportProviderChain(chain, {
      readMode: "text",
      documentType: "purchase_invoice",
      fileBytes: Buffer.from("pdf"),
      sourceMimeType: "application/pdf",
      layoutText: "Qty Rate Amount\nBolt 1 10 10",
      pageCount: 1,
      sourceUrl: "https://example.com/source",
    });

    expect(provider).toBe("gemini");
    expect(result.partial.vendorName).toBe("Acme");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const secondUrl = String(fetchMock.mock.calls[1]?.[0]);
    expect(secondUrl).not.toContain("key=");
    const secondInit = fetchMock.mock.calls[1]?.[1] as { headers?: Record<string, string> };
    expect(secondInit?.headers?.["x-goog-api-key"]).toBe("fallback");
  });

  it("advances to the next provider when JSON parsing fails", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: "not-json" }] } }],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          output_text: JSON.stringify(sampleJson),
        }),
      });
    vi.stubGlobal("fetch", fetchMock);

    const chain: PurchaseImportChainEntry[] = [
      { provider: "gemini", model: "gemini-2.0-flash", credentials: [{ apiKey: "g" }] },
      { provider: "openai", model: "gpt-4.1-mini", credentials: [{ apiKey: "o" }] },
    ];

    const { provider } = await runPurchaseImportProviderChain(chain, {
      readMode: "text",
      documentType: "purchase_invoice",
      fileBytes: Buffer.from("pdf"),
      sourceMimeType: "application/pdf",
      layoutText: "Qty 1 Rate 10 Amount 10",
      pageCount: 1,
      sourceUrl: "https://example.com/source",
    });

    expect(provider).toBe("openai");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("generativelanguage.googleapis.com");
    expect(String(fetchMock.mock.calls[1]?.[0])).toBe("https://api.openai.com/v1/responses");
  });

  it("uses the HMAC source URL for Firecrawl instead of the session PDF route", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        data: { json: sampleJson, markdown: "# Invoice" },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const sourceUrl = "https://app.example/api/purchase-imports/abc/source?token=signed";
    const chain: PurchaseImportChainEntry[] = [
      { provider: "firecrawl", model: null, credentials: [{ apiKey: "fc" }] },
    ];

    await runPurchaseImportProviderChain(chain, {
      readMode: "text",
      documentType: "purchase_invoice",
      fileBytes: Buffer.from("pdf"),
      sourceMimeType: "application/pdf",
      layoutText: "",
      pageCount: 1,
      sourceUrl,
    });

    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(body.url).toBe(sourceUrl);
    expect(body.url).not.toContain("/pdf");
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe("https://api.firecrawl.dev/v2/scrape");
    expect(body.formats).toEqual([
      expect.objectContaining({ type: "json", prompt: expect.any(String), schema: expect.any(Object) }),
      { type: "markdown" },
    ]);
    expect(body).not.toHaveProperty("parsePDF");
    expect(body).not.toHaveProperty("jsonOptions");
  });
});
