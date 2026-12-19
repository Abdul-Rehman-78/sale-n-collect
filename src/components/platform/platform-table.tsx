import type { CSSProperties, ReactNode } from "react";
import { AlertCircle, Check, Circle } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatEmptyCell } from "@/components/platform/format-empty-cell";
import {
  PLATFORM_MOBILE_CARD_LIST,
  PLATFORM_TABLE_CELL,
  PLATFORM_TABLE_HEAD,
  PLATFORM_TABLE_ROW,
  PLATFORM_TABLE_SHELL,
} from "@/components/platform/platform-table-classes";

export {
  formatEmptyCell,
  PLATFORM_MOBILE_CARD_LIST,
  PLATFORM_TABLE_CELL,
  PLATFORM_TABLE_HEAD,
  PLATFORM_TABLE_ROW,
  PLATFORM_TABLE_SHELL,
};

export type PlatformStatusVariant = "success" | "warning" | "danger" | "muted";
export type PlatformStatusIcon = "dot" | "check" | "alert";

const STATUS_VARIANT_CLASS: Record<PlatformStatusVariant, string> = {
  success: "bg-[var(--color-success-ink)]/10 text-[var(--color-success-ink)]",
  warning: "bg-[var(--color-warning-ink)]/10 text-[var(--color-warning-ink)]",
  danger: "bg-destructive/10 text-destructive",
  muted: "bg-[var(--color-field)] text-muted-foreground",
};

export function PlatformMobileCardList({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={cn(PLATFORM_MOBILE_CARD_LIST, className)}>{children}</div>;
}

export function PlatformTableShell({
  children,
  minWidth,
  embedded = false,
  horizontalScroll = true,
  tableClassName,
  className,
  "aria-label": ariaLabel,
}: {
  children: ReactNode;
  minWidth?: CSSProperties["minWidth"];
  /** Keep horizontal scroll and drop the card border and radius. */
  embedded?: boolean;
  /** When false, table must fit the container (no horizontal scrollbar). */
  horizontalScroll?: boolean;
  tableClassName?: string;
  /** Extra classes on the scroll wrapper (e.g. `scrollbar-hide`). */
  className?: string;
  "aria-label"?: string;
}) {
  return (
    <div
      className={cn(
        embedded ? "erp-table-scroll overflow-x-auto" : PLATFORM_TABLE_SHELL,
        !horizontalScroll && "overflow-x-hidden",
        className
      )}
    >
      <table
        className={cn("w-full border-collapse text-sm [&_thead]:bg-[var(--color-field)]/60", tableClassName)}
        style={minWidth == null ? undefined : { minWidth }}
        aria-label={ariaLabel}
      >
        {children}
      </table>
    </div>
  );
}

export function PlatformTableEmptyRow({
  colSpan,
  children,
  className,
}: {
  colSpan: number;
  children: ReactNode;
  className?: string;
}) {
  return (
    <tr>
      <td colSpan={colSpan} className={cn("p-8 text-center text-muted-foreground", className)}>
        {children}
      </td>
    </tr>
  );
}

export function PlatformStatusLabel({
  label,
  variant,
  icon = "dot",
}: {
  label: string;
  variant: PlatformStatusVariant;
  icon?: PlatformStatusIcon;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium",
        STATUS_VARIANT_CLASS[variant]
      )}
    >
      {icon === "check" ? (
        <Check className="size-3 shrink-0" strokeWidth={2.5} aria-hidden />
      ) : icon === "alert" ? (
        <AlertCircle className="size-3 shrink-0" strokeWidth={2.25} aria-hidden />
      ) : (
        <Circle className="size-1.5 fill-current" aria-hidden />
      )}
      {label}
    </span>
  );
}
