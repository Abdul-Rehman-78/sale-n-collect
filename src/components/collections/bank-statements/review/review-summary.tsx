"use client";

import { CheckCircle2, FileText, Maximize2, TriangleAlert } from "lucide-react";
import { DeleteStatementButton } from "@/components/collections/bank-statements/bank-statements-workspace";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { Button } from "@/components/ui/button";
import type { BankStatementReconciliation } from "@/lib/bank-statement/core";
import { dayLabelCell, type StatementEquation } from "@/lib/bank-statement/review-model";
import { cn } from "@/lib/utils";

export const amountText = (value: number) =>
  value ? value.toLocaleString("en-PK", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "";

const money = (value: number | null) => (value === null ? "—" : amountText(value) || "0.00");

/** Check codes whose failing rows are the flagged ones, so the card can jump straight to them. */
const ROW_LEVEL_CHECKS = new Set(["dates", "amounts", "running_balance"]);

export function StatementSummary({
  statementId,
  fileName,
  error,
  applied,
  rowCount,
  periodFrom,
  periodTo,
  equation,
  reconciliation,
  canDelete,
  flaggedCount,
  onShowFlagged,
  onOpenFocus,
}: {
  statementId: string;
  fileName: string;
  error: string;
  applied: boolean;
  rowCount: number;
  periodFrom: string | null;
  periodTo: string | null;
  equation: StatementEquation;
  reconciliation: BankStatementReconciliation | null;
  canDelete: boolean;
  flaggedCount: number;
  onShowFlagged: () => void;
  onOpenFocus: () => void;
}) {
  const checks = reconciliation?.checks ?? [];
  const failed = checks.filter((check) => !check.pass);
  const passed = checks.filter((check) => check.pass);
  const needsReview = !applied && (failed.length > 0 || flaggedCount > 0);

  return (
    <>
      <AppHeaderSlot>
        <Button
          type="button"
          onClick={onOpenFocus}
          className="h-10 rounded-full bg-[var(--color-forest)] px-4 text-sm font-semibold text-white hover:bg-[var(--color-forest)]/90"
        >
          <Maximize2 className="size-4" aria-hidden />
          Focus review
        </Button>
      </AppHeaderSlot>

      <section aria-label="Statement summary" className="space-y-5 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex size-[52px] shrink-0 items-center justify-center rounded-2xl bg-[#E4F1EA] text-[var(--color-forest)] dark:bg-emerald-950/40 dark:text-emerald-300">
            <FileText className="size-6" aria-hidden />
          </span>
          <div className="min-w-0 flex-1 basis-64">
            <h1 className="truncate text-2xl font-semibold leading-tight tracking-tight text-[var(--color-ink)]">{fileName}</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-muted-foreground">
              <span className="tabular-nums">{rowCount.toLocaleString("en-PK")} transactions</span>
              {periodFrom ? (
                <>
                  <span aria-hidden>·</span>
                  <span>
                    {dayLabelCell(periodFrom)}
                    {periodTo && periodTo !== periodFrom ? ` to ${dayLabelCell(periodTo)}` : ""}
                  </span>
                </>
              ) : null}
              <span
                className={cn(
                  "rounded-full px-2.5 py-0.5 text-xs font-semibold",
                  applied
                    ? "bg-[#DDF0E6] text-[#0B5A3A] dark:bg-emerald-950/50 dark:text-emerald-300"
                    : needsReview
                      ? "bg-amber-100 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
                      : "bg-[var(--color-field)] text-[var(--color-ink-2)]",
                )}
              >
                {applied ? "Applied" : needsReview ? "Needs review" : "Ready to approve"}
              </span>
            </div>
            {error ? <p className="mt-2 text-sm text-destructive">{error}</p> : null}
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {canDelete ? (
              <DeleteStatementButton
                id={statementId}
                fileName={fileName}
                applied={applied}
                redirectTo="/collections/bank-statements?tab=statements"
                className="min-h-11 px-3"
              />
            ) : null}
          </div>
        </div>

        <Equation equation={equation} />

        {checks.length ? (
          <div className="flex flex-wrap items-stretch gap-2.5">
            {failed.map((check) => (
              <div
                key={check.code}
                className="flex min-w-0 flex-1 basis-72 items-center gap-3 rounded-2xl bg-amber-50 py-2.5 pl-3.5 pr-2.5 text-[13px] leading-snug text-amber-950 dark:bg-amber-950/30 dark:text-amber-100"
              >
                <TriangleAlert className="size-[18px] shrink-0" aria-hidden />
                <span className="min-w-0 flex-1">
                  <strong className="block font-semibold">{check.label}</strong>
                  <span className="block opacity-90">{check.detail}</span>
                </span>
                {ROW_LEVEL_CHECKS.has(check.code) && flaggedCount > 0 ? (
                  <button
                    type="button"
                    onClick={onShowFlagged}
                    className="min-h-9 shrink-0 rounded-full bg-[#141413] px-3.5 text-[13px] font-semibold text-white hover:bg-[#141413]/90"
                  >
                    Review {flaggedCount}
                  </button>
                ) : null}
              </div>
            ))}
            {passed.length ? (
              <div className="flex shrink-0 items-center gap-2 px-1.5 text-[13px] font-semibold text-emerald-700 dark:text-emerald-400" title={passed.map((check) => check.label).join("\n")}>
                <CheckCircle2 className="size-[18px]" aria-hidden />
                {passed.length} {passed.length === 1 ? "check" : "checks"} passed
              </div>
            ) : null}
          </div>
        ) : null}
      </section>
    </>
  );
}

function Operator({ children }: { children: string }) {
  return (
    <span aria-hidden className="flex size-8 shrink-0 items-center justify-center self-center rounded-full border border-[var(--color-border-subtle)] bg-card text-lg text-muted-foreground">
      {children}
    </span>
  );
}

function Cell({
  label,
  value,
  tone,
  note,
  className,
}: {
  label: string;
  value: string;
  tone?: "credit" | "debit";
  note?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-1.5 rounded-[18px] px-5 py-4",
        tone === "credit" ? "bg-emerald-50 dark:bg-emerald-950/30" : tone === "debit" ? "bg-rose-50 dark:bg-rose-950/30" : "bg-[var(--color-field)]",
        className,
      )}
    >
      <span
        className={cn(
          "text-xs font-semibold uppercase tracking-[0.05em]",
          tone === "credit" ? "text-emerald-800 dark:text-emerald-300" : tone === "debit" ? "text-rose-800 dark:text-rose-300" : "text-muted-foreground",
        )}
      >
        {label}
      </span>
      <span
        className={cn(
          "truncate text-[26px] font-semibold leading-tight tracking-tight tabular-nums",
          tone === "credit" ? "text-emerald-800 dark:text-emerald-300" : tone === "debit" ? "text-rose-700 dark:text-rose-300" : "text-[var(--color-ink)]",
        )}
      >
        {value}
      </span>
      {note ? <span className="self-start px-0.5 text-xs text-muted-foreground">{note}</span> : null}
    </div>
  );
}

/** Opening + collected − paid out = closing, with the places where the statement's own numbers disagree. */
function Equation({ equation }: { equation: StatementEquation }) {
  return (
    <div className="flex flex-wrap items-stretch gap-2.5">
      <Cell
        label="Opening"
        value={money(equation.opening)}
        className="min-w-[10rem] flex-1 basis-44"
        note="Stated on statement"
      />
      <Operator>+</Operator>
      <Cell label="Collected (Cr)" value={money(equation.collected)} tone="credit" note="Every credit line" className="min-w-[12rem] flex-[1.4] basis-56" />
      <Operator>−</Operator>
      <Cell label="Paid out (Dr)" value={money(equation.paidOut)} tone="debit" note="Every debit line" className="min-w-[12rem] flex-[1.4] basis-56" />
      <Operator>=</Operator>
      <Cell
        label="Closing"
        value={money(equation.closing)}
        className="min-w-[10rem] flex-1 basis-44"
        note="Stated on statement"
      />
    </div>
  );
}
