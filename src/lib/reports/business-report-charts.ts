import type { BusinessReportModel } from "@/lib/analytics/business-report-model";
import { formatNumber } from "@/lib/format";

const COLOR_FOREST = "#274b3f";
const COLOR_PI = "#3d6b5c";
const COLOR_PO = "#6b7c9e";
const COLOR_FAILED = "#b54545";
const COLOR_PENDING = "#9a8b6f";
const COLOR_MUTED = "#888";
const COLOR_GRID = "#e0ded8";
const COLOR_AXIS = "#555";

export function formatChartAxisValue(n: number, max: number): string {
  const abs = Math.abs(n);
  if (max >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`;
  if (max >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (max >= 10_000) return `${Math.round(n / 1000)}k`;
  return formatNumber(Math.round(n));
}

function esc(value: string | number) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function shortenLabel(label: string, max = 10) {
  if (label.length <= max) return label;
  return `${label.slice(0, max - 1)}…`;
}

function emptyChart(title: string, message = "No data in this period.") {
  return `<div class="chart-card chart-card--compact">
    <div class="chart-head chart-head--tight"><h4>${esc(title)}</h4></div>
    <p class="chart-empty">${esc(message)}</p>
  </div>`;
}

function formatYAxisTick(value: number, maxVal: number, axisKind: "currency" | "count") {
  if (axisKind === "count") return String(Math.round(value));
  if (maxVal < 10_000) return formatNumber(Math.round(value));
  return formatChartAxisValue(value, maxVal);
}

/** Distinct Y-axis tick positions (avoids duplicate "1" labels when max is tiny). */
function yAxisTickValues(maxVal: number, axisKind: "currency" | "count"): number[] {
  if (maxVal <= 0) return [0];
  if (axisKind === "count" && maxVal <= 10) {
    const top = Math.max(1, Math.ceil(maxVal));
    const step = top <= 5 ? 1 : Math.ceil(top / 4);
    const ticks: number[] = [];
    for (let v = 0; v <= top; v += step) ticks.push(v);
    if (ticks[ticks.length - 1] !== top) ticks.push(top);
    return ticks;
  }
  if (maxVal < 10_000) {
    const top = Math.ceil(maxVal);
    if (top <= 4) return Array.from({ length: top + 1 }, (_, i) => i);
    return [0, top / 2, top];
  }
  return [0, 0.25, 0.5, 0.75, 1].map((t) => maxVal * t);
}

function dedupeTicksByLabel(
  ticks: number[],
  maxVal: number,
  axisKind: "currency" | "count"
): number[] {
  const seen = new Set<string>();
  const out: number[] = [];
  for (const v of ticks) {
    const key = formatYAxisTick(v, maxVal, axisKind);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(v);
  }
  return out.length ? out : [0];
}

function chartPlotHeight(pointCount: number, kind: "vertical" | "grouped"): number {
  const base = kind === "grouped" ? 100 : 108;
  if (pointCount > 14) return base + 16;
  if (pointCount > 8) return base + 8;
  return base;
}

function chartCardClass(pointCount: number, wideThreshold = 9): string {
  return pointCount >= wideThreshold ? "chart-card chart-card--wide" : "chart-card chart-card--compact";
}

export function renderVerticalBarChart(options: {
  title: string;
  subtitle?: string;
  yAxisLabel?: string;
  points: { label: string; value: number }[];
  barColor?: string;
  maxBarWidth?: number;
  axisKind?: "currency" | "count";
  showAllLabels?: boolean;
  wide?: boolean;
}): string {
  const {
    title,
    subtitle,
    yAxisLabel,
    points,
    barColor = COLOR_FOREST,
    maxBarWidth = 40,
    axisKind = "currency",
    showAllLabels = false,
    wide = false,
  } = options;
  if (!points.length) return emptyChart(title);

  const W = 520;
  const plotH = chartPlotHeight(points.length, "vertical");
  const padL = axisKind === "count" ? 32 : 44;
  const padR = 10;
  const padT = 4;
  const padB = 36;
  const H = padT + plotH + padB;
  const plotW = W - padL - padR;
  const maxVal = Math.max(...points.map((p) => p.value), axisKind === "count" ? 1 : 0);
  const axisMax = maxVal > 0 ? maxVal : axisKind === "count" ? 1 : 1;
  const n = points.length;
  const gap = n > 20 ? 2 : 4;
  let barW = n > 0 ? (plotW - gap * (n - 1)) / n : plotW;
  if (barW > maxBarWidth) barW = maxBarWidth;
  barW = Math.max(4, barW);
  const contentW = n * barW + Math.max(0, n - 1) * gap;
  const startX = padL + (plotW - contentW) / 2;

  const yTicks = dedupeTicksByLabel(yAxisTickValues(axisMax, axisKind), axisMax, axisKind);
  const gridLines = yTicks.map((val) => {
    const t = axisMax > 0 ? val / axisMax : 0;
    const y = padT + plotH * (1 - t);
    return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="${COLOR_GRID}" stroke-width="1" />
      <text x="${padL - 4}" y="${y + 3}" text-anchor="end" font-size="8" fill="${COLOR_AXIS}">${esc(formatYAxisTick(val, axisMax, axisKind))}</text>`;
  });

  const labelStride = showAllLabels || n <= 10 ? 1 : Math.max(1, Math.ceil(n / 12));

  const bars = points
    .map((p, i) => {
      const h = axisMax > 0 ? (p.value / axisMax) * plotH : 0;
      const x = startX + i * (barW + gap);
      const y = padT + plotH - h;
      const showLabel = showAllLabels || n <= 10 || i % labelStride === 0 || i === n - 1;
      const labelMax = barW >= 36 ? 14 : 10;
      const label = showLabel
        ? `<text x="${x + barW / 2}" y="${H - 10}" text-anchor="middle" font-size="8" fill="${COLOR_AXIS}">${esc(shortenLabel(p.label, labelMax))}</text>`
        : "";
      return `<rect x="${x}" y="${y}" width="${barW}" height="${Math.max(h, p.value > 0 ? 2 : 0)}" fill="${barColor}" rx="2" opacity="${p.value > 0 ? 1 : 0.35}" />
        ${label}`;
    })
    .join("");

  const defaultFoot = axisKind === "count" ? "Count" : "PKR";
  const footText = yAxisLabel ?? defaultFoot;
  const foot = footText
    ? `<text x="${padL}" y="${H - 4}" font-size="7" fill="${COLOR_MUTED}">${esc(footText)}</text>`
    : "";

  const cardClass = wide
    ? "chart-card chart-card--wide"
    : chartCardClass(points.length);

  return `<div class="${cardClass}">
    <div class="chart-head">
      <h4>${esc(title)}</h4>
      ${subtitle ? `<p class="chart-sub">${esc(subtitle)}</p>` : ""}
    </div>
    <svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}">
      ${gridLines.join("")}
      <line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="#ccc" stroke-width="1" />
      ${bars}
      ${foot}
    </svg>
  </div>`;
}

