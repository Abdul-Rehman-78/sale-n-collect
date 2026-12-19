"use client";

import { AppLink as Link } from "@/components/loading/app-link";
import { Bar, Cell, CartesianGrid, Line, XAxis, YAxis } from "recharts";
import { ChartBarChart, ChartComposedChart, ChartContainer, ChartTooltip } from "@/components/ui/chart";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type {
  AgingBucket,
  FinanceCompareMode,
  FinanceOverviewResponse,
  MonthlyPoint,
  PoPipelineStage,
} from "@/lib/insights/finance/types";
import { pkr } from "@/lib/format";
import { cn } from "@/lib/utils";
import { FbrQueueCard } from "./fbr-queue-card";
import { CategoryRankCard } from "./category-rank-card";
import { SupplierShareDonutCard } from "./supplier-share-donut-card";
import { QuickActionsCard } from "./quick-actions-card";
import { COMPARE_OPTIONS, SegmentedControl } from "./finance-insights-filter-bar";

const axisTick = { fill: "var(--color-ink-3)", fontSize: 12 };

function monthName(ym: string) {
  return new Date(`${ym}-01T00:00:00Z`).toLocaleString("en-PK", { month: "short", year: "numeric", timeZone: "UTC" });
}

/** Sales bars use forest (same as the home dashboard); purchase bars use violet. */
function barColor(trendType: "sales" | "purchases") {
  return trendType === "sales" ? "var(--color-chart-sales)" : "var(--color-violet-deep)";
}

function EmptyChart({ title, message }: { title: string; message: string }) {
  return (
    <div
      className="flex min-h-[200px] flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-border bg-muted/30 px-4 py-8 text-center"
      role="status"
    >
      <p className="text-sm font-medium text-[var(--color-ink)]">{title}</p>
      <p className="max-w-sm text-sm text-muted-foreground">{message}</p>
    </div>
  );
}

const axisProps = { tick: axisTick, tickLine: false, axisLine: false } as const;

type MonthTooltipProps = {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: MonthlyPoint }>;
  trendType: "sales" | "purchases";
  showCompare: boolean;
};

