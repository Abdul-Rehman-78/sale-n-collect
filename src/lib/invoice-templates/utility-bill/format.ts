/**
 * Display formats for the electricity bill, matching the template contract:
 * money in whole rupees with thousands separators (no currency prefix), rates with up to two
 * decimals, dates DD-MMM-YYYY and billing months MMM-YY.
 */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Rounds half away from zero, so 4215.575 -> 4216 and 7565.4 -> 7565. */
export function roundRupees(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.sign(value) * Math.round(Math.abs(value));
}

/** Rounds to two decimals (paisa) without float drift. */
export function roundPaisa(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.sign(value) * Math.round(Math.abs(value) * 100 + Number.EPSILON) / 100;
}

function groupThousands(integer: string): string {
  return integer.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** Whole-rupee money: 42030 -> "42,030", -1500 -> "-1,500". */
export function formatMoney(value: number): string {
  const rounded = roundRupees(value);
  const sign = rounded < 0 ? "-" : "";
  return `${sign}${groupThousands(String(Math.abs(rounded)))}`;
}

/** Per-unit rate with up to two decimals: 57.97 -> "57.97", 58 -> "58". */
export function formatRate(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const fixed = roundPaisa(value).toFixed(2);
  return fixed.replace(/\.?0+$/, "") || "0";
}

/** Quantity (kWh) as an integer when whole, else up to three decimals. */
export function formatQuantity(value: number): string {
  if (!Number.isFinite(value)) return "0";
  if (Number.isInteger(value)) return groupThousands(String(value));
  return value.toFixed(3).replace(/\.?0+$/, "");
}

function isoParts(iso: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null;
  return { y, m, d };
}

/** "2026-11-01" -> "01-Nov-2026". Returns "" for anything that is not a valid ISO date. */
export function formatBillDate(iso: string): string {
  const parts = isoParts(iso);
  if (!parts) return "";
  return `${String(parts.d).padStart(2, "0")}-${MONTHS[parts.m - 1]}-${parts.y}`;
}

/** "2026-10" -> "Oct-26". Returns "" for anything that is not YYYY-MM. */
export function formatBillingPeriod(yyyyMm: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(yyyyMm);
  if (!match) return "";
  const m = Number(match[2]);
  if (m < 1 || m > 12) return "";
  return `${MONTHS[m - 1]}-${match[1].slice(2)}`;
}
