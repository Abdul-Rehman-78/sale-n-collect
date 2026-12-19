import { describe, expect, it } from "vitest";
import { parseDashboardPeriod, resolveDashboardWindow } from "./window";

describe("dashboard window resolver", () => {
  const fixedNow = new Date("2026-06-15T10:00:00Z"); // Monday 2026-06-15

  it("parses valid periods and falls back to monthly", () => {
    expect(parseDashboardPeriod("daily")).toBe("daily");
    expect(parseDashboardPeriod("weekly")).toBe("weekly");
    expect(parseDashboardPeriod("monthly")).toBe("monthly");
    expect(parseDashboardPeriod("invalid")).toBe("monthly");
    expect(parseDashboardPeriod(null)).toBe("monthly");
  });

  it("resolves daily window with 7-day collections/comms chart window", () => {
    const win = resolveDashboardWindow("daily", fixedNow);
    expect(win.today).toBe("2026-06-15");
    expect(win.from).toBe("2026-06-15");
    expect(win.to).toBe("2026-06-15");
    expect(win.prevFrom).toBe("2026-06-14");
    expect(win.collectionsPeriod.period).toBe("custom");
    expect(win.collectionsPeriod.from).toBe("2026-06-09");
    expect(win.collectionsPeriod.to).toBe("2026-06-15");
  });

  it("resolves weekly and monthly windows aligned to business calendar", () => {
    const weekly = resolveDashboardWindow("weekly", fixedNow);
    expect(weekly.collectionsPeriod.period).toBe("weekly");
    expect(weekly.from).toBe("2026-06-15");

    const monthly = resolveDashboardWindow("monthly", fixedNow);
    expect(monthly.collectionsPeriod.period).toBe("custom");
    expect(monthly.collectionsPeriod.from).toBe("2026-05-17");
    expect(monthly.from).toBe("2026-06-01");
    expect(monthly.to).toBe("2026-06-15");
  });
});
