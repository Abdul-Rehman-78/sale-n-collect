import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCached: vi.fn(),
  putCache: vi.fn(),
  translate: vi.fn(),
}));

vi.mock("@/lib/llm/urdu-phrase-cache", () => ({
  getCachedUrduPhrase: mocks.getCached,
  putUrduPhraseCache: mocks.putCache,
}));

vi.mock("@/lib/llm/name-translation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/llm/name-translation")>();
  return {
    ...actual,
    translateDisplayNameForTenant: mocks.translate,
  };
});

import { resolveDisplayUrdu } from "@/lib/llm/resolve-display-urdu";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getCached.mockResolvedValue(null);
  mocks.putCache.mockResolvedValue(undefined);
  mocks.translate.mockResolvedValue({ ok: true, text: "سٹیل پائپ" });
});

describe("resolveDisplayUrdu", () => {
  it("returns none for empty English", async () => {
    const result = await resolveDisplayUrdu("tenant-a", "   ", "item");
    expect(result).toEqual({ text: "", source: "none" });
    expect(mocks.translate).not.toHaveBeenCalled();
  });

  it("uses cache hits without calling the LLM", async () => {
    mocks.getCached.mockResolvedValueOnce("سٹیل پائپ");
    const result = await resolveDisplayUrdu("tenant-a", "Steel pipe", "item");
    expect(result).toEqual({ text: "سٹیل پائپ", source: "cache" });
    expect(mocks.translate).not.toHaveBeenCalled();
    expect(mocks.putCache).not.toHaveBeenCalled();
  });

  it("stores LLM output in the cache on miss", async () => {
    const result = await resolveDisplayUrdu("tenant-a", "Steel pipe", "item");
    expect(result).toEqual({ text: "سٹیل پائپ", source: "llm" });
    expect(mocks.translate).toHaveBeenCalledTimes(1);
    expect(mocks.putCache).toHaveBeenCalledWith("tenant-a", "Steel pipe", "سٹیل پائپ");
  });

  it("returns none with limit code when quota is exhausted", async () => {
    mocks.translate.mockResolvedValueOnce({
      ok: false,
      error: "limit",
      code: "LIMIT",
    });
    const result = await resolveDisplayUrdu("tenant-a", "Steel pipe", "item");
    expect(result).toEqual({ text: "", source: "none", code: "LIMIT" });
    expect(mocks.putCache).not.toHaveBeenCalled();
  });

  it("returns none with provider error when the LLM chain fails", async () => {
    mocks.translate.mockResolvedValueOnce({
      ok: false,
      error: "Translation failed. Try again or enter Urdu manually.",
      code: "PROVIDER_ERROR",
    });
    const result = await resolveDisplayUrdu("tenant-a", "Steel pipe", "item");
    expect(result).toEqual({ text: "", source: "none", code: "PROVIDER_ERROR" });
    expect(mocks.putCache).not.toHaveBeenCalled();
  });
});
