"use client";

import { useEffect, useState } from "react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AppLink } from "@/components/loading/app-link";
import { HighlightedText } from "@/components/ui/command-palette/highlighted-text";
import { chartMobileTouchClass } from "@/components/ui/chart";
import { pkr } from "@/lib/format";
import type { BankRecInsightData, InsightsWidgetSize } from "@/lib/insights-hub/types";
import { cn } from "@/lib/utils";

function formatStatementStatus(status: string): string {
  switch (status) {
    case "needs_review":
      return "Needs review";
    case "applied":
      return "Applied";
    case "reading":
      return "Reading";
    case "failed":
      return "Failed";
    case "uploaded":
      return "Uploaded";
    default:
      return status.replace(/_/g, " ");
  }
}

export function BankRecWidget({
  data,
  size,
  searchQuery,
  onInspect,
}: {
  data: BankRecInsightData;
  size: InsightsWidgetSize;
  searchQuery: string;
  onInspect: () => void;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const dash = data.dashboard;
  const hasMonths = dash.months.length > 0;
  const isWide = size === "wide";

  return (
    <div className="flex flex-col gap-3">
      {/* Top 3 bank KPI tiles */}
      <div className="grid grid-cols-2 gap-3 @md:grid-cols-3">
        <div className="rounded-2xl bg-[var(--color-field)] p-3.5">
          <span className="text-xs text-muted-foreground">Matched credits</span>
          <p className="mt-1 text-xl font-bold tracking-tight tabular-nums text-[var(--color-ink)]">
            {dash.matchedPercent}%
          </p>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-card">
            <div
              className="h-full rounded-full bg-[#5B38C8]"
              style={{ width: `${Math.min(100, Math.max(dash.matchedPercent > 0 ? 4 : 0, dash.matchedPercent))}%` }}
            />
          </div>
          {dash.matchedCount > 0 || dash.waitingCount > 0 ? (
            <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
              {[
                dash.matchedCount > 0 ? `${dash.matchedCount} matched` : null,
                dash.waitingCount > 0 ? `${dash.waitingCount} waiting` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          ) : null}
        </div>

        <div className="rounded-2xl bg-[var(--color-field)] p-3.5">
          <span className="text-xs text-muted-foreground">Latest balance</span>
          <p className="mt-1 text-xl font-bold tracking-tight tabular-nums text-[var(--color-ink)]">
            {dash.latestBalance !== null ? pkr(dash.latestBalance) : "—"}
          </p>
          {dash.latestBalanceDate ? (
            <p className="mt-1 text-[11px] text-muted-foreground">As of {dash.latestBalanceDate}</p>
          ) : null}
        </div>

        <div className={cn("col-span-2 rounded-2xl p-3.5 @md:col-span-1", dash.waitingCount > 0 ? "bg-[var(--color-warning-tint)]/65" : "bg-[var(--color-field)]")}>
          <span className="text-xs text-muted-foreground">Waiting credits</span>
          <p className="mt-1 text-xl font-bold tracking-tight tabular-nums text-[var(--color-ink)]">
            {pkr(dash.waitingAmount)}
          </p>
          {data.coverageGapDays > 0 ? (
            <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">{data.coverageGapDays}d gap</p>
          ) : null}
        </div>
      </div>

      {/* Container-responsive body */}
      <div className={cn("grid items-start gap-3", isWide ? "grid-cols-1 @2xl:grid-cols-12" : "grid-cols-1")}>
        <div className={cn("flex flex-col gap-3", isWide ? "@2xl:col-span-6" : "")}>
          {/* Pipeline 4-step strip */}
          <div className="grid grid-cols-4 gap-2">
            {[
              { label: "Uploaded", val: data.pipeline.uploaded },
              { label: "Read", val: data.pipeline.read },
              { label: "Review", val: data.pipeline.needsReview, warn: data.pipeline.needsReview > 0 },
              { label: "Applied", val: data.pipeline.applied },
            ].map((step) => (
              <div
                key={step.label}
                className={cn(
                  "rounded-xl px-2.5 py-2 text-center",
                  step.warn ? "bg-[var(--color-warning-tint)]" : "bg-[var(--color-field)]"
                )}
              >
                <span className="block text-[10.5px] font-medium text-muted-foreground">{step.label}</span>
                <span className="mt-0.5 block text-sm font-bold tabular-nums text-foreground">{step.val}</span>
              </div>
            ))}
          </div>

          {size !== "compact" && hasMonths ? (
            <div className="rounded-2xl border border-[var(--color-border-subtle)] p-3.5">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-semibold text-foreground">Bank cashflow (Credits vs Debits)</span>
                <button type="button" onClick={onInspect} className="text-[11px] font-medium text-muted-foreground hover:text-foreground">
                  Statements →
                </button>
              </div>
              {mounted ? (
                <div className={cn("h-36 w-full min-w-0", chartMobileTouchClass)}>
                  <ResponsiveContainer width="100%" height={144} minWidth={0}>
                    <BarChart data={dash.months.slice(-6)} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                      <XAxis dataKey="label" tick={{ fontSize: 10, fill: "var(--color-muted-on-field)" }} tickLine={false} axisLine={false} />
                      <YAxis hide />
                      <Tooltip
                        cursor={{ fill: "var(--color-field)" }}
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null;
                          const pt = payload[0].payload as { label: string; collected: number; paidOut: number };
                          return (
                            <div className="rounded-xl border border-[var(--color-border-subtle)] bg-popover px-3 py-1.5 text-xs shadow-md">
                              <p className="font-semibold">{pt.label}</p>
                              <p className="tabular-nums text-[var(--color-forest)]">Cr: {pkr(pt.collected)}</p>
                              <p className="tabular-nums text-[#5B38C8]">Dr: {pkr(pt.paidOut)}</p>
                            </div>
                          );
                        }}
                      />
                      <Bar dataKey="collected" fill="var(--color-forest)" radius={[4, 4, 0, 0]} maxBarSize={18} />
                      <Bar dataKey="paidOut" fill="#9B83F0" radius={[4, 4, 0, 0]} maxBarSize={18} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className={cn("flex flex-col gap-3", isWide ? "@2xl:col-span-6" : "")}>
          {data.firstReviewSlug ? (
            <AppLink
              href={`/collections/bank-statements/${data.firstReviewSlug}`}
              className="flex items-center justify-between gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/[0.08] px-3.5 py-2.5 text-xs font-medium text-foreground transition-colors hover:bg-amber-500/[0.14]"
            >
              <span className="truncate">
                Resume review: <strong>{data.firstReviewFileName}</strong> ({data.firstReviewRowCount} rows)
              </span>
              <span className="shrink-0 font-semibold">Open →</span>
            </AppLink>
          ) : null}

          {data.recentStatements.length > 0 ? (
            <div className="rounded-2xl bg-[var(--color-field)] p-3.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-foreground">Recent statements</span>
                {dash.topClients.length > 0 ? (
                  <span className="text-[11px] text-muted-foreground">{dash.topClients.length} clients</span>
                ) : null}
              </div>
              <ul className="flex flex-col gap-1.5">
                {data.recentStatements.slice(0, size === "compact" ? 2 : 3).map((st) => (
                  <li key={st.id} className="flex items-center justify-between gap-2 text-xs">
                    <AppLink
                      href={`/collections/bank-statements/${st.slug}`}
                      className="min-w-0 truncate font-medium text-foreground hover:underline"
                    >
                      <HighlightedText text={st.fileName} query={searchQuery} />
                    </AppLink>
                    <span className="shrink-0 rounded-full bg-card px-2 py-0.5 text-[10.5px] font-medium text-muted-foreground">
                      {formatStatementStatus(st.status)} · {st.rowCount}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
