"use client";

import { SpringDotMatrix } from "@/components/ui/spring-dot-matrix";
import { useI18n } from "@/components/language-provider";
import { cn } from "@/lib/utils";

export type SalesSheetProgress = { phase: "extracting" } | { phase: "done" } | { phase: "making"; index: number; total: number };

export function SalesSheetProgressRow({ progress }: { progress: SalesSheetProgress }) {
  const { t } = useI18n();
  const label = progress.phase === "extracting"
    ? t("instructions.sales.importStatus.extracting")
    : progress.phase === "done"
      ? t("instructions.sales.importStatus.done")
      : t("instructions.sales.importStatus.making", { n: String(progress.index) });
  const value = progress.phase === "extracting" ? 0 : progress.phase === "done" ? 1 : progress.index;
  const max = progress.phase === "making" ? progress.total : 1;

  return (
    <div className="flex min-h-11 w-full items-center justify-center px-2 py-0.5" role="status" aria-live="polite" aria-busy="true">
      <div
        className={cn(
          "inline-flex max-w-full items-center gap-2.5 rounded-full",
          "bg-[color-mix(in_oklab,var(--color-chart-sales)_10%,var(--card))]",
          "px-4 py-2.5 ring-1 ring-[color-mix(in_oklab,var(--color-chart-sales)_18%,transparent)]",
        )}
      >
        <SpringDotMatrix compact className="shrink-0 translate-y-px opacity-95" />
        <p className="text-sm font-medium text-[var(--color-ink)]">{label}</p>
        <progress
          className="h-1.5 w-16 overflow-hidden rounded-full accent-[var(--color-chart-sales)]"
          value={value}
          max={max}
          aria-label={label}
        />
      </div>
    </div>
  );
}
