import { describe, expect, it } from "vitest";
import { billingLocationParams, readBillingLocation } from "@/lib/collections/whatsapp-billing/billing-url-state";
import { billingLogFilters } from "@/lib/collections/whatsapp-billing/filters";
import { formatDayKeyLabel, karachiDayKey, karachiRecentDayKeys, shiftDayKey } from "@/lib/collections/whatsapp-billing/schedule";

// Karachi is UTC+5 with no DST: 2026-10-23 00:00 PKT is 2026-10-22 19:00 UTC.
const NOON_UTC_23_OCT = new Date("2026-10-23T12:00:00.000Z"); // 17:00 on 23 Oct in Karachi

describe("Karachi day helpers for delivery history", () => {
  it("maps the Karachi midnight boundary to the right calendar day", () => {
    expect(karachiDayKey(new Date("2026-10-22T18:59:59.999Z"))).toBe("2026-10-22");
    expect(karachiDayKey(new Date("2026-10-22T19:00:00.000Z"))).toBe("2026-10-23");
  });

  it("shifts day keys across month and year boundaries and rejects bad input", () => {
    expect(shiftDayKey("2026-03-01", -1)).toBe("2026-02-28");
    expect(shiftDayKey("2026-01-01", -1)).toBe("2025-12-31");
    expect(shiftDayKey("2026-10-23", 0)).toBe("2026-10-23");
    expect(shiftDayKey("not-a-day", 1)).toBe("");
  });

  it("lists the last 7 Karachi days ending today, oldest first", () => {
    expect(karachiRecentDayKeys(NOON_UTC_23_OCT, 7)).toEqual([
      "2026-10-17",
      "2026-10-18",
      "2026-10-19",
      "2026-10-20",
      "2026-10-21",
      "2026-10-22",
      "2026-10-23",
    ]);
  });

  it("formats a day key as weekday, day and month", () => {
    // 23 Oct 2026 is a Friday.
    expect(formatDayKeyLabel("2026-10-23")).toBe("Fri 23 Oct");
  });
});

describe("delivery history filters", () => {
  it("defaults to today in Karachi, across all templates and sources", () => {
    expect(billingLogFilters(new URLSearchParams(), NOON_UTC_23_OCT)).toMatchObject({
      all: false,
      from: "2026-10-23",
      to: "2026-10-23",
      status: "",
      templateId: "",
      source: "",
      page: 1,
      pageSize: 25,
    });
  });

  it("reads one day, a custom range, and all time from the URL", () => {
    expect(billingLogFilters(new URLSearchParams("logDay=2026-10-20"), NOON_UTC_23_OCT)).toMatchObject({ all: false, from: "2026-10-20", to: "2026-10-20" });
    expect(billingLogFilters(new URLSearchParams("logFrom=2026-10-17&logTo=2026-10-23"), NOON_UTC_23_OCT)).toMatchObject({ all: false, from: "2026-10-17", to: "2026-10-23" });
    expect(billingLogFilters(new URLSearchParams("logAll=1"), NOON_UTC_23_OCT)).toMatchObject({ all: true, from: "", to: "" });
  });

  it("ignores malformed dates and unknown status or source values", () => {
    const parsed = billingLogFilters(new URLSearchParams("logDay=23-10-2026&logStatus=bogus&logSource=hack"), NOON_UTC_23_OCT);
    expect(parsed).toMatchObject({ from: "2026-10-23", to: "2026-10-23", status: "", source: "" });
  });

  it("keeps a valid status and source", () => {
    expect(billingLogFilters(new URLSearchParams("logStatus=failed&logSource=automation"), NOON_UTC_23_OCT)).toMatchObject({ status: "failed", source: "automation" });
  });
});

describe("delivery history URL round trip", () => {
  it("writes only a day that differs from today, plus template and source", () => {
    const loc = readBillingLocation(new URLSearchParams("tab=logs&logDay=2026-10-20&logTemplate=tpl-1&logSource=automation"));
    expect(loc.log).toMatchObject({ from: "2026-10-20", to: "2026-10-20", templateId: "tpl-1", source: "automation" });
    const params = billingLocationParams(loc);
    expect(params.get("logDay")).toBe("2026-10-20");
    expect(params.get("logFrom")).toBeNull();
    expect(params.get("logTemplate")).toBe("tpl-1");
    expect(params.get("logSource")).toBe("automation");
  });

  it("does not write today as a day parameter", () => {
    const today = karachiDayKey(new Date());
    const loc = readBillingLocation(new URLSearchParams("tab=logs"));
    expect(loc.log.from).toBe(today);
    expect(billingLocationParams(loc).get("logDay")).toBeNull();
  });

  it("round-trips all time and a custom range", () => {
    const all = billingLocationParams(readBillingLocation(new URLSearchParams("tab=logs&logAll=1")));
    expect(all.get("logAll")).toBe("1");
    expect(all.get("logFrom")).toBeNull();

    const range = billingLocationParams(readBillingLocation(new URLSearchParams("tab=logs&logFrom=2026-10-17&logTo=2026-10-23")));
    expect(range.get("logFrom")).toBe("2026-10-17");
    expect(range.get("logTo")).toBe("2026-10-23");
    expect(range.get("logDay")).toBeNull();
  });
});
