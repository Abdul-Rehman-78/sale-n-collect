import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function CollectionsRouteSkeleton({
  label,
  className,
  children,
  fill = false,
}: {
  label: string;
  className?: string;
  children: ReactNode;
  fill?: boolean;
}) {
  return (
    <div
      className={cn("erp-english-only-pane min-w-0", fill && "flex min-h-0 flex-1 flex-col")}
      dir="ltr"
      lang="en"
      role="status"
      aria-label={label}
      aria-busy="true"
    >
      <span className="sr-only">{label}</span>
      <div aria-hidden className={cn("min-w-0", fill && "flex min-h-0 min-w-0 flex-1 flex-col", className)}>
        {children}
      </div>
    </div>
  );
}

/** Animated placeholder mark (shimmer sweep). Card surfaces stay still; only these marks move. */
export function CollectionsBone({ className, light = false }: { className?: string; light?: boolean }) {
  return <div className={cn("erp-ld-bone", light && "erp-ld-bone-light", className)} />;
}

export function CollectionsSkeletonCard({ className, children }: { className?: string; children?: ReactNode }) {
  return (
    <div
      className={cn(
        "erp-dash-rise rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function CollectionsKpiSkeleton({ className }: { className?: string }) {
  return (
    <CollectionsSkeletonCard className={cn("flex h-36 flex-col justify-between p-4", className)}>
      <CollectionsBone className="h-3 w-24" />
      <CollectionsBone className="h-7 w-32" />
      <CollectionsBone className="h-9 w-full rounded-lg" />
    </CollectionsSkeletonCard>
  );
}
