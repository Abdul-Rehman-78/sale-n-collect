"use client";

import type { Bento35ChartSeries, Bento35Metric } from "@/components/blocks/bento-35";
import { cn } from "@/lib/utils";
import { useEffect, useMemo, useState } from "react";

const VIEW_W = 220;
const VIEW_H = 96;
const PLOT = { left: 30, right: 212, top: 10, bottom: 72 };
const VALUE_ANIM_MS = 1500;

function metricLevel(value: string): number {
  const pct = value.match(/(\d+(?:\.\d+)?)\s*%/);
  if (pct) return Math.min(1, Math.max(0.15, parseFloat(pct[1]) / 100));

  const million = value.match(/(\d+(?:\.\d+)?)\s*M/i);
  if (million) return Math.min(1, Math.max(0.22, parseFloat(million[1]) / 1.5));

  const thousand = value.match(/(\d+(?:\.\d+)?)\s*K/i);
  if (thousand) return Math.min(1, Math.max(0.18, parseFloat(thousand[1]) / 900));

  const digits = value.match(/(\d+(?:\.\d+)?)/);
  if (digits) {
    const n = parseFloat(digits[1]);
    if (n <= 100) return Math.min(1, Math.max(0.15, n / 100));
    return Math.min(1, Math.max(0.22, n / 50));
  }

  return 0.42;
}

function fallbackSeries(metrics: Bento35Metric[]): Bento35ChartSeries {
  const defaultSamples = [0.36, 0.44, 0.4, 0.52, 0.48, 0.46, 0.5];
  let values: number[];

  if (metrics.length >= 3) {
    const [a, b, c] = metrics.slice(0, 3).map((m) => metricLevel(m.value));
    values = [a * 0.9, a, (a + b) / 2, b, (b + c) / 2, c, c * 1.02];
  } else if (metrics.length > 0) {
    values = metrics.map((m) => metricLevel(m.value) * 10);
    while (values.length < 7) values.push(values.at(-1) ?? 3);
  } else {
    values = defaultSamples.map((v) => v * 10);
  }

  return {
    xLabels: ["M", "T", "W", "T", "F", "S", "S"],
    values,
    yMin: 0,
    yMax: Math.max(...values, 1) * 1.15,
    yTickCount: 3,
  };
}

function formatAxisValue(n: number, max: number): string {
  if (max <= 8 && Number.isInteger(n)) return String(Math.round(n));
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1000) return `${Math.round(n / 1000)}K`;
  if (n >= 100) return String(Math.round(n));
  if (n >= 10) return n.toFixed(0);
  return n.toFixed(1).replace(/\.0$/, "");
}

function yTicks(min: number, max: number, count: 3 | 4): number[] {
  const steps = count - 1;
  const span = max - min || 1;
  return Array.from({ length: count }, (_, i) => min + (span * i) / steps);
}

