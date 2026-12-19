import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export type EmailBadgeCountProps = {
  count: number;
  /** When set, shows "count/total", for example "2/4 granted". */
  total?: number;
  tone?: "neutral" | "violet" | "success";
  /** Accessible text, for example "2 of 4 granted". Falls back to the visible text. */
  ariaLabel?: string;
  className?: string;
};

/** Small numeric counter. Uses Western digits in every locale. */
export function EmailBadgeCount({
  count,
  total,
  tone = "neutral",
  ariaLabel,
  className,
}: EmailBadgeCountProps) {
  const text = total !== undefined ? `${count}/${total}` : String(count);
  const variant = tone === "success" ? "success" : tone === "violet" ? "violet" : "neutral";
  return (
    <Badge
      variant={variant}
      aria-label={ariaLabel}
      className={cn("tabular-nums", className)}
    >
      {text}
    </Badge>
  );
}
