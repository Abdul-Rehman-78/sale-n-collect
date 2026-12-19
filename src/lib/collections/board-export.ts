import type { ReceivableListRow } from "@/actions/collections";
import { escapeHtml } from "@/lib/document-email/escape";
import { boardColumnFor, boardColumnsFor, invoicesSentDateIso, isInvoicesSentColumn, isReceivableInvoiceSent } from "@/lib/collections/board";
import type { BoardLayout } from "@/lib/collections/board-layout";
import { daysOverdue } from "@/lib/collections/status";

export type BoardExportFormat = "xlsx" | "pdf";

export type BoardExportPeriod = "all" | "this_month" | "last_month" | "last_30" | "last_90" | "this_year" | "custom";

export const BOARD_EXPORT_PERIODS: { value: BoardExportPeriod; label: string }[] = [
  { value: "all", label: "Till now (all records)" },
  { value: "this_month", label: "This month" },
  { value: "last_month", label: "Last month" },
  { value: "last_30", label: "Last 30 days" },
  { value: "last_90", label: "Last 90 days" },
  { value: "this_year", label: "This year" },
  { value: "custom", label: "Custom range" },
];

export type BoardExportRange = { from: string | null; to: string | null; label: string };

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-11-24" → "24-Nov-2026". Anything else is returned as-is. */
export function displayIsoDate(iso: string | null | undefined): string {
  if (!iso || !ISO.test(iso)) return iso ?? "";
  return `${iso.slice(8, 10)}-${MONTHS[Number(iso.slice(5, 7)) - 1] ?? iso.slice(5, 7)}-${iso.slice(0, 4)}`;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Resolves a timeline choice to inclusive ISO bounds. Returns a message when the custom range is invalid. */
export function resolveBoardExportRange(
  period: BoardExportPeriod,
  custom: { from?: string; to?: string },
  todayIso: string,
): { ok: true; range: BoardExportRange } | { ok: false; message: string } {
  const year = Number(todayIso.slice(0, 4));
  const month = Number(todayIso.slice(5, 7));
  const range = (from: string | null, to: string | null, label: string) => ({ ok: true as const, range: { from, to, label } });

  switch (period) {
    case "all":
      return range(null, null, `Till now (all records, as of ${displayIsoDate(todayIso)})`);
    case "this_month":
      return range(`${year}-${pad(month)}-01`, todayIso, `This month (${displayIsoDate(`${year}-${pad(month)}-01`)} to ${displayIsoDate(todayIso)})`);
    case "last_month": {
      const prevYear = month === 1 ? year - 1 : year;
      const prevMonth = month === 1 ? 12 : month - 1;
      const from = `${prevYear}-${pad(prevMonth)}-01`;
      const to = `${prevYear}-${pad(prevMonth)}-${pad(lastDayOfMonth(prevYear, prevMonth))}`;
      return range(from, to, `Last month (${displayIsoDate(from)} to ${displayIsoDate(to)})`);
    }
    case "last_30":
      return range(addDays(todayIso, -29), todayIso, `Last 30 days (${displayIsoDate(addDays(todayIso, -29))} to ${displayIsoDate(todayIso)})`);
    case "last_90":
      return range(addDays(todayIso, -89), todayIso, `Last 90 days (${displayIsoDate(addDays(todayIso, -89))} to ${displayIsoDate(todayIso)})`);
    case "this_year":
      return range(`${year}-01-01`, todayIso, `This year (${displayIsoDate(`${year}-01-01`)} to ${displayIsoDate(todayIso)})`);
    case "custom": {
      const from = custom.from?.trim() ?? "";
      const to = custom.to?.trim() ?? "";
      if (!ISO.test(from) || !ISO.test(to)) return { ok: false, message: "Choose both a start and an end date." };
      if (from > to) return { ok: false, message: "The start date must be on or before the end date." };
      return range(from, to, `${displayIsoDate(from)} to ${displayIsoDate(to)}`);
    }
    default:
      return { ok: false, message: "Choose a timeline." };
  }
}

/** The date a receivable sits on the timeline: its invoice date, else its due date. */
function timelineDate(row: ReceivableListRow): string | null {
  const invoice = row.invoiceDate && ISO.test(row.invoiceDate) ? row.invoiceDate : null;
  if (invoice) return invoice;
  return row.dueDate && ISO.test(row.dueDate) ? row.dueDate : null;
}

export function rowInBoardRange(row: ReceivableListRow, range: BoardExportRange): boolean {
  if (!range.from && !range.to) return true;
  const date = timelineDate(row);
  if (!date) return false;
  if (range.from && date < range.from) return false;
  if (range.to && date > range.to) return false;
  return true;
}

export type BoardExportGroup = {
  key: string;
  label: string;
  rows: ReceivableListRow[];
  outstanding: number;
  amount: number;
  paid: number;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Receivables in the timeline, grouped in board column order. Rows that are not on the board
 * (written off, or bank credits not yet placed) are left out, matching what the user sees.
 */
export function groupBoardRows(rows: ReceivableListRow[], layout: BoardLayout, range: BoardExportRange): BoardExportGroup[] {
  const columns = boardColumnsFor(layout);
  const groups = new Map<string, BoardExportGroup>(
    columns.map((column) => [column.key, { key: column.key, label: column.label, rows: [], outstanding: 0, amount: 0, paid: 0 }]),
  );
  for (const row of rows) {
    if (!rowInBoardRange(row, range)) continue;
    const key = boardColumnFor(row, layout);
    const group = key ? groups.get(key) : undefined;
    if (!group) continue;
    group.rows.push(row);
    group.outstanding += row.outstanding;
    group.amount += row.amountTotal;
    group.paid += row.amountPaid;
  }
  for (const column of columns) {
    if (!isInvoicesSentColumn(column)) continue;
    const group = groups.get(column.key);
    if (!group) continue;
    for (const row of rows) {
      if (!rowInBoardRange(row, range) || !isReceivableInvoiceSent(row)) continue;
      group.rows.push(row);
      group.outstanding += row.outstanding;
      group.amount += row.amountTotal;
      group.paid += row.amountPaid;
    }
  }
  const out = columns.map((column) => groups.get(column.key)!).filter((group) => group.rows.length > 0);
  for (const group of out) {
    group.outstanding = round2(group.outstanding);
    group.amount = round2(group.amount);
    group.paid = round2(group.paid);
    if (isInvoicesSentColumn({ label: group.label })) {
      group.rows.sort((a, b) => (invoicesSentDateIso(b) ?? "").localeCompare(invoicesSentDateIso(a) ?? "") || a.partyName.localeCompare(b.partyName));
    } else {
      group.rows.sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || a.partyName.localeCompare(b.partyName));
    }
  }
  return out;
}

/** "Collection_Board_2026-11-24.xlsx": the board name plus the export date. */
export function boardExportFilename(format: BoardExportFormat, todayIso: string): string {
  return `Collection_Board_${todayIso}.${format}`;
}

const money = (n: number) => n.toLocaleString("en-PK", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export type BoardPdfMeta = {
  companyName: string;
  timelineLabel: string;
  generatedAt: string;
};

/** Self-contained A4 landscape HTML for the board PDF (no external assets, so rendering stays fast). */
export function buildBoardPdfHtml(groups: BoardExportGroup[], meta: BoardPdfMeta): string {
  const uniqueRows = [...new Map(groups.flatMap((g) => g.rows.map((r) => [r.id, r]))).values()];
  const totalCount = uniqueRows.length;
  const totalOutstanding = round2(uniqueRows.reduce((sum, r) => sum + r.outstanding, 0));
  const totalAmount = round2(uniqueRows.reduce((sum, r) => sum + r.amountTotal, 0));
  const totalPaid = round2(uniqueRows.reduce((sum, r) => sum + r.amountPaid, 0));

  const summaryRows = groups
    .map(
      (g) =>
        `<tr><td>${escapeHtml(g.label)}</td><td class="n">${g.rows.length}</td><td class="n">${money(g.amount)}</td><td class="n">${money(g.paid)}</td><td class="n">${money(g.outstanding)}</td></tr>`,
    )
    .join("");

  const sections = groups
    .map((g) => {
      const body = g.rows
        .map((r) => {
          const late = r.overdue ? daysOverdue(r.dueDate) : 0;
          return `<tr><td>${escapeHtml(r.referenceNo)}</td><td>${escapeHtml(r.partyName)}</td><td>${displayIsoDate(r.invoiceDate)}</td><td>${displayIsoDate(r.dueDate)}</td><td class="n${late ? " late" : ""}">${late || ""}</td><td class="n">${money(r.amountTotal)}</td><td class="n">${money(r.amountPaid)}</td><td class="n b">${money(r.outstanding)}</td></tr>`;
        })
        .join("");
      const headingTotals = isInvoicesSentColumn({ label: g.label })
        ? `Total Rs ${money(g.amount)} · Outstanding Rs ${money(g.outstanding)}`
        : `Outstanding Rs ${money(g.outstanding)}`;
      return `<section><h2>${escapeHtml(g.label)} <span>${g.rows.length} · ${headingTotals}</span></h2>
<table><thead><tr><th>Reference</th><th>Party</th><th>Invoice date</th><th>Due date</th><th class="n">Days overdue</th><th class="n">Amount</th><th class="n">Paid</th><th class="n">Outstanding</th></tr></thead><tbody>${body}</tbody></table></section>`;
    })
    .join("");

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Collection Board</title><style>
@page { size: A4 landscape; margin: 12mm; }
* { box-sizing: border-box; }
body { margin: 0; font-family: Inter, "Segoe UI", Helvetica, Arial, sans-serif; font-size: 9pt; color: #1b1f1c; }
h1 { margin: 0; font-size: 18pt; color: #1e4d3b; }
.meta { margin: 3mm 0 5mm; color: #555; font-size: 8.5pt; line-height: 1.5; }
h2 { margin: 6mm 0 2mm; font-size: 11pt; color: #1e4d3b; break-after: avoid; }
h2 span { font-size: 8.5pt; font-weight: 400; color: #555; margin-left: 2mm; }
table { width: 100%; border-collapse: collapse; }
thead { display: table-header-group; }
th { background: #1e4d3b; color: #fff; text-align: left; font-size: 8pt; padding: 1.6mm 2mm; }
td { padding: 1.4mm 2mm; border-bottom: .2mm solid #d9ded8; font-size: 8.5pt; }
tr { break-inside: avoid; }
tbody tr:nth-child(even) td { background: #f5f7f4; }
.n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.b { font-weight: 700; }
.late { color: #b42318; font-weight: 700; }
tfoot td { font-weight: 700; border-top: .3mm solid #1e4d3b; border-bottom: .3mm double #1e4d3b; }
</style></head><body>
<h1>Collection Board</h1>
<div class="meta"><strong>${escapeHtml(meta.companyName)}</strong><br>Timeline: ${escapeHtml(meta.timelineLabel)} (by invoice date)<br>Generated: ${escapeHtml(meta.generatedAt)}</div>
<h2>Summary <span>${totalCount} receivable${totalCount === 1 ? "" : "s"}</span></h2>
<table><thead><tr><th>Stage</th><th class="n">Records</th><th class="n">Amount</th><th class="n">Paid</th><th class="n">Outstanding</th></tr></thead><tbody>${summaryRows}</tbody>
<tfoot><tr><td>Total</td><td class="n">${totalCount}</td><td class="n">${money(totalAmount)}</td><td class="n">${money(totalPaid)}</td><td class="n">${money(totalOutstanding)}</td></tr></tfoot></table>
${sections}
</body></html>`;
}
