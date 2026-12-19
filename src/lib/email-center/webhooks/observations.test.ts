import { beforeEach, describe, expect, it, vi } from "vitest";

const upsert = vi.fn();
const from = vi.fn(() => ({ upsert }));
const getSupabaseServiceRole = vi.fn(() => ({ from }));

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServiceRole: () => getSupabaseServiceRole(),
}));

const { parseResendObservationHeaders, recordResendObservation } = await import("./observations");

const NOW_MS = Date.parse("2026-11-07T10:00:00.000Z");

beforeEach(() => {
  vi.clearAllMocks();
  upsert.mockResolvedValue({ error: null });
  getSupabaseServiceRole.mockImplementation(() => ({ from }));
});

describe("parseResendObservationHeaders", () => {
  it("parses the quota and rate-limit headers", () => {
    const parsed = parseResendObservationHeaders(
      {
        "x-resend-daily-quota": "42",
        "x-resend-monthly-quota": "1200",
        "ratelimit-limit": "5",
        "ratelimit-remaining": "3",
        "ratelimit-reset": "2",
      },
      NOW_MS,
    );
    expect(parsed).toEqual({
      dailyUsed: 42,
      monthlyUsed: 1200,
      rateLimitLimit: 5,
      rateLimitRemaining: 3,
      rateLimitResetAt: new Date(NOW_MS + 2000).toISOString(),
    });
  });

  it("reads ratelimit-reset as epoch seconds when the value is an absolute time", () => {
    const epochSeconds = Math.floor(NOW_MS / 1000) + 30;
    const parsed = parseResendObservationHeaders({ "ratelimit-reset": String(epochSeconds) }, NOW_MS);
    expect(parsed.rateLimitResetAt).toBe(new Date(epochSeconds * 1000).toISOString());
  });

  it("reads ratelimit-reset as epoch milliseconds when the value is large", () => {
    const parsed = parseResendObservationHeaders({ "ratelimit-reset": String(NOW_MS + 5000) }, NOW_MS);
    expect(parsed.rateLimitResetAt).toBe(new Date(NOW_MS + 5000).toISOString());
  });

  it("omits absent and malformed values instead of inventing them", () => {
    expect(parseResendObservationHeaders({}, NOW_MS)).toEqual({});
    expect(
      parseResendObservationHeaders(
        { "x-resend-daily-quota": "abc", "ratelimit-remaining": "-4", "ratelimit-reset": "" },
        NOW_MS,
      ),
    ).toEqual({});
  });

  it("accepts a Fetch Headers object", () => {
    const headers = new Headers({ "x-resend-monthly-quota": "7" });
    expect(parseResendObservationHeaders(headers, NOW_MS)).toEqual({ monthlyUsed: 7 });
  });
});

describe("recordResendObservation", () => {
  it("upserts the parsed values keyed by tenant and scope", async () => {
    await recordResendObservation("tenant_a", "resend_send", { "x-resend-daily-quota": "9" });

    expect(from).toHaveBeenCalledWith("EmailProviderObservation");
    expect(upsert).toHaveBeenCalledTimes(1);
    const [row, options] = upsert.mock.calls[0] as [Record<string, unknown>, Record<string, unknown>];
    expect(row).toMatchObject({ tenantId: "tenant_a", scopeKey: "resend_send", dailyUsed: 9, trusted: true });
    expect(typeof row.observedAt).toBe("string");
    expect(options).toEqual({ onConflict: "tenantId,scopeKey" });
  });

  it("writes nothing when the response carries no telemetry headers", async () => {
    await recordResendObservation("tenant_a", "resend_send", { "content-type": "application/json" });
    expect(getSupabaseServiceRole).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
  });

  it("never throws when the database client cannot be created", async () => {
    getSupabaseServiceRole.mockImplementationOnce(() => {
      throw new Error("Missing Supabase env");
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    await expect(
      recordResendObservation("tenant_a", "resend_send", { "x-resend-daily-quota": "1" }),
    ).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("never throws when the upsert returns an error", async () => {
    upsert.mockResolvedValueOnce({ error: { message: "relation does not exist" } });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    await expect(
      recordResendObservation("tenant_a", "resend_send", { "x-resend-daily-quota": "1" }),
    ).resolves.toBeUndefined();
    warn.mockRestore();
  });

  it("never throws when the upsert rejects", async () => {
    upsert.mockRejectedValueOnce(new Error("network down"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    await expect(
      recordResendObservation("tenant_a", "resend_send", { "x-resend-daily-quota": "1" }),
    ).resolves.toBeUndefined();
    warn.mockRestore();
  });
});
