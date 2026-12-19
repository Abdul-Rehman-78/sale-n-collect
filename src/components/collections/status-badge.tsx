"use client";

import { AlertTriangle } from "lucide-react";
import { statusConfig } from "@/lib/collections/status";
import { cn } from "@/lib/utils";

/** Status pill — colour plus text label and dot (colour never the only signal). */
export function CollectionStatusBadge({
  status,
  overdue,
  daysOverdue,
  awaitingPayment,
  className,
  variant = "default",
}: {
  status: string;
  overdue?: boolean;
  daysOverdue?: number;
  /** Highlight rows awaiting client payment (sent / in process / invoiced with balance). */
  awaitingPayment?: boolean;
  className?: string;
  variant?: "default" | "workspace";
}) {
  const cfg = statusConfig(status);
  const workspaceTone = status === "paid" ? "text-[var(--color-success-ink)] bg-[var(--color-success-ink)]/10"
    : status === "pending" || status === "in_process" ? "text-[var(--color-warning-ink)] bg-[var(--color-warning-ink)]/10"
    : status === "invoiced" ? "text-blue-700 bg-blue-50 dark:text-blue-300 dark:bg-blue-950/40"
    : status === "sent" ? "text-violet-700 bg-violet-50 dark:text-violet-300 dark:bg-violet-950/40"
    : "text-muted-foreground bg-[var(--color-field)]";
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-1", className)}>
      <span
        className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", variant === "workspace" && workspaceTone)}
        style={variant === "default" ? { backgroundColor: cfg.tint, color: cfg.color } : undefined}
      >
        <span className="size-1.5 rounded-full bg-current" style={variant === "default" ? { backgroundColor: cfg.color } : undefined} aria-hidden />
        {cfg.label}
      </span>
      {awaitingPayment ? (
        <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          Payment pending
        </span>
      ) : null}
      {overdue ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-600 dark:bg-red-950/40 dark:text-red-400">
          <AlertTriangle className="size-3" aria-hidden />
          {daysOverdue ? `${daysOverdue}d overdue` : "Overdue"}
        </span>
      ) : null}
    </span>
  );
}
