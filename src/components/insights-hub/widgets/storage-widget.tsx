"use client";

import {
  buildStorageCategories,
  CompositionBar,
  DB_COLOR,
  FILES_COLOR,
  formatShare,
  LegendDot,
  LEVEL_META,
  levelKeyOf,
  UsageBar,
} from "@/components/superadmin/analytics/storage-ui";
import { HighlightedText } from "@/components/ui/command-palette/highlighted-text";
import { formatStorageBytes } from "@/lib/storage-quota/evaluate";
import type { InsightsWidgetSize, StorageInsightData } from "@/lib/insights-hub/types";
import { cn } from "@/lib/utils";

export function StorageWidget({
  data,
  size,
  searchQuery,
  onInspect,
}: {
  data: StorageInsightData;
  size: InsightsWidgetSize;
  searchQuery: string;
  onInspect: () => void;
}) {
  const key = levelKeyOf(data.level, data.effectiveLimitBytes);
  const meta = LEVEL_META[key];
  const isWide = size === "wide";
  const hasCap = data.effectiveLimitBytes !== null;
  const nonZeroCats = buildStorageCategories(data).filter((c) => c.bytes > 0);

  return (
    <div className={cn("grid items-start gap-3.5", isWide ? "grid-cols-1 @2xl:grid-cols-12" : "grid-cols-1")}>
      <div className={cn("flex flex-col gap-3.5", isWide ? "@2xl:col-span-5" : "")}>
        {/* Headline footprint + cap bar */}
        <div className="rounded-2xl bg-[var(--color-field)] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-baseline gap-2">
              <span className="text-2xl font-bold tracking-tight tabular-nums text-[var(--color-ink)]">
                {formatStorageBytes(data.totalBytes)}
              </span>
              {hasCap ? (
                <span className="text-xs text-muted-foreground tabular-nums">
                  of {formatStorageBytes(data.effectiveLimitBytes!)}
                </span>
              ) : null}
            </p>
            <span className={cn("inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold", meta.pill)}>
              {meta.label}
              {data.percentUsed !== null ? ` · ${data.percentUsed}%` : ""}
            </span>
          </div>

          {hasCap ? <UsageBar percent={data.percentUsed} level={key} className="mt-3" /> : null}

          {data.planName || hasCap ? (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-muted-foreground">
              {data.planName ? <span>Plan: {data.planName}</span> : <span />}
              {hasCap ? (
                <span>
                  {data.enforcement === "warn_only" ? "Warn only at cap" : "Blocks uploads at cap"}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Files vs DB composition */}
        <div>
          <CompositionBar fileBytes={data.fileBytes} dbBytes={data.dbBytes} />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
              <LegendDot color={FILES_COLOR} />
              Files <strong className="text-foreground">{formatStorageBytes(data.fileBytes)}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
              <LegendDot color={DB_COLOR} />
              Database <strong className="text-foreground">{formatStorageBytes(data.dbBytes)}</strong>
            </span>
          </div>
        </div>

        {/* Top Database Tables */}
        {data.breakdown.topTables.length > 0 ? (
          <div className="rounded-2xl bg-[var(--color-field)] p-3.5">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-semibold text-foreground">Largest database tables</span>
              <button type="button" onClick={onInspect} className="text-[11px] font-medium text-muted-foreground hover:text-foreground">
                All tables →
              </button>
            </div>
            <ul className="flex flex-col gap-1.5">
              {data.breakdown.topTables.slice(0, size === "compact" ? 3 : 5).map((tbl) => (
                <li key={tbl.table} className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-mono text-[11.5px] text-foreground">
                    <HighlightedText text={tbl.table} query={searchQuery} />
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums text-muted-foreground">
                    {formatStorageBytes(tbl.bytes)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      {/* Category breakdown (non-zero categories only) */}
      {size !== "compact" && nonZeroCats.length > 0 ? (
        <div className={cn("flex flex-col gap-3 rounded-2xl border border-[var(--color-border-subtle)] p-3.5", isWide ? "@2xl:col-span-7" : "")}>
          {nonZeroCats.map((cat) => (
            <div key={cat.label} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-3 text-xs tabular-nums">
                <span className="font-medium text-foreground">{cat.label}</span>
                <span>
                  <strong className="font-semibold text-foreground">{formatStorageBytes(cat.bytes)}</strong>{" "}
                  <span className="inline-block min-w-9 text-right text-[11px] text-muted-foreground">
                    {formatShare(cat.share)}
                  </span>
                </span>
              </div>
              <span className="block h-1.5 rounded-full bg-[var(--color-field)]">
                <span
                  className="block h-full rounded-full"
                  style={{ width: `${Math.max(1.5, cat.share)}%`, background: cat.color }}
                />
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
