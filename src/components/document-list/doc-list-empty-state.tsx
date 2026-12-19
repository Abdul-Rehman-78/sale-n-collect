"use client";

import { AppLink as Link } from "@/components/loading/app-link";
import { FilePlus2, FileSearch, Upload } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { useI18n } from "@/components/language-provider";
import { cn } from "@/lib/utils";

const PRIMARY = "bg-[var(--color-ink-solid)] text-[var(--color-on-ink)] hover:bg-[var(--color-ink-solid)]/90";

/** Richer list empty states: nothing created yet, or filters that match nothing. */
export function DocListEmptyState({
  kind,
  canCreate,
  newHref,
  importHref,
  onClearFilters,
}: {
  kind: "first" | "filtered";
  canCreate: boolean;
  newHref: string;
  importHref: string | null;
  onClearFilters: () => void;
}) {
  const { t } = useI18n();
  const first = kind === "first";
  const Icon = first ? FilePlus2 : FileSearch;

  return (
    <div className="mx-auto flex max-w-sm flex-col items-center gap-3 px-2 py-6 text-center text-[var(--color-ink)]">
      <span
        aria-hidden
        className={cn(
          "grid size-16 place-items-center rounded-full",
          first ? "bg-[var(--color-chart-sales)] text-[var(--color-on-forest)]" : "bg-[var(--color-violet-soft)]"
        )}
      >
        <Icon className="size-7" strokeWidth={1.6} />
      </span>
      <h2 className="text-lg font-semibold tracking-[-0.01em]">
        {first ? t("common.noDocumentsYet") : t("docList.noMatchTitle")}
      </h2>
      <p className="text-sm leading-relaxed text-[var(--color-ink-2)] text-pretty">
        {first ? (canCreate ? t("docList.emptyHint") : null) : t("common.noMatchFilters")}
      </p>
      <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
        {first ? (
          <>
            {canCreate ? (
              <Link href={newHref} className={cn(buttonVariants(), "h-11 rounded-full px-5", PRIMARY)}>
                {t("docList.newInvoiceShort")}
              </Link>
            ) : null}
            {canCreate && importHref ? (
              <Link href={importHref} className={cn(buttonVariants({ variant: "outline" }), "h-11 gap-2 rounded-full px-5")}>
                <Upload className="size-4" strokeWidth={1.75} aria-hidden />
                {t("docList.importDocument")}
              </Link>
            ) : null}
          </>
        ) : (
          <button
            type="button"
            onClick={onClearFilters}
            className={cn(buttonVariants(), "h-11 cursor-pointer rounded-full px-5", PRIMARY)}
          >
            {t("docList.clearFilters")}
          </button>
        )}
      </div>
    </div>
  );
}
