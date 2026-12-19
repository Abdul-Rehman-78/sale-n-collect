import { describe, expect, it } from "vitest";
import { createTtlCache } from "./ttl-cache";

describe("createTtlCache", () => {
  it("reuses a load until it expires", async () => {
    let clock = 0;
    let loads = 0;
    const cache = createTtlCache<number>(1_000, 10, () => clock);
    const load = async () => ++loads;
    expect(await cache.get("a", load)).toBe(1);
    clock = 999;
    expect(await cache.get("a", load)).toBe(1);
    clock = 1_000;
    expect(await cache.get("a", load)).toBe(2);
  });

  it("shares one in-flight load between concurrent callers", async () => {
    let loads = 0;
    const cache = createTtlCache<number>(1_000);
    const load = async () => ++loads;
    const [x, y] = await Promise.all([cache.get("a", load), cache.get("a", load)]);
    expect([x, y, loads]).toEqual([1, 1, 1]);
  });

  it("does not keep a rejected load", async () => {
    const cache = createTtlCache<number>(1_000);
    await expect(cache.get("a", () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    await Promise.resolve();
    expect(cache.size()).toBe(0);
    expect(await cache.get("a", async () => 7)).toBe(7);
  });

  it("reports hits and misses to the hooks", async () => {
    let hits = 0;
    let misses = 0;
    const cache = createTtlCache<number>(1_000, 10, () => 0, { onHit: () => hits++, onMiss: () => misses++ });
    await cache.get("a", async () => 1);
    await cache.get("a", async () => 1);
    await cache.get("b", async () => 2);
    expect([hits, misses]).toEqual([1, 2]);
  });

  it("invalidates by key prefix and evicts the oldest entry past the cap", async () => {
    const cache = createTtlCache<number>(1_000, 2);
    await cache.get("t1|x", async () => 1);
    await cache.get("t1|y", async () => 2);
    await cache.get("t2|x", async () => 3);
    expect(cache.size()).toBe(2);
    cache.invalidate("t2|");
    expect(cache.size()).toBe(1);
    cache.invalidate();
    expect(cache.size()).toBe(0);
  });
});
