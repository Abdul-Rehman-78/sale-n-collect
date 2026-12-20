import "server-only";

import type ExcelJS from "exceljs";
import type { BusinessReportModel } from "@/lib/analytics/business-report-model";
import {
  embedBusinessReportExcelCharts,
  writeTrendTables,
} from "@/lib/reports/business-report-excel-charts";

function headerRow(sheet: ExcelJS.Worksheet, labels: string[]) {
  const row = sheet.addRow(labels);
  row.font = { bold: true };
  row.commit();
}

export async function buildBusinessReportExcel(model: BusinessReportModel): Promise<Buffer> {
  const imported = (await import("exceljs")) as typeof import("exceljs") & {
    default: typeof import("exceljs");
  };
  const workbook = new imported.default.Workbook();
  workbook.creator = "Amekit Sales and Collect";
  workbook.created = new Date();

  const summary = workbook.addWorksheet("Summary");
  summary.addRow(["Business analysis report"]);
  summary.addRow(["Company", model.meta.companyName]);
  if (model.meta.companyNtn) summary.addRow(["NTN", model.meta.companyNtn]);
  summary.addRow(["Period", model.meta.period.label]);
  summary.addRow(["From", model.meta.period.from]);
  summary.addRow(["To", model.meta.period.to]);
  summary.addRow(["Generated (PKT)", model.meta.generatedAtPkt]);
  if (model.meta.fbrEnvironmentNote) summary.addRow(["FBR", model.meta.fbrEnvironmentNote]);
  summary.addRow([]);
  summary.addRow(["Executive summary", model.executive.highlights.summary]);
  for (const bullet of model.executive.highlights.bullets) {
    summary.addRow(["", bullet.text]);
  }
  if (model.executive.ai) {
    summary.addRow([]);
    summary.addRow(["AI executive summary", model.executive.ai.executiveSummary]);
    for (const h of model.executive.ai.highlights) summary.addRow(["Highlight", h]);
    for (const r of model.executive.ai.risks) summary.addRow(["Risk", r]);
    for (const a of model.executive.ai.recommendedActions) summary.addRow(["Action", a]);
  }
  if (model.executive.periodDeltas.length) {
    summary.addRow([]);
    headerRow(summary, ["Metric", "Current", "Previous", "Change %"]);
    for (const d of model.executive.periodDeltas) {
      summary.addRow([d.metric, d.current, d.previous ?? "", d.changePct ?? ""]);
    }
  }
  summary.addRow([]);
  summary.addRow([
    "Charts",
    "Native Excel charts are on the Charts sheet (data on Trends). The PDF export includes the same metrics as graphics.",
  ]);
  summary.addRow([]);
  summary.addRow(["Disclaimer", model.meta.disclaimer]);

  if (model.sales) {
    const sales = workbook.addWorksheet("Sales");
    sales.addRow(["Gross posted sales", model.sales.grossPosted]);
    sales.addRow(["Invoice count", model.sales.invoiceCount]);
    sales.addRow(["Average invoice", model.sales.averageInvoice]);
    sales.addRow(["Returns (count)", model.sales.returnsCount]);
    sales.addRow(["Returns (value)", model.sales.returnsValue]);
    sales.addRow(["Draft invoices (snapshot)", model.sales.draftCountSnapshot]);
    sales.addRow([]);
    headerRow(sales, ["Customer", "Amount (PKR)"]);
    for (const row of model.sales.topCustomers) {
      sales.addRow([row.name, row.amount]);
    }
    sales.addRow([]);
    headerRow(sales, ["Item / line", "Amount (PKR)"]);
    for (const row of model.sales.topItems) {
      sales.addRow([row.description, row.amount]);
    }
  }

  if (model.fbr) {
    const fbr = workbook.addWorksheet("FBR");
    fbr.addRow(["Fiscalization rate (%)", model.fbr.fiscalizationRate]);
    fbr.addRow(["Fiscalized / eligible", `${model.fbr.fiscalizedCount} / ${model.fbr.eligiblePosted}`]);
    fbr.addRow(["Failed in period", model.fbr.failedPeriod]);
    fbr.addRow(["Output tax (fiscalized)", model.fbr.outputTax]);
    fbr.addRow(["Open backlog (all-time)", model.fbr.openQueue.backlogAll]);
    fbr.addRow(["Failed open (all-time)", model.fbr.openQueue.failedOpen]);
    fbr.addRow(["Awaiting IRN (all-time)", model.fbr.openQueue.awaitingFiscalization]);
    fbr.addRow([]);
    headerRow(fbr, ["PRAL code", "Count", "Hint", "Sample message"]);
    for (const row of model.fbr.topErrors) {
      fbr.addRow([row.code, row.count, row.hint ?? "", row.sampleMessage]);
    }
    fbr.addRow([]);
    headerRow(fbr, ["Invoice", "Date", "Customer", "Status", "FBR", "IRN", "Total", "Tax"]);
    for (const row of model.fbr.appendix) {
      fbr.addRow([
        row.number,
        row.date,
        row.customer,
        row.status,
        row.fbrStatus,
        row.irn,
        row.grandTotal,
        row.taxAmount,
      ]);
    }
  }

  if (model.purchases) {
    const purchases = workbook.addWorksheet("Purchases");
    purchases.addRow(["Net PI spend", model.purchases.netPiSpend]);
    purchases.addRow(["PO count (posted)", model.purchases.poCount]);
    purchases.addRow(["PO committed", model.purchases.poCommitted]);
    purchases.addRow(["GRN count", model.purchases.grnCount]);
    purchases.addRow(["Open POs", model.purchases.openPoCount]);
    purchases.addRow(["Open PO value", model.purchases.openPoValue]);
    purchases.addRow(["GRN without PI", model.purchases.grnWithoutPi]);
    purchases.addRow(["Direct PI %", model.purchases.directPiPct]);
    purchases.addRow([]);
    headerRow(purchases, ["Vendor", "Net spend (PKR)"]);
    for (const row of model.purchases.topVendors) {
      purchases.addRow([row.name, row.spend]);
    }
    purchases.addRow([]);
    headerRow(purchases, ["PO", "Vendor", "Date", "Age days", "Value"]);
    for (const row of model.purchases.openPos) {
      purchases.addRow([row.number, row.vendor, row.date, row.ageDays, row.value]);
    }
  }

  const trendRanges = writeTrendTables(workbook, model);

  let buffer: Buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  const hasCharts =
    trendRanges.revenue ||
    trendRanges.poPi ||
    trendRanges.taxMix ||
    trendRanges.fbrMix;
  if (hasCharts) {
    buffer = Buffer.from(await embedBusinessReportExcelCharts(buffer, trendRanges, model));
  }

  return buffer;
}
