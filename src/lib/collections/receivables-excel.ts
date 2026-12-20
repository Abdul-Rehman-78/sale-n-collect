import type ExcelJS from "exceljs";
import type { ReceivableListRow } from "@/actions/collections";
import { AGEING_LABELS, type ReceivablesFilter } from "@/lib/collections/receivable-filters";
import { daysOverdue, RECEIVABLE_STATUSES } from "@/lib/collections/status";
import { formatDisplayPhone } from "@/lib/phone";

const FOREST = "FF1E4D3B";
const BAND = "FFF5F7F4";
const BORDER = "FFD9DED8";
const AMOUNT_FORMAT = "#,##0.00";
const DATE_FORMAT = "dd-mmm-yyyy";

const STATUS_LABEL = new Map<string, string>(RECEIVABLE_STATUSES.map((s) => [s.key, s.label]));
const PARTY_LABEL: Record<string, string> = { company: "Company", employee: "Employee", individual: "Individual" };

export type ReceivablesExportScope = "all" | "selected";

export type ReceivablesExportMeta = {
  companyName: string;
  scope: ReceivablesExportScope;
  filter: ReceivablesFilter;
  /** Ready-to-print label such as "Asia/Karachi" timestamp. */
  generatedAt: string;
  /** Overrides for other exports built on this sheet (the Collection Board). */
  title?: string;
  sheetName?: string;
  scopeLabel?: string;
  filterLabel?: string;
  /** Adds a Stage column when set. */
  stageOf?: (row: ReceivableListRow) => string;
  /** Adds a Summary sheet (one line per stage) in front of the data sheet. */
  /** One data sheet per entry (the board's columns). Replaces the single data sheet. */
  stageSheets?: { label: string; rows: ReceivableListRow[]; scopeLabel?: string }[];
  summary?: { label: string; count: number; amount: number; paid: number; outstanding: number }[];
};

/** Human-readable summary of the active list filters, for the sheet header. */
export function describeReceivablesFilter(filter: ReceivablesFilter): string {
  const parts: string[] = [];
  if (filter.q?.trim()) parts.push(`Search: ${filter.q.trim()}`);
  if (filter.awaitingPaymentOnly) parts.push("Awaiting payment");
  else if (filter.statuses?.length) parts.push(`Status: ${filter.statuses.map((s) => STATUS_LABEL.get(s) ?? s).join(", ")}`);
  if (filter.openOnly) parts.push("Open balances");
  if (filter.overdueOnly) parts.push("Overdue only");
  if (filter.partyType) parts.push(`Party type: ${PARTY_LABEL[filter.partyType] ?? filter.partyType}`);
  if (filter.ageing) parts.push(`Ageing: ${AGEING_LABELS[filter.ageing]}`);
  if (filter.from) parts.push(`Due from ${filter.from}`);
  if (filter.to) parts.push(`Due to ${filter.to}`);
  return parts.length ? parts.join(" · ") : "None (all records)";
}

/** "2026-11-13" becomes a UTC-noon Date so spreadsheet apps never shift the day. */
function isoDate(value: string | null): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  return new Date(`${value}T12:00:00Z`);
}

function lastSentText(row: ReceivableListRow): string {
  if (!row.lastDispatch) return "Not sent";
  const channel = row.lastDispatch.channel === "whatsapp" ? "WhatsApp" : row.lastDispatch.channel === "email" ? "Email" : row.lastDispatch.channel;
  const sent = new Date(row.lastDispatch.sentAt);
  if (Number.isNaN(sent.getTime())) return channel;
  const when = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Karachi" }).format(sent);
  return `${channel}, ${when}`;
}

type Column = {
  header: string;
  width: number;
  key: string;
  numFmt?: string;
  align?: ExcelJS.Alignment["horizontal"];
  value: (row: ReceivableListRow) => string | number | Date | null;
  /** Numeric columns that get a SUM in the totals row. */
  total?: (row: ReceivableListRow) => number;
};

