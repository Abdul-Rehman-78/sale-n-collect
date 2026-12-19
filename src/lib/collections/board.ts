import type { ReceivableListRow } from "@/actions/collections";
import type { ReceivableStatus } from "@/types/database";
import { isExceptionStatus, transitionDenial } from "@/lib/collections/transition-policy";
import { isBackwardMove, outstandingOf, RECEIVABLE_STATUSES } from "./status";
import { customColumnColor, defaultBoardLayout, isCustomColumnKey, type BoardLayout } from "./board-layout";
import { ATTENTION_COLUMN_KEY, ATTENTION_COLUMN_LABEL, needsAttention } from "./attention";
import { BACKUP_BILL_TEMPLATE_ID, RENTAL_BILL_TEMPLATE_ID, templateForNewBill } from "@/lib/invoice-templates/utility-bill/config";

/** Board lane for `Receivable.cadence = monthly`. Not a receivable status. */
export const BOARD_MONTHLY_COLUMN = "monthly" as const;

/** Board lane for receivables generated from Monthly Recurring Invoicing (`Receivable.source = "recurring"`). */
export const BOARD_RECURRING_COLUMN = "recurring" as const;

/** Board lane for receivables created from bank statement credits (`Receivable.source = "bank_statement"`). */
export const BOARD_BANK_STATEMENT_COLUMN = "bank_statement" as const;

/** `Receivable.boardStage` value for a bank credit moved into the Paid column. */
export const BANK_PAID_STAGE = "paid" as const;

/** A status, "monthly", or the key of a custom column (c_xxxx). */
export type BoardColumnKey = string;

export type BoardColumnConfig = {
  key: BoardColumnKey;
  label: string;
  color: string;
  description: string;
};

/** Computed lane for linked receivables with missing email, WhatsApp phone or due date. Always leftmost. */
export const BOARD_ATTENTION_COLUMN: BoardColumnConfig = {
  key: ATTENTION_COLUMN_KEY,
  label: ATTENTION_COLUMN_LABEL,
  color: "#B45309",
  description: "Missing email, WhatsApp phone or due date",
};

/** Status columns, with Written Off swapped for Monthly. Written-off rows stay in the database. */
export const BOARD_COLUMNS: readonly BoardColumnConfig[] = [
  BOARD_ATTENTION_COLUMN,
  ...RECEIVABLE_STATUSES.filter((status) => status.key !== "written_off").map((status) => ({
    key: status.key as Exclude<ReceivableStatus, "written_off">,
    label: status.label,
    color: status.color,
    description: status.description,
  })),
  {
    key: BOARD_MONTHLY_COLUMN,
    label: "Monthly",
    color: "#0F766E",
    description: "On the monthly billing list",
  },
  {
    key: BOARD_RECURRING_COLUMN,
    label: "Recurring Invoices",
    color: "#7C3AED",
    description: "Generated from monthly recurring billing plans",
  },
  {
    key: BOARD_BANK_STATEMENT_COLUMN,
    label: "Bank statement",
    color: "#1D4ED8",
    description: "Bank credits that matched no open receivable",
  },
];

const BUILTIN_BY_KEY = new Map<string, BoardColumnConfig>(BOARD_COLUMNS.map((column) => [column.key, column]));
export const BOARD_DEFAULT_LABELS: Record<string, string> = Object.fromEntries(BOARD_COLUMNS.map((column) => [column.key, column.label]));
export const DEFAULT_BOARD_LAYOUT: BoardLayout = defaultBoardLayout(BOARD_DEFAULT_LABELS);

/**
 * The built-in bank statement lane stays off the board. The company's "Bank statements" column is a normal custom
 * column: it shows when visible and holds the receivables moved into it.
 */
export function isBankStatementsLane(column: { key: string }): boolean {
  return column.key === BOARD_BANK_STATEMENT_COLUMN;
}

