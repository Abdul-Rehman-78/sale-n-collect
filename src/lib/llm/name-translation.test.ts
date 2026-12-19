import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  resolveProviders: vi.fn(),
  invokeFailover: vi.fn(),
  readLimit: vi.fn(),
  consumeLimit: vi.fn(),
  partyCreate: vi.fn(),
  itemCreate: vi.fn(),
  tenantId: "tenant-a",
  permissions: { keys: new Set<string>(), isSuperadminBypass: false },
  phraseCache: new Map<string, string>(),
}));

vi.mock("@/lib/llm/config/resolve-purchase-import-chain", () => ({
  resolveLlmRuntimeProviders: mocks.resolveProviders,
}));

vi.mock("@/lib/llm/config/llm-credential-failover", () => ({
  invokeProvidersWithCredentialFailover: mocks.invokeFailover,
}));

vi.mock("@/lib/llm/name-translation-limit", () => ({
  readNameTranslationLimit: mocks.readLimit,
  consumeNameTranslationLimit: mocks.consumeLimit,
  NAME_TRANSLATION_DAILY_LIMIT: 150,
}));

vi.mock("@/lib/llm/urdu-phrase-cache", () => ({
  normalizeUrduPhraseCacheKey: (english: string) => english.trim().replace(/\s+/g, " ").toLowerCase(),
  getCachedUrduPhrase: async (_tenantId: string, english: string) => {
    const key = english.trim().replace(/\s+/g, " ").toLowerCase();
    return mocks.phraseCache.get(key) ?? null;
  },
  putUrduPhraseCache: async (_tenantId: string, english: string, urdu: string) => {
    const key = english.trim().replace(/\s+/g, " ").toLowerCase();
    mocks.phraseCache.set(key, urdu);
  },
}));

vi.mock("@/lib/permissions/session-guard", () => ({
  requireSessionPermissions: async () => ({ permissions: mocks.permissions, user: { id: "u1" } }),
}));

vi.mock("@/lib/tenant-scope", () => ({
  currentTenantId: async () => mocks.tenantId,
  requireTenantId: async () => mocks.tenantId,
}));

vi.mock("@/lib/db", () => ({
  db: {
    party: { create: mocks.partyCreate },
    item: { create: mocks.itemCreate },
  },
}));

import {
  NAME_TRANSLATION_SYSTEM_PROMPT,
  normalizeNameTranslationOutput,
  translateDisplayNameForTenant,
  validateNameTranslationSource,
} from "@/lib/llm/name-translation";
import { resolveDisplayUrdu } from "@/lib/llm/resolve-display-urdu";
import { translateDisplayName } from "@/actions/name-translation";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.phraseCache.clear();
  mocks.permissions.keys = new Set(["maintain.items.create"]);
  mocks.readLimit.mockResolvedValue({ allowed: true, remaining: 10 });
  mocks.consumeLimit.mockResolvedValue({ remaining: 9 });
  mocks.resolveProviders.mockResolvedValue([
    { provider: "openai", model: "gpt-4.1-mini", credentials: { provider: "openai", apiKey: "k" }, credentialsList: [] },
  ]);
  mocks.invokeFailover.mockResolvedValue({ result: "اسٹیل پائپ" });
  mocks.partyCreate.mockResolvedValue({});
  mocks.itemCreate.mockResolvedValue({});
});

describe("name translation helpers", () => {
  it("requires transliteration and forbids meaning translation in the system prompt", () => {
    expect(NAME_TRANSLATION_SYSTEM_PROMPT.toLowerCase()).toContain("do not translate the meaning");
    expect(NAME_TRANSLATION_SYSTEM_PROMPT).toContain("Steel pipe");
    expect(NAME_TRANSLATION_SYSTEM_PROMPT).toContain("سٹیل پائپ");
  });

  it("rejects empty or overlong source text", () => {
    expect(validateNameTranslationSource("")).toEqual({ ok: false });
    expect(validateNameTranslationSource("  ")).toEqual({ ok: false });
    expect(validateNameTranslationSource("x".repeat(501))).toEqual({ ok: false });
    expect(validateNameTranslationSource("  Widget  ")).toEqual({ ok: true, text: "Widget" });
  });

  it("normalizes model output and rejects echoing the English source", () => {
    expect(normalizeNameTranslationOutput("اسٹیل پائپ", "Steel pipe")).toBe("اسٹیل پائپ");
    expect(normalizeNameTranslationOutput("Steel pipe", "Steel pipe")).toBeNull();
    expect(normalizeNameTranslationOutput("", "Steel pipe")).toBeNull();
  });
});

