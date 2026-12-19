import { beforeEach, describe, expect, it, vi } from "vitest";

const update = vi.fn(async () => ({}));
const loadStore = vi.fn();
const resolveDisplayUrdu = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ db: { documentLine: { update: (...a: unknown[]) => update(...(a as [])) } } }));
vi.mock("@/lib/llm/urdu-phrase-cache", () => ({
  loadUrduPhraseCacheStore: (...a: unknown[]) => loadStore(...a),
  lookupUrduPhrase: (store: { entries: Record<string, { urdu: string }> }, english: string) =>
    store.entries[english.trim().toLowerCase()]?.urdu ?? null,
}));
vi.mock("@/lib/llm/resolve-display-urdu", () => ({
  resolveDisplayUrdu: (...a: unknown[]) => resolveDisplayUrdu(...a),
}));

import { fillPrintedUrdu } from "@/lib/invoice-print-urdu";

const line = (id: string, description: string, descriptionUr = "") =>
  ({ id, description, descriptionUr, itemCode: "X" }) as never;

beforeEach(() => {
  vi.clearAllMocks();
  loadStore.mockResolvedValue({ entries: { "steel pipe": { urdu: "سٹیل پائپ" } }, order: ["steel pipe"] });
});

describe("fillPrintedUrdu", () => {
  it("makes no database or LLM call when every line already has Urdu", async () => {
    const result = await fillPrintedUrdu({
      tenantId: "t1",
      lines: [line("l1", "Steel pipe", "سٹیل پائپ")],
      party: { name: "Zain Traders", nameUr: "زین" },
    });
    expect(result).toEqual({ lineUrduById: {} });
    expect(loadStore).not.toHaveBeenCalled();
    expect(resolveDisplayUrdu).not.toHaveBeenCalled();
  });

  it("fills cached phrases from one cache read and saves each line", async () => {
    const result = await fillPrintedUrdu({
      tenantId: "t1",
      lines: [line("l1", "Steel pipe"), line("l2", "Steel pipe")],
      party: null,
    });
    expect(loadStore).toHaveBeenCalledTimes(1);
    expect(resolveDisplayUrdu).not.toHaveBeenCalled();
    expect(result.lineUrduById).toEqual({ l1: "سٹیل پائپ", l2: "سٹیل پائپ" });
    expect(update).toHaveBeenCalledTimes(2);
  });

  it("translates a repeated uncached phrase once and stops calling the LLM after a quota failure", async () => {
    resolveDisplayUrdu
      .mockResolvedValueOnce({ text: "بولٹ", source: "llm" })
      .mockResolvedValueOnce({ text: "", source: "none", code: "LIMIT" });
    const result = await fillPrintedUrdu({
      tenantId: "t1",
      lines: [line("l1", "Bolt"), line("l2", "Bolt"), line("l3", "Nut"), line("l4", "Washer")],
      party: null,
    });
    expect(resolveDisplayUrdu).toHaveBeenCalledTimes(2);
    expect(result.lineUrduById).toEqual({ l1: "بولٹ", l2: "بولٹ" });
  });

  it("returns the buyer's display Urdu only when the saved party name has none", async () => {
    resolveDisplayUrdu.mockResolvedValue({ text: "زین ٹریڈرز", source: "llm" });
    const result = await fillPrintedUrdu({ tenantId: "t1", lines: [], party: { name: "Zain Traders", nameUr: "" } });
    expect(result.buyerDisplayUrdu).toBe("زین ٹریڈرز");
  });
});