const COLUMNS: Column[] = [
  { header: "Reference", width: 14, key: "ref", value: (r) => r.referenceNo },
  { header: "Party", width: 30, key: "party", value: (r) => r.partyName },
  { header: "Party type", width: 13, key: "type", value: (r) => PARTY_LABEL[r.partyType] ?? r.partyType },
  { header: "Contact person", width: 22, key: "contact", value: (r) => r.contactName || null },
  { header: "Email", width: 28, key: "email", value: (r) => r.contactEmail || null },
  { header: "WhatsApp", width: 17, key: "phone", value: (r) => (r.contactPhone ? formatDisplayPhone(r.contactPhone) : null) },
  { header: "CNIC / NTN", width: 17, key: "tax", value: (r) => r.taxId || null },
  { header: "Service provided", width: 36, key: "service", value: (r) => r.description || null },
  { header: "Invoice date", width: 13, key: "invoiceDate", numFmt: DATE_FORMAT, align: "center", value: (r) => isoDate(r.invoiceDate) },
  { header: "Due date", width: 13, key: "dueDate", numFmt: DATE_FORMAT, align: "center", value: (r) => isoDate(r.dueDate) },
  { header: "Status", width: 14, key: "status", value: (r) => STATUS_LABEL.get(r.status) ?? r.status },
  { header: "Billing", width: 11, key: "billing", align: "center", value: (r) => (r.cadence === "monthly" ? "Monthly" : "One-time") },
  { header: "Days overdue", width: 12, key: "overdueDays", numFmt: "#,##0", align: "center", value: (r) => (r.overdue ? daysOverdue(r.dueDate) : 0) },
  { header: "Invoices", width: 10, key: "invoices", numFmt: "#,##0", align: "center", value: (r) => r.invoiceCount },
  { header: "Amount (PKR)", width: 16, key: "amount", numFmt: AMOUNT_FORMAT, align: "right", value: (r) => r.amountTotal, total: (r) => r.amountTotal },
  { header: "Paid (PKR)", width: 16, key: "paid", numFmt: AMOUNT_FORMAT, align: "right", value: (r) => r.amountPaid, total: (r) => r.amountPaid },
  { header: "Outstanding (PKR)", width: 18, key: "outstanding", numFmt: AMOUNT_FORMAT, align: "right", value: (r) => r.outstanding, total: (r) => r.outstanding },
  { header: "Last sent", width: 22, key: "lastSent", value: (r) => lastSentText(r) },
  { header: "Assigned to", width: 18, key: "assigned", value: (r) => r.assignedToName || null },
];

const LETTER = (index: number) => {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
};

