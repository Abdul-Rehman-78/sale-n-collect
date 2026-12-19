"use client";

import { AppLink as Link } from "@/components/loading/app-link";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useCollectionsImport } from "@/components/collections/collections-import-runner";
import {
  hideDocumentImportPopup,
  setDocumentImportPath,
  useDocumentImportJob,
  useDocumentImportPopupHidden,
} from "@/components/sales-import/document-import-job";
import { useI18n } from "@/components/language-provider";
import { cn } from "@/lib/utils";

export function DocumentImportPopup({ offsetBottom = false }: { offsetBottom?: boolean }) {
  const pathname = usePathname();
  const job = useDocumentImportJob();
  const hidden = useDocumentImportPopupHidden();
  const collections = useCollectionsImport();
  const { t } = useI18n();

  useEffect(() => {
    setDocumentImportPath(pathname);
  }, [pathname]);

  const collectionsOpen = Boolean(collections?.job && collections.job.done < collections.job.total);
  if (!job || hidden || pathname === job.returnHref) return null;

  const running = job.phase === "extracting" || job.phase === "making";
  const title = job.phase === "error"
    ? t("instructions.sales.background.stopped")
    : job.phase === "complete"
      ? job.kind === "sheet"
        ? t("instructions.sales.background.done", { n: job.created })
        : t("instructions.sales.background.ready")
      : job.kind === "sheet"
        ? t("instructions.sales.background.title")
        : t("instructions.sales.background.file");
  const detail = job.phase === "error"
    ? job.error
    : job.phase === "making"
      ? t("instructions.sales.background.making", { n: job.index, total: job.total })
      : job.phase === "complete" && job.kind === "sheet" && job.issues
        ? t("instructions.sales.background.issues", { n: job.issues })
        : job.phase === "extracting"
          ? t("instructions.sales.background.extracting")
          : job.fileName;

  return (
    <aside
      className={cn(
        "erp-doc-import-popup fixed z-50 w-[min(16.5rem,calc(100vw-2rem))] rounded-2xl border border-[var(--color-border-subtle)] bg-card p-3 text-start shadow-[0_8px_30px_rgb(19_19_19/8%)]",
        "end-4 max-md:bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:bottom-[calc(1.5rem+env(safe-area-inset-bottom,0px))]",
        offsetBottom && "max-md:bottom-[calc(9.5rem+env(safe-area-inset-bottom,0px))] md:bottom-[calc(6.5rem+env(safe-area-inset-bottom,0px))]",
        collectionsOpen && "max-md:bottom-[calc(13.5rem+env(safe-area-inset-bottom,0px))] md:bottom-[calc(8.5rem+env(safe-area-inset-bottom,0px))]",
      )}
      role="status"
      aria-live="polite"
    >
      <p className="truncate text-sm font-semibold text-[var(--color-ink)]">{title}</p>
      {detail ? <p className={cn("mt-1 line-clamp-2 text-sm", job.phase === "error" ? "text-destructive" : "text-muted-foreground")}>{detail}</p> : null}
      {running ? (
        <progress
          className="mt-3 block h-1.5 w-full accent-[var(--color-forest)]"
          value={job.phase === "making" ? job.index : undefined}
          max={job.phase === "making" ? Math.max(job.total, 1) : undefined}
          aria-label={title}
        />
      ) : (
        <div className="mt-3 flex items-center gap-2">
          {job.reviewHref || job.kind === "sheet" ? (
            <Link
              href={job.kind === "sheet" ? job.returnHref : job.reviewHref || job.returnHref}
              className="inline-flex h-9 items-center rounded-xl px-2 text-sm font-medium text-[var(--color-ink)] underline-offset-2 hover:underline"
              onClick={() => hideDocumentImportPopup()}
            >
              {job.kind === "sheet" ? t("instructions.sales.background.view") : t("instructions.sales.background.open")}
            </Link>
          ) : null}
          <button
            type="button"
            className="inline-flex h-9 items-center rounded-xl px-2 text-sm font-medium text-muted-foreground"
            onClick={() => hideDocumentImportPopup()}
          >
            {t("instructions.sales.background.close")}
          </button>
        </div>
      )}
    </aside>
  );
}