/** The columns shown, in the company's order and with the company's names. Hidden columns are left out. */
export function boardColumnsFor(layout: BoardLayout = DEFAULT_BOARD_LAYOUT): BoardColumnConfig[] {
  const columns: BoardColumnConfig[] = [];
  for (const entry of layout.columns) {
    if (entry.hidden || isBankStatementsLane(entry)) continue;
    const builtIn = BUILTIN_BY_KEY.get(entry.key);
    columns.push(builtIn
      ? { ...builtIn, label: entry.label }
      : { key: entry.key, label: entry.label, color: customColumnColor(entry.key), description: "Custom column" });
  }
  return columns;
}

export function isBoardColumn(value: string, layout: BoardLayout = DEFAULT_BOARD_LAYOUT): boolean {
  return boardColumnsFor(layout).some((column) => column.key === value);
}

export function boardColumnConfig(key: BoardColumnKey, layout: BoardLayout = DEFAULT_BOARD_LAYOUT): BoardColumnConfig {
  const columns = boardColumnsFor(layout);
  return columns.find((column) => column.key === key) ?? BUILTIN_BY_KEY.get(key) ?? columns[0] ?? BOARD_COLUMNS[0];
}

type BoardRowLike = {
  status: ReceivableStatus;
  outstanding?: number;
  cadence?: "once" | "monthly" | null;
  boardStage?: string | null;
  source?: string | null;
  sourceDocumentId?: string | null;
  recurringPlanId?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  dueDate?: string | null;
};

/** The Attention needed lane is shown only when the company has not hidden it. */
function attentionColumnShown(layout: BoardLayout) {
  return layout.columns.some((column) => column.key === ATTENTION_COLUMN_KEY && !column.hidden);
}

/** The custom column a receivable sits in, when that column exists and is shown. */
export function activeCustomColumn(row: BoardRowLike, layout: BoardLayout = DEFAULT_BOARD_LAYOUT): string | null {
  const stage = row.boardStage;
  if (!stage || !isCustomColumnKey(stage)) return null;
  return layout.columns.some(
    (column) => column.key === stage && !column.hidden && !isBankStatementsLane(column) && !isInvoicesSentColumn(column),
  )
    ? stage
    : null;
}

/**
 * Monthly cadence wins, then a custom column, then the status column. A receivable whose own column is hidden
 * is shown in the closest shown column, looking back first. Written-off receivables have no board column.
 */
export function boardColumnFor(row: BoardRowLike, layout: BoardLayout = DEFAULT_BOARD_LAYOUT): BoardColumnKey | null {
  if (row.status === "written_off") return null;
  // Bank statement receivables show on the board only after they are moved: into a custom column, or into Paid.
  const bankPlaced = isCustomColumnKey(row.boardStage ?? "") || row.boardStage === BANK_PAID_STAGE;
  if (isBankSourced(row) && !bankPlaced) return null;
  // Missing details win over the status and any custom lane, but Monthly and Recurring cards stay in their lanes.
  const isRecurringPlaced = row.boardStage === BOARD_RECURRING_COLUMN && isRecurringSourced(row);
  const inAttention = row.cadence !== "monthly" && !isRecurringPlaced && attentionColumnShown(layout) && needsAttention(row);
  // A bank statement card placed in a custom column that is now hidden or deleted stays off-board instead of falling into Pending.
  if (!inAttention && row.cadence !== "monthly" && isBankSourced(row) && row.boardStage !== BANK_PAID_STAGE && !activeCustomColumn(row, layout)) {
    return null;
  }
  const wanted = inAttention
    ? ATTENTION_COLUMN_KEY
    : row.cadence === "monthly" ? BOARD_MONTHLY_COLUMN
      : isRecurringPlaced ? BOARD_RECURRING_COLUMN
        : (activeCustomColumn(row, layout) ?? (isBankSourced(row)
          ? (row.boardStage === BANK_PAID_STAGE ? "paid" : BOARD_BANK_STATEMENT_COLUMN)
          : boardEffectiveStatus(row)));
  const index = layout.columns.findIndex((column) => column.key === wanted);
  // A status column the company deleted: the card goes to the first shown column that is not a computed lane.
  if (index < 0) {
    return layout.columns.find((column) => !column.hidden && column.key !== ATTENTION_COLUMN_KEY && !isInvoicesSentColumn(column))?.key ?? null;
  }
  if (!layout.columns[index]!.hidden) return wanted;
  // Computed lanes (Attention needed, Invoices Sent) are never a fallback for a hidden status column.
  const shownForFallback = (column: { key: string; label: string; hidden: boolean } | undefined) =>
    column && !column.hidden && column.key !== ATTENTION_COLUMN_KEY && !isInvoicesSentColumn(column);
  for (let distance = 1; distance < layout.columns.length; distance++) {
    const before = layout.columns[index - distance];
    if (shownForFallback(before)) return before!.key;
    const after = layout.columns[index + distance];
    if (shownForFallback(after)) return after!.key;
  }
  return null;
}

