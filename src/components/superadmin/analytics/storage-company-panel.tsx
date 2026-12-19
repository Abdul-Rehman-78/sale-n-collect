"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, ArrowUpRight, RefreshCw, X } from "lucide-react";
import {
  getSuperadminCompanyStorageDetail,
  recomputeSuperadminStorage,
  type SuperadminStorageCompanyRow,
} from "@/actions/superadmin-analytics";
import { Skeleton } from "@/components/ui/skeleton";
import { formatStorageBytes, formatStorageMb } from "@/lib/storage-quota/evaluate";
import type { CompanyStorageSummary } from "@/lib/storage-quota/types";
import { cn } from "@/lib/utils";
import {
  DB_COLOR,
  FILES_COLOR,
  LEVEL_META,
  StorageCapEditor,
  StorageCategoryList,
  levelKeyOf,
} from "./storage-ui";

function Ring({ summary }: { summary: CompanyStorageSummary }) {
  const capped = summary.effectiveLimitBytes !== null;
  const key = levelKeyOf(summary.level, summary.effectiveLimitBytes);
  const pct = summary.percentUsed ?? 0;
  const bg = capped
    ? `conic-gradient(${LEVEL_META[key].fill} ${Math.min(100, pct) * 3.6}deg, #ECEAE5 0)`
    : `conic-gradient(${FILES_COLOR} ${(summary.fileBytes / Math.max(1, summary.totalBytes)) * 360}deg, ${DB_COLOR} 0)`;
  return (
    <div
      className="relative size-[116px] shrink-0 rounded-full"
      style={{ background: bg }}
      role="img"
      aria-label={capped ? `${pct} percent of cap used` : "No cap set"}
    >
      <div className="absolute inset-[14px] flex flex-col items-center justify-center rounded-full bg-card">
        <span
          className={cn(
            "leading-tight font-bold tracking-tight tabular-nums text-foreground",
            capped ? "text-2xl" : "text-[17px]",
          )}
        >
          {capped ? `${Math.round(pct)}%` : "No cap"}
        </span>
        <span className="text-xs text-muted-foreground">{capped ? "of cap" : "tracked"}</span>
      </div>
    </div>
  );
}

