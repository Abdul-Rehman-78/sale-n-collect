"use client";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { EmailStatusTone } from "./health";

export type EmailStatusBadgeProps = {
  tone: EmailStatusTone;
  label: string;
  className?: string;
};

/**
 * Status pill for email health. The label carries the meaning, so colour is never the only cue.
 * Tones map onto the ERP Badge variants; warning uses the warning soft token.
 */
export function EmailStatusBadge({ tone, label, className }: EmailStatusBadgeProps) {
  switch (tone) {
    case "ready":
    case "active":
      return (
        <Badge
          variant="success"
          className={cn("bg-[var(--color-success-soft)]", className)}
        >
          <span className="min-w-0 truncate">{label}</span>
        </Badge>
      );
    case "pending":
    case "verifying":
      return (
        <Badge variant="violet" className={className}>
          <span className="min-w-0 truncate">{label}</span>
        </Badge>
      );
    case "warning":
      return (
        <Badge
          variant="neutral"
          className={cn(
            "bg-[var(--color-warning-soft)] text-[var(--color-warning-ink)]",
            className
          )}
        >
          <span className="min-w-0 truncate">{label}</span>
        </Badge>
      );
    case "danger":
      return (
        <Badge variant="danger" className={className}>
          <span className="min-w-0 truncate">{label}</span>
        </Badge>
      );
    case "neutral":
    case "not_enabled":
    default:
      return (
        <Badge variant="neutral" className={className}>
          <span className="min-w-0 truncate">{label}</span>
        </Badge>
      );
  }
}