/** "zero" = total is Rs 0; "paid" = balance cleared; "part" = some paid, balance still due. */
export type BoardAmountState = "all" | "zero" | "paid" | "part";
export const BOARD_AMOUNT_STATE_OPTIONS: { value: BoardAmountState; label: string; hint: string }[] = [
  { value: "all", label: "Any amount", hint: "Show every record, whatever its amount." },
  { value: "zero", label: "Zero value", hint: "Records whose total is Rs 0. Usually these are closed out by marking them paid." },
  { value: "paid", label: "Fully paid", hint: "Records with a total above Rs 0 and nothing left to collect." },
  { value: "part", label: "Part paid", hint: "Records where something has been paid but a balance is still due." },
];

export type BoardFilters = {
  query: string;
  due: "all" | "overdue" | "today" | "week";
  dateFrom?: string;
  dateTo?: string;
  minAmount: string;
  maxAmount: string;
  sort: "priority" | "amount" | "newest";
  amountState: BoardAmountState;
};
export const DEFAULT_BOARD_FILTERS: BoardFilters = { query: "", due: "all", dateFrom: "", dateTo: "", minAmount: "", maxAmount: "", sort: "priority", amountState: "all" };

export function matchesBoardAmountState(row: Pick<ReceivableListRow, "amountTotal" | "amountPaid" | "outstanding">, state: BoardAmountState): boolean {
  if (state === "all") return true;
  const total = Number(row.amountTotal) || 0;
  const paid = Number(row.amountPaid) || 0;
  const outstanding = Number(row.outstanding) || 0;
  if (state === "zero") return Math.abs(total) < 0.005;
  if (state === "paid") return total > 0.005 && outstanding <= 0.005;
  return total > 0.005 && paid > 0.005 && outstanding > 0.005;
}
export const BOARD_BATCH_SIZE = 25;
/** Paid receivables untouched for this many days are not loaded with the board. The Paid column offers them on demand. */
export const BOARD_PAID_WINDOW_DAYS = 90;

/** ISO instant before which a paid receivable counts as older than the board's paid window. */
export function boardPaidCutoffMs(now: Date = new Date()): number {
  return now.getTime() - BOARD_PAID_WINDOW_DAYS * 86_400_000;
}

/** Rows that never appear on the board: written-off ones, and bank statement rows not yet moved onto it. */
export function isOffBoardRow(row: { status: string; source?: string | null; boardStage?: string | null }): boolean {
  if (row.status === "written_off") return true;
  if (!isBankSourced(row)) return false;
  return !(isCustomColumnKey(row.boardStage ?? "") || row.boardStage === BANK_PAID_STAGE);
}

/** A paid receivable whose last change is before the board's paid window. */
export function isOlderPaidRow(row: { status: string; updatedAt: string }, cutoffMs: number): boolean {
  if (row.status !== "paid") return false;
  const changed = Date.parse(row.updatedAt);
  return Number.isFinite(changed) && changed < cutoffMs;
}
export type BoardCapabilities = { role: string; canGenerate: boolean; canConfirmPayment: boolean; canWriteoff: boolean };

/**
 * The status the board treats a receivable as. A partial-payment ("in_process") receivable with nothing left
 * to collect is settled, so it sits in Payment Received. The stored status is not changed.
 */
