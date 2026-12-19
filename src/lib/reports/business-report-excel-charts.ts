import "server-only";

import { addChart } from "chartsheet";
import type ExcelJS from "exceljs";
import type { BusinessReportModel } from "@/lib/analytics/business-report-model";

const SHEET_TRENDS = "Trends";
const SHEET_CHARTS = "Charts";

const COLOR_FOREST = "#274b3f";
const COLOR_PI = "#3d6b5c";
const COLOR_PO = "#6b7c9e";

export type TrendTableRanges = {
  revenue?: { categories: string; values: string; seriesName: string };
  poPi?: { categories: string; po: string; pi: string };
  taxMix?: { categories: string; values: string };
  fbrMix?: { categories: string; values: string };
};

function range(sheet: string, colA: string, rowA: number, colB: string, rowB: number) {
  return `'${sheet}'!$${colA}$${rowA}:$${colB}$${rowB}`;
}

function headerRow(sheet: ExcelJS.Worksheet, labels: string[]) {
  const row = sheet.addRow(labels);
  row.font = { bold: true };
  row.commit();
}

/** Tabular trend blocks on Trends + empty Charts sheet for chart anchors. */
export function writeTrendTables(
  workbook: ExcelJS.Workbook,
  model: BusinessReportModel
): TrendTableRanges {
  workbook.addWorksheet(SHEET_CHARTS);
  const trends = workbook.addWorksheet(SHEET_TRENDS);
  const ranges: TrendTableRanges = {};

  if (model.sales?.revenueTrend.length) {
    const start = trends.rowCount + 1;
    headerRow(trends, ["Period", "Gross (PKR)"]);
    for (const row of model.sales.revenueTrend) {
      trends.addRow([row.label, row.gross]);
    }
    const end = trends.rowCount;
    ranges.revenue = {
      categories: range(SHEET_TRENDS, "A", start + 1, "A", end),
      values: range(SHEET_TRENDS, "B", start + 1, "B", end),
      seriesName: "Gross posted sales",
    };
    trends.addRow([]);
  }

  if (model.sales) {
    const { taxInvoices, nonTaxInvoices } = model.sales.taxMix;
    const total = taxInvoices + nonTaxInvoices;
    if (total > 0) {
      const start = trends.rowCount + 1;
      headerRow(trends, ["Invoice type", "Count"]);
      trends.addRow(["Tax invoice", taxInvoices]);
      trends.addRow(["Non-tax", nonTaxInvoices]);
      const end = trends.rowCount;
      ranges.taxMix = {
        categories: range(SHEET_TRENDS, "A", start + 1, "A", end),
        values: range(SHEET_TRENDS, "B", start + 1, "B", end),
      };
      trends.addRow([]);
    }
  }

  if (model.purchases?.poPiTrend.length) {
    const start = trends.rowCount + 1;
    headerRow(trends, ["Period", "PO committed (PKR)", "Net PI spend (PKR)"]);
    for (const row of model.purchases.poPiTrend) {
      trends.addRow([row.label, row.poValue, row.piSpend]);
    }
    const end = trends.rowCount;
    ranges.poPi = {
      categories: range(SHEET_TRENDS, "A", start + 1, "A", end),
      po: range(SHEET_TRENDS, "B", start + 1, "B", end),
      pi: range(SHEET_TRENDS, "C", start + 1, "C", end),
    };
    trends.addRow([]);
  }

  if (model.fbr) {
    const fiscalized = model.fbr.fiscalizedCount;
    const failed = model.fbr.failedPeriod;
    const pending = Math.max(0, model.fbr.eligiblePosted - fiscalized - failed);
    const total = fiscalized + failed + pending;
    if (total > 0) {
      const start = trends.rowCount + 1;
      headerRow(trends, ["FBR status (period)", "Invoice count"]);
      trends.addRow(["Fiscalized", fiscalized]);
      trends.addRow(["Failed", failed]);
      trends.addRow(["Pending", pending]);
      const end = trends.rowCount;
      ranges.fbrMix = {
        categories: range(SHEET_TRENDS, "A", start + 1, "A", end),
        values: range(SHEET_TRENDS, "B", start + 1, "B", end),
      };
    }
  }

  trends.getColumn(1).width = 22;
  trends.getColumn(2).width = 18;
  trends.getColumn(3).width = 18;

  const chartsWs = workbook.getWorksheet(SHEET_CHARTS);
  if (chartsWs) {
    chartsWs.addRow(["Business analysis — charts"]);
    chartsWs.getRow(1).font = { bold: true, size: 14 };
    chartsWs.addRow([
      "Charts reference data on the Trends sheet. Edit values there to refresh charts in Excel.",
    ]);
    chartsWs.getColumn(1).width = 72;
  }

  return ranges;
}

const CHART_HEIGHT = 300;
const CHART_WIDTH = 560;
const ROWS_PER_CHART = 19;

export async function embedBusinessReportExcelCharts(
  xlsxBuffer: Buffer,
  tableRanges: TrendTableRanges,
  model: BusinessReportModel
): Promise<Buffer> {
  let buffer: Buffer = xlsxBuffer;
  let anchorRow = 2;
  const periodNote = model.meta.period.label;

  if (tableRanges.revenue) {
    const r = tableRanges.revenue;
    buffer = Buffer.from(
      await addChart(buffer, {
        sheet: SHEET_CHARTS,
        type: "column",
        title: `Revenue trend · ${periodNote}`,
        yTitle: "PKR",
        categories: r.categories,
        series: [{ name: r.seriesName, ref: r.values, color: COLOR_FOREST }],
        anchor: { col: 0, row: anchorRow },
        width: CHART_WIDTH,
        height: CHART_HEIGHT,
        numberFormat: "#,##0",
        legend: "b",
      })
    );
    anchorRow += ROWS_PER_CHART;
  }

  if (tableRanges.taxMix) {
    const r = tableRanges.taxMix;
    buffer = Buffer.from(
      await addChart(buffer, {
        sheet: SHEET_CHARTS,
        type: "column",
        title: "Tax vs non-tax invoices (period)",
        categories: r.categories,
        series: [{ name: "Posted invoices", ref: r.values, color: COLOR_PO }],
        anchor: { col: 0, row: anchorRow },
        width: CHART_WIDTH,
        height: 260,
        legend: "b",
      })
    );
    anchorRow += 17;
  }

  if (tableRanges.poPi) {
    const r = tableRanges.poPi;
    // Find header row from range string — use name literals instead
    buffer = Buffer.from(
      await addChart(buffer, {
        sheet: SHEET_CHARTS,
        type: "column",
        title: `PO committed vs PI spend · ${periodNote}`,
        yTitle: "PKR",
        categories: r.categories,
        series: [
          { name: "PO committed", ref: r.po, color: COLOR_PO },
          { name: "Net PI spend", ref: r.pi, color: COLOR_PI },
        ],
        anchor: { col: 0, row: anchorRow },
        width: CHART_WIDTH,
        height: CHART_HEIGHT,
        numberFormat: "#,##0",
        legend: "b",
      })
    );
    anchorRow += ROWS_PER_CHART;
  }

  if (tableRanges.fbrMix) {
    const r = tableRanges.fbrMix;
    buffer = Buffer.from(
      await addChart(buffer, {
        sheet: SHEET_CHARTS,
        type: "column",
        title: "FBR status mix (report period)",
        categories: r.categories,
        series: [
          { name: "Eligible posted invoices", ref: r.values, color: COLOR_FOREST },
        ],
        anchor: { col: 0, row: anchorRow },
        width: CHART_WIDTH,
        height: 260,
        legend: "b",
      })
    );
  }

  return buffer;
}
