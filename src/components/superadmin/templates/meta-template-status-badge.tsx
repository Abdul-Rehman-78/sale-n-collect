import {
  metaApprovalDisplayLabel,
  type MetaTemplateApproval,
  type MetaTemplateApprovalState,
} from "@/lib/superadmin/template-catalog-list";
import { cn } from "@/lib/utils";

const BADGE_STYLES: Record<MetaTemplateApprovalState, string> = {
  approved:
    "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200",
  pending:
    "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-100",
  rejected: "border-red-200 bg-red-50 text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200",
  not_found: "border-red-200 bg-red-50 text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200",
  unconfigured: "border-border bg-muted text-muted-foreground",
};

export function MetaTemplateStatusBadge({
  approval,
  size = "sm",
  className,
}: {
  approval: MetaTemplateApproval;
  size?: "sm" | "xs";
  className?: string;
}) {
  const label = metaApprovalDisplayLabel(approval);
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full border font-medium",
        size === "xs" ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-[11px]",
        BADGE_STYLES[approval.state],
        className,
      )}
      title={approval.rawStatus ? `Meta status: ${approval.rawStatus}` : undefined}
    >
      {label}
    </span>
  );
}