export function boardEffectiveStatus(row: { status: ReceivableStatus; outstanding?: number }): ReceivableStatus {
  if (row.status === "in_process" && typeof row.outstanding === "number" && row.outstanding <= 0.005) return "paid";
  return row.status;
}

export function isBoardOpen(row: Pick<ReceivableListRow, "status" | "outstanding">) {
  const status = boardEffectiveStatus(row);
  return status !== "paid" && status !== "written_off";
}

/** Bank credits are paid when matched, so they show as money collected from the statement (green on the board). */
export function isBankCredit(row: { source?: string | null }) {
  return row.source === "bank_statement";
}

/** Paid-out (debit) rows from a bank statement (red on the board). */
export function isBankDebit(row: { source?: string | null }) {
  return row.source === "bank_statement_debit";
}

export function isBankSourced(row: { source?: string | null }) {
  return isBankCredit(row) || isBankDebit(row);
}

/** A receivable generated by, or adopted into, a Recurring Invoicing plan. One rule for lane, border, badge and filters. */
export function isRecurringReceivable(row: { source?: string | null; recurringPlanId?: string | null }) {
  return row.source === "recurring" || Boolean(row.recurringPlanId);
}

export const isRecurringSourced = isRecurringReceivable;

/** Which bank column a board column is, by its name. Null for every other column. */
export function bankColumnKind(label: string): "credit" | "debit" | null {
  const name = label.trim().toLowerCase();
  if (name === "bank statement credit" || name === "bank statements") return "credit";
  if (name === "bank statement debit") return "debit";
  return null;
}

/** Computed cross-cutting column listing every sent invoice (paid, partially paid, and unpaid). */
export function isInvoicesSentColumn(column: { key?: string; label: string }): boolean {
  return column.label.trim().toLowerCase() === "invoices sent";
}

export function isReceivableInvoiceSent(row: Pick<ReceivableListRow, "status" | "source" | "invoiceSent">): boolean {
  if (row.status === "written_off" || isBankSourced(row)) return false;
  if (row.invoiceSent === false) return false;
  if (row.invoiceSent === true) return true;
  return row.status === "sent";
}

export type InvoicesSentPaymentState = "paid" | "partial" | "unpaid";

export function invoicesSentPaymentState(
  row: Pick<ReceivableListRow, "status" | "amountTotal" | "amountPaid" | "outstanding">,
): InvoicesSentPaymentState {
  const total = Number(row.amountTotal) || 0;
  const paid = Number(row.amountPaid) || 0;
  const outstanding = typeof row.outstanding === "number" ? row.outstanding : Math.max(0, total - paid);
  if (row.status === "paid" || (total > 0 && outstanding <= 0.005)) return "paid";
  if (paid > 0.005) return "partial";
  return "unpaid";
}

export function invoicesSentInvoiceNo(
  row: Pick<ReceivableListRow, "invoices" | "sourceDocumentNo" | "referenceNo">,
): string {
  return row.invoices?.[0]?.invoiceNo || row.sourceDocumentNo || row.referenceNo;
}

/**
 * The line under a board card's name: the bill type for backup generation and monthly rent bills, otherwise
 * the invoice number. The bill type comes from the receivable's own source invoice template, so it holds for every company.
 */
export function boardCardHeadline(
  row: Pick<ReceivableListRow, "sourceInvoiceTemplateId" | "invoices" | "sourceDocumentNo" | "referenceNo">,
): string {
  const invoiceNo = row.sourceDocumentNo || row.invoices?.[0]?.invoiceNo || row.referenceNo;
  // A retired electricity bill (saved before it was replaced) is billed on the backup generation bill now.
  const template = row.sourceInvoiceTemplateId ? templateForNewBill(row.sourceInvoiceTemplateId) : null;
  const billType =
    template === BACKUP_BILL_TEMPLATE_ID ? "Backup generation"
    : template === RENTAL_BILL_TEMPLATE_ID ? "Monthly rental"
    : null;
  if (!billType) return invoiceNo;
  return invoiceNo ? `${invoiceNo} · ${billType}` : billType;
}