function MonthTooltip({ active, payload, trendType, showCompare }: MonthTooltipProps) {
  if (!active || !payload?.length) return null;
  const point = payload[0]?.payload;
  if (!point) return null;
  const title = monthName(point.month);
  if (point.future) {
    return (
      <div className="rounded-xl border border-[var(--color-border-subtle)] bg-card px-3 py-2 text-xs text-[var(--color-ink-2)] shadow-md">
        <p className="font-medium text-[var(--color-ink)]">{title}</p>
        <p>Upcoming · no activity yet</p>
      </div>
    );
  }
  const diff =
    showCompare && point.compareAmount !== undefined && point.compareAmount !== 0
      ? Math.round(((point.amount - point.compareAmount) / Math.abs(point.compareAmount)) * 100)
      : null;
  return (
    <div className="min-w-[180px] rounded-xl border border-[var(--color-border-subtle)] bg-card px-3 py-2.5 text-xs shadow-md">
      <p className="font-medium text-[var(--color-ink)]">{title}</p>
      <dl className="mt-1.5 space-y-1">
        <div className="flex justify-between gap-4">
          <dt className="text-[var(--color-ink-2)]">{trendType === "sales" ? "Posted sales" : "Net purchases"}</dt>
          <dd className="font-medium tabular-nums text-[var(--color-ink)]">{pkr(point.amount)}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-[var(--color-ink-2)]">Documents</dt>
          <dd className="tabular-nums text-[var(--color-ink)]">{point.docCount}</dd>
        </div>
        {trendType === "purchases" && point.payments > 0 ? (
          <div className="flex justify-between gap-4">
            <dt className="text-[var(--color-ink-2)]">Payments</dt>
            <dd className="tabular-nums text-[var(--color-ink)]">{pkr(point.payments)}</dd>
          </div>
        ) : null}
        {showCompare && point.compareAmount !== undefined ? (
          <div className="flex justify-between gap-4 border-t border-[var(--color-border-subtle)] pt-1.5">
            <dt className="text-[var(--color-ink-2)]">Same month last year</dt>
            <dd className="tabular-nums text-[var(--color-ink)]">
              {pkr(point.compareAmount)}
              {diff !== null ? (
                <span className={cn("ml-1.5 font-medium", diff >= 0 ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300")}>
                  {diff >= 0 ? "+" : "−"}
                  {Math.abs(diff)}%
                </span>
              ) : null}
            </dd>
          </div>
        ) : null}
      </dl>
    </div>
  );
}

/** Revenue (sales) or net purchases by month, with a compare toggle and click-to-filter bars. */
export function MonthlyTrendChart({
  monthly,
  trendType,
  onMonthClick,
  selectedMonth,
  compareLastYear,
  emptyMessage,
  compare,
  onCompareChange,
}: {
  monthly: MonthlyPoint[];
  trendType: "sales" | "purchases";
  onMonthClick: (m: string | null) => void;
  selectedMonth: string | null;
  compareLastYear: boolean;
  emptyMessage: string;
  compare: FinanceCompareMode;
  onCompareChange: (mode: FinanceCompareMode) => void;
}) {
  const color = barColor(trendType);
  const config = {
    amount: { label: trendType === "sales" ? "Sales" : "Purchases", color },
    payments: { label: "Payments", color: "var(--color-violet-deep)" },
    compareAmount: { label: "Same month last year", color: "var(--color-ink-3)" },
  };
  const plotData = monthly.map((m) => ({
    ...m,
    plotAmount: m.future ? undefined : m.amount,
    plotCompare: m.future ? undefined : m.compareAmount,
  }));
  const hasValues = monthly.some((m) => !m.future && (m.amount !== 0 || (m.payments ?? 0) !== 0));
  const hasCompare = compareLastYear && monthly.some((m) => (m.compareAmount ?? 0) !== 0);

  return (
    <Card className="h-full rounded-[var(--radius-card)] border-border shadow-none">
      <CardHeader className="space-y-3 pb-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <CardTitle className="text-base font-medium">{trendType === "sales" ? "Revenue trend" : "Net purchases trend"}</CardTitle>
            <CardDescription className="text-xs leading-relaxed">
              Financial year by month. Select a bar to filter the page to that month.
            </CardDescription>
          </div>
          <SegmentedControl label="Compare" options={COMPARE_OPTIONS} value={compare} onChange={onCompareChange} />
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--color-ink-2)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ backgroundColor: color }} aria-hidden />
            {trendType === "sales" ? "Posted sales" : "Net purchases"}
          </span>
          {trendType === "purchases" ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 rounded-full bg-[var(--color-violet-deep)]" aria-hidden />
              Payments
            </span>
          ) : null}
          {hasCompare ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 border-t border-dashed border-[var(--color-ink-3)]" aria-hidden />
              Same month last year
            </span>
          ) : null}
        </div>

        {hasValues ? (
          <ChartContainer
            config={config}
            className="aspect-[16/9] min-h-[220px] w-full"
            role="group"
            aria-label={`${trendType === "sales" ? "Posted sales" : "Net purchases"} by month. Use the month table to select a month with the keyboard.`}
          >
            <ChartComposedChart data={plotData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" className="stroke-border/50" />
              <XAxis dataKey="monthLabel" {...axisProps} />
              <YAxis
                {...axisProps}
                width={52}
                tickFormatter={(v) => (Math.abs(v) >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
              />
              <ChartTooltip
                cursor={{ fill: "color-mix(in oklab, var(--color-ink) 4%, transparent)" }}
                content={<MonthTooltip trendType={trendType} showCompare={hasCompare} />}
              />
              <Bar
                dataKey="plotAmount"
                radius={[6, 6, 0, 0]}
                maxBarSize={36}
                onClick={(row) => {
                  const payload = row as { payload?: MonthlyPoint };
                  const m = payload.payload?.month;
                  if (m) onMonthClick(selectedMonth === m ? null : m);
                }}
                className="cursor-pointer"
              >
                {plotData.map((m) => (
                  <Cell key={m.month} fill={color} opacity={selectedMonth && selectedMonth !== m.month ? 0.3 : 1} />
                ))}
              </Bar>
              {trendType === "purchases" ? (
                <Line type="monotone" dataKey="payments" stroke="var(--color-violet-deep)" strokeWidth={2} dot={false} connectNulls={false} />
              ) : null}
              {hasCompare ? (
                <Line
                  type="monotone"
                  dataKey="plotCompare"
                  stroke="var(--color-ink-3)"
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                  dot={false}
                  connectNulls={false}
                />
              ) : null}
            </ChartComposedChart>
          </ChartContainer>
        ) : (
          <EmptyChart title="Nothing to chart yet" message={emptyMessage} />
        )}

        <details className="group rounded-xl border border-[var(--color-border-subtle)]">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-3 text-sm font-medium text-[var(--color-ink-2)] transition-colors hover:text-[var(--color-ink)]">
            Month table
            <span className="text-xs text-[var(--color-ink-3)] group-open:hidden">Show</span>
            <span className="hidden text-xs text-[var(--color-ink-3)] group-open:inline">Hide</span>
          </summary>
          <div className="scrollbar-hide overflow-x-auto border-t border-[var(--color-border-subtle)]">
            <table className="w-full min-w-[360px] text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="px-3 py-2 font-medium">Month</th>
                  <th className="px-3 py-2 text-right font-medium">{trendType === "sales" ? "Posted sales" : "Net purchases"}</th>
                  <th className="px-3 py-2 text-right font-medium">Docs</th>
                  {hasCompare ? <th className="px-3 py-2 text-right font-medium">Last year</th> : null}
                </tr>
              </thead>
              <tbody>
                {monthly.map((m) => (
                  <tr key={m.month} className="border-t border-[var(--color-border-subtle)]/70">
                    <td className="px-3 py-2">
                      {m.future ? (
                        <span className="text-[var(--color-ink-3)]">{monthName(m.month)} · upcoming</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onMonthClick(selectedMonth === m.month ? null : m.month)}
                          aria-pressed={selectedMonth === m.month}
                          className={cn(
                            "min-h-9 cursor-pointer rounded-md px-1.5 text-left font-medium transition-colors hover:text-[var(--color-violet-deep)]",
                            selectedMonth === m.month && "bg-[var(--color-violet-soft)] text-[var(--color-ink)]"
                          )}
                        >
                          {monthName(m.month)}
                        </button>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{m.future ? "—" : pkr(m.amount)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{m.future ? "—" : m.docCount}</td>
                    {hasCompare ? (
                      <td className="px-3 py-2 text-right tabular-nums text-[var(--color-ink-2)]">
                        {m.compareAmount !== undefined ? pkr(m.compareAmount) : "—"}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </CardContent>
    </Card>
  );
}

type RatePoint = {
  month: string;
  monthLabel: string;
  rate: number;
  eligible: number;
  fiscalized: number;
};

function RateTooltip({ active, payload, isSales }: { active?: boolean; payload?: ReadonlyArray<{ payload?: RatePoint }>; isSales: boolean }) {
  if (!active || !payload?.length) return null;
  const point = payload[0]?.payload;
  if (!point) return null;
  return (
    <div className="min-w-[160px] rounded-xl border border-[var(--color-border-subtle)] bg-card px-3 py-2.5 text-xs shadow-md">
      <p className="font-medium text-[var(--color-ink)]">{monthName(point.month)}</p>
      <dl className="mt-1.5 space-y-1">
        <div className="flex justify-between gap-4">
          <dt className="text-[var(--color-ink-2)]">{isSales ? "Fiscalization" : "Payments share"}</dt>
          <dd className="font-medium tabular-nums text-[var(--color-ink)]">{point.rate}%</dd>
        </div>
        {isSales ? (
          <div className="flex justify-between gap-4">
            <dt className="text-[var(--color-ink-2)]">Fiscalized of eligible</dt>
            <dd className="tabular-nums text-[var(--color-ink)]">
              {point.fiscalized} of {point.eligible}
            </dd>
          </div>
        ) : null}
      </dl>
    </div>
  );
}

/**
 * Rate by month. Sales: fiscalized ÷ posted eligible. Purchases: payments ÷ net purchases.
 * No returns or credit-note data is tracked yet, so the sales card is labelled as fiscalization.
 */
export function MonthlyRateCard({
  monthly,
  trendType,
  selectedMonth,
  onMonthClick,
  fy,
}: {
  monthly: MonthlyPoint[];
  trendType: "sales" | "purchases";
  selectedMonth: string | null;
  onMonthClick: (m: string | null) => void;
  fy: string;
}) {
  const isSales = trendType === "sales";
  const color = barColor(trendType);
  const past = monthly.filter((m) => !m.future);
  const points: RatePoint[] = past
    .filter((m) => m.rate !== undefined && m.rate !== null)
    .map((m) => ({
      month: m.month,
      monthLabel: m.monthLabel,
      rate: m.rate as number,
      eligible: m.fiscalEligible ?? 0,
      fiscalized: m.fiscalized ?? 0,
    }));

  const eligibleTotal = past.reduce((s, m) => s + (m.fiscalEligible ?? 0), 0);
  const fiscalizedTotal = past.reduce((s, m) => s + (m.fiscalized ?? 0), 0);
  const amountTotal = past.reduce((s, m) => s + m.amount, 0);
  const paymentsTotal = past.reduce((s, m) => s + (m.payments ?? 0), 0);
  const overall = isSales
    ? eligibleTotal > 0
      ? Math.round((fiscalizedTotal / eligibleTotal) * 100)
      : null
    : amountTotal > 0
      ? Math.round((paymentsTotal / amountTotal) * 100)
      : null;

  const config = { rate: { label: isSales ? "Fiscalization rate" : "Payments share", color } };
  const maxRate = Math.max(100, ...points.map((p) => p.rate));

  return (
    <Card className="h-full rounded-[var(--radius-card)] border-border shadow-none">
      <CardHeader className="space-y-1 pb-2">
        <CardTitle className="text-base font-medium">{isSales ? "Fiscalization rate" : "Payments vs purchases"}</CardTitle>
        <CardDescription className="text-xs leading-relaxed">
          {isSales
            ? "Fiscalized ÷ posted eligible invoices, by month. Returns and credit notes are not tracked yet, so this is the rate we can measure."
            : "Payments recorded ÷ net purchases, by month."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <p className="text-2xl font-semibold tabular-nums text-[var(--color-ink)]" aria-label={`${fy} rate ${overall === null ? "not available" : `${overall} percent`}`}>
            {overall === null ? "—" : `${overall}%`}
          </p>
          <p className="text-xs text-muted-foreground">
            {isSales
              ? eligibleTotal
                ? `${fiscalizedTotal} of ${eligibleTotal} eligible in ${fy}`
                : `No eligible invoices in ${fy} yet`
              : `Across ${fy}`}
          </p>
        </div>

        {points.length ? (
          <ChartContainer
            config={config}
            className="aspect-[16/9] min-h-[200px] w-full"
            role="group"
            aria-label={`${isSales ? "Fiscalization rate" : "Payments share"} by month for ${fy}. Use the month table to select a month with the keyboard.`}
          >
            <ChartBarChart data={points} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" className="stroke-border/50" />
              <XAxis dataKey="monthLabel" {...axisProps} />
              <YAxis
                {...axisProps}
                width={44}
                domain={[0, maxRate]}
                tickFormatter={(v) => `${v}%`}
              />
              <ChartTooltip
                cursor={{ fill: "color-mix(in oklab, var(--color-ink) 4%, transparent)" }}
                content={<RateTooltip isSales={isSales} />}
              />
              <Bar
                dataKey="rate"
                radius={[6, 6, 0, 0]}
                maxBarSize={32}
                className="cursor-pointer"
                onClick={(row) => {
                  const payload = row as { payload?: RatePoint };
                  const m = payload.payload?.month;
                  if (m) onMonthClick(selectedMonth === m ? null : m);
                }}
              >
                {points.map((p) => (
                  <Cell key={p.month} fill={color} opacity={selectedMonth && selectedMonth !== p.month ? 0.3 : 1} />
                ))}
              </Bar>
            </ChartBarChart>
          </ChartContainer>
        ) : (
          <EmptyChart
            title="No rate yet"
            message={
              isSales
                ? `No month in ${fy} has a posted invoice that is eligible for FBR yet. A month shows its rate once one of its invoices is posted.`
                : `No month in ${fy} has both purchases and payments yet.`
            }
          />
        )}

        <details className="group rounded-xl border border-[var(--color-border-subtle)]">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-3 text-sm font-medium text-[var(--color-ink-2)] transition-colors hover:text-[var(--color-ink)]">
            Month table
            <span className="text-xs text-[var(--color-ink-3)] group-open:hidden">Show</span>
            <span className="hidden text-xs text-[var(--color-ink-3)] group-open:inline">Hide</span>
          </summary>
          <div className="scrollbar-hide overflow-x-auto border-t border-[var(--color-border-subtle)]">
            <table className="w-full min-w-[280px] text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="px-3 py-2 font-medium">Month</th>
                  <th className="px-3 py-2 text-right font-medium">{isSales ? "Fiscalized" : "Payments"}</th>
                  <th className="px-3 py-2 text-right font-medium">Rate</th>
                </tr>
              </thead>
              <tbody>
                {past.map((m) => (
                  <tr key={m.month} className="border-t border-[var(--color-border-subtle)]/70">
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() => onMonthClick(selectedMonth === m.month ? null : m.month)}
                        aria-pressed={selectedMonth === m.month}
                        className={cn(
                          "min-h-9 cursor-pointer rounded-md px-1.5 text-left font-medium transition-colors hover:text-[var(--color-violet-deep)]",
                          selectedMonth === m.month && "bg-[var(--color-violet-soft)] text-[var(--color-ink)]"
                        )}
                      >
                        {monthName(m.month)}
                      </button>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {isSales ? `${m.fiscalized ?? 0} of ${m.fiscalEligible ?? 0}` : pkr(m.payments ?? 0)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{m.rate === null || m.rate === undefined ? "—" : `${m.rate}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </CardContent>
    </Card>
  );
}

export function AgingChart({
  aging,
  onAgingClick,
  selectedBucket,
}: {
  aging: AgingBucket[];
  onAgingClick: (b: string | null) => void;
  selectedBucket: string | null;
}) {
  const total = aging.reduce((s, b) => s + b.amount, 0) || 1;
  return (
    <Card className="rounded-[var(--radius-card)] border-border shadow-none">
      <CardHeader className="space-y-1 pb-2">
        <CardTitle className="text-base font-medium">Payables aging</CardTitle>
        <p className="text-xs text-muted-foreground">Open purchase bills by age. Select a band to filter.</p>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex h-8 w-full overflow-hidden rounded-full bg-muted/50" role="group" aria-label="Payables aging bands">
          {aging.map((b) => (
            <button
              key={b.bucket}
              type="button"
              title={`${b.label}: ${pkr(b.amount)}`}
              aria-pressed={selectedBucket === b.bucket}
              className={cn(
                "h-full cursor-pointer transition-[opacity,box-shadow] duration-200 ease-out hover:opacity-80",
                selectedBucket === b.bucket ? "ring-2 ring-inset ring-[var(--color-violet-deep)]" : "",
                b.bucket === "90+" || b.bucket === "61-90" ? "bg-destructive/70" : "bg-[var(--color-violet-soft)]"
              )}
              style={{ width: `${(b.amount / total) * 100}%` }}
              onClick={() => onAgingClick(selectedBucket === b.bucket ? null : b.bucket)}
            />
          ))}
        </div>
        <ul className="space-y-1 text-sm">
          {aging.map((b) => (
            <li key={b.bucket}>
              <button
                type="button"
                onClick={() => onAgingClick(selectedBucket === b.bucket ? null : b.bucket)}
                aria-pressed={selectedBucket === b.bucket}
                className={cn(
                  "flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2 text-left transition-colors hover:bg-muted/60",
                  selectedBucket === b.bucket && "bg-[var(--color-violet-soft)]"
                )}
              >
                <span>{b.label}</span>
                <span className="fin-num font-medium tabular-nums">
                  {pkr(b.amount)} ({b.count})
                </span>
              </button>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

export function PoPipelinePanel({
  pipeline,
  releasedNotReceived,
}: {
  pipeline: PoPipelineStage[];
  releasedNotReceived: FinanceOverviewResponse["releasedNotReceived"];
}) {
  return (
    <Card className="rounded-[var(--radius-card)] border-border shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="text-base font-medium">PO pipeline</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {pipeline.map((s) => (
            <div key={s.stage} className="min-w-[88px] flex-1 rounded-2xl border border-border bg-muted/20 px-3 py-2">
              <p className="text-xs text-muted-foreground">{s.label}</p>
              <p className="text-lg font-medium tabular-nums">{s.count}</p>
              <p className="fin-num text-xs text-muted-foreground">{pkr(s.value)}</p>
            </div>
          ))}
        </div>
        {releasedNotReceived.length ? (
          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground">Released, not received</p>
            <ul className="divide-y divide-border text-sm">
              {releasedNotReceived.map((row) => (
                <li key={row.number} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <Link href={row.href} className="min-h-9 font-medium underline-offset-2 hover:underline">
                    {row.number}
                  </Link>
                  <span className="text-muted-foreground">
                    {row.vendor} · {row.ageDays}d · {row.valueLabel}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No open posted POs without GRN.</p>
        )}
      </CardContent>
    </Card>
  );
}

export type FinanceChartsGridProps = {
  data: FinanceOverviewResponse;
  selectedMonth: string | null;
  highlightVendorId: string | null;
  compareLastYear: boolean;
  onMonthClick: (month: string | null) => void;
  onVendorClick: (vendorId: string | null) => void;
  onAgingClick: (bucket: string | null) => void;
  onCompareChange: (mode: FinanceCompareMode) => void;
  canRetryFbr: boolean;
  onFbrRetried: () => void;
  canCreateSale: boolean;
  canGenerateReport: boolean;
  onAsk: () => void;
  onExport: () => void;
};

/**
 * Insights dashboard body: Revenue + rate charts, customer/vendor rank + quick actions (2x2 on desktop),
 * then the FBR queue (sales) or payables and PO panels (purchases).
 */
export function FinanceChartsGrid(props: FinanceChartsGridProps) {
  const { data } = props;
  const isSales = data.filters.trendType === "sales";
  const fyName = data.fy?.name ?? "this financial year";
  const headlineKey = isSales ? "sales" : "purchases";
  const total = data.kpis.find((k) => k.key === headlineKey)?.value ?? 0;
  const emptyTrend = isSales
    ? `No posted sale invoices dated in ${fyName} yet. Months fill in as invoices are posted.`
    : `No posted purchases in ${fyName} yet.`;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        <div className="min-w-0 md:col-span-2 lg:col-span-2">
          <MonthlyTrendChart
            monthly={data.monthly}
            trendType={data.filters.trendType}
            onMonthClick={props.onMonthClick}
            selectedMonth={props.selectedMonth}
            compareLastYear={props.compareLastYear}
            emptyMessage={emptyTrend}
            compare={data.filters.compare}
            onCompareChange={props.onCompareChange}
          />
        </div>
        <div className="min-w-0 md:col-span-1 lg:col-span-2">
          <MonthlyRateCard
            monthly={data.monthly}
            trendType={data.filters.trendType}
            selectedMonth={props.selectedMonth}
            onMonthClick={props.onMonthClick}
            fy={fyName}
          />
        </div>
        <div className="min-w-0 md:col-span-1 lg:col-span-2">
          {isSales ? (
            <CategoryRankCard
              title="Top customers"
              description="Share of gross posted in the period. Select a customer to filter the page."
              rows={data.topVendors.map((r) => ({ id: r.vendorId, name: r.name, amount: r.amount, amountLabel: r.amountLabel }))}
              total={total}
              tone="sales"
              selectedId={props.highlightVendorId}
              onSelect={props.onVendorClick}
              emptyMessage="No posted customer revenue in this period yet."
            />
          ) : (
            <SupplierShareDonutCard
              rows={data.topVendors.map((r) => ({ id: r.vendorId, name: r.name, amount: r.amount }))}
              total={data.topPartyTotal}
              partyCount={data.topPartyCount}
              selectedId={props.highlightVendorId}
              onSelect={props.onVendorClick}
              emptyMessage="No vendor spend in this period yet."
            />
          )}
        </div>
        <div className="min-w-0 md:col-span-2 lg:col-span-2">
          <QuickActionsCard
            isSales={isSales}
            canCreateSale={props.canCreateSale}
            canGenerateReport={props.canGenerateReport}
            awaiting={data.fbr?.awaiting ?? 0}
            failed={data.fbr?.failed ?? 0}
            openPos={data.kpis.find((k) => k.key === "openPos")?.value ?? 0}
            onAsk={props.onAsk}
            onExport={props.onExport}
          />
        </div>
      </div>

      {isSales ? (
        <FbrQueueCard
          queue={data.fbrQueue}
          awaiting={data.fbr?.awaiting ?? 0}
          canRetry={props.canRetryFbr}
          onRetried={props.onFbrRetried}
        />
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          <AgingChart aging={data.aging} onAgingClick={props.onAgingClick} selectedBucket={data.filters.agingBucket} />
          <PoPipelinePanel pipeline={data.poPipeline} releasedNotReceived={data.releasedNotReceived} />
        </div>
      )}
    </div>
  );
}
