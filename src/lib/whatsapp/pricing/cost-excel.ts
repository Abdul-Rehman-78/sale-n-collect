import { addChart } from "chartsheet";
import type ExcelJS from "exceljs";
import {
  convertCostAmounts,
  formatUsdUnitRate,
  FREE_SERVICE_MESSAGES_PER_MONTH,
  WHATSAPP_CATEGORY_META,
  WHATSAPP_RATE_CARD_ROWS,
} from "./rate-card";
import type { WhatsAppDailyCostPoint, WhatsAppMonthlyCostReport } from "./types";

/**
 * Excel export for the WhatsApp API cost tab. The workbook is a finance-style pack:
 * an assumptions block (rate and tax inputs) drives live PKR formulas on every sheet,
 * and the native charts read the tables directly, so edits in Excel flow through.
 */

export type WhatsAppCostExportMeta = {
  companyName: string;
  /** e.g. "Own WABA · +92 303 9742521" or "Shared Amekit Sales and Collect WhatsApp · Organization usage". */
  accountLabel: string;
  /** Display timestamp, already in PKT. */
  generatedAt: string;
};

const FOREST = "FF1E4D3B";
const FOREST_TINT = "FFE3EEE7";
const BAND = "FFF5F7F4";
const BORDER = "FFD9DED8";
const INK = "FF1F2A24";
const MUTED = "FF6B7A72";
const INPUT_INK = "FF1D4ED8";
const INPUT_FILL = "FFFFF8DC";
const WHITE = "FFFFFFFF";

const CHART_FOREST = "#1E4D3B";
const CHART_VIOLET = "#6D5BD0";

const COUNT_FORMAT = "#,##0";
const PKR_FORMAT = "#,##0.00";
const USD_FORMAT = '"$"#,##0.00';
const USD_FORMAT_4DP = '"$"#,##0.0000';
const SHARE_FORMAT = "0%";
const DELTA_FORMAT = "+0%;-0%;0%";
const DATE_FORMAT = "dd-mmm-yyyy";

const SHEET_SUMMARY = "Summary";
const SHEET_DAILY = "Daily";
const SHEET_CATEGORY = "By category";
const SHEET_MARKET = "By market";
const SHEET_MARKET_CATEGORY = "Market x category";
const SHEET_RATE_CARD = "Rate card";
const SHEET_CHARTS = "Charts";
const SHEET_METHOD = "Methodology";

/** Summary assumption cells that every PKR formula points at. */
const RATE_REF = `${SHEET_SUMMARY}!$B$14`;
const EFFECTIVE_REF = `${SHEET_SUMMARY}!$B$16`;

type CellOpts = {
  numFmt?: string;
  align?: "left" | "center" | "right";
  bold?: boolean;
  italic?: boolean;
  size?: number;
  color?: string;
  fill?: string;
  wrap?: boolean;
};

type MoneyContext = {
  currency: string;
  isUsd: boolean;
  isPkr: boolean;
  rate: number;
  taxPct: number;
  /** Rate × (1 + tax) for USD billing; the plain rate otherwise. */
  effectiveRate: number;
  primaryLabel: string;
  secondaryLabel: string | null;
  secondaryFormat: string | null;
  /** Formula converting a primary-currency cell into the secondary currency. */
  secondaryFormula: (cell: string) => string | null;
  secondaryValue: (amount: number) => number | null;
};

function moneyContext(report: WhatsAppMonthlyCostReport): MoneyContext {
  const currency = (report.currency || "USD").trim().toUpperCase();
  const isUsd = currency === "USD";
  const isPkr = currency === "PKR";
  const rate = report.usdToPkrRate;
  const taxPct = isUsd ? Math.max(0, report.intlTaxPct) : 0;
  const effectiveRate = rate * (1 + taxPct / 100);
  return {
    currency,
    isUsd,
    isPkr,
    rate,
    taxPct,
    effectiveRate,
    primaryLabel: `Cost (${currency})`,
    secondaryLabel: isUsd
      ? taxPct > 0
        ? `Cost (PKR incl. ${taxPct}% tax)`
        : "Cost (PKR)"
      : isPkr
        ? "Cost (USD)"
        : null,
    secondaryFormat: isUsd ? PKR_FORMAT : isPkr ? USD_FORMAT : null,
    secondaryFormula: (cell) =>
      isUsd ? `${cell}*${EFFECTIVE_REF}` : isPkr ? `${cell}/${RATE_REF}` : null,
    secondaryValue: (amount) =>
      isUsd ? amount * effectiveRate : isPkr ? amount / rate : null,
  };
}

function primaryFormat(money: MoneyContext, decimals: 2 | 4): string {
  if (money.isUsd) return decimals === 4 ? USD_FORMAT_4DP : USD_FORMAT;
  return decimals === 4 ? "#,##0.0000" : "#,##0.00";
}

function fillSolid(argb: string): ExcelJS.Fill {
  return { type: "pattern", pattern: "solid", fgColor: { argb } };
}

function put(
  ws: ExcelJS.Worksheet,
  row: number,
  col: number,
  value: ExcelJS.CellValue,
  opts: CellOpts = {},
): ExcelJS.Cell {
  const cell = ws.getCell(row, col);
  cell.value = value;
  if (opts.numFmt) cell.numFmt = opts.numFmt;
  cell.font = {
    size: opts.size ?? 10,
    bold: opts.bold,
    italic: opts.italic,
    color: { argb: opts.color ?? INK },
  };
  cell.alignment = {
    vertical: "middle",
    horizontal: opts.align ?? "left",
    wrapText: opts.wrap ?? false,
  };
  if (opts.fill) cell.fill = fillSolid(opts.fill);
  cell.border = { bottom: { style: "thin", color: { argb: BORDER } } };
  return cell;
}