/** Detail for one company: ring, category breakdown and an inline cap editor. */
export function StorageCompanyPanel({
  row,
  onClose,
  className,
}: {
  row: SuperadminStorageCompanyRow;
  onClose: () => void;
  className?: string;
}) {
  const router = useRouter();
  const [summary, setSummary] = useState<CompanyStorageSummary | null>(null);
  const [recomputing, startRecompute] = useTransition();

  const load = useCallback(async () => {
    try {
      const detail = await getSuperadminCompanyStorageDetail(row.tenantId);
      setSummary(detail.summary);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load storage detail.");
    }
  }, [row.tenantId]);

  useEffect(() => {
    setSummary(null);
    void load();
  }, [load]);

  function afterSave() {
    void load();
    router.refresh();
  }

  function recalc() {
    startRecompute(async () => {
      const res = await recomputeSuperadminStorage(row.tenantId);
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success("Storage recalculated");
      await load();
      router.refresh();
    });
  }

  const key = summary ? levelKeyOf(summary.level, summary.effectiveLimitBytes) : levelKeyOf(row.level, row.effectiveLimitBytes);
  const meta = LEVEL_META[key];
  const warnOnly = summary?.enforcement === "warn_only";

  let alertTitle = "";
  let alertBody = "";
  if (summary && summary.effectiveLimitBytes !== null) {
    if (summary.level === "full") {
      alertTitle = warnOnly ? "Over the cap, warn only" : "Uploads are blocked";
      alertBody = warnOnly
        ? "Uploads still work and the team sees a warning."
        : "New file uploads fail until space is freed or the cap is raised.";
    } else if (summary.level === "critical" || summary.level === "warning") {
      alertTitle = "Close to the cap";
      alertBody = `${formatStorageBytes(summary.remainingBytes ?? 0)} left before ${warnOnly ? "the warning escalates." : "uploads are blocked."}`;
    }
  }

  return (
    <aside
      aria-label="Company storage detail"
      className={cn(
        "flex min-w-0 flex-col gap-5 rounded-[var(--radius-card)] bg-card p-5 sm:p-[22px]",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[17px] leading-snug font-semibold text-foreground">{row.companyName}</h3>
          <p className="mt-0.5 text-[12.5px] text-muted-foreground">{row.tenantId}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close detail"
          className="-mt-1.5 -mr-1.5 inline-flex size-10 shrink-0 items-center justify-center rounded-full text-foreground transition-colors hover:bg-[var(--color-field)]"
        >
          <X className="size-[18px]" aria-hidden />
        </button>
      </div>

      {!summary ? (
        <div className="flex flex-col gap-4">
          <Skeleton className="h-[116px] w-full rounded-2xl" />
          <Skeleton className="h-40 w-full rounded-2xl" />
          <Skeleton className="h-48 w-full rounded-2xl" />
        </div>
      ) : (
        <>
          <div className="flex items-center gap-5">
            <Ring summary={summary} />
            <div className="flex min-w-0 flex-col gap-1.5">
              <span className={cn("w-fit rounded-full px-3 py-1 text-[12.5px] font-semibold", meta.pill)}>
                {meta.label}
              </span>
              <p className="text-xl font-semibold tabular-nums text-foreground">
                {formatStorageBytes(summary.totalBytes)}{" "}
                <span className="text-[13.5px] font-normal text-muted-foreground">
                  {summary.effectiveLimitBytes !== null
                    ? `of ${formatStorageBytes(summary.effectiveLimitBytes)}`
                    : "in use"}
                </span>
              </p>
              <p className="text-[13px] tabular-nums text-muted-foreground">
                {summary.fileCount.toLocaleString()} files · {summary.dbRowCount.toLocaleString()} records
              </p>
            </div>
          </div>

          {alertTitle ? (
            <div role="status" className={cn("flex gap-2.5 rounded-2xl px-3.5 py-3", meta.tint)}>
              <AlertTriangle className="mt-0.5 size-[18px] shrink-0" aria-hidden />
              <p className="text-[13.5px] leading-snug">
                <strong className="font-semibold">{alertTitle}.</strong> {alertBody}
              </p>
            </div>
          ) : null}

          <div className="flex flex-col gap-3">
            <p className="text-[12.5px] font-semibold tracking-wide text-muted-foreground uppercase">
              What is using the space
            </p>
            <StorageCategoryList summary={summary} barClassName="h-1.5" />
          </div>

          <div className="flex flex-col gap-3.5 border-t border-[var(--color-border-subtle)] pt-[18px]">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-[12.5px] font-semibold tracking-wide text-muted-foreground uppercase">
                Storage cap
              </p>
              <p className="text-[12.5px] text-muted-foreground">
                {summary.overrideMode === "custom"
                  ? "Custom override"
                  : summary.overrideMode === "unlimited"
                    ? "Unlimited override"
                    : summary.planName
                      ? `${summary.planName} plan · ${formatStorageMb(summary.planLimitMb)}`
                      : "No plan"}
              </p>
            </div>
            <StorageCapEditor
              tenantId={row.tenantId}
              summary={summary}
              showEnforcement={false}
              onSaved={afterSave}
            />
          </div>

          <div className="flex flex-col gap-2">
            <Link
              href={`/superadmin/companies/${encodeURIComponent(row.tenantId)}?tab=usage`}
              className="flex min-h-11 items-center justify-between gap-2.5 rounded-full border border-[var(--color-control-border)] px-4 text-sm font-semibold text-foreground transition-colors hover:bg-[var(--color-field)]"
            >
              <span>Open full usage for this company</span>
              <ArrowUpRight className="size-4" aria-hidden />
            </Link>
            <button
              type="button"
              onClick={recalc}
              disabled={recomputing}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-full text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-60"
            >
              <RefreshCw className={cn("size-3.5", recomputing && "animate-spin")} aria-hidden />
              {recomputing ? "Recalculating…" : "Recalculate this company"}
            </button>
          </div>
        </>
      )}
    </aside>
  );
}
