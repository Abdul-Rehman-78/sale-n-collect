import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  buildWhatsAppCostExportFile,
  buildWhatsAppCostFindings,
  buildWhatsAppCostWorkbook,
} from "./cost-excel";
import type { WhatsAppMonthlyCostReport } from "./types";

function dailySeriesFor(totalDays: number, dayOfMonth: number, isCurrentMonth: boolean) {
  const rows = [];
  let cumActual = 0;
  let cumProjected = 0;
  for (let day = 1; day <= totalDays; day += 1) {
    const date = `2026-11-${String(day).padStart(2, "0")}`;
    const label = `Nov ${day}`;
    const future = isCurrentMonth && day > dayOfMonth;
    if (!future) {
      const cost = day === 3 ? 0 : 0.5;
      cumActual += cost;
      cumProjected = cumActual;
      rows.push({
        day,
        date,
        label,
        actualCost: cost,
        projectedCost: null,
        cumulativeActual: Math.round(cumActual * 10000) / 10000,
        cumulativeProjected: day === dayOfMonth ? cumActual : null,
        billableCount: day === 3 ? 0 : 33,
        freeCount: day === 3 ? 0 : 10,
        failedCount: 0,
        isProjected: false,
        isToday: isCurrentMonth && day === dayOfMonth,
      });
    } else {
      cumProjected += 0.5;
      rows.push({
        day,
        date,
        label,
        actualCost: null,
        projectedCost: 0.5,
        cumulativeActual: null,
        cumulativeProjected: Math.round(cumProjected * 10000) / 10000,
        billableCount: 0,
        freeCount: 0,
        failedCount: 0,
        isProjected: true,
        isToday: false,
      });
    }
  }
  return rows;
}

function makeReport(overrides: Partial<WhatsAppMonthlyCostReport> = {}): WhatsAppMonthlyCostReport {
  const dailySeries = dailySeriesFor(30, 23, true);
  return {
    month: "2026-11",
    monthLabel: "November 2026",
    isCurrentMonth: true,
    timeZone: "Asia/Karachi",
    selectableMonths: [{ value: "2026-11", label: "November 2026", isCurrent: true }],
    currency: "USD",
    usdToPkrRate: 281,
    exchangeRateSource: "company",
    intlTaxPct: 9,
    intlTaxSource: "company",
    source: "erp_estimated",
    accountSource: "own",
    displayPhoneNumber: "+92 303 9742521",
    wabaScope: "tenant_local",
    metaFallbackReason: null,
    costToDate: 11.52,
    projectedMonthTotal: 15.09,
    projectedRemaining: 3.57,
    dailyRunRate: 0.5,
    previousMonth: {
      month: "2026-10",
      monthLabel: "October 2026",
      totalCost: 2.49,
      billableCount: 162,
      deltaPct: 507,
    },
    elapsedDays: 23,
    totalDaysInMonth: 30,
    dayOfMonth: 23,
    earlyMonthEstimate: false,
    totals: { billable: 763, free: 222, failed: 0, unconfirmedSent: 4, totalSent: 985 },
    freeServiceAllowance: { used: 640, limit: 1000 },
    dailySeries,
    byCategory: [
      { category: "utility", label: "Utility", description: "Invoices and reminders", billableCount: 600, freeCount: 0, unitRateMin: 0.015, unitRateMax: 0.015, cost: 9, sharePct: 78 },
      { category: "marketing", label: "Marketing", description: "Promotions", billableCount: 20, freeCount: 0, unitRateMin: 0.0473, unitRateMax: 0.0473, cost: 0.95, sharePct: 8 },
      { category: "authentication", label: "Authentication", description: "OTP", billableCount: 0, freeCount: 0, unitRateMin: null, unitRateMax: null, cost: 0, sharePct: 0 },
      { category: "service", label: "Service", description: "Inbox replies", billableCount: 143, freeCount: 222, unitRateMin: null, unitRateMax: null, cost: 1.57, sharePct: 14 },
    ],
    byCountry: [
      { countryCode: "PK", countryName: "Pakistan", billableCount: 700, freeCount: 200, cost: 9.6, sharePct: 83 },
      { countryCode: "US", countryName: "United States & Canada", billableCount: 63, freeCount: 22, cost: 1.92, sharePct: 17 },
    ],
    byCountryCategory: [
      { countryCode: "PK", countryName: "Pakistan", category: "utility", label: "Utility", billableCount: 600, freeCount: 0, cost: 9, sharePct: 78 },
      { countryCode: "PK", countryName: "Pakistan", category: "service", label: "Service", billableCount: 100, freeCount: 200, cost: 0.6, sharePct: 5 },
      { countryCode: "US", countryName: "United States & Canada", category: "marketing", label: "Marketing", billableCount: 20, freeCount: 0, cost: 0.95, sharePct: 8 },
    ],
    rateCardEffectiveDate: "2026-10-01",
    fetchedAt: "2026-11-23T10:00:00.000Z",
    cached: false,
    ...overrides,
  };
}