export function renderGroupedBarChart(options: {
  title: string;
  subtitle?: string;
  yAxisLabel?: string;
  points: { label: string; seriesA: number; seriesB: number }[];
  seriesALabel: string;
  seriesBLabel: string;
  colorA?: string;
  colorB?: string;
}): string {
  const {
    title,
    subtitle,
    yAxisLabel,
    points,
    seriesALabel,
    seriesBLabel,
    colorA = COLOR_PO,
    colorB = COLOR_PI,
  } = options;
  if (!points.length) return emptyChart(title);

  const W = 520;
  const plotH = chartPlotHeight(points.length, "grouped");
  const padL = 44;
  const padR = 8;
  const padT = 4;
  const padB = 40;
  const H = padT + plotH + padB;
  const plotW = W - padL - padR;
  const rawMax = Math.max(...points.flatMap((p) => [p.seriesA, p.seriesB]), 0);
  const maxVal = rawMax > 0 ? rawMax : 1;
  const n = points.length;
  const maxGroupW = 88;
  const groupGap = 6;
  let groupW = n > 0 ? (plotW - groupGap * (n - 1)) / n : plotW;
  if (groupW > maxGroupW) groupW = maxGroupW;
  groupW = Math.max(24, groupW);
  const innerGap = 3;
  const barW = Math.max(4, (groupW - innerGap) / 2);
  const contentW = n * groupW + Math.max(0, n - 1) * groupGap;
  const startX = padL + (plotW - contentW) / 2;

  const yTicks = dedupeTicksByLabel(yAxisTickValues(maxVal, "currency"), maxVal, "currency");
  const gridLines = yTicks.map((val) => {
    const t = maxVal > 0 ? val / maxVal : 0;
    const y = padT + plotH * (1 - t);
    return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="${COLOR_GRID}" stroke-width="1" />
      <text x="${padL - 4}" y="${y + 3}" text-anchor="end" font-size="8" fill="${COLOR_AXIS}">${esc(formatYAxisTick(val, maxVal, "currency"))}</text>`;
  });

  const bars = points
    .map((p, i) => {
      const gx = startX + i * (groupW + groupGap);
      const hA = (p.seriesA / maxVal) * plotH;
      const hB = (p.seriesB / maxVal) * plotH;
      const yBase = padT + plotH;
      const showLabel = n <= 12 || i % Math.ceil(n / 10) === 0 || i === n - 1;
      const label = showLabel
        ? `<text x="${gx + groupW / 2}" y="${padT + plotH + 14}" text-anchor="middle" font-size="8" fill="${COLOR_AXIS}">${esc(shortenLabel(p.label, 10))}</text>`
        : "";
      return `<rect x="${gx}" y="${yBase - hA}" width="${barW}" height="${Math.max(hA, p.seriesA > 0 ? 1 : 0)}" fill="${colorA}" rx="1" />
        <rect x="${gx + barW + innerGap}" y="${yBase - hB}" width="${barW}" height="${Math.max(hB, p.seriesB > 0 ? 1 : 0)}" fill="${colorB}" rx="1" />
        ${label}`;
    })
    .join("");

  const legendY = padT + plotH + 26;
  const legend = `<g transform="translate(${padL}, ${legendY})">
    <rect x="0" y="-7" width="8" height="8" fill="${colorA}" rx="1" />
    <text x="12" y="0" font-size="8" fill="${COLOR_AXIS}">${esc(seriesALabel)}</text>
    <rect x="108" y="-7" width="8" height="8" fill="${colorB}" rx="1" />
    <text x="120" y="0" font-size="8" fill="${COLOR_AXIS}">${esc(seriesBLabel)}</text>
  </g>`;

  const foot =
    yAxisLabel
      ? `<text x="${padL}" y="${H - 4}" font-size="7" fill="${COLOR_MUTED}">${esc(yAxisLabel)}</text>`
      : "";

  const allZero = points.every((p) => p.seriesA === 0 && p.seriesB === 0);
  if (allZero) {
    return `<div class="${chartCardClass(points.length)}">
    <div class="chart-head"><h4>${esc(title)}</h4>${subtitle ? `<p class="chart-sub">${esc(subtitle)}</p>` : ""}</div>
    <p class="chart-empty">No PO or PI activity in this period.</p>
    </div>`;
  }

  return `<div class="${chartCardClass(points.length)}">
    <div class="chart-head">
      <h4>${esc(title)}</h4>
      ${subtitle ? `<p class="chart-sub">${esc(subtitle)}</p>` : ""}
    </div>
    <svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}">
      ${gridLines.join("")}
      <line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="#ccc" stroke-width="1" />
      ${bars}
      ${legend}
      ${foot}
    </svg>
  </div>`;
}

export function renderFbrPeriodMixChart(fbr: NonNullable<BusinessReportModel["fbr"]>): string {
  const fiscalized = fbr.fiscalizedCount;
  const failed = fbr.failedPeriod;
  const pending = Math.max(0, fbr.eligiblePosted - fiscalized - failed);
  const total = fiscalized + failed + pending;
  if (total === 0) return emptyChart("FBR status mix (period)", "No eligible posted invoices in period.");

  const W = 520;
  const H = 36;
  const padL = 0;
  const barH = 18;
  const y = 8;
  const plotW = W - padL - 4;
  const wF = (fiscalized / total) * plotW;
  const wFa = (failed / total) * plotW;
  const wP = plotW - wF - wFa;

  return `<div class="chart-card chart-card--compact">
    <div class="chart-head chart-head--tight">
      <h4>FBR status mix</h4>
      <p class="chart-sub">Eligible posted invoices in period (counts)</p>
    </div>
    <svg class="chart-svg chart-svg--slim" viewBox="0 0 ${W} ${H}" role="img" aria-label="FBR period mix">
      <rect x="${padL}" y="${y}" width="${wF}" height="${barH}" fill="${COLOR_FOREST}" rx="2" />
      <rect x="${padL + wF}" y="${y}" width="${wFa}" height="${barH}" fill="${COLOR_FAILED}" rx="0" />
      <rect x="${padL + wF + wFa}" y="${y}" width="${Math.max(wP, 0)}" height="${barH}" fill="${COLOR_PENDING}" rx="2" />
    </svg>
    <div class="chart-legend-inline chart-legend-inline--tight">
      <span><i style="background:${COLOR_FOREST}"></i>Fiscalized ${fiscalized}</span>
      <span><i style="background:${COLOR_FAILED}"></i>Failed ${failed}</span>
      <span><i style="background:${COLOR_PENDING}"></i>Pending ${pending}</span>
    </div>
  </div>`;
}

export function renderTaxInvoiceMixChart(sales: NonNullable<BusinessReportModel["sales"]>): string | "" {
  const { taxInvoices, nonTaxInvoices } = sales.taxMix;
  const total = taxInvoices + nonTaxInvoices;
  if (total === 0) return "";

  return renderVerticalBarChart({
    title: "Tax vs non-tax invoices",
    subtitle: "",
    points: [
      { label: "Tax invoice", value: taxInvoices },
      { label: "Non-tax", value: nonTaxInvoices },
    ],
    barColor: COLOR_PO,
    axisKind: "count",
    maxBarWidth: 72,
    showAllLabels: true,
    yAxisLabel: "Invoice count",
  });
}

export function buildBusinessReportChartsSection(model: BusinessReportModel): string {
  const periodNote = `${model.meta.period.label}: ${model.meta.period.from} to ${model.meta.period.to}`;
  const charts: string[] = [];

  if (model.sales) {
    charts.push(
      renderVerticalBarChart({
        title: "Revenue trend",
        points: model.sales.revenueTrend.map((r) => ({ label: r.label, value: r.gross })),
        barColor: COLOR_FOREST,
        maxBarWidth: 36,
        wide: true,
      })
    );
    const taxMix = renderTaxInvoiceMixChart(model.sales);
    if (taxMix) charts.push(taxMix);
  }

  if (model.purchases?.poPiTrend?.length) {
    charts.push(
      renderGroupedBarChart({
        title: "PO committed vs PI spend",
        yAxisLabel: "PKR",
        points: model.purchases.poPiTrend.map((r) => ({
          label: r.label,
          seriesA: r.poValue,
          seriesB: r.piSpend,
        })),
        seriesALabel: "PO committed",
        seriesBLabel: "Net PI spend",
      })
    );
  }

  if (model.fbr) {
    charts.push(renderFbrPeriodMixChart(model.fbr));
  }

  if (!charts.length) {
    return "";
  }

  return `<section class="block charts-section page-break-soft">
    <h2>Charts</h2>
    <p class="muted chart-period-foot">${esc(periodNote)} · Chart axes use compact PKR labels (k / M) where needed.</p>
    <div class="chart-grid">${charts.join("")}</div>
  </section>`;
}
