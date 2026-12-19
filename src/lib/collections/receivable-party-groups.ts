import type { ReceivableListRow } from "@/actions/collections";
import { STANDARD_INVOICE_TEMPLATE_ID } from "@/lib/invoice-templates/registry";
import { BACKUP_BILL_TEMPLATE_ID, RENTAL_BILL_TEMPLATE_ID, UTILITY_BILL_TEMPLATE_ID } from "@/lib/invoice-templates/utility-bill/config";

/** Pending Cash List amount columns, one per invoice type the company has selected. */
export type ReceivableBillColumn = { id: string; label: string };

/**
 * Column order: sales invoice, then the bills as backup generation, monthly rental, electricity.
 * Only the bills the company has been granted get a column.
 */
export function receivableBillColumns(granted: {
  standardGranted?: boolean;
  billGranted?: boolean;
  rentalGranted?: boolean;
  backupGranted?: boolean;
}): ReceivableBillColumn[] {
  return [
    ...(granted.standardGranted ? [{ id: STANDARD_INVOICE_TEMPLATE_ID, label: "Sales invoice" }] : []),
    ...(granted.backupGranted ? [{ id: BACKUP_BILL_TEMPLATE_ID, label: "Backup generation bill" }] : []),
    ...(granted.rentalGranted ? [{ id: RENTAL_BILL_TEMPLATE_ID, label: "Monthly rental" }] : []),
    ...(granted.billGranted ? [{ id: UTILITY_BILL_TEMPLATE_ID, label: "Electricity bill" }] : []),
  ];
}

const BILL_TYPE_ORDER = [
  { id: STANDARD_INVOICE_TEMPLATE_ID, label: "Sales invoice" },
  { id: BACKUP_BILL_TEMPLATE_ID, label: "Backup generation bill" },
  { id: RENTAL_BILL_TEMPLATE_ID, label: "Monthly rental" },
  { id: UTILITY_BILL_TEMPLATE_ID, label: "Electricity bill" },
];

/**
 * Items grouped by invoice type (template id) in column order. Items without a type count as sales invoices.
 * Unknown types collect under "Other".
 */
export function groupItemsByBillType<T>(
  items: T[],
  billTypeOf: (item: T) => string | null | undefined,
): { id: string; label: string; items: T[] }[] {
  const byType = new Map<string, T[]>();
  for (const item of items) {
    const id = billTypeOf(item) ?? STANDARD_INVOICE_TEMPLATE_ID;
    byType.set(id, [...(byType.get(id) ?? []), item]);
  }
  const known = BILL_TYPE_ORDER.filter((type) => byType.has(type.id)).map((type) => ({ ...type, items: byType.get(type.id) ?? [] }));
  const other = [...byType.entries()].filter(([id]) => !BILL_TYPE_ORDER.some((type) => type.id === id))
    .map(([id, group]) => ({ id, label: "Other", items: group }));
  return [...known, ...other];
}

/** Bills of one client, grouped by invoice type in column order. Receivables without a source document are sales invoices. */
export function groupBillsByType(bills: ReceivableListRow[]): { id: string; label: string; bills: ReceivableListRow[] }[] {
  return groupItemsByBillType(bills, (bill) => bill.sourceInvoiceTemplateId).map(({ items, ...section }) => ({ ...section, bills: items }));
}

/**
 * One Pending Cash List line. In bill mode every receivable of one client (same client id)
 * collapses into one line. `primary` is the receivable that row actions act on, `row` is the
 * display summary.
 */
export type ReceivablePartyGroup = {
  key: string;
  rows: ReceivableListRow[];
  primary: ReceivableListRow;
  /** Display summary: sums of outstanding and total, earliest due date, last dispatch. */
  row: ReceivableListRow;
  /** Outstanding amount per invoice type (template id). Receivables without a source document count as sales invoices. */
  billTotals: Record<string, number>;
};

/** Client id for grouping. Receivables without a client id stay on their own line. */
function clientKey(row: ReceivableListRow) {
  return row.partyId ? `client:${row.partyId}` : `receivable:${row.id}`;
}

function earliestDue(rows: ReceivableListRow[]) {
  const dues = rows.map((r) => r.dueDate).filter((d): d is string => Boolean(d)).sort();
  return dues[0] ?? null;
}

function latestDispatch(rows: ReceivableListRow[]) {
  let best: ReceivableListRow["lastDispatch"] = null;
  for (const r of rows) {
    if (!r.lastDispatch) continue;
    if (!best || new Date(r.lastDispatch.sentAt).getTime() > new Date(best.sentAt).getTime()) best = r.lastDispatch;
  }
  return best;
}

function summarise(rows: ReceivableListRow[]): ReceivableListRow {
  const primary = rows[0];
  if (rows.length === 1) return primary;
  return {
    ...primary,
    outstanding: rows.reduce((sum, r) => sum + r.outstanding, 0),
    amountTotal: rows.reduce((sum, r) => sum + r.amountTotal, 0),
    overdue: rows.some((r) => r.overdue),
    invoices: rows.flatMap((r) => r.invoices),
    invoiceCount: rows.reduce((sum, r) => sum + r.invoiceCount, 0),
    dueDate: earliestDue(rows),
    lastDispatch: latestDispatch(rows),
  };
}

/**
 * Groups receivables by client id, keeping the input order (a group sits where its first receivable sat).
 * Each receivable is its own group when `enabled` is false.
 */
export function groupReceivablesByParty(rows: ReceivableListRow[], enabled: boolean): ReceivablePartyGroup[] {
  const buckets = new Map<string, ReceivableListRow[]>();
  for (const row of rows) {
    const key = enabled ? clientKey(row) : `row:${row.id}`;
    const bucket = buckets.get(key);
    if (bucket) bucket.push(row);
    else buckets.set(key, [row]);
  }
  return [...buckets.entries()].map(([key, groupRows]) => {
    const billTotals: Record<string, number> = {};
    for (const r of groupRows) {
      const templateId = r.sourceInvoiceTemplateId ?? STANDARD_INVOICE_TEMPLATE_ID;
      billTotals[templateId] = (billTotals[templateId] ?? 0) + r.outstanding;
    }
    return { key, rows: groupRows, primary: groupRows[0], row: summarise(groupRows), billTotals };
  });
}
