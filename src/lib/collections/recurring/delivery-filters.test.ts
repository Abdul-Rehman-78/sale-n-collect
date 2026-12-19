import { describe, expect, it } from "vitest";
import { buildDeliveryQuery } from "./delivery-filters";

describe("buildDeliveryQuery", () => {
  it("returns an empty query for no filters or 'all'", () => {
    expect(buildDeliveryQuery({})).toEqual({ where: {} });
    expect(buildDeliveryQuery({ status: "all", channel: "all" })).toEqual({ where: {} });
  });

  it("maps status, channel and billing month", () => {
    expect(buildDeliveryQuery({ status: "failed", channel: "whatsapp", billingMonth: "2026-12" }).where).toEqual({
      status: "failed",
      channel: "whatsapp",
      billingMonth: "2026-12",
    });
  });

  it("turns a Karachi day range into UTC instants covering the whole days", () => {
    const { where } = buildDeliveryQuery({ from: "2026-12-01", to: "2026-12-05" });
    // 00:00 Karachi is 19:00 UTC the day before; 23:59:59.999 Karachi is 18:59:59.999 UTC the same day.
    expect(where.createdAt).toEqual({ gte: "2026-11-30T19:00:00.000Z", lte: "2026-12-05T18:59:59.999Z" });
  });

  it("supports an open-ended range", () => {
    expect(buildDeliveryQuery({ from: "2026-12-01" }).where.createdAt).toEqual({ gte: "2026-11-30T19:00:00.000Z" });
    expect(buildDeliveryQuery({ to: "2026-12-01" }).where.createdAt).toEqual({ lte: "2026-12-01T18:59:59.999Z" });
  });

  it("ignores malformed dates, months, statuses and channels instead of throwing", () => {
    const q = buildDeliveryQuery({
      from: "yesterday",
      to: "2026-13-45",
      billingMonth: "2026-13",
      status: "weird" as never,
      channel: "sms" as never,
    });
    expect(q.where).toEqual({});
  });

  it("searches customer name and invoice number, trimmed and capped", () => {
    expect(buildDeliveryQuery({ search: "  Aamir  " }).search).toEqual({ columns: ["partyName", "documentNo"], term: "Aamir" });
    expect(buildDeliveryQuery({ search: "   " }).search).toBeUndefined();
    expect(buildDeliveryQuery({ search: "x".repeat(200) }).search?.term).toHaveLength(80);
  });
});
