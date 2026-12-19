import { pkr } from "@/lib/format";

/** Top suppliers shown as their own segment; everyone else is folded into "Others". */
export const MAX_SUPPLIER_SEGMENTS = 5;

export type SupplierShareInput = { id: string; name: string; amount: number };

export type SupplierSlice = {
  /** Supplier id, or null for "Others" (not filterable). */
  id: string | null;
  name: string;
  amount: number;
  amountLabel: string;
  /** Whole-number percent. Slice shares add up to exactly 100 when there is any spend. */
  share: number;
  isOther: boolean;
};

/** Largest-remainder rounding so whole-number shares always sum to 100. */
export function allocatePercents(amounts: number[]): number[] {
  const sum = amounts.reduce((s, a) => s + a, 0);
  if (sum <= 0) return amounts.map(() => 0);
  const raw = amounts.map((a) => (a / sum) * 100);
  const floors = raw.map((r) => Math.floor(r));
  let remaining = 100 - floors.reduce((s, n) => s + n, 0);
  const byRemainder = raw.map((r, i) => ({ i, frac: r - Math.floor(r) })).sort((a, b) => b.frac - a.frac);
  for (let k = 0; k < byRemainder.length && remaining > 0; k += 1, remaining -= 1) {
    floors[byRemainder[k].i] += 1;
  }
  return floors;
}

/**
 * Supplier slices for the donut: the largest suppliers, then "Others" for the rest of the ring total.
 * `rows` must be sorted largest first; `total` is the sum of every ranked supplier and `partyCount`
 * the number of suppliers in that full ranking.
 */
export function buildSupplierSlices(rows: SupplierShareInput[], total: number, partyCount: number): SupplierSlice[] {
  const top = rows.filter((r) => r.amount > 0).slice(0, MAX_SUPPLIER_SEGMENTS);
  const topSum = top.reduce((s, r) => s + r.amount, 0);
  const othersAmount = Math.max(0, total - topSum);
  const othersCount = Math.max(0, partyCount - top.length);

  const parts: { id: string | null; name: string; amount: number; isOther: boolean }[] = top.map((r) => ({
    id: r.id,
    name: r.name,
    amount: r.amount,
    isOther: false,
  }));
  if (othersAmount >= 1) {
    parts.push({
      id: null,
      name: othersCount > 0 ? `Others (${othersCount})` : "Others",
      amount: othersAmount,
      isOther: true,
    });
  }

  const shares = allocatePercents(parts.map((p) => p.amount));
  return parts.map((p, i) => ({
    id: p.id,
    name: p.name,
    amount: p.amount,
    amountLabel: pkr(Math.round(p.amount)),
    share: shares[i],
    isOther: p.isOther,
  }));
}