const ISO_DATE_PREFIX = /^\d{4}-\d{2}-\d{2}/;

export function invoicesSentDateIso(
  row: Pick<ReceivableListRow, "invoiceDate" | "invoices" | "createdAt">,
): string | null {
  for (const candidate of [row.invoiceDate, row.invoices?.[0]?.issueDate, row.createdAt]) {
    const value = typeof candidate === "string" ? candidate.trim() : "";
    if (ISO_DATE_PREFIX.test(value)) return value.slice(0, 10);
  }
  return null;
}

export function invoicesSentTotals(
  rows: ReadonlyArray<Pick<ReceivableListRow, "amountTotal" | "outstanding">>,
): { count: number; total: number; outstanding: number } {
  let total = 0;
  let outstanding = 0;
  for (const row of rows) {
    total += Number(row.amountTotal) || 0;
    outstanding += Math.max(0, Number(row.outstanding) || 0);
  }
  return { count: rows.length, total, outstanding };
}

export function boardAmount(row: ReceivableListRow) {
  if (isBankCredit(row)) return { value: row.amountPaid, label: "Collected" };
  if (isBankDebit(row)) return { value: row.amountPaid, label: "Paid out" };
  if (boardEffectiveStatus(row) === "paid") return { value: row.amountPaid, label: "Paid" };
  return { value: row.outstanding, label: row.status === "written_off" ? "Written off" : "Outstanding" };
}

