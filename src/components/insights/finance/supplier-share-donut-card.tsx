"use client";

import { useState } from "react";
import { Pie, PieChart, Sector, type PieLabelRenderProps, type PieSectorShapeProps } from "recharts";
import { ChartContainer, ChartTooltip } from "@/components/ui/chart";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { pkr } from "@/lib/format";
import { buildSupplierSlices, type SupplierShareInput } from "@/lib/insights/finance/supplier-share";
import { cn } from "@/lib/utils";

/** ERP brand palette (globals.css). Labels sit on a card-coloured pill, so they stay readable on every fill. */
const SUPPLIER_FILLS = [
  "var(--color-forest)",
  "var(--color-violet-deep)",
  "var(--color-violet)",
  "var(--color-lime-strong)",
  "var(--color-lime)",
] as const;
const OTHERS_FILL = "var(--color-ink-3)";

type Segment = {
  /** Supplier id, or null for "Others" (not filterable). */
  id: string | null;
  name: string;
  amount: number;
  amountLabel: string;
  /** Whole-number percent. All segment shares add up to exactly 100. */
  share: number;
  fill: string;
  isOther: boolean;
};

function toSegments(rows: SupplierShareInput[], total: number, partyCount: number): Segment[] {
  let supplierIndex = 0;
  return buildSupplierSlices(rows, total, partyCount).map((slice) => ({
    ...slice,
    fill: slice.isOther ? OTHERS_FILL : SUPPLIER_FILLS[supplierIndex++ % SUPPLIER_FILLS.length],
  }));
}

/** Compact Pakistani units for the centre of the ring, where the full amount would not fit. */
function compactPkr(n: number) {
  const abs = Math.abs(n);
  if (abs >= 10_000_000) return `Rs ${(n / 10_000_000).toFixed(2)} Cr`;
  if (abs >= 100_000) return `Rs ${(n / 100_000).toFixed(2)} L`;
  return pkr(Math.round(n));
}

function SupplierTooltip({ active, payload }: { active?: boolean; payload?: ReadonlyArray<{ payload?: Segment }> }) {
  if (!active || !payload?.length) return null;
  const seg = payload[0]?.payload;
  if (!seg) return null;
  return (
    <div className="min-w-[170px] rounded-xl border border-[var(--color-border-subtle)] bg-card px-3 py-2.5 text-xs shadow-md">
      <p className="break-words font-medium text-[var(--color-ink)]">{seg.name}</p>
      <dl className="mt-1.5 space-y-1">
        <div className="flex justify-between gap-4">
          <dt className="text-[var(--color-ink-2)]">Net spend</dt>
          <dd className="font-medium tabular-nums text-[var(--color-ink)]">{seg.amountLabel}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-[var(--color-ink-2)]">Share</dt>
          <dd className="font-medium tabular-nums text-[var(--color-ink)]">{seg.share}%</dd>
        </div>
      </dl>
    </div>
  );
}

const SHOW_LABEL_MIN_SHARE = 6;
const RADIAN = Math.PI / 180;

/** Percent pill centred on each segment. Segments under the minimum share stay unlabelled (the legend has them). */
function SegmentLabel(props: PieLabelRenderProps, segments: Segment[]) {
  const seg = typeof props.index === "number" ? segments[props.index] : undefined;
  if (!seg || seg.share < SHOW_LABEL_MIN_SHARE) return null;
  const cx = Number(props.cx);
  const cy = Number(props.cy);
  const radius = (Number(props.innerRadius) + Number(props.outerRadius)) / 2;
  const angle = -(props.midAngle ?? 0) * RADIAN;
  const x = cx + radius * Math.cos(angle);
  const y = cy + radius * Math.sin(angle);
  const text = `${seg.share}%`;
  const width = text.length * 7 + 12;
  return (
    <g pointerEvents="none" aria-hidden>
      <rect x={x - width / 2} y={y - 10} width={width} height={20} rx={10} fill="var(--card)" opacity={0.96} />
      <text x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize={11} fontWeight={600} fill="var(--color-ink)">
        {text}
      </text>
    </g>
  );
}

