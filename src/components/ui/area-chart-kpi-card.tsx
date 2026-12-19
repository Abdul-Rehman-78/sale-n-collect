"use client";

import type { LucideIcon } from "lucide-react";
import { Area, ResponsiveContainer, Tooltip } from "recharts";
import { Card, CardContent } from "@/components/ui/card";
import { ChartAreaChart, chartMobileTouchClass } from "@/components/ui/chart";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { SparkPoint } from "@/lib/sale-invoice-kpi";

export function KpiSparkline({
  data,
  color,
  gradientId,
  formatTooltip,
  className,
  height = 48,
  isAnimationActive,
}: {
  data: SparkPoint[];
  color: string;
  gradientId: string;
  formatTooltip?: (value: number) => string;
  className?: string;
  height?: number;
  isAnimationActive?: boolean;
}) {
  const safeId = gradientId.replace(/[^a-zA-Z0-9_-]/g, "");

  return (
    <div className={cn("w-full min-w-0", chartMobileTouchClass, className)} style={{ height }}>
      <ResponsiveContainer width="100%" height={height} minWidth={0}>
        <ChartAreaChart data={data} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id={safeId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.3} />
              <stop offset="100%" stopColor={color} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <Tooltip
            cursor={false}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const raw = payload[0].value as number;
              const label = formatTooltip
                ? formatTooltip(raw)
                : formatNumber(raw) || (raw === 0 ? "0" : String(raw));
              return (
                <div className="pointer-events-none rounded-md border border-border bg-background/95 px-2 py-1 shadow-md backdrop-blur-sm">
                  <p className="text-xs font-medium text-foreground">{label}</p>
                </div>
              );
            }}
          />
          <Area
            type="monotone"
            dataKey="value"
            stroke={color}
            fill={`url(#${safeId})`}
            strokeWidth={1.75}
            dot={false}
            isAnimationActive={isAnimationActive}
            activeDot={{ r: 4, fill: color, stroke: "white", strokeWidth: 1.5 }}
          />
        </ChartAreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Standalone card variant (optional reuse). */
export function AreaChartKpiCard({
  title,
  period,
  value,
  data,
  color,
  gradientId,
  icon: Icon,
  className,
  formatTooltip,
}: {
  title: string;
  period: string;
  value: string;
  data: SparkPoint[];
  color: string;
  gradientId: string;
  icon: LucideIcon;
  className?: string;
  formatTooltip?: (value: number) => string;
}) {
  return (
    <Card
      className={cn(
        "h-full border-border bg-card shadow-[var(--shadow-sm)] ring-foreground/10",
        className
      )}
    >
      <CardContent className="space-y-3 py-4">
        <div className="flex items-center gap-2">
          <Icon className="size-4 shrink-0" style={{ color }} aria-hidden />
          <span className="text-sm font-medium text-[var(--color-ink)]">{title}</span>
        </div>
        <p className="text-xs text-muted-foreground">{period}</p>
        <p className="text-2xl font-semibold tabular-nums tracking-tight text-foreground">{value}</p>
        <KpiSparkline
          data={data}
          color={color}
          gradientId={gradientId}
          formatTooltip={formatTooltip}
          height={56}
        />
      </CardContent>
    </Card>
  );
}