async function loadWorkbook(buffer: Buffer): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(new Uint8Array(buffer).buffer as ArrayBuffer);
  return workbook;
}

const META = {
  companyName: "Test Company",
  accountLabel: "Own WABA · +92 303 9742521",
  generatedAt: "23 Nov 2026, 10:00 PKT",
};

describe("WhatsApp API cost Excel export", () => {
  it("builds the full sheet set in order and round-trips through ExcelJS", async () => {
    const buffer = await buildWhatsAppCostWorkbook(makeReport(), META);
    const workbook = await loadWorkbook(buffer);
    expect(workbook.worksheets.map((ws) => ws.name)).toEqual([
      "Summary",
      "Daily",
      "By category",
      "By market",
      "Market x category",
      "Rate card",
      "Charts",
      "Methodology",
    ]);
  });

  it("drives PKR figures from the rate and tax assumption cells", async () => {
    const buffer = await buildWhatsAppCostWorkbook(makeReport(), META);
    const workbook = await loadWorkbook(buffer);
    const summary = workbook.getWorksheet("Summary");
    expect(summary?.getCell("B14").value).toBe(281);
    expect(summary?.getCell("B15").value).toBeCloseTo(0.09, 6);
    expect(summary?.getCell("B15").numFmt).toBe("0.00%");
    const effective = summary?.getCell("B16").value as { formula: string; result: number };
    expect(effective.formula).toBe("B14*(1+B15)");
    expect(effective.result).toBeCloseTo(281 * 1.09, 6);

    const daily = workbook.getWorksheet("Daily");
    const firstRow = daily?.getRow(5);
    expect((firstRow?.getCell(8).value as number)).toBeCloseTo(0.5, 6);
    const secondary = firstRow?.getCell(9).value as { formula: string };
    expect(secondary.formula).toBe("H5*Summary!$B$16");
  });

  it("states the amount payable so far and for the month at the top, in PKR and USD", async () => {
    const buffer = await buildWhatsAppCostWorkbook(makeReport(), META);
    const workbook = await loadWorkbook(buffer);
    const summary = workbook.getWorksheet("Summary");
    expect(summary?.getCell("A5").value).toBe("AMOUNT PAYABLE");
    expect(String(summary?.getCell("A6").value)).toBe("PAYABLE SO FAR · 1–23 Nov 2026");
    const soFarPkr = summary?.getCell("B6").value as { formula: string; result: number };
    expect(soFarPkr.formula).toBe("B20*B16");
    expect(soFarPkr.result).toBeCloseTo(11.52 * 281 * 1.09, 4);
    const soFarUsd = summary?.getCell("B7").value as { formula: string; result: number };
    expect(soFarUsd.formula).toBe("B20");
    expect(soFarUsd.result).toBeCloseTo(11.52, 6);
    expect(String(summary?.getCell("A8").value)).toBe("PAYABLE FOR NOVEMBER 2026 (PROJECTED)");
    const monthPkr = summary?.getCell("B8").value as { result: number };
    expect(monthPkr.result).toBeCloseTo(15.09 * 281 * 1.09, 4);
  });

  it("shows a single payable amount for a completed month", async () => {
    const buffer = await buildWhatsAppCostWorkbook(
      makeReport({ isCurrentMonth: false, dayOfMonth: 30, elapsedDays: 30, projectedMonthTotal: 15.09 }),
      META,
    );
    const workbook = await loadWorkbook(buffer);
    const summary = workbook.getWorksheet("Summary");
    expect(String(summary?.getCell("A6").value)).toBe("PAYABLE FOR NOVEMBER 2026");
    expect(String(summary?.getCell("A7").value)).toContain("in USD");
    // Row 8 is the live-formula note for completed months, not a second payable line.
    expect(String(summary?.getCell("A8").value)).not.toContain("PAYABLE");
  });

  it("writes one daily row per calendar day plus a live total row", async () => {
    const buffer = await buildWhatsAppCostWorkbook(makeReport(), META);
    const workbook = await loadWorkbook(buffer);
    const daily = workbook.getWorksheet("Daily");
    // header row 4, data rows 5..34, totals row 35
    expect(daily?.getCell("A4").value).toBe("Date");
    expect(daily?.getCell("A34").value).toBeInstanceOf(Date);
    // Day 23 is today (row 27); day 24 onward is projected (row 28).
    expect(daily?.getCell("D27").value).toBe("Today (partial)");
    expect(daily?.getCell("D28").value).toBe("Projected");
    const total = daily?.getRow(35).getCell(5).value as { formula: string };
    expect(total.formula).toBe("SUM(E5:E34)");
    const cumulative = daily?.getRow(6).getCell(10).value as { formula: string };
    expect(cumulative.formula).toBe("J5+H6");
  });

  it("switches to USD secondary columns when billing is in PKR", async () => {
    const buffer = await buildWhatsAppCostWorkbook(
      makeReport({ currency: "PKR", costToDate: 3240, intlTaxPct: 0 }),
      META,
    );
    const workbook = await loadWorkbook(buffer);
    const daily = workbook.getWorksheet("Daily");
    expect(daily?.getRow(4).getCell(9).value).toBe("Cost (USD)");
    const secondary = daily?.getRow(5).getCell(9).value as { formula: string };
    expect(secondary.formula).toBe("H5/Summary!$B$14");
  });

  it("omits the secondary currency when billing is neither USD nor PKR", async () => {
    const buffer = await buildWhatsAppCostWorkbook(makeReport({ currency: "EUR" }), META);
    const workbook = await loadWorkbook(buffer);
    const daily = workbook.getWorksheet("Daily");
    expect(daily?.getRow(4).getCell(9).value).toBe("Cumulative (EUR)");
  });

  it("states the no-activity case plainly in the findings", () => {
    const findings = buildWhatsAppCostFindings(
      makeReport({
        costToDate: 0,
        totals: { billable: 0, free: 0, failed: 0, unconfirmedSent: 0, totalSent: 0 },
        byCategory: [],
        byCountry: [],
        byCountryCategory: [],
        previousMonth: null,
        dailyRunRate: 0,
        projectedRemaining: 0,
        projectedMonthTotal: 0,
      }),
    );
    expect(findings[0]).toContain("no billable WhatsApp messages were recorded");
  });

  it("produces specific, number-led findings", () => {
    const findings = buildWhatsAppCostFindings(makeReport());
    const joined = findings.join("\n");
    expect(joined).toContain("Utility drives 78% of spend");
    expect(joined).toContain("Pakistan is the largest market: 83% of spend");
    expect(joined).toContain("up 507% on October 2026");
    expect(joined).toContain("640 of 1,000 free service messages are used, leaving 360");
    expect(joined).toContain("4 sent messages still await a delivery receipt");
    expect(joined).toContain("Busiest day was Nov 1");
  });

  it("returns base64 xlsx bytes with a descriptive filename", async () => {
    const result = await buildWhatsAppCostExportFile(makeReport(), "M Aslam Bhatti and Company");
    expect(result.filename).toBe("MAslamBhattiandCompany_WhatsAppApiCost_2026-11.xlsx");
    const bytes = Buffer.from(result.base64, "base64");
    // xlsx files are zip archives: they start with "PK"
    expect(bytes.subarray(0, 2).toString("ascii")).toBe("PK");
  });
});
