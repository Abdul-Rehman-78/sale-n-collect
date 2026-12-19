import { describe, expect, it } from "vitest";
import {
  normalizeUrduPhraseCacheKey,
  parseUrduPhraseCache,
  URDU_PHRASE_CACHE_MAX_ENTRIES,
} from "@/lib/llm/urdu-phrase-cache";

describe("urdu phrase cache helpers", () => {
  it("normalizes keys with trim, collapsed spaces, and case fold", () => {
    expect(normalizeUrduPhraseCacheKey("  Steel   Pipe  ")).toBe("steel pipe");
    expect(normalizeUrduPhraseCacheKey("Zain Traders")).toBe("zain traders");
  });

  it("parses stored cache JSON safely", () => {
    const store = parseUrduPhraseCache(
      JSON.stringify({
        entries: { "steel pipe": { english: "Steel pipe", urdu: "سٹیل پائپ", updatedAt: "t" } },
        order: ["steel pipe"],
      }),
    );
    expect(store.entries["steel pipe"]?.urdu).toBe("سٹیل پائپ");
    expect(store.order).toEqual(["steel pipe"]);
  });

  it("documents the cache entry cap", () => {
    expect(URDU_PHRASE_CACHE_MAX_ENTRIES).toBe(500);
  });
});
