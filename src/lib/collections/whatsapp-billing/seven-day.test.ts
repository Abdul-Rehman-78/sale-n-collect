import { describe, expect, it } from "vitest";
import { buildSevenDaySeries } from "./seven-day";

describe("buildSevenDaySeries", () => {
  it("returns seven days ending today and fills days with no messages with 0", () => {
    const out = buildSevenDaySeries(
      [
        { day: "2026-11-26", total: 3 },
        { day: "2026-12-01", total: 5 },
      ],
      "2026-12-01"
    );
    expect(out).toEqual([
      { day: "2026-11-25", total: 0 },
      { day: "2026-11-26", total: 3 },
      { day: "2026-11-27", total: 0 },
      { day: "2026-11-28", total: 0 },
      { day: "2026-11-29", total: 0 },
      { day: "2026-11-30", total: 0 },
      { day: "2026-12-01", total: 5 },
    ]);
  });

  it("ends on the latest recorded day when it is after today", () => {
    const out = buildSevenDaySeries([{ day: "2026-12-03", total: 2 }], "2026-12-01");
    expect(out.map((d) => d.day)).toEqual([
      "2026-11-27",
      "2026-11-28",
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
    ]);
    expect(out[6]).toEqual({ day: "2026-12-03", total: 2 });
  });

  it("sums duplicate rows for the same day", () => {
    const out = buildSevenDaySeries(
      [
        { day: "2026-12-01", total: 2 },
        { day: "2026-12-01", total: 4 },
      ],
      "2026-12-01"
    );
    expect(out[6]).toEqual({ day: "2026-12-01", total: 6 });
  });
});
