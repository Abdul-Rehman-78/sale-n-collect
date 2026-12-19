import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearMetaPricingAnalyticsCache,
  fetchMetaWabaPricingAnalytics,
  WHATSAPP_PRICING_GRAPH_API_BASE,
} from "./meta-analytics";

describe("meta pricing_analytics client", () => {
  beforeEach(() => {
    clearMetaPricingAnalyticsCache();
    vi.restoreAllMocks();
  });

  it("queries v23.0 pricing_analytics and filters multi-phone WABA data by company phone", async () => {
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toContain(`${WHATSAPP_PRICING_GRAPH_API_BASE}/waba-123`);
      expect(url).toContain("pricing_analytics");
      expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer secret-tok");
      return new Response(
        JSON.stringify({
          currency: "USD",
          pricing_analytics: {
            data: [
              {
                data_points: [
                  {
                    start: 1793500000,
                    end: 1793586400,
                    country: "PK",
                    pricing_category: "UTILITY",
                    pricing_type: "REGULAR",
                    phone_number: "+92 300 1234567",
                    volume: 100,
                    cost: 1.5,
                  },
                  {
                    start: 1793500000,
                    end: 1793586400,
                    country: "PK",
                    pricing_category: "UTILITY",
                    pricing_type: "REGULAR",
                    phone_number: "+92 321 9998888",
                    volume: 500,
                    cost: 7.5,
                  },
                ],
              },
            ],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const result = await fetchMetaWabaPricingAnalytics({
      tenantId: "tenant-a",
      wabaId: "waba-123",
      accessToken: "secret-tok",
      displayPhoneNumber: "0300-1234567",
      startUnix: 1793473200,
      endUnix: 1796065200,
      isCurrentMonth: true,
      nowMs: 1794000000 * 1000,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected ok");
    expect(result.mode).toBe("meta_actual");
    expect(result.currency).toBe("USD");
    expect(result.wabaScope).toBe("phone_filtered");
    expect(result.dataPoints).toHaveLength(1);
    expect(result.dataPoints[0]?.cost).toBe(1.5);
  });

  it("retries with VOLUME-only when Meta reports partner/BSP billing (2388184)", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              code: 10,
              error_subcode: 2388184,
              message: "COST is not shown for businesses who bill through a partner",
            },
          }),
          { status: 400, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            currency: "USD",
            pricing_analytics: {
              data: [
                {
                  data_points: [
                    {
                      start: 1793500000,
                      end: 1793586400,
                      country: "PK",
                      pricing_category: "MARKETING",
                      pricing_type: "REGULAR",
                      volume: 20,
                    },
                  ],
                },
              ],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    const result = await fetchMetaWabaPricingAnalytics({
      tenantId: "tenant-a",
      wabaId: "waba-123",
      accessToken: "secret-tok",
      displayPhoneNumber: "+923001234567",
      startUnix: 1793473200,
      endUnix: 1796065200,
      isCurrentMonth: false,
      nowMs: 1796100000 * 1000,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected ok");
    expect(result.mode).toBe("meta_volume_estimated");
    expect(result.fallbackNote).toContain("partner credit line");
    expect(result.dataPoints[0]?.volume).toBe(20);
  });

  it("falls back safely on missing permission without leaking the access token", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchImpl = vi.fn(async () =>
      new Response(
        JSON.stringify({
          error: { code: 200, message: "Missing whatsapp_business_management" },
        }),
        { status: 403, headers: { "Content-Type": "application/json" } },
      ),
    );

    const result = await fetchMetaWabaPricingAnalytics({
      tenantId: "tenant-a",
      wabaId: "waba-123",
      accessToken: "super-secret-token-xyz",
      displayPhoneNumber: "",
      startUnix: 1793473200,
      endUnix: 1796065200,
      isCurrentMonth: true,
      nowMs: 1794000000 * 1000,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected failure");
    expect(result.fallbackReason).toContain("whatsapp_business_management");
    expect(result.fallbackReason).not.toContain("super-secret-token-xyz");
  });
});
