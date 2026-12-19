import { chainAlreadyMovedStock } from "@/lib/document-stock";
import { ledgerAmounts } from "@/lib/document-totals";
import { DOCUMENT_META } from "@/lib/nav";

export type PlannedStockMove = {
  id: string;
  itemId: string;
  locationId: string;
  qty: number;
  reason: string;
  date: string;
};

export type PlannedJournalLine = {
  id: string;
  accountId: string;
  debit: number;
  credit: number;
  memo: string;
};

export type PlannedJournal = {
  id: string;
  date: string;
  number: string;
  memo: string;
  source: string;
  lines: PlannedJournalLine[];
};

type PlanDocument = {
  id: string;
  type: string;
  date: string;
  notes: string;
  number: string;
  grandTotal: number;
  subtotal: number;
  taxAmount: number;
  discount: number;
  lines: { itemId: string; qty: number }[];
};

type PlanAccounts = {
  ar: { id: string } | null;
  ap: { id: string } | null;
  sales: { id: string } | null;
  tax: { id: string } | null;
  inv: { id: string } | null;
};

const SALE_JOURNAL_TYPES = ["sale_invoice", "sale_invoice_nontax"];
const PURCHASE_JOURNAL_TYPES = ["purchase_invoice", "purchase_invoice_nontax", "import_purchase"];

export const PURCHASE_POSTING_ACCOUNT_CODES = ["1200", "2100", "2000"] as const;
export const PURCHASE_POSTING_ACCOUNT_ISSUE_CODE = "purchase_account_missing";

export class MissingPurchasePostingAccountsError extends Error {
  constructor(readonly accountCodes: string[]) {
    super(`Required purchase posting accounts are missing: ${accountCodes.join(", ")}`);
    this.name = "MissingPurchasePostingAccountsError";
  }
}

export function missingPurchasePostingAccountCodes(availableCodes: Iterable<string>) {
  const available = new Set(availableCodes);
  return PURCHASE_POSTING_ACCOUNT_CODES.filter((code) => !available.has(code));
}

/** Stock rows a post should write. An empty list means this document moves no stock. */
export function planStockMoves(
  doc: PlanDocument,
  locationId: string | null,
  related: { type: string; status: string; cancelled?: boolean }[],
  createId: () => string,
): PlannedStockMove[] {
  if (!locationId) return [];
  if (doc.type === "stock_adjust") {
    return doc.lines.map((line) => ({
      id: createId(),
      itemId: line.itemId,
      locationId,
      qty: line.qty,
      reason: "adjust",
      date: doc.date,
    }));
  }
  if (doc.type === "stock_transfer") {
    const dest = doc.notes.startsWith("TO:") ? doc.notes.slice(3).split("|")[0] : locationId;
    return doc.lines.flatMap((line) => [
      { id: createId(), itemId: line.itemId, locationId, qty: -Math.abs(line.qty), reason: "transfer-out", date: doc.date },
      { id: createId(), itemId: line.itemId, locationId: dest, qty: Math.abs(line.qty), reason: "transfer-in", date: doc.date },
    ]);
  }
  const meta = DOCUMENT_META[doc.type];
  if (!meta?.stock || meta.stock === "none") return [];
  if (chainAlreadyMovedStock(doc, related)) return [];
  const sign = meta.stock === "out" ? -1 : 1;
  return doc.lines.map((line) => ({
    id: createId(),
    itemId: line.itemId,
    locationId,
    qty: sign * line.qty,
    reason: doc.type,
    date: doc.date,
  }));
}

/** Payable or receivable journal for one post. */
export function planJournal(doc: PlanDocument, accounts: PlanAccounts, createId: () => string): PlannedJournal | null {
  if (doc.grandTotal === 0) return null;
  const amounts = ledgerAmounts(doc);
  const entry = {
    id: createId(),
    date: doc.date,
    number: `JV-${doc.number}`,
    memo: doc.number,
    source: doc.type,
  };
  if (SALE_JOURNAL_TYPES.includes(doc.type)) {
    if (!accounts.ar || !accounts.ap || !accounts.sales || !accounts.tax || !accounts.inv) return null;
    return {
      ...entry,
      lines: [
        { id: createId(), accountId: accounts.ar.id, debit: doc.grandTotal, credit: 0, memo: "" },
        { id: createId(), accountId: accounts.sales.id, debit: 0, credit: amounts.net, memo: "" },
        { id: createId(), accountId: accounts.tax.id, debit: 0, credit: amounts.tax, memo: "" },
      ],
    };
  }
  if (PURCHASE_JOURNAL_TYPES.includes(doc.type)) {
    const inv = accounts.inv;
    const tax = accounts.tax;
    const ap = accounts.ap;
    const missingCodes = missingPurchasePostingAccountCodes([
      ...(inv ? ["1200"] : []),
      ...(tax ? ["2100"] : []),
      ...(ap ? ["2000"] : []),
    ]);
    if (missingCodes.length) throw new MissingPurchasePostingAccountsError(missingCodes);
    // The missing-code guard above corresponds directly to these account slots.
    return {
      ...entry,
      lines: [
        { id: createId(), accountId: inv!.id, debit: amounts.net, credit: 0, memo: "" },
        { id: createId(), accountId: tax!.id, debit: amounts.tax, credit: 0, memo: "" },
        { id: createId(), accountId: ap!.id, debit: 0, credit: doc.grandTotal, memo: "" },
      ],
    };
  }
  return null;
}

export function isDocumentNumberConflict(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("Document_tenant_type_number");
}
