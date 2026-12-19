"use client";

import { Command as CommandPrimitive } from "cmdk";
import { Calculator, Copy } from "lucide-react";
import { useI18n } from "@/components/language-provider";
import type { CommandCalcResult } from "@/lib/command-palette-calc";

export function CalculatorPreviewCard({
  calc,
  onCopy,
}: {
  calc: CommandCalcResult;
  onCopy: (value: string, label: string) => void;
}) {
  const { t } = useI18n();
  const hasTaxBreakdown =
    calc.kind !== "arithmetic" &&
    calc.formattedBase !== undefined &&
    calc.formattedTax !== undefined &&
    calc.taxRate !== undefined;

  return (
    <div className="px-1.5 pt-1 pb-1.5">
      <CommandPrimitive.Item
        value={`calc:${calc.expression}:${calc.copyValue}`}
        onSelect={() => onCopy(calc.copyValue, calc.formattedTotal)}
        className="erp-cmdk-calc-card erp-cmdk-row group/command-item flex cursor-pointer flex-col gap-2 rounded-2xl px-3.5 py-3 outline-none transition-colors"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Calculator className="size-4 shrink-0 text-[#2F4DB8] dark:text-[#C6D6FF]" strokeWidth={1.75} aria-hidden />
            <span className="text-xs font-semibold text-[#2F4DB8] dark:text-[#C6D6FF]">
              {t("cmdk.calcTitle")}
            </span>
            <span className="truncate font-mono text-xs text-[var(--color-muted-on-field)]" dir="ltr">
              {calc.expression}
            </span>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#DCE0F7] bg-white/80 px-2.5 py-0.5 text-[11px] font-semibold text-[#2F4DB8] dark:border-white/10 dark:bg-white/10 dark:text-[#C6D6FF]">
            <Copy className="size-3" aria-hidden />
            {t("cmdk.copyValue")}
          </span>
        </div>

        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <p className="text-xl font-bold tracking-tight tabular-nums text-[var(--color-ink)]" dir="ltr">
            PKR {calc.formattedTotal}
          </p>
          {calc.words ? (
            <p className="text-xs font-medium text-[var(--color-muted-on-field)]">{calc.words}</p>
          ) : null}
        </div>

        {hasTaxBreakdown ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--color-border-subtle)]/70 pt-2 text-xs text-[var(--color-muted-on-field)] tabular-nums">
            <span>
              {t("cmdk.calcValueExSt")}:{" "}
              <strong className="font-semibold text-[var(--color-ink)]" dir="ltr">
                {calc.formattedBase}
              </strong>
            </span>
            <span aria-hidden>·</span>
            <span>
              {t("cmdk.calcSalesTax")} ({calc.taxRate}%):{" "}
              <strong className="font-semibold text-[var(--color-ink)]" dir="ltr">
                {calc.formattedTax}
              </strong>
            </span>
            {calc.baseAmount !== undefined && calc.kind === "tax_extract" ? (
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={(event) => {
                  event.stopPropagation();
                  onCopy(String(Math.round(calc.baseAmount! * 100) / 100), calc.formattedBase!);
                }}
                className="ms-auto rounded-md border border-[var(--color-border-subtle)] bg-card/80 px-2 py-0.5 text-[11px] font-semibold text-[var(--color-ink)] transition-colors hover:bg-card"
              >
                {t("cmdk.copyExTax")}
              </button>
            ) : null}
          </div>
        ) : null}
      </CommandPrimitive.Item>
    </div>
  );
}
