"use client";

import { useEffect, useRef, useState } from "react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { formatMoney } from "@/lib/invoice-templates/utility-bill/format";
import { EXTRA_TAX_SLABS, INCOME_TAX_SLABS } from "@/lib/invoice-templates/utility-bill/commercial-tax";

export type TaxRegistration = "Registered" | "Unregistered";

type TaxRegulationPanelProps = {
  registration: TaxRegistration;
  value: number;
  salesTax: number;
  furtherTax: number;
  /** Optional override for the Sales tax rule tile (e.g. dynamic line rates on Standard FBR invoices). */
  salesTaxSummary?: string;
  /** Optional override for the Further tax rule tile. */
  furtherTaxSummary?: string;
  /** Commercial electricity bill: shows extra and income tax, with the rules in hover popups. */
  commercial?: {
    extraTax: number;
    incomeTax: number;
    /** Extra tax slab rate that applied, in percent (0 for registered customers). */
    extraTaxPercent: number;
    gstPercent: number;
    furtherTaxPercent: number;
  };
};

type RentalBillBreakdownPanelProps = {
  currentBill: number;
  arrears: number;
  lateSurcharge: number;
  lateSurchargePercent: number;
  billingPeriod: string;
  dueDate: string;
};

type Amounts = { value: number; sales: number; further: number; extra?: number; income?: number };

const TWEEN_MS = 700;

/**
 * Eases every number in `target` toward its new value over TWEEN_MS.
 * Starts from zero on mount, so the donut draws in, and re-tweens from the
 * current position whenever a target changes (quantity, rate, tax edits).
 */
