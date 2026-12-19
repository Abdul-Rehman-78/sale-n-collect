import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ raw: "{}" }));
vi.mock("@/lib/company-setting-store", () => ({ mutateCompanySetting: async (_key: string, mutation: (raw: string) => { value: string; result: unknown }) => { const next = mutation(state.raw); state.raw = next.value; return next.result; } }));
import { withCatalogWriteLock } from "./catalog-write-lock";
beforeEach(() => { state.raw = "{}"; });
describe("catalog writer serialization", () => {
  it("AI-DB-008 AI-DB-010 AI-PERF-008 blocks competing writers and releases after a completed save", async () => {
    let complete!: () => void;
    const pending = new Promise<void>(resolve => { complete = resolve; });
    const first = withCatalogWriteLock(async checkpoint => { await checkpoint(); await pending; return "saved"; });
    await expect(withCatalogWriteLock(async () => "duplicate")).rejects.toThrow(/another session/i);
    complete(); expect(await first).toBe("saved");
    expect(await withCatalogWriteLock(async () => "later save")).toBe("later save");
  });
  it("releases after a failed save and fences a reclaimed lease", async () => {
    await expect(withCatalogWriteLock(async () => { throw new Error("write failed"); })).rejects.toThrow("write failed");
    expect(state.raw).toBe("{}");
    await expect(withCatalogWriteLock(async checkpoint => { state.raw = '{"token":"other-writer","expires":9999999999999}'; await checkpoint(); })).rejects.toThrow(/changed/i);
    expect(JSON.parse(state.raw).token).toBe("other-writer");
  });
});
