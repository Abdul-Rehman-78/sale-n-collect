"use client";

import type { ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { EmailStatusBadge } from "./email-status-badge";
import type { EmailStatusTone } from "./health";

export type EmailReadinessAction =
  | { label: string; onClick: () => void; href?: undefined }
  | { label: string; href: string; onClick?: undefined };

export type EmailReadinessTileProps = {
  /** Caps label, for example "Sending". */
  label: string;
  tone: EmailStatusTone;
  /** Badge text, for example "Ready" or "Not enabled". */
  statusLabel: string;
  /** Optional muted line under the badge, for example the blocking reason or a small chip. Clamped to 2 lines. */
  detail?: ReactNode;
  action?: EmailReadinessAction;
  className?: string;
};

/** One readiness check (sending, receiving, routing, automation). min-h 88px. */
export function EmailReadinessTile({
  label,
  tone,
  statusLabel,
  detail,
  action,
  className,
}: EmailReadinessTileProps) {
  return (
    <div
      className={cn(
        "flex min-h-[88px] min-w-0 flex-col justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-4",
        // No detail and no action: do not stretch to the row height, which left an empty block on phones.
        !detail && !action && "max-md:self-start",
        className
      )}
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 break-words text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
          {label}
        </span>
        <EmailStatusBadge
          tone={tone}
          label={statusLabel}
          className="h-auto min-h-6 max-w-full shrink whitespace-normal py-0.5 text-center leading-snug"
        />
      </div>
      {detail ? (
        <div className="line-clamp-2 min-w-0 break-words text-xs text-muted-foreground">{detail}</div>
      ) : null}
      {action ? (
        action.href !== undefined ? (
          <a
            href={action.href}
            className={buttonVariants({
              variant: "ghost",
              className:
                "h-11 min-h-11 w-fit justify-start px-0 text-sm text-[var(--color-violet-deep)] hover:bg-transparent hover:underline",
            })}
          >
            {action.label}
          </a>
        ) : (
          <button
            type="button"
            onClick={action.onClick}
            className={buttonVariants({
              variant: "ghost",
              className:
                "h-11 min-h-11 w-fit justify-start px-0 text-sm text-[var(--color-violet-deep)] hover:bg-transparent hover:underline",
            })}
          >
            {action.label}
          </button>
        )
      ) : null}
    </div>
  );
}

/**
 * Two columns below lg (phones, and tablets where the 272px sidebar leaves little width),
 * four from lg so the desktop layout is unchanged.
 */
export function EmailReadinessGrid({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4">{children}</div>
  );
}