function letter(index: number): string {
  let n = index;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function sectionBand(ws: ExcelJS.Worksheet, row: number, text: string, width: number) {
  ws.mergeCells(row, 1, row, width);
  put(ws, row, 1, text, { bold: true, color: WHITE, fill: FOREST, size: 10 });
  ws.getRow(row).height = 20;
}

type TableColumn = {
  header: string;
  width: number;
  align?: "left" | "center" | "right";
  numFmt?: string;
};

/** Writes a styled header row and sets column widths for the table that follows. */
function tableHeader(ws: ExcelJS.Worksheet, row: number, columns: TableColumn[]) {
  columns.forEach((column, index) => {
    ws.getColumn(index + 1).width = Math.max(ws.getColumn(index + 1).width ?? 0, column.width);
    put(ws, row, index + 1, column.header, {
      bold: true,
      color: WHITE,
      fill: FOREST,
      size: 10,
      align: index === 0 ? "left" : (column.align ?? "center"),
      wrap: true,
    });
  });
  ws.getRow(row).height = 30;
}

function totalRowStyle(ws: ExcelJS.Worksheet, row: number, columnCount: number) {
  for (let col = 1; col <= columnCount; col += 1) {
    const cell = ws.getCell(row, col);
    cell.font = { ...(cell.font ?? {}), bold: true, color: { argb: INK }, size: 10 };
    cell.fill = fillSolid(BAND);
    cell.border = {
      top: { style: "thin", color: { argb: FOREST } },
      bottom: { style: "thin", color: { argb: FOREST } },
    };
  }
}

function titleBlock(ws: ExcelJS.Worksheet, title: string, subtitle: string, columnCount: number, note?: string) {
  ws.mergeCells(1, 1, 1, columnCount);
  put(ws, 1, 1, title, { size: 15, bold: true, color: FOREST });
  ws.getRow(1).height = 26;
  ws.mergeCells(2, 1, 2, columnCount);
  put(ws, 2, 1, subtitle, { size: 10, bold: true });
  if (note) {
    ws.mergeCells(3, 1, 3, columnCount);
    put(ws, 3, 1, note, { size: 9, color: MUTED });
  }
}

function formulaValue(formula: string, result: number): ExcelJS.CellFormulaValue {
  return { formula, result };
}

function weekdayOf(isoDate: string): string {
  const date = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" }).format(date);
}

function isoDateValue(isoDate: string): Date | string {
  const date = new Date(`${isoDate}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? isoDate : date;
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function describeFreeAllowance(used: number): string {
  const limit = FREE_SERVICE_MESSAGES_PER_MONTH;
  return `Monthly allowance: ${limit.toLocaleString("en-US")} (${Math.max(0, limit - used).toLocaleString("en-US")} remaining)`;
}

/* ------------------------------------------------------------------ */
/* Sheets                                                              */
/* ------------------------------------------------------------------ */

function buildSummarySheet(
  workbook: ExcelJS.Workbook,
  report: WhatsAppMonthlyCostReport,
  money: MoneyContext,
  meta: WhatsAppCostExportMeta,
) {
  const ws = workbook.addWorksheet(SHEET_SUMMARY, {
    views: [{ showGridLines: false }],
    pageSetup: { orientation: "portrait", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  ws.getColumn(1).width = 40;
  ws.getColumn(2).width = 20;
  ws.getColumn(3).width = 64;

  ws.mergeCells("A1:C1");
  put(ws, 1, 1, "WhatsApp API cost report", { size: 16, bold: true, color: FOREST });
  ws.getRow(1).height = 28;
  ws.mergeCells("A2:C2");
  put(ws, 2, 1, `${meta.companyName} · ${report.monthLabel}`, { size: 12, bold: true });
  ws.mergeCells("A3:C3");
  put(ws, 3, 1, `${meta.accountLabel} · Generated ${meta.generatedAt}`, { size: 9, color: MUTED });

  // Amount payable is the first thing on the sheet; it is written last, once the rows it reads are known.
  // Assumptions: the only inputs in the workbook. Everything PKR points here (rows 14 and 16).
  sectionBand(ws, 12, "PRICING ASSUMPTIONS", 3);
  tableHeader(ws, 13, [
    { header: "Item", width: 40 },
    { header: "Value", width: 20, align: "right" },
    { header: "Notes", width: 64, align: "left" },
  ]);
  put(ws, 14, 1, "USD to PKR exchange rate");
  put(ws, 14, 2, report.usdToPkrRate, {
    numFmt: PKR_FORMAT,
    align: "right",
    bold: true,
    color: INPUT_INK,
    fill: INPUT_FILL,
  });
  put(
    ws,
    14,
    3,
    `${report.exchangeRateSource === "company" ? "Company setting" : "Platform default"}. Edit this cell to re-price every sheet.`,
    { color: MUTED, wrap: true },
  );
  put(ws, 15, 1, "International transaction tax");
  put(ws, 15, 2, report.intlTaxPct / 100, {
    numFmt: "0.00%",
    align: "right",
    bold: true,
    color: INPUT_INK,
    fill: INPUT_FILL,
  });
  put(
    ws,
    15,
    3,
    money.isUsd
      ? `${report.intlTaxSource === "company" ? "Company setting" : "Platform default"}. Added to PKR amounts because billing is in USD.`
      : `Not applied: billing currency is ${money.currency}.`,
    { color: MUTED, wrap: true },
  );
  put(ws, 16, 1, "Effective PKR per USD");
  put(ws, 16, 2, formulaValue(money.isUsd ? "B14*(1+B15)" : "B14", money.effectiveRate), {
    numFmt: PKR_FORMAT,
    align: "right",
    bold: true,
  });
  put(ws, 16, 3, "Rate × (1 + tax). Every PKR figure in this workbook uses this cell.", {
    color: MUTED,
    wrap: true,
  });

  // Headline KPIs
  let row = 18;
  sectionBand(ws, row, "HEADLINE", 3);
  row += 1;
  tableHeader(ws, row, [
    { header: "Metric", width: 40 },
    { header: "Value", width: 20, align: "right" },
    { header: "Context", width: 64, align: "left" },
  ]);
  row += 1;

  const elapsedPct = Math.min(
    100,
    Math.max(0, Math.round((report.dayOfMonth / Math.max(1, report.totalDaysInMonth)) * 100)),
  );
  const costRow = row;
  put(ws, row, 1, report.isCurrentMonth ? `Cost to date (${money.currency})` : `Month total (${money.currency})`);
  put(ws, row, 2, report.costToDate, { numFmt: primaryFormat(money, 2), align: "right", bold: true });
  put(
    ws,
    row,
    3,
    report.isCurrentMonth
      ? `Day ${report.dayOfMonth} of ${report.totalDaysInMonth} (${elapsedPct}% of the month elapsed)`
      : `Final total for ${report.totalDaysInMonth} days`,
    { color: MUTED, wrap: true },
  );
  row += 1;

  if (money.secondaryLabel && money.secondaryFormat) {
    const secondaryValue = money.secondaryValue(report.costToDate) ?? 0;
    put(ws, row, 1, money.secondaryLabel);
    put(ws, row, 2, formulaValue(money.secondaryFormula(`B${costRow}`) ?? "0", secondaryValue), {
      numFmt: money.secondaryFormat,
      align: "right",
      bold: true,
    });
    put(
      ws,
      row,
      3,
      money.isUsd
        ? money.taxPct > 0
          ? `Includes ${money.taxPct}% international transaction tax`
          : "No international transaction tax applied"
        : "Converted at the USD to PKR rate above",
      { color: MUTED, wrap: true },
    );
    row += 1;
  }

  let projectedRow: number | null = null;
  if (report.isCurrentMonth) {
    projectedRow = row;
    put(ws, row, 1, `Projected month-end (${money.currency})`);
    put(ws, row, 2, report.projectedMonthTotal, { numFmt: primaryFormat(money, 2), align: "right", bold: true });
    put(
      ws,
      row,
      3,
      `${(report.totalDaysInMonth - report.dayOfMonth).toLocaleString("en-US")} days left at the current daily pace; ${report.projectedRemaining.toLocaleString("en-US", { maximumFractionDigits: 2 })} still to accrue`,
      { color: MUTED, wrap: true },
    );
    row += 1;
    if (money.secondaryLabel && money.secondaryFormat) {
      put(ws, row, 1, money.secondaryLabel.replace("Cost", "Projected month-end"));
      put(
        ws,
        row,
        2,
        formulaValue(
          money.secondaryFormula(`B${projectedRow}`) ?? "0",
          money.secondaryValue(report.projectedMonthTotal) ?? 0,
        ),
        { numFmt: money.secondaryFormat, align: "right", bold: true },
      );
      put(ws, row, 3, "Projection uses the same conversion as the cost rows", { color: MUTED, wrap: true });
      row += 1;
    }
  }

  const previous = report.previousMonth;
  put(ws, row, 1, previous ? `Previous month (${previous.monthLabel})` : "Previous month");
  if (previous) {
    put(ws, row, 2, previous.totalCost, { numFmt: primaryFormat(money, 2), align: "right", bold: true });
    put(ws, row, 3, `${previous.billableCount.toLocaleString("en-US")} billable messages`, {
      color: MUTED,
      wrap: true,
    });
  } else {
    put(ws, row, 2, "No data", { align: "right", color: MUTED });
    put(ws, row, 3, "Nothing was recorded for the previous month", { color: MUTED, wrap: true });
  }
  row += 1;

  put(ws, row, 1, "Change vs previous month");
  if (previous && previous.deltaPct !== null) {
    put(ws, row, 2, previous.deltaPct / 100, { numFmt: DELTA_FORMAT, align: "right", bold: true });
  } else {
    put(ws, row, 2, "n/a", { align: "right", color: MUTED });
  }
  put(
    ws,
    row,
    3,
    report.isCurrentMonth
      ? "Projected month-end compared with last month's total"
      : "This month compared with last month's total",
    { color: MUTED, wrap: true },
  );
  row += 1;

  const billableRow = row;
  put(ws, row, 1, "Billable messages");
  put(ws, row, 2, report.totals.billable, { numFmt: COUNT_FORMAT, align: "right", bold: true });
  put(ws, row, 3, "Messages charged at the published rate", { color: MUTED, wrap: true });
  row += 1;

  put(ws, row, 1, "Free messages");
  put(ws, row, 2, report.totals.free, { numFmt: COUNT_FORMAT, align: "right", bold: true });
  put(ws, row, 3, "Not charged: free service window or free entry point", { color: MUTED, wrap: true });
  row += 1;

  put(ws, row, 1, "Failed messages");
  put(ws, row, 2, report.totals.failed, { numFmt: COUNT_FORMAT, align: "right", bold: true });
  put(ws, row, 3, "Failed sends are billed at $0", { color: MUTED, wrap: true });
  row += 1;

  const averagePerMessage = report.totals.billable > 0 ? report.costToDate / report.totals.billable : 0;
  put(ws, row, 1, `Average cost per billable message (${money.currency})`);
  put(
    ws,
    row,
    2,
    formulaValue(`IFERROR(B${costRow}/B${billableRow},0)`, averagePerMessage),
    { numFmt: primaryFormat(money, 4), align: "right", bold: true },
  );
  put(ws, row, 3, "Cost to date ÷ billable messages", { color: MUTED, wrap: true });
  row += 1;

  const averagePerDay = report.elapsedDays > 0 ? report.costToDate / report.elapsedDays : 0;
  put(ws, row, 1, `Average cost per day (${money.currency})`);
  put(
    ws,
    row,
    2,
    formulaValue(`IFERROR(B${costRow}/${report.elapsedDays},0)`, averagePerDay),
    { numFmt: primaryFormat(money, 2), align: "right", bold: true },
  );
  put(ws, row, 3, `Over ${report.elapsedDays} elapsed day${report.elapsedDays === 1 ? "" : "s"}`, {
    color: MUTED,
    wrap: true,
  });
  row += 1;

  put(ws, row, 1, "Free service messages used");
  put(ws, row, 2, report.freeServiceAllowance.used, { numFmt: COUNT_FORMAT, align: "right", bold: true });
  put(ws, row, 3, describeFreeAllowance(report.freeServiceAllowance.used), { color: MUTED, wrap: true });
  row += 2;

  sectionBand(ws, row, "KEY FINDINGS", 3);
  row += 1;
  for (const finding of buildWhatsAppCostFindings(report)) {
    ws.mergeCells(row, 1, row, 3);
    put(ws, row, 1, `•  ${finding}`, { wrap: true });
    ws.getRow(row).height = finding.length > 130 ? 30 : 18;
    row += 1;
  }
  row += 1;

  sectionBand(ws, row, "WORKBOOK CONTENTS", 3);
  row += 1;
  const contents: Array<[string, string]> = [
    [SHEET_DAILY, "Day-by-day messages and cost, with running totals and month-end projection"],
    [SHEET_CATEGORY, "Cost and volume by message category (utility, marketing, authentication, service)"],
    [SHEET_MARKET, "Cost and volume by recipient market with published rate card"],
    [SHEET_MARKET_CATEGORY, "Each recipient market split by message category"],
    [SHEET_RATE_CARD, "Meta published USD rate card, converted to PKR at the effective rate"],
    [SHEET_CHARTS, "Daily, cumulative, market and category charts"],
    [SHEET_METHOD, "Data source, calculation rules and caveats"],
  ];
  for (const [sheet, description] of contents) {
    put(ws, row, 1, { text: sheet, hyperlink: `#'${sheet}'!A1` }, { color: FOREST, bold: true });
    ws.mergeCells(row, 2, row, 3);
    put(ws, row, 2, description, { color: MUTED, wrap: true });
    row += 1;
  }

  writeAmountPayable(ws, report, money, { costRow, projectedRow });
}

/**
 * The amount the company has to pay, stated plainly at the top of the Summary:
 * what is payable up to today, and what is payable for the whole month. PKR includes
 * the international tax when billing is in USD. Every figure is a live formula.
 */
function writeAmountPayable(
  ws: ExcelJS.Worksheet,
  report: WhatsAppMonthlyCostReport,
  money: MoneyContext,
  rows: { costRow: number; projectedRow: number | null },
) {
  const monthLabel = report.monthLabel;
  const year = report.month.slice(0, 4);
  const monthShort = new Date(`${report.month}-01T12:00:00Z`).toLocaleString("en-US", {
    month: "short",
    timeZone: "UTC",
  });
  const monthName = monthLabel.split(" ")[0]?.toUpperCase() ?? monthLabel.toUpperCase();
  const hasPkr = money.isUsd || money.isPkr;
  const pkrOf = (amount: number) => (money.isUsd ? amount * money.effectiveRate : amount);
  const usdOf = (amount: number) => (money.isUsd ? amount : amount / money.rate);
  const pkrFormula = (cell: string) => (money.isUsd ? `${cell}*B16` : cell);
  const usdFormula = (cell: string) => (money.isUsd ? cell : `${cell}/B14`);

  sectionBand(ws, 5, "AMOUNT PAYABLE", 3);
  ws.getRow(5).height = 22;

  const drawPeriod = (
    startRow: number,
    label: string,
    costCell: string,
    amount: number,
    context: { pkr: string; usd: string },
  ) => {
    if (hasPkr) {
      ws.getRow(startRow).height = 30;
      put(ws, startRow, 1, label, { bold: true, size: 12, color: FOREST, fill: FOREST_TINT, wrap: true });
      put(ws, startRow, 2, formulaValue(pkrFormula(costCell), pkrOf(amount)), {
        numFmt: '"PKR "#,##0.00',
        bold: true,
        size: 16,
        color: FOREST,
        fill: FOREST_TINT,
        align: "right",
      });
      put(ws, startRow, 3, context.pkr, { color: MUTED, wrap: true, fill: FOREST_TINT });
      ws.getRow(startRow + 1).height = 18;
      put(ws, startRow + 1, 1, "      in USD", { italic: true, color: MUTED });
      put(ws, startRow + 1, 2, formulaValue(usdFormula(costCell), usdOf(amount)), {
        numFmt: '"$"#,##0.00',
        bold: true,
        size: 11,
        align: "right",
      });
      put(ws, startRow + 1, 3, context.usd, { color: MUTED, wrap: true });
      return startRow + 2;
    }
    ws.getRow(startRow).height = 30;
    put(ws, startRow, 1, label, { bold: true, size: 12, color: FOREST, fill: FOREST_TINT, wrap: true });
    put(ws, startRow, 2, formulaValue(costCell, amount), {
      numFmt: "#,##0.00",
      bold: true,
      size: 16,
      color: FOREST,
      fill: FOREST_TINT,
      align: "right",
    });
    put(ws, startRow, 3, `Billed in ${money.currency}`, { color: MUTED, wrap: true, fill: FOREST_TINT });
    return startRow + 1;
  };

  const costCell = `B${rows.costRow}`;
  let next: number;
  if (report.isCurrentMonth && rows.projectedRow !== null) {
    const remainingDays = report.totalDaysInMonth - report.dayOfMonth;
    next = drawPeriod(
      6,
      `PAYABLE SO FAR · 1–${report.dayOfMonth} ${monthShort} ${year}`,
      costCell,
      report.costToDate,
      {
        pkr: money.isUsd
          ? money.taxPct > 0
            ? `Due up to today, including ${money.taxPct}% international transaction tax`
            : "Due up to today (no international transaction tax)"
          : `Due up to today, in ${money.currency}`,
        usd: money.isUsd ? "Due up to today, before tax and PKR conversion" : "Converted at the USD rate above",
      },
    );
    next = drawPeriod(
      next,
      `PAYABLE FOR ${monthName} ${year} (PROJECTED)`,
      `B${rows.projectedRow}`,
      report.projectedMonthTotal,
      {
        pkr: `Projected month-end total · ${remainingDays} day${remainingDays === 1 ? "" : "s"} still to accrue at today's pace`,
        usd: "Projected month-end total, before tax and PKR conversion",
      },
    );
  } else {
    next = drawPeriod(6, `PAYABLE FOR ${monthName} ${year}`, costCell, report.costToDate, {
      pkr: money.isUsd
        ? money.taxPct > 0
          ? `Final amount for the month, including ${money.taxPct}% international transaction tax`
          : "Final amount for the month (no international transaction tax)"
        : `Final amount for the month, in ${money.currency}`,
      usd: money.isUsd ? "Final amount for the month, before tax and PKR conversion" : "Converted at the USD rate above",
    });
  }

  ws.mergeCells(next, 1, next, 3);
  put(
    ws,
    next,
    1,
    "PKR figures are live formulas. Change the exchange rate or tax in Pricing assumptions and they update.",
    { italic: true, size: 9, color: MUTED },
  );
}

type DailyLayout = { first: number; last: number; total: number };

function buildDailySheet(
  workbook: ExcelJS.Workbook,
  report: WhatsAppMonthlyCostReport,
  money: MoneyContext,
): DailyLayout {
  const hasSecondary = Boolean(money.secondaryLabel);
  const columns: TableColumn[] = [
    { header: "Date", width: 13, align: "center", numFmt: DATE_FORMAT },
    { header: "Day", width: 7, align: "center", numFmt: "0" },
    { header: "Weekday", width: 11, align: "center" },
    { header: "Status", width: 13, align: "center" },
    { header: "Billable", width: 11, align: "right", numFmt: COUNT_FORMAT },
    { header: "Free", width: 10, align: "right", numFmt: COUNT_FORMAT },
    { header: "Failed", width: 10, align: "right", numFmt: COUNT_FORMAT },
    { header: money.primaryLabel, width: 16, align: "right", numFmt: primaryFormat(money, 4) },
  ];
  if (hasSecondary) {
    columns.push({ header: money.secondaryLabel ?? "", width: 22, align: "right", numFmt: money.secondaryFormat ?? undefined });
  }
  columns.push({ header: `Cumulative (${money.currency})`, width: 18, align: "right", numFmt: primaryFormat(money, 4) });
  if (hasSecondary) {
    columns.push({ header: `Cumulative (${money.isUsd ? "PKR" : "USD"})`, width: 20, align: "right", numFmt: money.secondaryFormat ?? undefined });
  }

  const ws = workbook.addWorksheet(SHEET_DAILY, {
    views: [{ state: "frozen", ySplit: 4, showGridLines: false }],
    pageSetup: { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  const columnCount = columns.length;
  titleBlock(
    ws,
    "Daily spend",
    `${report.monthLabel} · ${report.isCurrentMonth ? "actual through today, projected for the rest of the month" : "actual daily totals"}`,
    columnCount,
    report.isCurrentMonth ? "Projected rows are estimates at the current daily run rate." : undefined,
  );
  tableHeader(ws, 4, columns);

  // Column letters for formulas
  const costCol = letter(8);
  const costSecCol = hasSecondary ? letter(9) : null;
  const cumCol = letter(hasSecondary ? 10 : 9);
  const cumSecCol = hasSecondary ? letter(11) : null;

  let running = 0;
  const first = 5;
  report.dailySeries.forEach((point: WhatsAppDailyCostPoint, index: number) => {
    const row = first + index;
    const value = round4(point.isProjected ? (point.projectedCost ?? 0) : (point.actualCost ?? 0));
    running = round4(running + value);
    const status = point.isProjected ? "Projected" : point.isToday ? "Today (partial)" : "Actual";

    put(ws, row, 1, isoDateValue(point.date), { numFmt: DATE_FORMAT, align: "center" });
    put(ws, row, 2, point.day, { numFmt: "0", align: "center" });
    put(ws, row, 3, weekdayOf(point.date), { align: "center" });
    put(ws, row, 4, status, {
      align: "center",
      color: point.isProjected ? "FF5B47B5" : INK,
    });
    put(ws, row, 5, point.billableCount, { numFmt: COUNT_FORMAT, align: "right" });
    put(ws, row, 6, point.freeCount, { numFmt: COUNT_FORMAT, align: "right" });
    put(ws, row, 7, point.failedCount, { numFmt: COUNT_FORMAT, align: "right" });
    put(ws, row, 8, value, { numFmt: primaryFormat(money, 4), align: "right" });
    if (costSecCol) {
      const secondary = money.secondaryValue(value) ?? 0;
      put(ws, row, 9, formulaValue(money.secondaryFormula(`${costCol}${row}`) ?? "0", secondary), {
        numFmt: money.secondaryFormat ?? undefined,
        align: "right",
      });
    }
    const cumulativeFormula = index === 0 ? `${costCol}${row}` : `${cumCol}${row - 1}+${costCol}${row}`;
    put(ws, row, hasSecondary ? 10 : 9, formulaValue(cumulativeFormula, running), {
      numFmt: primaryFormat(money, 4),
      align: "right",
    });
    if (cumSecCol) {
      put(ws, row, 11, formulaValue(money.secondaryFormula(`${cumCol}${row}`) ?? "0", money.secondaryValue(running) ?? 0), {
        numFmt: money.secondaryFormat ?? undefined,
        align: "right",
      });
    }
  });

  const last = first + report.dailySeries.length - 1;
  const totalRow = last + 1;
  if (report.dailySeries.length > 0) {
    const sumCol = (col: string, value: number, numFmt?: string) =>
      put(ws, totalRow, columnIndexOf(col), formulaValue(`SUM(${col}${first}:${col}${last})`, value), {
        numFmt,
        align: "right",
      });
    put(ws, totalRow, 1, report.isCurrentMonth ? "Month total (incl. projection)" : "Month total", {
      bold: true,
    });
    sumCol("E", report.dailySeries.reduce((sum, p) => sum + p.billableCount, 0), COUNT_FORMAT);
    sumCol("F", report.dailySeries.reduce((sum, p) => sum + p.freeCount, 0), COUNT_FORMAT);
    sumCol("G", report.dailySeries.reduce((sum, p) => sum + p.failedCount, 0), COUNT_FORMAT);
    sumCol(costCol, running, primaryFormat(money, 4));
    if (costSecCol) {
      sumCol(costSecCol, money.secondaryValue(running) ?? 0, money.secondaryFormat ?? undefined);
    }
    totalRowStyle(ws, totalRow, columnCount);
    ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: last, column: columnCount } };
  }

  return { first, last, total: totalRow };
}

function columnIndexOf(letters: string): number {
  let index = 0;
  for (const ch of letters) index = index * 26 + (ch.charCodeAt(0) - 64);
  return index;
}

type CategoryLayout = { first: number; last: number; total: number };

function buildCategorySheet(
  workbook: ExcelJS.Workbook,
  report: WhatsAppMonthlyCostReport,
  money: MoneyContext,
): CategoryLayout {
  const hasSecondary = Boolean(money.secondaryLabel);
  const columns: TableColumn[] = [
    { header: "Category", width: 18 },
    { header: "What it covers", width: 46, align: "left" },
    { header: "Billable", width: 11, align: "right", numFmt: COUNT_FORMAT },
    { header: "Free", width: 10, align: "right", numFmt: COUNT_FORMAT },
    { header: "Share of cost", width: 13, align: "right", numFmt: SHARE_FORMAT },
    { header: money.primaryLabel, width: 16, align: "right", numFmt: primaryFormat(money, 2) },
  ];
  if (hasSecondary) {
    columns.push({ header: money.secondaryLabel ?? "", width: 22, align: "right", numFmt: money.secondaryFormat ?? undefined });
  }
  columns.push({ header: "Average per billable", width: 18, align: "right", numFmt: primaryFormat(money, 4) });
  columns.push({ header: "Unit rate min", width: 15, align: "right", numFmt: primaryFormat(money, 4) });
  columns.push({ header: "Unit rate max", width: 15, align: "right", numFmt: primaryFormat(money, 4) });

  const ws = workbook.addWorksheet(SHEET_CATEGORY, {
    views: [{ state: "frozen", ySplit: 4, showGridLines: false }],
    pageSetup: { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  const columnCount = columns.length;
  titleBlock(ws, "Cost by message category", `${report.monthLabel} · Meta pricing categories`, columnCount);
  tableHeader(ws, 4, columns);

  const costCol = letter(6);
  const costSecCol = hasSecondary ? letter(7) : null;
  const billableCol = "C";
  const first = 5;
  const total = first + report.byCategory.length;

  report.byCategory.forEach((row, index) => {
    const r = first + index;
    const avg = row.billableCount > 0 ? row.cost / row.billableCount : 0;
    put(ws, r, 1, row.label, { bold: true });
    put(ws, r, 2, WHATSAPP_CATEGORY_META[row.category].description, { color: MUTED, wrap: true });
    put(ws, r, 3, row.billableCount, { numFmt: COUNT_FORMAT, align: "right" });
    put(ws, r, 4, row.freeCount, { numFmt: COUNT_FORMAT, align: "right" });
    put(
      ws,
      r,
      5,
      formulaValue(`IFERROR(${costCol}${r}/${costCol}$${total},0)`, report.costToDate > 0 ? row.cost / report.costToDate : 0),
      { numFmt: SHARE_FORMAT, align: "right" },
    );
    put(ws, r, 6, row.cost, { numFmt: primaryFormat(money, 2), align: "right" });
    let col = 7;
    if (costSecCol) {
      put(ws, r, col, formulaValue(money.secondaryFormula(`${costCol}${r}`) ?? "0", money.secondaryValue(row.cost) ?? 0), {
        numFmt: money.secondaryFormat ?? undefined,
        align: "right",
      });
      col += 1;
    }
    put(ws, r, col, formulaValue(`IFERROR(${costCol}${r}/${billableCol}${r},0)`, avg), {
      numFmt: primaryFormat(money, 4),
      align: "right",
    });
    put(ws, r, col + 1, row.unitRateMin ?? "—", { numFmt: primaryFormat(money, 4), align: "right" });
    put(ws, r, col + 2, row.unitRateMax ?? "—", { numFmt: primaryFormat(money, 4), align: "right" });
  });

  const last = total - 1;
  put(ws, total, 1, "Total");
  put(ws, total, 2, "");
  put(
    ws,
    total,
    3,
    formulaValue(`SUM(C${first}:C${last})`, report.byCategory.reduce((s, r) => s + r.billableCount, 0)),
    { numFmt: COUNT_FORMAT, align: "right" },
  );
  put(
    ws,
    total,
    4,
    formulaValue(`SUM(D${first}:D${last})`, report.byCategory.reduce((s, r) => s + r.freeCount, 0)),
    { numFmt: COUNT_FORMAT, align: "right" },
  );
  put(ws, total, 5, formulaValue(`SUM(E${first}:E${last})`, report.costToDate > 0 ? 1 : 0), {
    numFmt: SHARE_FORMAT,
    align: "right",
  });
  put(ws, total, 6, formulaValue(`SUM(${costCol}${first}:${costCol}${last})`, report.costToDate), {
    numFmt: primaryFormat(money, 2),
    align: "right",
  });
  if (costSecCol) {
    put(
      ws,
      total,
      7,
      formulaValue(`SUM(${costSecCol}${first}:${costSecCol}${last})`, money.secondaryValue(report.costToDate) ?? 0),
      { numFmt: money.secondaryFormat ?? undefined, align: "right" },
    );
  }
  const avgCol = hasSecondary ? 8 : 7;
  const totalAvg = report.totals.billable > 0 ? report.costToDate / report.totals.billable : 0;
  put(ws, total, avgCol, formulaValue(`IFERROR(${costCol}${total}/C${total},0)`, totalAvg), {
    numFmt: primaryFormat(money, 4),
    align: "right",
  });
  totalRowStyle(ws, total, columnCount);

  return { first, last, total };
}

type MarketLayout = { first: number; last: number; total: number; topCount: number };

function buildMarketSheet(
  workbook: ExcelJS.Workbook,
  report: WhatsAppMonthlyCostReport,
  money: MoneyContext,
): MarketLayout {
  const hasSecondary = Boolean(money.secondaryLabel);
  const columns: TableColumn[] = [
    { header: "Recipient market", width: 24 },
    { header: "Code", width: 9, align: "center" },
    { header: "Dial prefix", width: 14, align: "center" },
    { header: "Billable", width: 11, align: "right", numFmt: COUNT_FORMAT },
    { header: "Free", width: 10, align: "right", numFmt: COUNT_FORMAT },
    { header: "Share of cost", width: 13, align: "right", numFmt: SHARE_FORMAT },
    { header: money.primaryLabel, width: 16, align: "right", numFmt: primaryFormat(money, 2) },
  ];
  if (hasSecondary) {
    columns.push({ header: money.secondaryLabel ?? "", width: 22, align: "right", numFmt: money.secondaryFormat ?? undefined });
  }
  columns.push({ header: "Average per billable", width: 18, align: "right", numFmt: primaryFormat(money, 4) });
  columns.push({ header: "List rate: utility (USD)", width: 18, align: "right", numFmt: USD_FORMAT_4DP });
  columns.push({ header: "List rate: authentication (USD)", width: 20, align: "right", numFmt: USD_FORMAT_4DP });
  columns.push({ header: "List rate: marketing (USD)", width: 18, align: "right", numFmt: USD_FORMAT_4DP });

  const ws = workbook.addWorksheet(SHEET_MARKET, {
    views: [{ state: "frozen", ySplit: 4, showGridLines: false }],
    pageSetup: { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  const columnCount = columns.length;
  titleBlock(
    ws,
    "Cost by recipient market",
    `${report.monthLabel} · Meta bills per delivered message by the recipient's country code`,
    columnCount,
  );
  tableHeader(ws, 4, columns);

  const costCol = letter(7);
  const costSecCol = hasSecondary ? letter(8) : null;
  const first = 5;
  const markets = report.byCountry;

  if (markets.length === 0) {
    ws.mergeCells(first, 1, first, columnCount);
    put(ws, first, 1, "No recipient markets this month", { color: MUTED, align: "center" });
    return { first, last: first, total: first, topCount: 0 };
  }

  const rateByCode = new Map(WHATSAPP_RATE_CARD_ROWS.map((row) => [row.countryCode, row]));
  markets.forEach((row, index) => {
    const r = first + index;
    const card = rateByCode.get(row.countryCode);
    const avg = row.billableCount > 0 ? row.cost / row.billableCount : 0;
    put(ws, r, 1, row.countryName, { bold: true });
    put(ws, r, 2, row.countryCode, { align: "center", color: MUTED });
    put(ws, r, 3, card?.prefix ?? "—", { align: "center", color: MUTED });
    put(ws, r, 4, row.billableCount, { numFmt: COUNT_FORMAT, align: "right" });
    put(ws, r, 5, row.freeCount, { numFmt: COUNT_FORMAT, align: "right" });
    put(
      ws,
      r,
      6,
      formulaValue(`IFERROR(${costCol}${r}/${costCol}$${first + markets.length},0)`, report.costToDate > 0 ? row.cost / report.costToDate : 0),
      { numFmt: SHARE_FORMAT, align: "right" },
    );
    put(ws, r, 7, row.cost, { numFmt: primaryFormat(money, 2), align: "right" });
    let col = 8;
    if (costSecCol) {
      put(ws, r, col, formulaValue(money.secondaryFormula(`${costCol}${r}`) ?? "0", money.secondaryValue(row.cost) ?? 0), {
        numFmt: money.secondaryFormat ?? undefined,
        align: "right",
      });
      col += 1;
    }
    put(ws, r, col, formulaValue(`IFERROR(${costCol}${r}/D${r},0)`, avg), {
      numFmt: primaryFormat(money, 4),
      align: "right",
    });
    put(ws, r, col + 1, card?.utility ?? "—", { numFmt: USD_FORMAT_4DP, align: "right" });
    put(ws, r, col + 2, card?.authentication ?? "—", { numFmt: USD_FORMAT_4DP, align: "right" });
    put(ws, r, col + 3, card?.marketing ?? "—", { numFmt: USD_FORMAT_4DP, align: "right" });
  });

  const last = first + markets.length - 1;
  const total = last + 1;
  put(ws, total, 1, "Total");
  put(
    ws,
    total,
    4,
    formulaValue(`SUM(D${first}:D${last})`, markets.reduce((s, r) => s + r.billableCount, 0)),
    { numFmt: COUNT_FORMAT, align: "right" },
  );
  put(
    ws,
    total,
    5,
    formulaValue(`SUM(E${first}:E${last})`, markets.reduce((s, r) => s + r.freeCount, 0)),
    { numFmt: COUNT_FORMAT, align: "right" },
  );
  put(ws, total, 6, formulaValue(`SUM(F${first}:F${last})`, markets.length > 0 ? 1 : 0), {
    numFmt: SHARE_FORMAT,
    align: "right",
  });
  put(ws, total, 7, formulaValue(`SUM(${costCol}${first}:${costCol}${last})`, report.costToDate), {
    numFmt: primaryFormat(money, 2),
    align: "right",
  });
  if (costSecCol) {
    put(
      ws,
      total,
      8,
      formulaValue(`SUM(${costSecCol}${first}:${costSecCol}${last})`, money.secondaryValue(report.costToDate) ?? 0),
      { numFmt: money.secondaryFormat ?? undefined, align: "right" },
    );
  }
  const totalAvg = report.totals.billable > 0 ? report.costToDate / report.totals.billable : 0;
  put(
    ws,
    total,
    costSecCol ? 9 : 8,
    formulaValue(`IFERROR(${costCol}${total}/D${total},0)`, totalAvg),
    { numFmt: primaryFormat(money, 4), align: "right" },
  );
  totalRowStyle(ws, total, columnCount);

  return { first, last, total, topCount: Math.min(10, markets.length) };
}

function buildMarketCategorySheet(
  workbook: ExcelJS.Workbook,
  report: WhatsAppMonthlyCostReport,
  money: MoneyContext,
) {
  const hasSecondary = Boolean(money.secondaryLabel);
  const columns: TableColumn[] = [
    { header: "Recipient market", width: 24 },
    { header: "Category", width: 18, align: "left" },
    { header: "Billable", width: 11, align: "right", numFmt: COUNT_FORMAT },
    { header: "Free", width: 10, align: "right", numFmt: COUNT_FORMAT },
    { header: money.primaryLabel, width: 16, align: "right", numFmt: primaryFormat(money, 2) },
  ];
  if (hasSecondary) {
    columns.push({ header: money.secondaryLabel ?? "", width: 22, align: "right", numFmt: money.secondaryFormat ?? undefined });
  }
  columns.push({ header: "Share of total cost", width: 16, align: "right", numFmt: SHARE_FORMAT });
  columns.push({ header: "Average per billable", width: 18, align: "right", numFmt: primaryFormat(money, 4) });

  const ws = workbook.addWorksheet(SHEET_MARKET_CATEGORY, {
    views: [{ state: "frozen", ySplit: 4, showGridLines: false }],
    pageSetup: { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  const columnCount = columns.length;
  titleBlock(ws, "Market by message category", `${report.monthLabel} · Largest cost lines first`, columnCount);
  tableHeader(ws, 4, columns);

  const rows = report.byCountryCategory;
  const first = 5;
  if (rows.length === 0) {
    ws.mergeCells(first, 1, first, columnCount);
    put(ws, first, 1, "No market and category activity this month", { color: MUTED, align: "center" });
    return;
  }

  const costCol = letter(5);
  const costSecCol = hasSecondary ? letter(6) : null;
  rows.forEach((row, index) => {
    const r = first + index;
    const avg = row.billableCount > 0 ? row.cost / row.billableCount : 0;
    put(ws, r, 1, row.countryName, { bold: true });
    put(ws, r, 2, WHATSAPP_CATEGORY_META[row.category].label);
    put(ws, r, 3, row.billableCount, { numFmt: COUNT_FORMAT, align: "right" });
    put(ws, r, 4, row.freeCount, { numFmt: COUNT_FORMAT, align: "right" });
    put(ws, r, 5, row.cost, { numFmt: primaryFormat(money, 2), align: "right" });
    let col = 6;
    if (costSecCol) {
      put(ws, r, col, formulaValue(money.secondaryFormula(`${costCol}${r}`) ?? "0", money.secondaryValue(row.cost) ?? 0), {
        numFmt: money.secondaryFormat ?? undefined,
        align: "right",
      });
      col += 1;
    }
    put(ws, r, col, row.sharePct / 100, { numFmt: SHARE_FORMAT, align: "right" });
    put(ws, r, col + 1, formulaValue(`IFERROR(${costCol}${r}/C${r},0)`, avg), {
      numFmt: primaryFormat(money, 4),
      align: "right",
    });
  });

  const total = first + rows.length;
  put(ws, total, 1, "Total");
  put(
    ws,
    total,
    3,
    formulaValue(`SUM(C${first}:C${total - 1})`, rows.reduce((s, r) => s + r.billableCount, 0)),
    { numFmt: COUNT_FORMAT, align: "right" },
  );
  put(
    ws,
    total,
    4,
    formulaValue(`SUM(D${first}:D${total - 1})`, rows.reduce((s, r) => s + r.freeCount, 0)),
    { numFmt: COUNT_FORMAT, align: "right" },
  );
  put(ws, total, 5, formulaValue(`SUM(${costCol}${first}:${costCol}${total - 1})`, report.costToDate), {
    numFmt: primaryFormat(money, 2),
    align: "right",
  });
  if (costSecCol) {
    put(
      ws,
      total,
      6,
      formulaValue(`SUM(${costSecCol}${first}:${costSecCol}${total - 1})`, money.secondaryValue(report.costToDate) ?? 0),
      { numFmt: money.secondaryFormat ?? undefined, align: "right" },
    );
  }
  totalRowStyle(ws, total, columnCount);
}

function buildRateCardSheet(workbook: ExcelJS.Workbook, report: WhatsAppMonthlyCostReport, money: MoneyContext) {
  const ws = workbook.addWorksheet(SHEET_RATE_CARD, {
    views: [{ state: "frozen", ySplit: 4, showGridLines: false }],
    pageSetup: { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  const pkrHeaderSuffix = money.taxPct > 0 ? " (PKR incl. tax)" : " (PKR)";
  const columns: TableColumn[] = [
    { header: "Recipient market", width: 24 },
    { header: "Prefix", width: 14, align: "center" },
    { header: "Utility (USD)", width: 15, align: "right", numFmt: USD_FORMAT_4DP },
    { header: "Authentication (USD)", width: 20, align: "right", numFmt: USD_FORMAT_4DP },
    { header: "Marketing (USD)", width: 17, align: "right", numFmt: USD_FORMAT_4DP },
    { header: `Utility${pkrHeaderSuffix}`, width: 20, align: "right", numFmt: PKR_FORMAT },
    { header: `Authentication${pkrHeaderSuffix}`, width: 22, align: "right", numFmt: PKR_FORMAT },
    { header: `Marketing${pkrHeaderSuffix}`, width: 20, align: "right", numFmt: PKR_FORMAT },
  ];
  titleBlock(
    ws,
    "Meta rate card",
    `Published USD rates, effective ${report.rateCardEffectiveDate}`,
    columns.length,
    "PKR columns multiply the USD rate by the effective rate on the Summary sheet.",
  );
  tableHeader(ws, 4, columns);

  WHATSAPP_RATE_CARD_ROWS.forEach((row, index) => {
    const r = 5 + index;
    put(ws, r, 1, row.countryName, { bold: true });
    put(ws, r, 2, row.prefix, { align: "center", color: MUTED });
    put(ws, r, 3, row.utility, { numFmt: USD_FORMAT_4DP, align: "right" });
    put(ws, r, 4, row.authentication, { numFmt: USD_FORMAT_4DP, align: "right" });
    put(ws, r, 5, row.marketing, { numFmt: USD_FORMAT_4DP, align: "right" });
    put(ws, r, 6, formulaValue(`C${r}*${EFFECTIVE_REF}`, row.utility * money.effectiveRate), {
      numFmt: PKR_FORMAT,
      align: "right",
    });
    put(ws, r, 7, formulaValue(`D${r}*${EFFECTIVE_REF}`, row.authentication * money.effectiveRate), {
      numFmt: PKR_FORMAT,
      align: "right",
    });
    put(ws, r, 8, formulaValue(`E${r}*${EFFECTIVE_REF}`, row.marketing * money.effectiveRate), {
      numFmt: PKR_FORMAT,
      align: "right",
    });
  });
}

function buildChartsSheet(workbook: ExcelJS.Workbook) {
  const ws = workbook.addWorksheet(SHEET_CHARTS, { views: [{ showGridLines: false }] });
  for (let col = 1; col <= 18; col += 1) ws.getColumn(col).width = 12;
  ws.mergeCells("A1:R1");
  put(ws, 1, 1, "Charts", { size: 15, bold: true, color: FOREST });
  ws.getRow(1).height = 26;
  ws.mergeCells("A2:R2");
  put(ws, 2, 1, "Charts read the Daily, By category and By market sheets. Edit those tables and the charts update in Excel.", {
    size: 9,
    color: MUTED,
  });
}

function buildMethodologySheet(
  workbook: ExcelJS.Workbook,
  report: WhatsAppMonthlyCostReport,
  money: MoneyContext,
  meta: WhatsAppCostExportMeta,
) {
  const ws = workbook.addWorksheet(SHEET_METHOD, {
    views: [{ showGridLines: false }],
    pageSetup: { orientation: "portrait", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  ws.getColumn(1).width = 30;
  ws.getColumn(2).width = 100;
  ws.mergeCells("A1:B1");
  put(ws, 1, 1, "Methodology and notes", { size: 15, bold: true, color: FOREST });
  ws.getRow(1).height = 26;

  const sourceText =
    report.source === "meta_actual"
      ? "Live Meta billing. Charges come from Meta's pricing analytics for this WhatsApp Business Account."
      : report.source === "meta_volume_estimated"
        ? "Meta message volumes priced at the published rate card. Meta did not return actual charges."
        : "Estimated from ERP message activity (billing reminders, inbox replies, document sends and alerts), deduplicated and priced at the published rate card.";

  const rows: Array<[string, string]> = [
    ["Scope", `${meta.accountLabel}. ${report.accountSource === "own" ? "Usage of this company's own WhatsApp Business Account." : "Organization usage on the shared Amekit Sales and Collect WhatsApp number."}`],
    ["Cost source", sourceText],
    ["Billing currency", `${money.currency}${money.isUsd ? " (converted to PKR with the rate and tax above)" : ""}`],
    [
      "Exchange rate",
      `1 USD = PKR ${report.usdToPkrRate.toLocaleString("en-US", { maximumFractionDigits: 2 })} (${report.exchangeRateSource === "company" ? "company setting" : "platform default"}).`,
    ],
    [
      "International tax",
      money.isUsd
        ? `${report.intlTaxPct}% (${report.intlTaxSource === "company" ? "company setting" : "platform default"}). Added to PKR conversions because billing is in USD.`
        : "Not applied: the international transaction tax only applies when billing is in USD.",
    ],
    ["Time zone", "Asia/Karachi (PKT). Each message is assigned to the calendar day it was delivered or sent in PKT."],
    [
      "Billable vs free",
      "Messages Meta does not charge (free service window or free entry point) are counted as free and cost $0. Failed messages cost $0.",
    ],
    [
      "Free service allowance",
      `${FREE_SERVICE_MESSAGES_PER_MONTH.toLocaleString("en-US")} free service messages per month. Used this month: ${report.freeServiceAllowance.used.toLocaleString("en-US")}.`,
    ],
    [
      "Pending receipts",
      report.totals.unconfirmedSent > 0
        ? `${report.totals.unconfirmedSent.toLocaleString("en-US")} sent messages are still awaiting a delivery receipt. They are included at the published rate until confirmed.`
        : "No sent messages were awaiting a delivery receipt when this report was generated.",
    ],
    [
      "Month-end projection",
      report.isCurrentMonth
        ? "(Cost so far ÷ elapsed days) × total days in the month. Shown only for the current month, and it stabilizes as more days of traffic are recorded."
        : "Not applicable: this is a completed month.",
    ],
    [
      "Rate card",
      `Meta published USD rate card, effective ${report.rateCardEffectiveDate}. Used for ERP estimates and for market list rates.`,
    ],
    [
      "Exclusions",
      "Local taxes, VAT and bank charges are not included beyond the international transaction tax above. Meta Business Manager's monthly invoice remains the final billing record.",
    ],
    ["Generated", meta.generatedAt],
  ];

  let row = 3;
  tableHeader(ws, row, [
    { header: "Topic", width: 30, align: "left" },
    { header: "Detail", width: 100, align: "left" },
  ]);
  row += 1;
  for (const [topic, detail] of rows) {
    put(ws, row, 1, topic, { bold: true, wrap: true });
    put(ws, row, 2, detail, { wrap: true });
    ws.getRow(row).height = Math.max(20, Math.ceil(detail.length / 105) * 15 + 6);
    row += 1;
  }
}

/* ------------------------------------------------------------------ */
/* Charts                                                              */
/* ------------------------------------------------------------------ */

async function embedCharts(
  buffer: Buffer,
  report: WhatsAppMonthlyCostReport,
  money: MoneyContext,
  layouts: { daily: DailyLayout; category: CategoryLayout; market: MarketLayout },
): Promise<Buffer> {
  let out = buffer;
  const { daily, category, market } = layouts;
  // Daily sheet layout: H = cost, then cumulative (I, or J when a PKR/USD column is present).
  const costCol = "H";
  const cumCol = money.secondaryLabel ? "J" : "I";
  const chartSize = { width: 620, height: 300 };
  const numberFormat = "#,##0.00";

  if (daily.last >= daily.first) {
    out = Buffer.from(
      await addChart(out, {
        sheet: SHEET_CHARTS,
        type: "column",
        title: `Daily spend (${money.currency})`,
        categories: `'${SHEET_DAILY}'!$B$${daily.first}:$B$${daily.last}`,
        series: [{ name: "Daily cost", ref: `'${SHEET_DAILY}'!$${costCol}$${daily.first}:$${costCol}$${daily.last}`, color: CHART_FOREST }],
        anchor: { col: 0, row: 3 },
        ...chartSize,
        numberFormat,
        legend: false,
        xTitle: "Day of month",
      }),
    );
    out = Buffer.from(
      await addChart(out, {
        sheet: SHEET_CHARTS,
        type: "line",
        title: `Cumulative spend (${money.currency})`,
        categories: `'${SHEET_DAILY}'!$B$${daily.first}:$B$${daily.last}`,
        series: [{ name: "Cumulative cost", ref: `'${SHEET_DAILY}'!$${cumCol}$${daily.first}:$${cumCol}$${daily.last}`, color: CHART_VIOLET }],
        anchor: { col: 8, row: 3 },
        ...chartSize,
        numberFormat,
        legend: false,
        xTitle: "Day of month",
      }),
    );
  }

  if (market.topCount > 0) {
    const last = market.first + market.topCount - 1;
    out = Buffer.from(
      await addChart(out, {
        sheet: SHEET_CHARTS,
        type: "bar",
        horizontal: true,
        title: `Top markets by cost (${money.currency})`,
        categories: `'${SHEET_MARKET}'!$A$${market.first}:$A$${last}`,
        series: [{ name: "Cost", ref: `'${SHEET_MARKET}'!$G$${market.first}:$G$${last}`, color: CHART_FOREST }],
        anchor: { col: 0, row: 20 },
        ...chartSize,
        numberFormat,
        legend: false,
      }),
    );
  }

  if (report.totals.billable + report.totals.free > 0 && report.costToDate > 0 && category.last >= category.first) {
    out = Buffer.from(
      await addChart(out, {
        sheet: SHEET_CHARTS,
        type: "doughnut",
        title: "Cost share by category",
        categories: `'${SHEET_CATEGORY}'!$A$${category.first}:$A$${category.last}`,
        series: [{ name: "Cost", ref: `'${SHEET_CATEGORY}'!$F$${category.first}:$F$${category.last}` }],
        anchor: { col: 8, row: 20 },
        ...chartSize,
        legend: "r",
      }),
    );
  }

  return out;
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

/**
 * Plain-language findings for the Summary sheet. Pure function over the report so the
 * wording can be unit-tested without building a workbook.
 */
export function buildWhatsAppCostFindings(report: WhatsAppMonthlyCostReport): string[] {
  const money = moneyContext(report);
  const convert = (amount: number) =>
    convertCostAmounts(amount, report.currency, report.usdToPkrRate, money.taxPct);
  const fmt = (amount: number) => convert(amount).primaryFormatted;
  const fmtUnit = (amount: number) => (money.isUsd ? formatUsdUnitRate(amount) : fmt(amount));
  const plural = (n: number, word: string) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;
  const findings: string[] = [];

  const cost = report.costToDate;
  const billable = report.totals.billable;
  const scope = report.isCurrentMonth ? "So far this month" : `In ${report.monthLabel}`;

  if (billable === 0 && cost === 0) {
    findings.push(`${scope}, no billable WhatsApp messages were recorded.`);
  } else {
    const secondary = convert(cost).secondaryFormatted;
    const average = billable > 0 ? cost / billable : 0;
    findings.push(
      `${scope}, WhatsApp API spend is ${fmt(cost)}${secondary ? ` (${secondary})` : ""} across ${billable.toLocaleString("en-US")} billable messages, an average of ${fmtUnit(average)} each.`,
    );
  }

  const topCategory = [...report.byCategory].sort((a, b) => b.cost - a.cost)[0];
  if (topCategory && topCategory.cost > 0) {
    findings.push(`${topCategory.label} drives ${topCategory.sharePct}% of spend (${fmt(topCategory.cost)}).`);
  }
  const perMessage = report.byCategory
    .filter((row) => row.billableCount > 0)
    .map((row) => `${row.label} ${fmtUnit(row.cost / row.billableCount)}`);
  if (perMessage.length > 1) {
    findings.push(`Average cost per billable message by category: ${perMessage.join(" · ")}.`);
  }

  const topMarket = report.byCountry[0];
  if (topMarket && topMarket.cost > 0 && billable > 0) {
    const billableShare = Math.round((topMarket.billableCount / billable) * 100);
    findings.push(
      `${topMarket.countryName} is the largest market: ${topMarket.sharePct}% of spend and ${billableShare}% of billable messages.`,
    );
  }

  let peak: WhatsAppDailyCostPoint | undefined;
  for (const point of report.dailySeries) {
    if (point.isProjected) continue;
    if (!peak || (point.actualCost ?? 0) > (peak.actualCost ?? 0)) peak = point;
  }
  if (peak && (peak.actualCost ?? 0) > 0) {
    findings.push(
      `Busiest day was ${peak.label}: ${fmt(peak.actualCost ?? 0)} across ${peak.billableCount.toLocaleString("en-US")} billable messages.`,
    );
  }

  const elapsedDays = report.isCurrentMonth ? report.dayOfMonth : report.totalDaysInMonth;
  const activeDays = report.dailySeries.filter(
    (point) => !point.isProjected && point.billableCount + point.freeCount + point.failedCount > 0,
  ).length;
  if (elapsedDays > 0) {
    const quiet = elapsedDays - activeDays;
    findings.push(
      `Messages went out on ${plural(activeDays, "day")} of ${elapsedDays}${quiet > 0 ? `, with ${plural(quiet, "quiet day")}` : ""}.`,
    );
  }

  const previous = report.previousMonth;
  if (previous && previous.deltaPct !== null) {
    const delta = previous.deltaPct;
    const comparison =
      delta === 0 ? "flat against" : delta > 0 ? `up ${delta}% on` : `down ${Math.abs(delta)}% on`;
    const subject = report.isCurrentMonth
      ? `The projected month-end of ${fmt(report.projectedMonthTotal)}`
      : report.monthLabel;
    findings.push(`${subject} is ${comparison} ${previous.monthLabel} (${fmt(previous.totalCost)}).`);
  }

  const used = report.freeServiceAllowance.used;
  const limit = FREE_SERVICE_MESSAGES_PER_MONTH;
  findings.push(
    used >= limit
      ? `The ${limit.toLocaleString("en-US")} free service-message allowance is used up, so further service messages are billed.`
      : `${used.toLocaleString("en-US")} of ${limit.toLocaleString("en-US")} free service messages are used, leaving ${(limit - used).toLocaleString("en-US")} before service messages are billed.`,
  );

  if (report.totals.failed > 0) {
    findings.push(`${plural(report.totals.failed, "message")} failed to send. Failed sends are not charged.`);
  }
  if (report.totals.unconfirmedSent > 0) {
    findings.push(
      `${plural(report.totals.unconfirmedSent, "sent message")} still await a delivery receipt and are included at the published rate until confirmed.`,
    );
  }

  if (report.isCurrentMonth) {
    const remainingDays = report.totalDaysInMonth - report.dayOfMonth;
    if (remainingDays > 0 && report.dailyRunRate > 0) {
      findings.push(
        `At the current pace of ${fmtUnit(report.dailyRunRate)} per day, the remaining ${plural(remainingDays, "day")} add about ${fmt(report.projectedRemaining)}.`,
      );
    }
  }

  return findings;
}

export function describeWhatsAppCostScope(report: WhatsAppMonthlyCostReport): string {
  if (report.accountSource !== "own") return "Shared Amekit Sales and Collect WhatsApp · Organization usage";
  return [
    "Own WABA",
    report.displayPhoneNumber || undefined,
    report.wabaScope === "waba_wide" && report.source !== "erp_estimated" ? "All numbers on WABA" : undefined,
  ]
    .filter(Boolean)
    .join(" · ");
}

export async function buildWhatsAppCostWorkbook(
  report: WhatsAppMonthlyCostReport,
  meta: WhatsAppCostExportMeta,
): Promise<Buffer> {
  const imported = (await import("exceljs")) as typeof import("exceljs") & {
    default: typeof import("exceljs");
  };
  const workbook = new imported.default.Workbook();
  workbook.creator = "Amekit Sales and Collect";
  workbook.created = new Date();

  const money = moneyContext(report);
  buildSummarySheet(workbook, report, money, meta);
  const daily = buildDailySheet(workbook, report, money);
  const category = buildCategorySheet(workbook, report, money);
  const market = buildMarketSheet(workbook, report, money);
  buildMarketCategorySheet(workbook, report, money);
  buildRateCardSheet(workbook, report, money);
  buildChartsSheet(workbook);
  buildMethodologySheet(workbook, report, money, meta);

  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  return embedCharts(buffer, report, money, { daily, category, market });
}

/** Excel bytes (base64) plus a filename, ready for a server action response. */
export async function buildWhatsAppCostExportFile(
  report: WhatsAppMonthlyCostReport,
  companyName: string | null | undefined,
): Promise<{ base64: string; filename: string }> {
  const name = (companyName ?? "").trim() || "Company";
  const generatedAt =
    new Intl.DateTimeFormat("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Karachi",
    }).format(new Date()) + " PKT";
  const buffer = await buildWhatsAppCostWorkbook(report, {
    companyName: name,
    accountLabel: describeWhatsAppCostScope(report),
    generatedAt,
  });
  const short = name.replace(/\s+/g, "").slice(0, 24);
  return {
    base64: buffer.toString("base64"),
    filename: `${short}_WhatsAppApiCost_${report.month}.xlsx`,
  };
}
