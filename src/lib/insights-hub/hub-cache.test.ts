import { describe, expect, it } from "vitest";
import {
  INSIGHTS_HUB_FORCE_COOLDOWN_MS,
  capsKey,
  consumeForcedRefresh,
  createInsightsHubCache,
  hubKey,
  invalidateInsightsHubTenant,
} from "./hub-cache";

describe("hubKey", () => {
  it("starts with the tenant so tenant-wide clears can match by prefix", () => {
    expect(hubKey("t-1", "admin", true, "30d")).toBe("t-1|admin|true|30d");
    expect(hubKey("t-1", null, undefined, 3)).toBe("t-1|-|-|3");
  });
});

describe("capsKey", () => {
  it("is order-independent and keeps only enabled flags", () => {
    expect(capsKey({ sales: true, bank: false, ops: true })).toBe("ops,sales");
    expect(capsKey({ sales: true, ops: true })).toBe(capsKey({ ops: true, sales: true }));
  });

  it("differs when the enabled set differs, so users with other permissions never share an entry", () => {
    expect(capsKey({ sales: true })).not.toBe(capsKey({ sales: true, purchases: true }));
  });
});

describe("createInsightsHubCache", () => {
  it("reuses an in-flight or recent read for the same key", async () => {
    const cache = createInsightsHubCache<number>("test-reuse");
    let runs = 0;
    const load = async () => {
      runs += 1;
      return 42;
    };
    const [a, b] = await Promise.all([cache.get("t|k", load), cache.get("t|k", load)]);
    expect([a, b]).toEqual([42, 42]);
    expect(runs).toBe(1);
  });

  it("does not keep a failed read, so the next request retries", async () => {
    const cache = createInsightsHubCache<number>("test-fail");
    let attempts = 0;
    const flaky = async () => {
      attempts += 1;
      if (attempts === 1) throw new Error("db down");
      return 7;
    };
    await expect(cache.get("t|k", flaky)).rejects.toThrow("db down");
    await expect(cache.get("t|k", flaky)).resolves.toBe(7);
    expect(attempts).toBe(2);
  });
});

describe("consumeForcedRefresh", () => {
  it("allows one forced refresh per tenant inside the cooldown", () => {
    const tenant = `t-cooldown-${Math.random()}`;
    const start = 1_000_000;
    expect(consumeForcedRefresh(tenant, start)).toBe(true);
    expect(consumeForcedRefresh(tenant, start + 1_000)).toBe(false);
    expect(consumeForcedRefresh(tenant, start + INSIGHTS_HUB_FORCE_COOLDOWN_MS)).toBe(true);
  });

  it("does not let one tenant's refresh block another tenant", () => {
    const now = 5_000_000;
    expect(consumeForcedRefresh(`t-a-${Math.random()}`, now)).toBe(true);
    expect(consumeForcedRefresh(`t-b-${Math.random()}`, now)).toBe(true);
  });
});

describe("invalidateInsightsHubTenant", () => {
  it("clears only the given tenant's entries", async () => {
    const cache = createInsightsHubCache<string>("test-invalidate");
    let runs = 0;
    const load = (label: string) => async () => {
      runs += 1;
      return label;
    };
    await cache.get("tenant-x|user|1", load("x"));
    await cache.get("tenant-y|user|1", load("y"));
    expect(runs).toBe(2);

    invalidateInsightsHubTenant("tenant-x");

    await cache.get("tenant-x|user|1", load("x2"));
    await cache.get("tenant-y|user|1", load("y2"));
    expect(runs).toBe(3);
  });
});
