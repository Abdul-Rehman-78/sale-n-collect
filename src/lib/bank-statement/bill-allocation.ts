// Pure rules for splitting a bank statement credit across a client's bills. No DB or React imports.

import { round2 } from "@/lib/bank-statement/core";

export type BillKind = "electricity" | "rental" | "backup";

/** One bill the client owes, as the review screen lists it. */
export type OpenBill = {
  receivableId: string;
  partyId: string | null;
  kind: BillKind;
  /** Receivable reference, e.g. RCV-2026-000393. */
  referenceNo: string;
  /** Invoice number of the posted bill, e.g. 9711-2026. */
  invoiceNo: string;
  /** Invoice date (YYYY-MM-DD), or null when unknown. */
  invoiceDate: string | null;
  /** The full bill amount. */
  total: number;
  /** Amount already paid on the bill. */
  paid: number;
  outstanding: number;
};

export type BillAllocationInput = { receivableId: string; amount: number };

export type BillAllocationCheck = { ok: true } | { ok: false; message: string };

const TOLERANCE = 0.005;

/**
 * A credit's allocations must go to bills of the same client, each within what is still owed,
 * and together must add up to the whole credit. Nothing is left unexplained.
 * An empty list is valid: it clears the allocations.
 */
export function checkBillAllocations(input: {
  credit: number;
  partyId: string | null;
  allocations: BillAllocationInput[];
  billsById: ReadonlyMap<string, OpenBill>;
}): BillAllocationCheck {
  if (input.allocations.length === 0) return { ok: true };
  if (!input.partyId) return { ok: false, message: "Choose the client before linking bills." };
  const seen = new Set<string>();
  let total = 0;
  for (const allocation of input.allocations) {
    if (seen.has(allocation.receivableId)) return { ok: false, message: "A bill is listed twice." };
    seen.add(allocation.receivableId);
    if (!(allocation.amount > 0)) return { ok: false, message: "Each bill needs an amount above zero." };
    const bill = input.billsById.get(allocation.receivableId);
    if (!bill) return { ok: false, message: "That bill is no longer open." };
    if (bill.partyId !== input.partyId) return { ok: false, message: "Every bill must belong to the same client." };
    if (allocation.amount - bill.outstanding > TOLERANCE) {
      return { ok: false, message: `${bill.referenceNo} only has Rs ${round2(bill.outstanding)} due.` };
    }
    total += allocation.amount;
  }
  // Less than the credit is fine: the rest stays unassigned. More than the credit is not.
  if (round2(total) - round2(input.credit) > TOLERANCE) {
    return { ok: false, message: `The bills add up to Rs ${round2(total)}, more than the credit of Rs ${round2(input.credit)}.` };
  }
  return { ok: true };
}

/** Bill receivables are the ones posted from the electricity or monthly rental bill templates. */
export function billKindOfTemplate(
  templateId: string | null | undefined,
  electricityId: string,
  rentalId: string,
  backupId?: string,
): BillKind | null {
  if (templateId === electricityId) return "electricity";
  if (templateId === rentalId) return "rental";
  if (backupId && templateId === backupId) return "backup";
  return null;
}

export const BILL_KIND_LABEL: Record<BillKind, string> = {
  electricity: "Electricity",
  rental: "Monthly rental",
  backup: "Backup generation",
};
