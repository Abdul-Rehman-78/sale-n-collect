import type { ReceivableStatus } from "@/types/database";
import { roundPkr } from "@/lib/collections/merge-invoices";
import { isBackwardMove } from "@/lib/collections/status";

/** Matches the payment dialog: amounts within half a paisa of the balance are the balance. */
export const PAYMENT_TOLERANCE = 0.005;
export const MAX_STATUS_REASON = 1000;

export function isExceptionStatus(status: string): boolean {
  return status === "disputed" || status === "written_off";
}

export type TransitionDenial = { code: "FORBIDDEN" | "REASON_REQUIRED"; message: string };

/**
 * Role and reason rules for a board move.
 * Write-off permission is checked by the caller before this runs.
 * A fully paid receivable can still move to Disputed or Written Off.
 */
export function transitionDenial(args: {
  from: ReceivableStatus;
  to: ReceivableStatus;
  isStaff: boolean;
  reason: string | undefined;
  requireReasonOnBackward: boolean;
  outstanding: number;
}): TransitionDenial | null {
  const reason = args.reason?.trim() ?? "";
  if (reason.length > MAX_STATUS_REASON) return { code: "REASON_REQUIRED", message: "Reason is too long." };

  if (isExceptionStatus(args.from) || isExceptionStatus(args.to)) {
    if (args.isStaff) return { code: "FORBIDDEN", message: "Only an admin can dispute, write off, or reopen that receivable." };
    if (!reason) return { code: "REASON_REQUIRED", message: "A reason is required." };
    return null;
  }

  if (args.from === "paid" && args.to !== "paid" && args.outstanding <= PAYMENT_TOLERANCE) {
    return { code: "FORBIDDEN", message: "A fully paid receivable cannot move back to an open stage." };
  }

  if (args.to !== args.from && (isBackwardMove(args.from, args.to) || args.from === "paid")) {
    if (args.isStaff) return { code: "FORBIDDEN", message: "Only an admin can move a receivable backwards." };
    if (args.requireReasonOnBackward && !reason) {
      return { code: "REASON_REQUIRED", message: "A reason is required for backward moves." };
    }
  }

  return null;
}

/** Server payment amount. Over-outstanding is rejected, never silently reduced. */
export function resolveCollectionPayment(
  outstanding: number,
  raw: unknown,
): { ok: true; amount: number } | { ok: false; message: string } {
  const value = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() ? Number(raw) : Number.NaN;
  if (!Number.isFinite(value) || value <= 0) return { ok: false, message: "CONFIRM_PAYMENT_REQUIRED" };
  const amount = roundPkr(value);
  if (amount <= 0) return { ok: false, message: "CONFIRM_PAYMENT_REQUIRED" };
  const due = roundPkr(Math.max(0, outstanding));
  if (due <= PAYMENT_TOLERANCE) return { ok: false, message: "Nothing is outstanding on this receivable." };
  if (amount > due + PAYMENT_TOLERANCE) return { ok: false, message: "Payment is higher than the outstanding balance." };
  return { ok: true, amount };
}
