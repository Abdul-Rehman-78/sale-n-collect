import { describe, expect, it } from "vitest";
import {
  automationCycleKey,
  manualCycleKey,
  nextRunAt,
  periodBounds,
  shouldEnqueueReminder,
} from "@/lib/collections/whatsapp-billing/schedule";

const TZ = "Asia/Karachi";

describe("shouldEnqueueReminder", () => {
  it("sends once per cycle and allows a retry after failure", () => {
    expect(shouldEnqueueReminder(null)).toBe(true);
    expect(shouldEnqueueReminder(undefined)).toBe(true);
    expect(shouldEnqueueReminder("failed")).toBe(true);
    expect(shouldEnqueueReminder("queued")).toBe(false);
    expect(shouldEnqueueReminder("sent")).toBe(false);
    expect(shouldEnqueueReminder("delivered")).toBe(false);
    expect(shouldEnqueueReminder("read")).toBe(false);
  });
});

describe("automation cycle keys", () => {
  it("keeps one key for the same ISO week and a new key the next week", () => {
    const thursday = new Date("2026-10-22T10:00:00.000Z");
    const monday = new Date("2026-10-19T04:00:00.000Z");
    const nextMonday = new Date("2026-10-26T04:00:00.000Z");
    expect(automationCycleKey("rule", "weekly", thursday, TZ)).toBe("auto:rule:2026-W43");
    expect(automationCycleKey("rule", "weekly", monday, TZ)).toBe(
      automationCycleKey("rule", "weekly", thursday, TZ),
    );
    expect(automationCycleKey("rule", "weekly", nextMonday, TZ)).toBe("auto:rule:2026-W44");
  });

  it("uses the Karachi calendar day for a manual send", () => {
    expect(manualCycleKey(new Date("2026-10-22T10:00:00.000Z"), TZ)).toBe("manual:2026-10-22");
    expect(manualCycleKey(new Date("2026-10-22T19:30:00.000Z"), TZ)).toBe("manual:2026-10-23");
  });
});

describe("nextRunAt", () => {
  const weekly = {
    frequency: "weekly" as const,
    weekday: 1,
    dayOfMonth: 1,
    timeOfDay: "09:00",
    timeZone: TZ,
  };

  it("picks the next Monday 09:00 Asia/Karachi", () => {
    expect(nextRunAt(weekly, new Date("2026-10-22T10:00:00.000Z")).toISOString()).toBe(
      "2026-10-26T04:00:00.000Z",
    );
  });

  it("keeps today when the chosen time has not passed", () => {
    expect(nextRunAt(weekly, new Date("2026-10-19T03:00:00.000Z")).toISOString()).toBe(
      "2026-10-19T04:00:00.000Z",
    );
  });

  it("rolls a monthly rule to the next month after the time has passed", () => {
    const monthly = { ...weekly, frequency: "monthly" as const, dayOfMonth: 22 };
    expect(nextRunAt(monthly, new Date("2026-10-22T03:00:00.000Z")).toISOString()).toBe(
      "2026-10-22T04:00:00.000Z",
    );
    expect(nextRunAt(monthly, new Date("2026-10-22T10:00:00.000Z")).toISOString()).toBe(
      "2026-11-22T04:00:00.000Z",
    );
  });

  it("uses the next quarter start day", () => {
    const quarterly = { ...weekly, frequency: "quarterly" as const, dayOfMonth: 1 };
    expect(nextRunAt(quarterly, new Date("2026-10-22T10:00:00.000Z")).toISOString()).toBe(
      "2027-01-01T04:00:00.000Z",
    );
  });
});

describe("periodBounds", () => {
  it("uses the Karachi week, month, and quarter that contain 22 Oct 2026", () => {
    const now = new Date("2026-10-22T10:00:00.000Z");
    expect(periodBounds("weekly", "", "", now, TZ)).toEqual({ from: "2026-10-19", to: "2026-10-25" });
    expect(periodBounds("monthly", "", "", now, TZ)).toEqual({ from: "2026-10-01", to: "2026-10-31" });
    expect(periodBounds("quarterly", "", "", now, TZ)).toEqual({ from: "2026-10-01", to: "2026-12-31" });
    expect(periodBounds("all", "", "", now, TZ)).toBeNull();
  });
});