function useTweenedAmounts(target: Amounts): Amounts {
  const [current, setCurrent] = useState<Amounts>({ value: 0, sales: 0, further: 0, extra: 0, income: 0 });
  const currentRef = useRef<Amounts>({ value: 0, sales: 0, further: 0, extra: 0, income: 0 });
  const key = `${target.value}|${target.sales}|${target.further}|${target.extra ?? 0}|${target.income ?? 0}`;

  useEffect(() => {
    const from = currentRef.current;
    const reduceMotion =
      typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now();
    let frame = 0;

    const write = (next: Amounts) => {
      currentRef.current = next;
      setCurrent(next);
    };

    if (reduceMotion) {
      write(target);
      return;
    }

    const step = (now: number) => {
      const p = Math.min(1, (now - start) / TWEEN_MS);
      const eased = 1 - Math.pow(1 - p, 3);
      write({
        value: from.value + (target.value - from.value) * eased,
        sales: from.sales + (target.sales - from.sales) * eased,
        further: from.further + (target.further - from.further) * eased,
        extra: (from.extra ?? 0) + ((target.extra ?? 0) - (from.extra ?? 0)) * eased,
        income: (from.income ?? 0) + ((target.income ?? 0) - (from.income ?? 0)) * eased,
      });
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
    // `key` stands in for the target values so the effect re-runs only when they change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return current;
}

const SEGMENT_COLORS = {
  value: "#1F4D3A",
  sales: "#7C5CE0",
  further: "#E08A1E",
  extra: "#0E9AA7",
  income: "#B4234A",
} as const;

function pctText(n: number): string {
  return `${Number.isInteger(n) ? n : n.toFixed(2)}%`;
}

/** Small hover popup content for one commercial tax rule. */
function commercialTileInfo(
  commercial: NonNullable<TaxRegulationPanelProps["commercial"]>,
  registered: boolean,
): { label: string; text: string; info: string[] }[] {
  const s = INCOME_TAX_SLABS;
  const extraSlabs = EXTRA_TAX_SLABS.map((slab, i) => {
    const from = i === 0 ? 0 : EXTRA_TAX_SLABS[i - 1].upTo + 1;
    return Number.isFinite(slab.upTo)
      ? `${from.toLocaleString("en-US")} – ${slab.upTo.toLocaleString("en-US")}: ${slab.percent}%`
      : `Above ${(from - 1).toLocaleString("en-US")}: ${slab.percent}%`;
  });
  return [
    {
      label: "Sales tax",
      text: `${pctText(commercial.gstPercent)} standard`,
      info: [`${pctText(commercial.gstPercent)} of the bill charges, before any tax.`, "Applies to every commercial customer."],
    },
    {
      label: "Extra tax",
      text: registered ? "Not applicable" : `${pctText(commercial.extraTaxPercent)} slab`,
      info: registered
        ? ["Unregistered customers only.", "Registered / ATL customers pay 0."]
        : [
            "Unregistered customers only.", "One slab rate applies to the whole charge amount.",
            ...extraSlabs,
            "Verify against current FBR notification (SRO 1222).",
          ],
    },
    {
      label: "Further tax",
      text: registered ? "Exempt" : `${pctText(commercial.furtherTaxPercent)} added`,
      info: registered
        ? ["Unregistered customers only.", "Registered / ATL customers pay 0."]
        : [`${pctText(commercial.furtherTaxPercent)} of the bill charges.`, "Unregistered customers only."],
    },
    {
      label: "Income tax",
      text: "Advance tax",
      info: [
        "Section 235 advance tax.", "Charged on charges + GST + Extra tax + Further tax.",
        `Up to ${s.exemptUpTo}: no tax.`,
        `${s.exemptUpTo.toLocaleString("en-US")} – ${s.middleUpTo.toLocaleString("en-US")}: ${s.middlePercent}% of the amount above ${s.exemptUpTo}.`,
        `Above ${s.middleUpTo.toLocaleString("en-US")}: ${s.fixedAbove.toLocaleString("en-US")} + ${s.topPercent}% of the amount above ${s.middleUpTo.toLocaleString("en-US")}.`,
      ],
    },
  ];
}

/** Tax rules that apply to the selected customer, shown under the bill/invoice total. */
export function TaxRegulationPanel({
  registration,
  value,
  salesTax,
  furtherTax,
  salesTaxSummary,
  furtherTaxSummary,
  commercial,
}: TaxRegulationPanelProps) {
  const registered = registration === "Registered";
  const shown = useTweenedAmounts({
    value,
    sales: salesTax,
    further: furtherTax,
    extra: commercial?.extraTax ?? 0,
    income: commercial?.incomeTax ?? 0,
  });
  const shownExtra = shown.extra ?? 0;
  const shownIncome = shown.income ?? 0;

  const total = Math.max(shown.value + shown.sales + shown.further + shownExtra + shownIncome, 0);
  const pct = (amount: number) => (total > 0 ? (Math.max(amount, 0) / total) * 100 : 0);
  const valuePct = total > 0 ? pct(shown.value) : 100;
  const salesPct = pct(shown.sales);
  const furtherPct = pct(shown.further);
  const extraPct = pct(shownExtra);
  const incomePct = pct(shownIncome);
  const taxRate = shown.value > 0 ? ((shown.sales + shown.further + shownExtra + shownIncome) / shown.value) * 100 : 0;

  // Each arc starts where the previous one ends; pathLength=100 makes the numbers percentages.
  const arcs = commercial
    ? [
        { key: "value" as const, label: "Value", start: 0, len: valuePct, amount: shown.value },
        { key: "sales" as const, label: "Sales tax", start: valuePct, len: salesPct, amount: shown.sales },
        { key: "extra" as const, label: "Extra tax", start: valuePct + salesPct, len: extraPct, amount: shownExtra },
        { key: "further" as const, label: "Further tax", start: valuePct + salesPct + extraPct, len: furtherPct, amount: shown.further },
        { key: "income" as const, label: "Income tax", start: valuePct + salesPct + extraPct + furtherPct, len: incomePct, amount: shownIncome },
      ]
    : [
        { key: "value" as const, label: "Value", start: 0, len: valuePct, amount: shown.value },
        { key: "sales" as const, label: "Sales tax", start: valuePct, len: salesPct, amount: shown.sales },
        { key: "further" as const, label: "Further tax", start: valuePct + salesPct, len: furtherPct, amount: shown.further },
      ];

  // Plain amounts (not the animated ones) for the hover popup beside the donut.
  const taxBreakdown = [
    { label: "Sales tax", amount: salesTax },
    ...(commercial ? [{ label: "Extra tax", amount: commercial.extraTax }] : []),
    { label: "Further tax", amount: furtherTax },
    ...(commercial ? [{ label: "Income tax", amount: commercial.incomeTax }] : []),
  ];

  const badge = registered
    ? { text: "Registered", bg: "#E6F2EC", fg: "#14532D", border: "#B7DCC6", icon: "#1F4D3A" }
    : { text: "Unregistered", bg: "#FBE9D0", fg: "#6B3500", border: "#F0CB9A", icon: "#B45309" };

  const rules: [string, string][] = registered
    ? [
        ["Sales tax", salesTaxSummary ?? "18% standard"],
        ["Further tax", furtherTaxSummary ?? "0% (exempt)"],
        ["Input tax", "Adjustable"],
        ["FBR buyer", "Registered"],
      ]
    : [
        ["Sales tax", salesTaxSummary ?? "18% standard"],
        ["Further tax", furtherTaxSummary ?? "4% added"],
        ["Input tax", "Not adjustable"],
        ["FBR buyer", "Unregistered"],
      ];

  return (
    <section className="tax-regulation-panel mt-5 border-t border-border/60 pt-4" aria-label="Tax regulations" data-invoice-field="taxRegulations">
      <style>{`
        .trp-center{animation:trp-pop .5s .25s both cubic-bezier(.175,.885,.32,1.275)}
        .trp-leg{animation:trp-rise .4s both}
        .trp-badge-ic{animation:trp-badge .45s .1s both}
        @keyframes trp-pop{from{opacity:0;transform:scale(.88)}to{opacity:1;transform:scale(1)}}
        @keyframes trp-rise{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:translateY(0)}}
        @keyframes trp-badge{0%{transform:scale(.5);opacity:0}70%{transform:scale(1.1)}100%{transform:scale(1);opacity:1}}
        @media (prefers-reduced-motion: reduce){.trp-center,.trp-leg,.trp-badge-ic{animation:none}}
      `}</style>

      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[13px] font-semibold whitespace-nowrap text-foreground">Tax regulations</h3>
        <span
          key={badge.text}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full py-0.5 pl-1 pr-2.5 text-xs font-semibold leading-5"
          style={{ background: badge.bg, color: badge.fg, border: `1px solid ${badge.border}` }}
        >
          <span className="trp-badge-ic inline-flex size-4 items-center justify-center rounded-full text-white" style={{ background: badge.icon }} aria-hidden="true">
            {registered ? (
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 6 9 17l-5-5" />
              </svg>
            ) : (
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 7v6M12 17h.01" />
              </svg>
            )}
          </span>
          {badge.text}
        </span>
      </div>

      <div className="mt-3 flex items-center gap-3.5 rounded-2xl bg-[var(--color-field)]/60 p-3.5">
        <div className="min-w-0 flex-1 space-y-2.5 text-xs">
          {arcs.map((arc, index) => (
            <div key={arc.key} className="trp-leg flex items-center justify-between gap-2" style={{ animationDelay: `${0.12 + index * 0.08}s` }}>
              <span className="flex min-w-0 items-center gap-2">
                <span className="size-2 shrink-0 rounded-full" style={{ background: SEGMENT_COLORS[arc.key] }} aria-hidden="true" />
                <span className="truncate whitespace-nowrap text-muted-foreground">{arc.label}</span>
              </span>
              <span className="shrink-0 font-semibold tabular-nums text-foreground">{formatMoney(Math.round(arc.amount * 100) / 100)}</span>
            </div>
          ))}
        </div>

        <TooltipProvider delay={80}>
          <Tooltip>
            <TooltipTrigger render={<div tabIndex={0} className="relative size-[96px] shrink-0 cursor-help rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring" />}>
              <svg viewBox="0 0 120 120" width="96" height="96" role="img" aria-label={`Value ${valuePct.toFixed(1)} percent, sales tax ${salesPct.toFixed(1)} percent, further tax ${furtherPct.toFixed(1)} percent`}>
                <circle cx="60" cy="60" r="46" fill="none" stroke="#E5E3DD" strokeWidth="13" />
                {arcs.map((arc) => (
                  <circle
                    key={arc.key}
                    cx="60"
                    cy="60"
                    r="46"
                    fill="none"
                    stroke={SEGMENT_COLORS[arc.key]}
                    strokeWidth="13"
                    pathLength={100}
                    strokeDasharray={`${arc.len.toFixed(2)} ${(100 - arc.len).toFixed(2)}`}
                    strokeDashoffset={-arc.start}
                    transform="rotate(-90 60 60)"
                  />
                ))}
              </svg>
              <div className="trp-center absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-[17px] font-semibold leading-none tabular-nums text-foreground">{taxRate.toFixed(0)}%</span>
                <span className="mt-0.5 text-[10px] leading-none text-muted-foreground">Total tax</span>
              </div>
            </TooltipTrigger>
            <TooltipContent side="left" className="min-w-36 flex-col items-stretch gap-1 text-left leading-4">
              {taxBreakdown.map((row) => (
                <span key={row.label} className="flex items-center justify-between gap-4">
                  <span className="opacity-75">{row.label}</span>
                  <span className="font-semibold tabular-nums">{formatMoney(row.amount)}</span>
                </span>
              ))}
              <span className="mt-0.5 flex items-center justify-between gap-4 border-t border-background/25 pt-1">
                <span className="opacity-75">Total tax</span>
                <span className="font-semibold tabular-nums">{formatMoney(taxBreakdown.reduce((sum, row) => sum + row.amount, 0))}</span>
              </span>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </div>

      {commercial ? (
        <TooltipProvider delay={120}>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
            {commercialTileInfo(commercial, registered).map((tile) => (
              <Tooltip key={tile.label}>
                <TooltipTrigger
                  render={
                    <div
                      tabIndex={0}
                      className="cursor-help rounded-xl border border-border/50 bg-card px-2.5 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  }
                >
                  <dt className="text-[11px] text-muted-foreground">{tile.label}</dt>
                  <dd className="mt-0.5 font-semibold text-foreground">{tile.text}</dd>
                </TooltipTrigger>
                <TooltipContent side="top" className="max-w-64 flex-col items-start gap-0.5 text-left leading-4">
                  <ul className="list-disc space-y-0.5 pl-4">
                    {tile.info.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </TooltipContent>
              </Tooltip>
            ))}
          </dl>
        </TooltipProvider>
      ) : (
        <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
          {rules.map(([label, text]) => (
            <div key={label} className="rounded-xl border border-border/50 bg-card px-2.5 py-2">
              <dt className="text-[11px] text-muted-foreground">{label}</dt>
              <dd className="mt-0.5 font-semibold text-foreground">{text}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

/** Charge breakdown & billing terms for the ERP-only monthly rental bill. */
export function RentalBillBreakdownPanel({
  currentBill,
  arrears,
  lateSurcharge,
  lateSurchargePercent,
  billingPeriod,
  dueDate,
}: RentalBillBreakdownPanelProps) {
  const shown = useTweenedAmounts({
    value: Math.max(currentBill, 0),
    sales: Math.max(arrears, 0),
    further: Math.max(lateSurcharge, 0),
  });

  const total = Math.max(shown.value + shown.sales + shown.further, 0);
  const pct = (amount: number) => (total > 0 ? (Math.max(amount, 0) / total) * 100 : 0);
  const rentPct = total > 0 ? pct(shown.value) : 100;
  const arrearsPct = pct(shown.sales);
  const latePct = pct(shown.further);

  const arcs = [
    { key: "value" as const, label: "Current rent", start: 0, len: rentPct, amount: shown.value },
    { key: "sales" as const, label: "Arrears", start: rentPct, len: arrearsPct, amount: shown.sales },
    { key: "further" as const, label: "Late fee", start: rentPct + arrearsPct, len: latePct, amount: shown.further },
  ];

  const rules: [string, string][] = [
    ["Billing", billingPeriod.trim() || "Monthly"],
    ["Due date", dueDate.trim() || "Not set"],
    ["Late fee", `${lateSurchargePercent}% after due`],
    ["Posting", "ERP only"],
  ];

  return (
    <section className="tax-regulation-panel mt-5 border-t border-border/60 pt-4" aria-label="Bill breakdown" data-invoice-field="rentalBreakdown">
      <style>{`
        .trp-center{animation:trp-pop .5s .25s both cubic-bezier(.175,.885,.32,1.275)}
        .trp-leg{animation:trp-rise .4s both}
        .trp-badge-ic{animation:trp-badge .45s .1s both}
        @keyframes trp-pop{from{opacity:0;transform:scale(.88)}to{opacity:1;transform:scale(1)}}
        @keyframes trp-rise{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:translateY(0)}}
        @keyframes trp-badge{0%{transform:scale(.5);opacity:0}70%{transform:scale(1.1)}100%{transform:scale(1);opacity:1}}
        @media (prefers-reduced-motion: reduce){.trp-center,.trp-leg,.trp-badge-ic{animation:none}}
      `}</style>

      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[13px] font-semibold whitespace-nowrap text-foreground">Bill breakdown</h3>
        <span
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full py-0.5 pl-1 pr-2.5 text-xs font-semibold leading-5"
          style={{ background: "#EFEAFE", color: "#3B2678", border: "1px solid #D3C5FA" }}
        >
          <span className="trp-badge-ic inline-flex size-4 items-center justify-center rounded-full text-white" style={{ background: "#7C5CE0" }} aria-hidden="true">
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 6 9 17l-5-5" />
            </svg>
          </span>
          ERP only
        </span>
      </div>

      <div className="mt-3 flex items-center gap-3.5 rounded-2xl bg-[var(--color-field)]/60 p-3.5">
        <div className="min-w-0 flex-1 space-y-2.5 text-xs">
          {arcs.map((arc, index) => (
            <div key={arc.key} className="trp-leg flex items-center justify-between gap-2" style={{ animationDelay: `${0.12 + index * 0.08}s` }}>
              <span className="flex min-w-0 items-center gap-2">
                <span className="size-2 shrink-0 rounded-full" style={{ background: SEGMENT_COLORS[arc.key] }} aria-hidden="true" />
                <span className="truncate whitespace-nowrap text-muted-foreground">{arc.label}</span>
              </span>
              <span className="shrink-0 font-semibold tabular-nums text-foreground">{formatMoney(Math.round(arc.amount * 100) / 100)}</span>
            </div>
          ))}
        </div>

        <div className="relative size-[96px] shrink-0">
          <svg viewBox="0 0 120 120" width="96" height="96" role="img" aria-label={`Current rent ${rentPct.toFixed(1)} percent, arrears ${arrearsPct.toFixed(1)} percent, late fee ${latePct.toFixed(1)} percent`}>
            <circle cx="60" cy="60" r="46" fill="none" stroke="#E5E3DD" strokeWidth="13" />
            {arcs.map((arc) => (
              <circle
                key={arc.key}
                cx="60"
                cy="60"
                r="46"
                fill="none"
                stroke={SEGMENT_COLORS[arc.key]}
                strokeWidth="13"
                pathLength={100}
                strokeDasharray={`${arc.len.toFixed(2)} ${(100 - arc.len).toFixed(2)}`}
                strokeDashoffset={-arc.start}
                transform="rotate(-90 60 60)"
              />
            ))}
          </svg>
          <div className="trp-center absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-[17px] font-semibold leading-none tabular-nums text-foreground">{lateSurchargePercent}%</span>
            <span className="mt-0.5 text-[10px] leading-none text-muted-foreground">Late fee</span>
          </div>
        </div>
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
        {rules.map(([label, text]) => (
          <div key={label} className="rounded-xl border border-border/50 bg-card px-2.5 py-2">
            <dt className="text-[11px] text-muted-foreground">{label}</dt>
            <dd className="mt-0.5 truncate font-semibold text-foreground">{text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
