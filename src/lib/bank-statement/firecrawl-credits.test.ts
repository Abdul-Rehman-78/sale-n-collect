import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const chainMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/llm/config/resolve-purchase-import-chain", () => ({
  resolvePurchaseImportChain: chainMock,
}));
vi.mock("@/lib/purchase-import/invoke", () => ({
  createPurchaseImportSourceToken: () => "token",
  redactForLogs: (value: string) => value,
}));

import { FIRECRAWL_CREDIT_USAGE_URL, FIRECRAWL_SCRAPE_URL, getFirecrawlCredits } from "@/lib/bank-statement/firecrawl";

const keyedChain = [{ provider: "firecrawl", credentials: [{ apiKey: " test-key " }] }];

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

let tenantSeq = 0;
// Each test uses its own tenant so the 60-second cache never leaks between tests.
const nextTenant = () => `tenant-${++tenantSeq}`;

describe("getFirecrawlCredits", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    chainMock.mockReset();
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns null without calling the API when no key is configured", async () => {
    chainMock.mockResolvedValue([{ provider: "firecrawl", credentials: [{ apiKey: "   " }] }]);
    expect(await getFirecrawlCredits(nextTenant())).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns null when Firecrawl is not in the chain", async () => {
    chainMock.mockResolvedValue([]);
    expect(await getFirecrawlCredits(nextTenant())).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reads remaining credits, plan credits and the reset date with the tenant key", async () => {
    chainMock.mockResolvedValue(keyedChain);
    fetchMock.mockResolvedValue(
      jsonResponse({
        success: true,
        data: { remainingCredits: 980, planCredits: 3000, billingPeriodEnd: "2026-11-20T23:59:59Z" },
      }),
    );

    const credits = await getFirecrawlCredits(nextTenant());

    expect(credits).toEqual({ remaining: 980, planCredits: 3000, resetAt: "2026-11-20T23:59:59Z" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(FIRECRAWL_CREDIT_USAGE_URL);
    expect(init.headers.Authorization).toBe("Bearer test-key");
  });

  it("returns null when Firecrawl answers with an error", async () => {
    chainMock.mockResolvedValue(keyedChain);
    fetchMock.mockResolvedValue(jsonResponse({ success: false }, 401));
    expect(await getFirecrawlCredits(nextTenant())).toBeNull();
  });

  it("returns null when the response has no numeric credit count", async () => {
    chainMock.mockResolvedValue(keyedChain);
    fetchMock.mockResolvedValue(jsonResponse({ success: true, data: { remainingCredits: "lots" } }));
    expect(await getFirecrawlCredits(nextTenant())).toBeNull();
  });

  it("returns null when the network call throws", async () => {
    chainMock.mockResolvedValue(keyedChain);
    fetchMock.mockRejectedValue(new Error("offline"));
    expect(await getFirecrawlCredits(nextTenant())).toBeNull();
  });

  it("reuses a recent answer for the same tenant instead of calling again", async () => {
    chainMock.mockResolvedValue(keyedChain);
    fetchMock.mockResolvedValue(jsonResponse({ success: true, data: { remainingCredits: 5 } }));
    const tenant = nextTenant();

    await getFirecrawlCredits(tenant);
    const second = await getFirecrawlCredits(tenant);

    expect(second?.remaining).toBe(5);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("Firecrawl endpoints", () => {
  it("point at the v2 API, since v1 shuts down on 2026-12-10", () => {
    expect(FIRECRAWL_SCRAPE_URL).toBe("https://api.firecrawl.dev/v2/scrape");
    expect(FIRECRAWL_CREDIT_USAGE_URL).toBe("https://api.firecrawl.dev/v2/team/credit-usage");
  });
});