describe("translateDisplayNameForTenant", () => {
  it("returns Urdu text on success and consumes quota", async () => {
    const result = await translateDisplayNameForTenant("tenant-a", {
      sourceText: "Steel pipe",
      entityKind: "item",
    });
    expect(result).toEqual({ ok: true, text: "اسٹیل پائپ" });
    expect(mocks.consumeLimit).toHaveBeenCalledTimes(1);
    expect(mocks.invokeFailover).toHaveBeenCalled();
  });

  it("does not consume quota when the provider returns empty output", async () => {
    mocks.invokeFailover.mockResolvedValueOnce({ result: "   " });
    const result = await translateDisplayNameForTenant("tenant-a", {
      sourceText: "Steel pipe",
      entityKind: "item",
    });
    expect(result).toMatchObject({ ok: false, code: "PROVIDER_ERROR" });
    expect(mocks.consumeLimit).not.toHaveBeenCalled();
  });

  it("returns NO_LLM when no provider chain is configured", async () => {
    mocks.resolveProviders.mockResolvedValueOnce([]);
    const result = await translateDisplayNameForTenant("tenant-a", {
      sourceText: "Steel pipe",
      entityKind: "item",
    });
    expect(result).toMatchObject({ ok: false, code: "NO_LLM" });
    expect(mocks.consumeLimit).not.toHaveBeenCalled();
  });

  it("returns LIMIT when the daily quota is exhausted", async () => {
    mocks.readLimit.mockResolvedValueOnce({ allowed: false, remaining: 0 });
    const result = await translateDisplayNameForTenant("tenant-a", {
      sourceText: "Steel pipe",
      entityKind: "item",
    });
    expect(result).toMatchObject({ ok: false, code: "LIMIT" });
    expect(mocks.invokeFailover).not.toHaveBeenCalled();
    expect(mocks.consumeLimit).not.toHaveBeenCalled();
  });
});

describe("translateDisplayName action", () => {
  it("does not write party or item rows on provider failure", async () => {
    mocks.invokeFailover.mockResolvedValueOnce({ result: "Steel pipe" });
    const result = await translateDisplayName({ sourceText: "Steel pipe", entityKind: "item" });
    expect(result).toMatchObject({ ok: false, code: "PROVIDER_ERROR" });
    expect(mocks.partyCreate).not.toHaveBeenCalled();
    expect(mocks.itemCreate).not.toHaveBeenCalled();
  });

  it("returns translated Urdu that is not the whole English source", async () => {
    const result = await translateDisplayName({ sourceText: "Ceiling fan", entityKind: "item" });
    expect(result).toEqual({ ok: true, text: "اسٹیل پائپ" });
    expect(result.ok && result.text).not.toBe("Ceiling fan");
    expect(mocks.partyCreate).not.toHaveBeenCalled();
    expect(mocks.itemCreate).not.toHaveBeenCalled();
  });
});

describe("resolveDisplayUrdu cache integration", () => {
  it("second identical English string can use cache without another quota consume", async () => {
    const first = await resolveDisplayUrdu("tenant-a", "Steel pipe", "item");
    expect(first.source).toBe("llm");
    expect(mocks.consumeLimit).toHaveBeenCalledTimes(1);

    mocks.consumeLimit.mockClear();
    const second = await resolveDisplayUrdu("tenant-a", "Steel pipe", "item");
    expect(second.source).toBe("cache");
    expect(mocks.consumeLimit).not.toHaveBeenCalled();
    expect(mocks.invokeFailover).toHaveBeenCalledTimes(1);
  });
});

describe("name translation daily limit", () => {
  it("blocks the next success after 150 consumed translations", async () => {
    mocks.readLimit
      .mockResolvedValueOnce({ allowed: true, remaining: 1 })
      .mockResolvedValueOnce({ allowed: false, remaining: 0 });

    const first = await translateDisplayNameForTenant("tenant-a", {
      sourceText: "Item A",
      entityKind: "item",
    });
    expect(first).toMatchObject({ ok: true });

    const second = await translateDisplayNameForTenant("tenant-a", {
      sourceText: "Item B",
      entityKind: "item",
    });
    expect(second).toMatchObject({ ok: false, code: "LIMIT" });
  });
});