function smoothstep(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

/** Stagger each point from baseline so the line climbs and dips in sequence. */
function valuesAtProgress(targets: number[], progress: number, baseline: number): number[] {
  const n = targets.length;
  if (progress >= 1) return targets;
  if (n === 0) return [];

  const span = 1 + (n - 1) * 0.55;
  return targets.map((target, i) => {
    const start = (i * 0.55) / span;
    const local = (progress - start) / (1 / span);
    const t = smoothstep(local);
    return baseline + (target - baseline) * t;
  });
}

function plotPointsFromValues(
  values: number[],
  xLabels: string[],
  yMin: number,
  yMax: number,
): { points: Array<[number, number]>; baseY: number } {
  const span = yMax - yMin || 1;
  const plotW = PLOT.right - PLOT.left;
  const plotH = PLOT.bottom - PLOT.top;
  const n = Math.max(values.length, xLabels.length);

  const points = values.map((v, i) => {
    const x = PLOT.left + (i / Math.max(1, n - 1)) * plotW;
    const norm = (v - yMin) / span;
    const y = PLOT.bottom - norm * plotH;
    return [x, y] as [number, number];
  });

  return { points, baseY: PLOT.bottom };
}

function smoothPath(points: Array<[number, number]>): string {
  if (points.length === 0) return "";
  if (points.length === 1) {
    const [x, y] = points[0];
    return `M ${x} ${y}`;
  }

  const [first, ...rest] = points;
  let d = `M ${first[0]} ${first[1]}`;

  for (let i = 0; i < rest.length; i++) {
    const p0 = points[i];
    const p1 = rest[i];
    const cx = (p0[0] + p1[0]) / 2;
    d += ` C ${cx} ${p0[1]}, ${cx} ${p1[1]}, ${p1[0]} ${p1[1]}`;
  }

  return d;
}

function areaPath(linePath: string, points: Array<[number, number]>, baseY: number): string {
  if (points.length === 0) return "";
  const first = points[0];
  const last = points[points.length - 1];
  return `${linePath} L ${last[0]} ${baseY} L ${first[0]} ${baseY} Z`;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

function pointReveal(progress: number, index: number, total: number): number {
  const span = 1 + (total - 1) * 0.55;
  const start = (index * 0.55) / span;
  return smoothstep((progress - start) / (1 / span));
}

type Bento35PhoneChartProps = {
  series?: Bento35ChartSeries;
  metrics: Bento35Metric[];
  active: boolean;
  chartKey: string;
  ariaLabel?: string;
};

export function Bento35PhoneChart({
  series,
  metrics,
  active,
  chartKey,
  ariaLabel = "Weekly trend chart",
}: Bento35PhoneChartProps) {
  const resolved = series ?? fallbackSeries(metrics);
  const yMin = resolved.yMin ?? 0;
  const yMax = resolved.yMax ?? Math.max(...resolved.values, 1) * 1.12;
  const tickCount = resolved.yTickCount ?? 3;
  const ticks = yTicks(yMin, yMax, tickCount);
  const plotW = PLOT.right - PLOT.left;
  const n = Math.max(resolved.values.length, resolved.xLabels.length);
  const gradientId = `bento35-line-fill-${chartKey.replace(/\W/g, "")}`;

  const [valueProgress, setValueProgress] = useState(0);

  useEffect(() => {
    setValueProgress(0);
    if (!active) return;

    if (prefersReducedMotion()) {
      setValueProgress(1);
      return;
    }

    let start: number | null = null;
    let raf = 0;

    const tick = (now: number) => {
      if (start === null) start = now;
      const p = Math.min(1, (now - start) / VALUE_ANIM_MS);
      setValueProgress(p);
      if (p < 1) raf = window.requestAnimationFrame(tick);
    };

    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [chartKey, active]);

  const animatedValues = useMemo(
    () => valuesAtProgress(resolved.values, valueProgress, yMin),
    [resolved.values, valueProgress, yMin],
  );

  const { points, baseY } = plotPointsFromValues(
    animatedValues,
    resolved.xLabels,
    yMin,
    yMax,
  );
  const linePath = smoothPath(points);
  const fillPath = areaPath(linePath, points, baseY);
  const fillOpacity = active ? Math.min(1, valueProgress * 1.35 + 0.08) : 0.35;

  return (
    <div
      className={cn(
        "bento-35-phone-chart",
        active ? "bento-35-phone-chart--active" : "bento-35-phone-chart--idle",
      )}
      role="img"
      aria-label={ariaLabel}
    >
      <svg
        className="bento-35-phone-chart-svg"
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        preserveAspectRatio="xMidYMid meet"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--m-forest)" stopOpacity="0.16" />
            <stop offset="100%" stopColor="var(--m-forest)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {ticks.map((tick) => {
          const span = yMax - yMin || 1;
          const norm = (tick - yMin) / span;
          const y = PLOT.bottom - norm * (PLOT.bottom - PLOT.top);
          return (
            <g key={tick} className="bento-35-phone-chart-grid">
              <line
                x1={PLOT.left}
                y1={y}
                x2={PLOT.right}
                y2={y}
                className="bento-35-phone-chart-grid-line"
              />
              <text
                x={PLOT.left - 4}
                y={y + 3}
                textAnchor="end"
                className="bento-35-phone-chart-axis-y"
              >
                {formatAxisValue(tick, yMax)}
              </text>
            </g>
          );
        })}

        <line
          x1={PLOT.left}
          y1={PLOT.top}
          x2={PLOT.left}
          y2={PLOT.bottom}
          className="bento-35-phone-chart-axis"
        />
        <line
          x1={PLOT.left}
          y1={PLOT.bottom}
          x2={PLOT.right}
          y2={PLOT.bottom}
          className="bento-35-phone-chart-axis"
        />

        {resolved.xLabels.map((label, i) => {
          const x = PLOT.left + (i / Math.max(1, n - 1)) * plotW;
          return (
            <text
              key={`${label}-${i}`}
              x={x}
              y={VIEW_H - 6}
              textAnchor="middle"
              className="bento-35-phone-chart-axis-x"
            >
              {label}
            </text>
          );
        })}

        {fillPath ? (
          <path
            d={fillPath}
            className="bento-35-phone-chart-fill"
            fill={`url(#${gradientId})`}
            style={{ opacity: fillOpacity }}
          />
        ) : null}
        <path d={linePath} className="bento-35-phone-chart-line" fill="none" />
        {points.map(([x, y], i) => {
          const reveal = pointReveal(valueProgress, i, resolved.values.length);
          return (
            <circle
              key={i}
              cx={x}
              cy={y}
              r={1.25 + reveal * 1.1}
              className="bento-35-phone-chart-dot"
              style={{ opacity: active ? 0.2 + reveal * 0.8 : 0.45 }}
            />
          );
        })}
      </svg>
    </div>
  );
}