function addSummarySheet(workbook: ExcelJS.Workbook, meta: ReceivablesExportMeta) {
  const rows = meta.summary ?? [];
  const sheet = workbook.addWorksheet("Summary", { views: [{ showGridLines: false }] });
  sheet.columns = [{ width: 26 }, { width: 12 }, { width: 18 }, { width: 18 }, { width: 18 }];
  sheet.mergeCells("A1:E1");
  sheet.getCell("A1").value = meta.title ?? "Summary";
  sheet.getCell("A1").font = { bold: true, size: 16, color: { argb: FOREST } };
  sheet.getRow(1).height = 26;
  sheet.mergeCells("A2:E2");
  sheet.getCell("A2").value = meta.companyName;
  sheet.getCell("A2").font = { bold: true, size: 12 };
  sheet.mergeCells("A3:E3");
  sheet.getCell("A3").value = `Timeline: ${meta.scopeLabel ?? ""}`;
  sheet.mergeCells("A4:E4");
  sheet.getCell("A4").value = `Generated: ${meta.generatedAt}`;
  for (const addr of ["A3", "A4"]) sheet.getCell(addr).font = { size: 10, color: { argb: "FF555555" } };

  const headers = ["Stage", "Records", "Amount (PKR)", "Paid (PKR)", "Outstanding (PKR)"];
  const head = sheet.getRow(6);
  headers.forEach((text, i) => {
    const cell = head.getCell(i + 1);
    cell.value = text;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: FOREST } };
    cell.alignment = { vertical: "middle", horizontal: i === 0 ? "left" : "right" };
  });
  head.height = 24;
  rows.forEach((row, index) => {
    const r = sheet.getRow(7 + index);
    [row.label, row.count, row.amount, row.paid, row.outstanding].forEach((value, i) => {
      const cell = r.getCell(i + 1);
      cell.value = value;
      cell.font = { size: 10 };
      cell.alignment = { horizontal: i === 0 ? "left" : "right" };
      if (i >= 2) cell.numFmt = AMOUNT_FORMAT;
      if (i === 1) cell.numFmt = "#,##0";
      cell.border = { bottom: { style: "thin", color: { argb: BORDER } } };
      if (index % 2 === 1) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BAND } };
    });
  });
  const first = 7;
  const last = 7 + Math.max(rows.length, 1) - 1;
  const total = sheet.getRow(7 + rows.length);
  total.getCell(1).value = "Total";
  (["B", "C", "D", "E"] as const).forEach((letter, i) => {
    const cell = total.getCell(i + 2);
    const sum = rows.reduce((acc, row) => acc + [row.count, row.amount, row.paid, row.outstanding][i]!, 0);
    cell.value = { formula: `SUM(${letter}${first}:${letter}${last})`, result: Math.round(sum * 100) / 100 };
    cell.numFmt = i === 0 ? "#,##0" : AMOUNT_FORMAT;
    cell.alignment = { horizontal: "right" };
  });
  for (let c = 1; c <= 5; c++) {
    const cell = total.getCell(c);
    cell.font = { bold: true, size: 10 };
    cell.border = { top: { style: "thin", color: { argb: FOREST } }, bottom: { style: "double", color: { argb: FOREST } } };
  }
}

/**
 * Pending Cash List export. Rows are already filtered and sorted by the caller;
 * this function only lays them out. Totals use live SUM formulas with cached results.
 */
