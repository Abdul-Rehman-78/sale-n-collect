import { roundPkr } from "@/lib/collections/merge-invoices";
import { PAYMENT_TOLERANCE } from "@/lib/collections/transition-policy";

/**
 * How a receivable balance is settled.
 * - payment: cash received (the original behaviour).
 * - discount: cash received plus a discount given. Both reduce the balance.
 * - waiver: the balance is forgiven with no cash received.
 */
export type SettlementKind = "payment" | "discount" | "waiver";

export const SETTLEMENT_KINDS: readonly SettlementKind[] = ["payment", "discount", "waiver"];

export const SETTLEMENT_LABELS: Record<SettlementKind, string> = {
  payment: "Payment",
  discount: "Discount",
  waiver: "Waiver",
};

/**
 * Discount and waiver settlements are available to every company, wherever a payment can be recorded.
 */
export function settlementAdjustmentsEnabled(): boolean {
  return true;
}

export function isSettlementKind(value: unknown): value is SettlementKind {
  return typeof value === "string" && (SETTLEMENT_KINDS as readonly string[]).includes(value);
}

export type SettlementInput = {
  kind: SettlementKind;
  /** Cash received. Must be 0 for a waiver. */
  cash: number;
  /** Discount given or amount waived. Must be 0 for a plain payment. */
  adjustment: number;
};

export type SettlementResult =
  | { ok: true; cash: number; adjustment: number; total: number }
  | { ok: false; message: string };

function amountOf(raw: unknown): number | null {
  const value = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() ? Number(raw) : 0;
  if (!Number.isFinite(value) || value < 0) return null;
  return roundPkr(value);
}

/**
 * Checks one settlement against the balance still outstanding. Cash plus adjustment may settle the
 * balance exactly but never exceed it. Over-outstanding is rejected, never silently reduced.
 */
export function resolveSettlement(outstanding: number, input: SettlementInput): SettlementResult {
  const cash = amountOf(input.cash);
  const adjustment = amountOf(input.adjustment);
  if (cash === null || adjustment === null) return { ok: false, message: "Enter a valid amount." };

  const due = roundPkr(Math.max(0, outstanding));
  if (due <= PAYMENT_TOLERANCE) return { ok: false, message: "Nothing is outstanding on this receivable." };

  switch (input.kind) {
    case "payment":
      if (adjustment > 0) return { ok: false, message: "A payment cannot include a discount or waiver." };
      if (cash <= 0) return { ok: false, message: "Enter an amount greater than zero." };
      break;
    case "discount":
      if (adjustment <= 0) return { ok: false, message: "Enter the discount amount." };
      break;
    case "waiver":
      if (cash > 0) return { ok: false, message: "A waiver is recorded with no payment received." };
      if (adjustment <= 0) return { ok: false, message: "Enter the amount to waive." };
      break;
    default:
      return { ok: false, message: "Choose how this balance is settled." };
  }

  const total = roundPkr(cash + adjustment);
  if (total > due + PAYMENT_TOLERANCE) {
    return { ok: false, message: "Payment and discount are higher than the outstanding balance." };
  }
  return { ok: true, cash, adjustment, total };
}
