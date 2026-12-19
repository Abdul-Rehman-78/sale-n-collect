"use client";

import { useEffect, useState } from "react";
import { AlertCircle } from "lucide-react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AppLink } from "@/components/loading/app-link";
import { PartyAvatar } from "@/components/collections/party-avatar";
import { HighlightedText } from "@/components/ui/command-palette/highlighted-text";
import { chartMobileTouchClass } from "@/components/ui/chart";
import { pkr } from "@/lib/format";
import type { InsightsWidgetSize, SalesFbrInsightData } from "@/lib/insights-hub/types";
import { cn } from "@/lib/utils";

export function SalesFbrWidget({
  data,
  size,
  searchQuery,
  onInspect,
}: {
  data: SalesFbrInsightData;
  size: InsightsWidgetSize;
  searchQuery: string;
  onInspect: () => void;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const hasChart = data.chart.some((pt) => pt.value > 0);
  const maxCustomer = data.topCustomers[0]?.amount || 1;
  const visibleCustomers = size === "compact" ? data.topCustomers.slice(0, 3) : data.topCustomers.slice(0, 5);

  return (
    <div className="flex flex-col gap-3.5">
      {/* Main split: Chart + Top Customers / PRAL Failures */}
      <div className={cn("grid gap-3.5", size === "wide" ? "grid-cols-1 @2xl:grid-cols-12" : "grid-cols-1")}>
        {size !== "compact" ? (
          <div className={cn("flex flex-col rounded-2xl border border-[var(--color-border-subtle)] p-3.5", size === "wide" ? "@2xl:col-span-7" : "")}>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">Sales trajectory</span>
            </div>
            {mounted && hasChart ? (
              <div className={cn("min-h-[210px] w-full min-w-0 flex-1", chartMobileTouchClass)}>
                <ResponsiveContainer width="100%" height="100%" minHeight={210} minWidth={0}>
                  <BarChart data={data.chart} margin={{ top: 8, right: 6, left: 0, bottom: 0 }}>
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--color-muted-on-field)" }} tickLine={false} axisLine={false} />
                    <YAxis hide />
                    <Tooltip
                      cursor={{ fill: "var(--color-field)" }}
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const row = payload[0].payload as { label: string; value: number };
                        return (
                          <div className="rounded-xl border border-[var(--color-border-subtle)] bg-popover px-3 py-1.5 text-xs shadow-md">
                            <p className="font-semibold text-foreground">{row.label}</p>
                            <p className="tabular-nums text-muted-foreground">{pkr(row.value)}</p>
                          </div>
                        );
                      }}
                    />
                    <Bar dataKey="value" fill="var(--color-forest)" radius={[6, 6, 0, 0]} maxBarSize={36} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="flex min-h-[180px] flex-1 items-center justify-center rounded-xl bg-[var(--color-field)]/60 text-xs text-muted-foreground">
                No chart buckets in this period
              </div>
            )}
          </div>
        ) : null}

        <div className={cn("flex flex-col gap-3", size === "wide" ? "@2xl:col-span-5" : "")}>
          {data.topFailedInvoices.length > 0 ? (
            <div className="rounded-2xl border border-destructive/20 bg-destructive/[0.04] p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-destructive">
                  <AlertCircle className="size-3.5" aria-hidden />
                  Recent PRAL rejections
                </span>
                <button
                  type="button"
                  onClick={onInspect}
                  className="text-[11px] font-semibold text-destructive underline-offset-2 hover:underline"
                >
                  Inspect all
                </button>
              </div>
              <ul className="flex flex-col gap-1.5">
                {data.topFailedInvoices.slice(0, size === "compact" ? 2 : 3).map((inv) => {
                  const cleanCode = inv.code && inv.code !== "—" ? inv.code.trim() : "";
                  return (
                    <li key={inv.id} className="flex items-center justify-between gap-2 text-xs">
                      <AppLink href={inv.href} className="min-w-0 truncate font-medium text-foreground hover:underline">
                        <HighlightedText text={`${inv.number} · ${inv.partyName}`} query={searchQuery} />
                      </AppLink>
                      {cleanCode ? (
                        <span className="shrink-0 rounded-full bg-destructive/15 px-2 py-0.5 text-[10.5px] font-semibold tabular-nums text-destructive">
                          {cleanCode}
                        </span>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}

          {visibleCustomers.length > 0 ? (
            <div className="rounded-2xl bg-[var(--color-field)] p-3.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-foreground">Top customers</span>
                <button type="button" onClick={onInspect} className="text-[11px] font-medium text-muted-foreground hover:text-foreground">
                  Recent invoices →
                </button>
              </div>
              <ul className="flex flex-col gap-2">
                {visibleCustomers.map((cust) => (
                  <li key={cust.id} className="flex items-center gap-2.5 text-xs">
                    <PartyAvatar name={cust.name} className="size-7" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium text-foreground">
                          <HighlightedText text={cust.name} query={searchQuery} />
                        </span>
                        <span className="shrink-0 font-semibold tabular-nums text-foreground">
                          {pkr(cust.amount)}
                        </span>
                      </div>
                      <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-card">
                        <div
                          className="h-full rounded-full bg-[var(--color-forest)]"
                          style={{ width: `${Math.max(5, Math.round((cust.amount / maxCustomer) * 100))}%` }}
                        />
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {size === "compact" && data.topFailedInvoices.length === 0 && visibleCustomers.length === 0 ? (
            <div className="rounded-2xl bg-[var(--color-field)] px-3.5 py-2.5 text-xs text-muted-foreground tabular-nums">
              {pkr(data.grossSales)} · {data.invoiceCount} posted · avg {pkr(data.avgInvoice)}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
