import { describe, expect, it } from "vitest";
import { resolveReportPeriod } from "@/lib/analytics/report-period";
import type { FinancialYear } from "@/types/database";

const years: FinancialYear[] = [
  {
    id: "fy24",
    tenantId: "t",
    name: "FY 2024–25",
    startDate: "2024-07-01",
    endDate: "2025-06-30",
    isCurrent: false,
  },
  {
    id: "fy25",
    tenantId: "t",
    name: "FY 2025–26",
    startDate: "2025-07-01",
    endDate: "2026-06-30",
    isCurrent: false,
  },
  {
    id: "fy26",
    tenantId: "t",
    name: "FY 2026–27",
    startDate: "2026-07-01",
    endDate: "2027-06-30",
    isCurrent: true,
  },
];

describe("resolveReportPeriod", () => {
  it("uses today for daily preset with yesterday as prior", () => {
    const resolved = resolveReportPeriod({ preset: "daily", today: "2026-10-08" });
    expect(resolved.from).toBe("2026-10-08");
    expect(resolved.previousFrom).toBe("2026-10-07");
    expect(resolved.label).toContain("Daily");
  });

  it("uses month-to-date for monthly preset", () => {
    const resolved = resolveReportPeriod({ preset: "monthly", today: "2026-10-08" });
    expect(resolved.from).toBe("2026-10-01");
    expect(resolved.to).toBe("2026-10-08");
    expect(resolved.previousFrom).toBe("2026-09-01");
  });

  it("maps yearly preset to financial year bounds and prior FY", () => {
    const resolved = resolveReportPeriod({
      preset: "yearly",
      fyId: "fy25",
      financialYears: years,
      today: "2026-10-08",
    });
    expect(resolved.from).toBe("2025-07-01");
    expect(resolved.to).toBe("2026-06-30");
    expect(resolved.previousFrom).toBe("2024-07-01");
    expect(resolved.previousTo).toBe("2025-06-30");
    expect(resolved.label).toContain("FY 2025–26");
  });

  it("yearly YTD caps at today when inside the financial year", () => {
    const resolved = resolveReportPeriod({
      preset: "yearly",
      fyId: "fy26",
      financialYears: years,
      today: "2026-10-08",
    });
    expect(resolved.from).toBe("2026-07-01");
    expect(resolved.to).toBe("2026-10-08");
  });

  it("defaults yearly FY to the year containing today", () => {
    const resolved = resolveReportPeriod({
      preset: "yearly",
      financialYears: years,
      today: "2026-10-08",
    });
    expect(resolved.fyId).toBe("fy26");
    expect(resolved.to).toBe("2026-10-08");
  });
});