export function boardOverdueDays(dueDate: string | null, today: string) {
  if (!dueDate) return 0;
  return Math.max(0, Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${dueDate}T00:00:00Z`)) / 86400000));
}

export function boardColumnBlockReason(row: ReceivableListRow, to: BoardColumnKey, caps: BoardCapabilities, layout: BoardLayout = DEFAULT_BOARD_LAYOUT): string | null {
  const current = boardColumnFor(row, layout);
  if (current === to) return "Already in this stage.";
  const target = layout.columns.find((column) => column.key === to);
  if (target && isInvoicesSentColumn(target)) return "Invoices Sent fills in automatically once an invoice is sent.";
  if (isBankDebit(row) && to === "paid") return "Bank statement debits cannot move to Paid.";
  // A bank credit can be moved from its custom column into Paid.
  if (isBankCredit(row) && to === "paid") return null;
  if (to === ATTENTION_COLUMN_KEY) return `${ATTENTION_COLUMN_LABEL} fills in by itself while details are missing.`;
  if (current === ATTENTION_COLUMN_KEY) return "Add the missing details first, then the card moves on.";
  if (to === BOARD_BANK_STATEMENT_COLUMN) return "Bank statement cards come from uploaded statements.";
  if (current === BOARD_BANK_STATEMENT_COLUMN) return "Bank statement cards stay in this lane.";
  // Bank credits placed in Paid may move back to a custom column; other paid receivables stay in Paid.
  if (isCustomColumnKey(to)) return boardEffectiveStatus(row) === "paid" && !isBankSourced(row) ? "A paid receivable stays in Paid." : null;
  // Leaving a custom column or the Recurring Invoices lane for its own status only clears boardStage.
  if ((activeCustomColumn(row, layout) || row.boardStage === BOARD_RECURRING_COLUMN) && row.cadence !== "monthly" && row.status === to) return null;
  if (to === BOARD_RECURRING_COLUMN) {
    if (!isRecurringSourced(row)) return "Only invoices generated from Recurring Invoicing belong in this column.";
    return boardEffectiveStatus(row) === "paid" && row.outstanding <= 0.005 ? "A paid receivable stays in Paid." : null;
  }
  if (to === BOARD_MONTHLY_COLUMN) return "Monthly billing now lives in Recurring Invoicing.";
  if (row.cadence === "monthly" && row.status === to) return null;
  return boardMoveBlockReason(row, to as ReceivableStatus, caps);
}

export function boardMoveBlockReason(row: ReceivableListRow, to: ReceivableStatus, caps: BoardCapabilities): string | null {
  if (row.status === to) return "Already in this stage.";
  if ((isExceptionStatus(row.status) || isExceptionStatus(to)) && (!caps.canWriteoff || caps.role === "staff")) {
    return "Only an admin with write-off access can use this stage.";
  }
  if (boardEffectiveStatus(row) === "paid" && row.outstanding <= 0.005 && !isExceptionStatus(to)) {
    return "A fully paid receivable stays paid until a payment is reversed.";
  }
  if (!isExceptionStatus(to) && (isBackwardMove(row.status, to) || row.status === "paid") && caps.role === "staff") {
    return "Only an admin can move a receivable backwards.";
  }
  if (to === "paid" && !caps.canConfirmPayment) return "Payment confirmation access is required.";
  if (to === "invoiced" && !caps.canGenerate && !row.invoices.some((invoice) => invoice.status === "final")) {
    return "Generate an invoice before moving to Invoice Ready.";
  }
  return null;
}

export function visibleBoardRows(rows: ReceivableListRow[], limit = BOARD_BATCH_SIZE) {
  return rows.slice(0, limit);
}

/**
 * Locale-free text order. The board renders on the server and again in the browser, and
 * `localeCompare` can order ties differently between the two (ICU version, locale), which
 * reshuffles cards and breaks hydration. Plain code-unit order is identical everywhere.
 */
function compareText(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Timestamps by instant, so "…Z" and "…+00:00" spellings of one moment tie; unparseable ones fall back to text order. */
function compareTime(a: string, b: string) {
  const x = Date.parse(a);
  const y = Date.parse(b);
  if (Number.isNaN(x) || Number.isNaN(y)) return compareText(a, b);
  return x - y;
}

/**
 * Rows are replaced, never mutated, so per-row work can be remembered by object identity. A keystroke in the
 * search box then only pays for the string match, not for re-deriving every row's column and search text.
 */
const columnCache = new WeakMap<BoardLayout, WeakMap<ReceivableListRow, BoardColumnKey | null>>();
function cachedColumnFor(row: ReceivableListRow, layout: BoardLayout): BoardColumnKey | null {
  let byRow = columnCache.get(layout);
  if (!byRow) { byRow = new WeakMap(); columnCache.set(layout, byRow); }
  if (byRow.has(row)) return byRow.get(row) ?? null;
  const column = boardColumnFor(row, layout);
  byRow.set(row, column);
  return column;
}

const searchBlobCache = new WeakMap<ReceivableListRow, string>();
function searchBlobFor(row: ReceivableListRow): string {
  let blob = searchBlobCache.get(row);
  if (blob === undefined) {
    const invoiceSearch = (row.invoices ?? []).map((invoice) => invoice.invoiceNo).join(" ");
    blob = `${row.partyName} ${row.referenceNo} ${row.sourceDocumentNo ?? ""} ${invoiceSearch} ${row.contactEmail} ${row.contactPhone}`.toLowerCase();
    searchBlobCache.set(row, blob);
  }
  return blob;
}

export function buildBoardView(rows: ReceivableListRow[], filters: BoardFilters, today: string, layout: BoardLayout = DEFAULT_BOARD_LAYOUT) {
  const query = filters.query.trim().toLowerCase();
  const phoneQuery = query.replace(/\D/g, "");
  const numericPhoneQuery = /^[+\d\s()\-]+$/.test(query) && phoneQuery.length >= 3;
  const min = filters.minAmount.trim() ? Number(filters.minAmount.replace(/,/g, "")) : null;
  const max = filters.maxAmount.trim() ? Number(filters.maxAmount.replace(/,/g, "")) : null;
  const dateFrom = filters.dateFrom?.trim() || "";
  const dateTo = filters.dateTo?.trim() || "";
  const weekEnd = new Date(Date.parse(`${today}T00:00:00Z`) + 7 * 86400000).toISOString().slice(0, 10);
  const filtered = rows.filter((row) => {
    if (row.status === "written_off") return false;
    const amount = boardAmount(row).value;
    if (min !== null && amount < min) return false;
    if (max !== null && amount > max) return false;
    if (!matchesBoardAmountState(row, filters.amountState ?? "all")) return false;
    if (dateFrom || dateTo) {
      const rowDate = invoicesSentDateIso(row);
      if (!rowDate) return false;
      if (dateFrom && rowDate < dateFrom) return false;
      if (dateTo && rowDate > dateTo) return false;
    }
    if (query && !searchBlobFor(row).includes(query)
      && !(numericPhoneQuery && row.contactPhone.replace(/\D/g, "").includes(phoneQuery))) return false;
    if (filters.due !== "all") {
      if (!isBoardOpen(row) || !row.dueDate || row.outstanding <= 0) return false;
      if (filters.due === "overdue" && row.dueDate >= today) return false;
      if (filters.due === "today" && row.dueDate !== today) return false;
      if (filters.due === "week" && (row.dueDate < today || row.dueDate > weekEnd)) return false;
    }
    return true;
  }).sort((a, b) => {
    if (filters.sort === "amount") return boardAmount(b).value - boardAmount(a).value || compareText(a.id, b.id);
    if (filters.sort === "newest") return compareTime(b.createdAt, a.createdAt) || compareText(a.id, b.id);
    if (!isBoardOpen(a) && !isBoardOpen(b)) return compareTime(b.updatedAt, a.updatedAt) || compareText(a.id, b.id);
    return compareText(a.dueDate ?? "9999", b.dueDate ?? "9999") || b.outstanding - a.outstanding || compareText(a.id, b.id);
  });
  const shown = boardColumnsFor(layout);
  const columns = new Map<BoardColumnKey, ReceivableListRow[]>(shown.map((column) => [column.key, []]));
  const totalCounts = new Map<BoardColumnKey, number>(shown.map((column) => [column.key, 0]));
  for (const row of rows) {
    const column = cachedColumnFor(row, layout);
    if (column) totalCounts.set(column, (totalCounts.get(column) ?? 0) + 1);
  }
  const summary = { outstanding: 0, overdue: 0, dueToday: 0 };
  for (const row of filtered) {
    const column = cachedColumnFor(row, layout);
    if (column) columns.get(column)?.push(row);
    if (!isBoardOpen(row)) continue;
    summary.outstanding += row.outstanding;
    if (row.outstanding > 0 && row.dueDate && row.dueDate < today) summary.overdue += row.outstanding;
    if (row.outstanding > 0 && row.dueDate === today) summary.dueToday += 1;
  }
  for (const col of shown) {
    if (!isInvoicesSentColumn(col)) continue;
    totalCounts.set(col.key, rows.filter(isReceivableInvoiceSent).length);
    const sentFiltered = filtered.filter(isReceivableInvoiceSent).sort((a, b) => {
      if (filters.sort === "amount") return (Number(b.amountTotal) || 0) - (Number(a.amountTotal) || 0) || compareText(a.id, b.id);
      return compareText(invoicesSentDateIso(b) ?? "", invoicesSentDateIso(a) ?? "") || compareTime(b.createdAt, a.createdAt) || compareText(a.id, b.id);
    });
    columns.set(col.key, sentFiltered);
  }
  return { rows: filtered, columns, totalCounts, summary };
}


// ---------------------------------------------------------------------------
// Optimistic moves
// ---------------------------------------------------------------------------

/** Fields a move can change. The server returns the same shape so the client never refetches the board. */
export type ReceivableMovePatch = Partial<Pick<ReceivableListRow, "status" | "boardStage" | "cadence" | "amountPaid" | "updatedAt">>;

/** Applies a patch and keeps `outstanding` in step with the paid amount. */
export function applyRowPatch(row: ReceivableListRow, patch: ReceivableMovePatch): ReceivableListRow {
  const next = { ...row, ...patch } as ReceivableListRow;
  if (patch.amountPaid !== undefined) next.outstanding = outstandingOf({ amountTotal: Number(next.amountTotal) || 0, amountPaid: Number(next.amountPaid) || 0 });
  return next;
}

/**
 * The row as it will look once a move to `to` lands, so the card can sit in its new column
 * before the server answers. Mirrors the branches of the board's `move()`.
 * `paid` is the amount of a payment that travels with a move to Paid.
 */
export function applyOptimisticMove(row: ReceivableListRow, to: BoardColumnKey, layout: BoardLayout = DEFAULT_BOARD_LAYOUT, paid = 0): ReceivableListRow {
  if (isBankSourced(row) && to === "paid") return { ...row, boardStage: BANK_PAID_STAGE };
  if (isCustomColumnKey(to) || to === BOARD_RECURRING_COLUMN) return { ...row, boardStage: to };
  if (to === BOARD_MONTHLY_COLUMN) return { ...row, cadence: "monthly" };
  const status = to as ReceivableStatus;
  const leavingLane = row.status === status && row.cadence !== "monthly" && (Boolean(activeCustomColumn(row, layout)) || row.boardStage === BOARD_RECURRING_COLUMN);
  if (leavingLane) return { ...row, boardStage: null };
  if (row.cadence === "monthly" && row.status === status) return { ...row, cadence: "once" };
  let next: ReceivableListRow = { ...row, status, boardStage: null, cadence: row.cadence === "monthly" ? "once" : row.cadence };
  if (status === "paid" && paid > 0) {
    const amountPaid = (Number(row.amountPaid) || 0) + paid;
    next = applyRowPatch(next, { amountPaid });
    next.status = next.outstanding <= 0.005 ? "paid" : "in_process";
  }
  return next;
}

export type MoveNeed = "generate" | "send" | "reason" | "payment";

/**
 * What a move will ask the user for, decided from data the card already holds so its dialog can
 * open on drop. Conservative: it answers only when sure, and null means "let the server decide"
 * (the server's answer still opens the right dialog).
 */
export function predictMoveNeeds(row: ReceivableListRow, to: BoardColumnKey, options: { isStaff: boolean; requireReasonOnBackward: boolean }): MoveNeed | null {
  if (isCustomColumnKey(to) || to === BOARD_RECURRING_COLUMN || to === BOARD_MONTHLY_COLUMN || isBankSourced(row)) return null;
  const target = to as ReceivableStatus;
  if (row.cadence === "monthly" && row.status === target) return null;
  if (target === "paid") return row.status === "paid" ? null : "payment";
  const denial = transitionDenial({ from: row.status, to: target, isStaff: options.isStaff, reason: undefined, requireReasonOnBackward: options.requireReasonOnBackward, outstanding: Number(row.outstanding) || 0 });
  if (denial?.code === "REASON_REQUIRED") return "reason";
  if (denial) return null;
  if (target === "invoiced" && !row.invoices.some((invoice) => invoice.status === "final")) return "generate";
  if (target === "sent" && !row.lastDispatch && row.invoiceSent !== true && row.status !== "sent") return "send";
  return null;
}

/**
 * Keeps the previous object for every row that did not change, so memoized cards skip rendering
 * after a refresh. A row is unchanged when its `updatedAt` and key money fields match.
 */
export function reconcileRows(prev: readonly ReceivableListRow[], next: readonly ReceivableListRow[]): ReceivableListRow[] {
  if (!prev.length) return next as ReceivableListRow[];
  const before = new Map(prev.map((row) => [row.id, row]));
  return next.map((row) => {
    const old = before.get(row.id);
    return old && old.updatedAt === row.updatedAt && old.status === row.status && old.boardStage === row.boardStage && old.cadence === row.cadence
      && old.amountPaid === row.amountPaid && old.invoiceSent === row.invoiceSent && old.invoices.length === row.invoices.length
      && old.lastDispatch?.sentAt === row.lastDispatch?.sentAt && old.lastDispatch?.status === row.lastDispatch?.status
      && old.contactEmail === row.contactEmail && old.contactPhone === row.contactPhone && old.dueDate === row.dueDate ? old : row;
  });
}
