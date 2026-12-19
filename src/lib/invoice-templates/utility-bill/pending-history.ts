/**
 * Earlier bills a customer still owes, for the backup generation bill's history table.
 *
 * Pure: the server loader (server.ts) gathers each bill's period, unpaid balance and units from the
 * database, and this module picks and formats the rows. Nothing here touches the DB.
 */

import { formatBillingPeriod, roundRupees } from "@/lib/invoice-templates/utility-bill/format";

/** The history table has three rows on the printed bill. */
export const PENDING_HISTORY_MAX_ROWS = 3;

/** One earlier bill with a balance still unpaid. */
export type PendingBillHistoryRow = {
  /** Billing month as printed, e.g. "Oct-26". */
  month: string;
  /** Unpaid balance of that bill, in rupees. */
  pending: number;
  /** Units consumed on that bill. */
  units: number;
};

/** What the loader knows about one earlier bill before it is picked for the table. */
export type PendingBillCandidate = {
  /** Billing period, "YYYY-MM" (a longer date is cut to its month). */
  billingPeriod: string;
  /** Bill total less what has been paid on it. */
  outstanding: number;
  consumedUnits: number;
};

/**
 * The bills still owed, newest billing month first, at most PENDING_HISTORY_MAX_ROWS. A bill with
 * nothing left to pay, or with no billing month, is left out. An empty list means no history rows.
 */
export function pendingBillHistoryRows(candidates: readonly PendingBillCandidate[]): PendingBillHistoryRow[] {
  return candidates
    .filter((candidate) => candidate.outstanding > 0.005 && /^\d{4}-\d{2}/.test(candidate.billingPeriod))
    .map((candidate) => ({ period: candidate.billingPeriod.slice(0, 7), candidate }))
    .sort((a, b) => b.period.localeCompare(a.period))
    .slice(0, PENDING_HISTORY_MAX_ROWS)
    .map(({ period, candidate }) => ({
      month: formatBillingPeriod(period),
      pending: roundRupees(candidate.outstanding),
      units: Math.round(candidate.consumedUnits),
    }))
    .filter((row) => row.month !== "");
}