type Props = {
  title?: string;
  description?: string;
  /** Ranked suppliers from the rollup (net of returns, largest first). */
  rows: SupplierShareInput[];
  /** Sum of every ranked supplier; the ring total and the Others segment are measured against it. */
  total: number;
  /** Number of suppliers in the full ranking. */
  partyCount: number;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  emptyMessage: string;
};

/**
 * Supplier share of net purchases as a donut: top suppliers plus Others. Hover expands a segment and
 * shows it in the centre. Click a segment or legend item to filter Purchases to that supplier.
 */
export function SupplierShareDonutCard({
  title = "Supplier share",
  description = "Share of net purchases in the period, after returns. Select a supplier to filter the page to it.",
  rows,
  total,
  partyCount,
  selectedId,
  onSelect,
  emptyMessage,
}: Props) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const segments = toSegments(rows, total, partyCount);
  const ringTotal = segments.reduce((s, seg) => s + seg.amount, 0);
  const selectedIndex = selectedId ? segments.findIndex((s) => s.id === selectedId) : -1;
  const focusIndex = hoverIndex ?? (selectedIndex >= 0 ? selectedIndex : null);
  const focusSeg = focusIndex !== null ? segments[focusIndex] : undefined;

  const chartLabel = segments.length
    ? `Supplier share of net purchases: ${segments.map((s) => `${s.name} ${s.share} percent`).join(", ")}. Select a legend item or a supplier in the table to filter.`
    : "Supplier share of net purchases: no supplier spend in this period.";

  return (
    <Card className="h-full rounded-[var(--radius-card)] border-border shadow-none">
      <CardHeader className="space-y-1 pb-2">
        <CardTitle className="text-base font-medium">{title}</CardTitle>
        <CardDescription className="text-xs leading-relaxed">{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {segments.length ? (
          <>
            <div className="mx-auto w-full max-w-[220px]">
              <div className="relative">
                <ChartContainer
                  config={{ amount: { label: "Net spend" } }}
                  className="aspect-square w-full"
                  role="group"
                  aria-label={chartLabel}
                >
                  <PieChart>
                    <ChartTooltip cursor={false} content={<SupplierTooltip />} />
                    <Pie
                      data={segments}
                      dataKey="amount"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius="62%"
                      outerRadius="92%"
                      startAngle={90}
                      endAngle={-270}
                      paddingAngle={segments.length > 1 ? 2 : 0}
                      stroke="var(--card)"
                      strokeWidth={2}
                      labelLine={false}
                      label={(p: PieLabelRenderProps) => SegmentLabel(p, segments)}
                      isAnimationActive="auto"
                      animationDuration={600}
                      shape={(p: PieSectorShapeProps) => {
                        const seg = segments[p.index];
                        const active = p.index === focusIndex;
                        const dimmed = selectedIndex >= 0 && p.index !== selectedIndex && focusIndex === null;
                        return (
                          <Sector
                            {...p}
                            fill={seg?.fill}
                            outerRadius={p.outerRadius + (active ? 6 : 0)}
                            fillOpacity={dimmed ? 0.35 : 1}
                            className={cn("transition-[opacity] duration-150", seg?.id ? "cursor-pointer" : "cursor-default")}
                          />
                        );
                      }}
                      onMouseEnter={(_, index) => setHoverIndex(index)}
                      onMouseLeave={() => setHoverIndex(null)}
                      onClick={(_, index) => {
                        const seg = segments[index];
                        if (!seg?.id) return;
                        onSelect(selectedId === seg.id ? null : seg.id);
                      }}
                    />
                  </PieChart>
                </ChartContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center" aria-hidden>
                  {focusSeg ? (
                    <>
                      <p className="max-w-[112px] truncate text-xs font-medium text-[var(--color-ink)]">{focusSeg.name}</p>
                      <p className="text-lg font-semibold tabular-nums text-[var(--color-ink)]">{focusSeg.share}%</p>
                      <p className="fin-num max-w-[112px] truncate text-[11px] tabular-nums text-[var(--color-ink-2)]">
                        {compactPkr(focusSeg.amount)}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="text-xs text-[var(--color-ink-2)]">Total spend</p>
                      <p className="fin-num max-w-[112px] text-sm font-semibold tabular-nums text-[var(--color-ink)]">
                        {compactPkr(ringTotal)}
                      </p>
                    </>
                  )}
                </div>
              </div>
            </div>

            <ul className="flex flex-wrap gap-2" aria-label="Supplier legend">
              {segments.map((seg) => {
                const active = seg.id !== null && selectedId === seg.id;
                const content = (
                  <>
                    <span className="size-2.5 shrink-0 rounded-[3px]" style={{ backgroundColor: seg.fill }} aria-hidden />
                    <span className="min-w-0 break-words text-left">{seg.name}</span>
                    <span className="shrink-0 tabular-nums text-[var(--color-ink-2)]">{seg.share}%</span>
                  </>
                );
                return (
                  <li key={seg.id ?? "others"}>
                    {seg.id ? (
                      <button
                        type="button"
                        aria-pressed={active}
                        aria-label={`${seg.name}, ${seg.share}% of net purchases, ${seg.amountLabel}. ${active ? "Clear supplier filter" : "Filter Purchases to this supplier"}`}
                        onClick={() => onSelect(active ? null : seg.id)}
                        onMouseEnter={() => setHoverIndex(segments.indexOf(seg))}
                        onMouseLeave={() => setHoverIndex(null)}
                        onFocus={() => setHoverIndex(segments.indexOf(seg))}
                        onBlur={() => setHoverIndex(null)}
                        className={cn(
                          "inline-flex min-h-11 max-w-full cursor-pointer items-center gap-2 rounded-full border px-3 text-xs font-medium text-[var(--color-ink)] transition-[background-color,border-color] duration-150",
                          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-violet-deep)]",
                          active
                            ? "border-[var(--color-violet-deep)] bg-[var(--color-violet-soft)]"
                            : "border-border bg-card hover:bg-[color-mix(in_oklab,var(--color-ink)_5%,transparent)]"
                        )}
                      >
                        {content}
                      </button>
                    ) : (
                      <span className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-full border border-dashed border-border px-3 text-xs font-medium text-[var(--color-ink-2)]">
                        {content}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>

            <details className="group rounded-xl border border-[var(--color-border-subtle)]">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-3 text-sm font-medium text-[var(--color-ink-2)] transition-colors hover:text-[var(--color-ink)]">
                Supplier table
                <span className="text-xs text-[var(--color-ink-3)] group-open:hidden">Show</span>
                <span className="hidden text-xs text-[var(--color-ink-3)] group-open:inline">Hide</span>
              </summary>
              <div className="scrollbar-hide overflow-x-auto border-t border-[var(--color-border-subtle)]">
                <table className="w-full min-w-[260px] text-sm">
                  <thead>
                    <tr className="text-left text-xs text-muted-foreground">
                      <th className="px-3 py-2 font-medium">Supplier</th>
                      <th className="px-3 py-2 text-right font-medium">Net spend</th>
                      <th className="px-3 py-2 text-right font-medium">Share</th>
                    </tr>
                  </thead>
                  <tbody>
                    {segments.map((seg) => (
                      <tr key={seg.id ?? "others"} className="border-t border-[var(--color-border-subtle)]/70">
                        <td className="px-3 py-2 break-words">{seg.name}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{seg.amountLabel}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{seg.share}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>

            {selectedId ? (
              <button
                type="button"
                onClick={() => onSelect(null)}
                className="inline-flex min-h-11 items-center rounded-md px-2 text-sm font-medium text-[var(--color-violet-deep)] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-violet-deep)] sm:min-h-8"
              >
                Clear supplier filter
              </button>
            ) : null}
          </>
        ) : (
          <div className="rounded-2xl border border-dashed border-border px-4 py-8 text-center">
            <p className="text-sm font-medium text-[var(--color-ink)]">Nothing to chart yet</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">{emptyMessage}</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