export async function buildReceivablesExcel(rows: ReceivableListRow[], meta: ReceivablesExportMeta): Promise<Buffer> {
  const imported = (await import("exceljs")) as typeof import("exceljs") & { default: typeof import("exceljs") };
  const workbook = new imported.default.Workbook();
  workbook.creator = "Amekit Sales and Collect";
  workbook.created = new Date();

  const columns: Column[] = meta.stageOf
    ? [COLUMNS[0]!, { header: "Stage", width: 18, key: "stage", value: (r) => meta.stageOf?.(r) ?? null }, ...COLUMNS.slice(1)]
    : COLUMNS;
  if (meta.summary) addSummarySheet(workbook, meta);
  if (meta.stageSheets) {
    const used = new Set<string>(["summary"]);
    for (const stage of meta.stageSheets) {
      addDataSheet(workbook, columns, stage.rows, {
        ...meta,
        title: `${meta.title ?? "Report"} · ${stage.label}`,
        scopeLabel: stage.scopeLabel ?? meta.scopeLabel,
      }, uniqueSheetName(stage.label, used));
    }
  } else {
    addDataSheet(workbook, columns, rows, meta, meta.sheetName ?? "Pending Cash");
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

/** Excel sheet names: at most 31 characters, none of  / ? * : [ ], and unique ignoring case. */
function uniqueSheetName(label: string, used: Set<string>): string {
  const base = label.replace(/[\\/?*:[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 31) || "Sheet";
  let name = base;
  for (let n = 2; used.has(name.toLowerCase()); n++) {
    const suffix = ` (${n})`;
    name = base.slice(0, 31 - suffix.length) + suffix;
  }
  used.add(name.toLowerCase());
  return name;
}

function addDataSheet(
  workbook: ExcelJS.Workbook,
  columns: Column[],
  rows: ReceivableListRow[],
  meta: ReceivablesExportMeta,
  sheetName: string,
) {
  const sheet = workbook.addWorksheet(sheetName, {
    views: [{ state: "frozen", ySplit: 7, showGridLines: false }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
  });
  const lastCol = LETTER(columns.length - 1);
  sheet.columns = columns.map((c) => ({ key: c.key, width: c.width }));

  // Title block
  sheet.mergeCells(`A1:${lastCol}1`);
  const title = sheet.getCell("A1");
  title.value = meta.title ?? "Pending Cash List";
  title.font = { bold: true, size: 16, color: { argb: FOREST } };
  sheet.getRow(1).height = 26;

  sheet.mergeCells(`A2:${lastCol}2`);
  sheet.getCell("A2").value = meta.companyName;
  sheet.getCell("A2").font = { bold: true, size: 12 };

  const scopeText = meta.scope === "selected"
    ? `Selected records (${rows.length})`
    : `All filtered records (${rows.length})`;
  sheet.mergeCells(`A3:${lastCol}3`);
  sheet.getCell("A3").value = `Scope: ${meta.scopeLabel ?? scopeText}`;
  sheet.mergeCells(`A4:${lastCol}4`);
  sheet.getCell("A4").value = meta.filterLabel ?? `Filters: ${describeReceivablesFilter(meta.filter)}`;
  sheet.mergeCells(`A5:${lastCol}5`);
  sheet.getCell("A5").value = `Generated: ${meta.generatedAt}`;
  for (const addr of ["A3", "A4", "A5"]) {
    sheet.getCell(addr).font = { size: 10, color: { argb: "FF555555" } };
  }
  sheet.getRow(6).height = 8;

  // Header row (row 7)
  const headerRow = sheet.getRow(7);
  columns.forEach((col, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = col.header;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: FOREST } };
    cell.alignment = { vertical: "middle", horizontal: col.align === "right" ? "right" : col.align ?? "left", wrapText: true };
    cell.border = { bottom: { style: "thin", color: { argb: FOREST } } };
  });
  headerRow.height = 30;

  // Data rows
  const firstData = 8;
  rows.forEach((row, index) => {
    const excelRow = sheet.getRow(firstData + index);
    columns.forEach((col, i) => {
      const cell = excelRow.getCell(i + 1);
      const value = col.value(row);
      cell.value = value === null || value === "" ? null : value;
      cell.font = { size: 10 };
      cell.alignment = { vertical: "middle", horizontal: col.align ?? "left", wrapText: col.key === "service" };
      if (col.numFmt) cell.numFmt = col.numFmt;
      cell.border = { bottom: { style: "thin", color: { argb: BORDER } } };
      if (index % 2 === 1) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BAND } };
      if (col.key === "overdueDays" && row.overdue) cell.font = { size: 10, bold: true, color: { argb: "FFB42318" } };
      if (col.key === "outstanding" && row.outstanding > 0.005) cell.font = { size: 10, bold: true };
    });
  });

  // Totals row
  const lastData = firstData + Math.max(rows.length, 1) - 1;
  const totalRowIndex = firstData + rows.length;
  const totalRow = sheet.getRow(totalRowIndex);
  columns.forEach((col, i) => {
    const cell = totalRow.getCell(i + 1);
    cell.font = { bold: true, size: 10 };
    cell.border = { top: { style: "thin", color: { argb: FOREST } }, bottom: { style: "double", color: { argb: FOREST } } };
    if (i === 0) cell.value = `Total (${rows.length})`;
    if (col.total && rows.length) {
      const letter = LETTER(i);
      const sum = rows.reduce((acc, r) => acc + (col.total?.(r) ?? 0), 0);
      cell.value = { formula: `SUM(${letter}${firstData}:${letter}${lastData})`, result: Math.round(sum * 100) / 100 };
      cell.numFmt = AMOUNT_FORMAT;
      cell.alignment = { horizontal: "right", vertical: "middle" };
    }
  });

  // Filter buttons on the header so the file can be sliced further in Excel.
  sheet.autoFilter = { from: { row: 7, column: 1 }, to: { row: 7, column: columns.length } };
}
