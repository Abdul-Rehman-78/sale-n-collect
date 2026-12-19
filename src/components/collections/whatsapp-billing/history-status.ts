import type { BillingLogStatus } from "@/lib/collections/whatsapp-billing/types";

export type HistoryStatusKey = Exclude<BillingLogStatus, "not_sent">;

/** Bar and dot fill per delivery status. Read is the darkest, so a status never relies on hue alone. */
export const STATUS_FILL: Record<HistoryStatusKey, string> = {
  read: "bg-[var(--color-forest)] dark:bg-primary",
  delivered: "bg-[#5b93d3]",
  sent: "bg-[#b7bec4] dark:bg-[#6b7278]",
  queued: "bg-[var(--color-warning-ink)]",
  failed: "bg-destructive",
  unreachable: "bg-[#e08a2e]",
};

/** Pill colors per delivery status. */
export const STATUS_PILL: Record<BillingLogStatus, string> = {
  read: "bg-[var(--color-success-soft)] text-[var(--color-success-ink)]",
  delivered: "bg-[#e4eefb] text-[#1e5aa0] dark:bg-[#16273d] dark:text-[#8ebcf0]",
  sent: "bg-[var(--color-field)] text-muted-foreground",
  queued: "bg-[var(--color-warning-soft)] text-[var(--color-warning-ink)]",
  failed: "bg-destructive/10 text-destructive",
  unreachable: "bg-[var(--color-warning-soft)] text-[var(--color-warning-ink)]",
  not_sent: "bg-[var(--color-field)] text-muted-foreground",
};

export const nf = (value: number) => value.toLocaleString("en-PK");

/** Whole-number share, "<1%" for a tiny non-zero share, "—" when there is nothing to divide. */
export function percentOf(part: number, whole: number): string {
  if (!whole) return "—";
  const value = Math.round((part / whole) * 100);
  return part > 0 && value === 0 ? "<1%" : `${value}%`;
}
