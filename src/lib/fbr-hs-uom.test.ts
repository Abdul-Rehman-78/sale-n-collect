import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getActiveFbrToken: vi.fn(),
  fbrOutboundFetch: vi.fn(),
}));

vi.mock("@/lib/fbr-config", () => ({
  getActiveFbrToken: () => mocks.getActiveFbrToken(),
}));

vi.mock("@/lib/fbr-http", () => ({
  fbrOutboundFetch: (...args: unknown[]) => mocks.fbrOutboundFetch(...args),
}));

vi.mock("@/lib/schedule-background", () => ({
  scheduleBackground: vi.fn(),
}));

import { clearHsUomMemoryCache, resolveFbrItemUom } from "@/lib/fbr-hs-uom";

describe("resolveFbrItemUom", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearHsUomMemoryCache();
  });

  it("uses preloaded FbrRefHsUom cache with zero PRAL HTTP calls when fresh", async () => {
    const result = await resolveFbrItemUom({
      hsCode: "8471.3000",
      uomCode: "pcs",
      fbrUoms: [{ code: "pcs", name: "Numbers, pieces, units" }],
      token: "live-token",
      hsUomCache: {
        "8471.3000": {
          uoms: ["Numbers, pieces, units"],
          fetchedAt: new Date().toISOString(),
        },
      },
    });

    expect(result).toBe("Numbers, pieces, units");
    expect(mocks.fbrOutboundFetch).not.toHaveBeenCalled();
    expect(mocks.getActiveFbrToken).not.toHaveBeenCalled();
  });

  it("fetches all 5 annexures in parallel on a cache miss using the passed token", async () => {
    let inFlight = 0;
    let maxConcurrent = 0;

    mocks.fbrOutboundFetch.mockImplementation(async (url: string) => {
      inFlight += 1;
      maxConcurrent = Math.max(maxConcurrent, inFlight);
      await new Promise((r) => setTimeout(r, 15));
      inFlight -= 1;
      const isAnnex1 = url.includes("annexure_id=1");
      return {
        ok: true,
        text: async () =>
          isAnnex1 ? JSON.stringify([{ description: "KG" }]) : JSON.stringify([]),
      };
    });

    const result = await resolveFbrItemUom({
      hsCode: "7214.2000",
      uomCode: "kg",
      fbrUoms: [{ code: "kg", name: "KG" }],
      token: "pre-resolved-token",
      hsUomCache: {},
    });

    expect(result).toBe("KG");
    expect(mocks.fbrOutboundFetch).toHaveBeenCalledTimes(5);
    expect(maxConcurrent).toBe(5);
    expect(mocks.getActiveFbrToken).not.toHaveBeenCalled();
  });
});
