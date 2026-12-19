import { describe, expect, it } from "vitest";
import type { FinancialYear } from "@/types/database";
import {
  buildInsightsFiscalYears,
  fiscalYearStartYear,
  isDerivedFiscalYearId,
} from "./fiscal-year";
import { resolveFy } from "./fy-window";

const TENANT = "demo";

function year(partial: Partial<FinancialYear> & Pick<FinancialYear, "id" | "name" | "startDate" | "endDate">): FinancialYear {
  return { tenantId: TENANT, isCurrent: false, ...partial };
}

// Reproduces the production bug: the saved FY 2025-26 row is still flagged current in October 2026.
const STALE_FLAG_ROWS: FinancialYear[] = [
  year({ id: "fy-2025", name: "FY 2025-26", startDate: "2025-07-01", endDate: "2026-06-30", isCurrent: true }),
];

describe("fiscal year start (July start)", () => {
  it("uses the calendar year for July to December and the previous year for January to June", () => {
    expect(fiscalYearStartYear("2026-07-01")).toBe(2026);
    expect(fiscalYearStartYear("2026-10-10")).toBe(2026);
    expect(fiscalYearStartYear("2026-06-30")).toBe(2025);
    expect(fiscalYearStartYear("2027-01-15")).toBe(2026);
  });
});

describe("buildInsightsFiscalYears", () => {
  it("adds the current FY derived from today when only a stale year is saved", () => {
    const options = buildInsightsFiscalYears(STALE_FLAG_ROWS, "2026-10-10");
    const names = options.map((y) => y.name);
    expect(names).toEqual(["FY 2026-27", "FY 2025-26"]);
    const current = options[0];
    expect(current.startDate).toBe("2026-07-01");
    expect(current.endDate).toBe("2027-06-30");
    expect(isDerivedFiscalYearId(current.id)).toBe(true);
  });

  it("keeps saved rows and does not duplicate a year that is already saved", () => {
    const rows = [
      ...STALE_FLAG_ROWS,
      year({ id: "fy-2026", name: "FY 2026-27", startDate: "2026-07-01", endDate: "2027-06-30" }),
    ];
    const options = buildInsightsFiscalYears(rows, "2026-10-10");
    expect(options.map((y) => y.id)).toEqual(["fy-2026", "fy-2025"]);
  });

  it("does not add a derived year when a saved row already covers today", () => {
    const rows = [year({ id: "custom", name: "Custom", startDate: "2026-04-01", endDate: "2027-03-31" })];
    const options = buildInsightsFiscalYears(rows, "2026-10-10");
    expect(options.some((y) => isDerivedFiscalYearId(y.id) && y.startDate === "2026-07-01")).toBe(false);
  });
});

describe("resolveFy default", () => {
  it("defaults to the year containing today, not the stale current flag", () => {
    const options = buildInsightsFiscalYears(STALE_FLAG_ROWS, "2026-10-10");
    const fy = resolveFy(options, null, "2026-10-10");
    expect(fy?.name).toBe("FY 2026-27");
  });

  it("honours an explicit FY selection", () => {
    const options = buildInsightsFiscalYears(STALE_FLAG_ROWS, "2026-10-10");
    const prior = options.find((y) => y.name === "FY 2025-26");
    expect(resolveFy(options, prior!.id, "2026-10-10")?.name).toBe("FY 2025-26");
  });

  it("uses the new year on 1 July even before anything is posted", () => {
    const options = buildInsightsFiscalYears(STALE_FLAG_ROWS, "2026-07-01");
    expect(resolveFy(options, null, "2026-07-01")?.name).toBe("FY 2026-27");
  });
});
