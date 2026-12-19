/**
 * Change log for edits to an existing receivable. Saving the edit form used to overwrite the amount and
 * other billing fields with no trace, so a sent invoice could silently disagree with its receivable.
 */

export type ReceivableEditSnapshot = {
  partyName?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  taxId?: string | null;
  description?: string | null;
  invoiceDate?: string | null;
  dueDate?: string | null;
  amountTotal?: number | string | null;
  previousBalance?: number | string | null;
};

export type ReceivableFieldChange = {
  field: keyof ReceivableEditSnapshot;
  label: string;
  from: string | number;
  to: string | number;
};

/** An active final invoice that already went out for this receivable. */
export type ReceivableInvoiceRef = { invoiceNo: string; total: number };

const MONEY_FIELDS: Array<[keyof ReceivableEditSnapshot, string]> = [
  ["amountTotal", "amount"],
  ["previousBalance", "previous balance"],
];

const TEXT_FIELDS: Array<[keyof ReceivableEditSnapshot, string]> = [
  ["partyName", "party name"],
  ["description", "service"],
  ["invoiceDate", "invoice date"],
  ["dueDate", "due date"],
  ["contactPhone", "WhatsApp phone"],
  ["contactEmail", "email"],
  ["taxId", "CNIC/NTN"],
];

function money(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

function text(value: unknown, field: keyof ReceivableEditSnapshot): string {
  const s = String(value ?? "").trim();
  // Dates may come back from the database as timestamps; compare the calendar day only.
  return field === "invoiceDate" || field === "dueDate" ? s.slice(0, 10) : s;
}

export function diffReceivableEdit(before: ReceivableEditSnapshot, after: ReceivableEditSnapshot): ReceivableFieldChange[] {
  const changes: ReceivableFieldChange[] = [];
  for (const [field, label] of MONEY_FIELDS) {
    if (after[field] === undefined) continue;
    const from = money(before[field]);
    const to = money(after[field]);
    if (Math.abs(from - to) > 0.005) changes.push({ field, label, from, to });
  }
  for (const [field, label] of TEXT_FIELDS) {
    if (after[field] === undefined) continue;
    const from = text(before[field], field);
    const to = text(after[field], field);
    if (from !== to) changes.push({ field, label, from, to });
  }
  return changes;
}

function show(change: ReceivableFieldChange): string {
  if (typeof change.from === "number" && typeof change.to === "number") {
    return `${change.from.toLocaleString("en-PK")} → ${change.to.toLocaleString("en-PK")}`;
  }
  return `"${change.from || "blank"}" → "${change.to || "blank"}"`;
}

/** Invoices whose total no longer matches the receivable after this edit. */
export function invoicesOutOfStep(invoices: ReceivableInvoiceRef[], amountTotal: number): ReceivableInvoiceRef[] {
  return invoices.filter((invoice) => Math.abs(money(invoice.total) - money(amountTotal)) > 0.005);
}

/** One line for the receivable's history, e.g. `Edited: amount 7,500 → 5,000. Invoice COL-0046 still shows Rs 7,500.` */
export function describeReceivableEdit(changes: ReceivableFieldChange[], staleInvoices: ReceivableInvoiceRef[] = []): string {
  if (!changes.length) return "";
  let line = `Edited: ${changes.map((c) => `${c.label} ${show(c)}`).join("; ")}.`;
  if (staleInvoices.length) {
    const list = staleInvoices.map((i) => `${i.invoiceNo} (Rs ${money(i.total).toLocaleString("en-PK")})`).join(", ");
    line += ` Sent invoice ${list} not updated.`;
  }
  return line;
}
