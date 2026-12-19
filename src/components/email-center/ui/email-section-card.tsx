"use client";

import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export type EmailSectionCardProps = {
  title: ReactNode;
  description?: ReactNode;
  /** Controls placed at the end of the header row (wraps below them on small screens). */
  action?: ReactNode;
  /** Small status element shown next to the title, for example an EmailStatusBadge. */
  badge?: ReactNode;
  children?: ReactNode;
  /** DOM id, used as a scroll anchor. */
  id?: string;
  as?: "section" | "div";
  className?: string;
};

/**
 * ERP section card: 24px radius, subtle border, white surface.
 * min-w-0 and wrapping keep it inside its parent on narrow screens.
 */
export function EmailSectionCard({
  title,
  description,
  action,
  badge,
  children,
  id,
  as = "section",
  className,
}: EmailSectionCardProps) {
  const titleId = useId();
  const Component = as;
  const hasHeader = title !== undefined && title !== null && title !== false;

  return (
    <Component
      id={id}
      aria-labelledby={hasHeader ? titleId : undefined}
      className={cn(
        "min-w-0 max-w-full rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-4 md:p-5",
        className
      )}
    >
      {hasHeader || description || action ? (
        <header className="flex min-w-0 flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 basis-56">
            {hasHeader || badge ? (
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                {hasHeader ? (
                  <h2
                    id={titleId}
                    className="min-w-0 break-words text-base font-medium tracking-[-0.02em] text-foreground"
                  >
                    {title}
                  </h2>
                ) : null}
                {badge}
              </div>
            ) : null}
            {description ? (
              <div className="mt-1 break-words text-sm text-muted-foreground">
                {description}
              </div>
            ) : null}
          </div>
          {action ? (
            <div className="flex max-w-full shrink-0 flex-wrap items-center gap-2">
              {action}
            </div>
          ) : null}
        </header>
      ) : null}
      {children !== undefined && children !== null ? (
        <div className={cn("min-w-0", hasHeader || description || action ? "mt-4" : undefined)}>
          {children}
        </div>
      ) : null}
    </Component>
  );
}
