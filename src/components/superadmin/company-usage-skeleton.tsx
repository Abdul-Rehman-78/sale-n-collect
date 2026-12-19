"use client";

import type { CSSProperties } from "react";
import { ActivitySectionSkeleton } from "@/components/superadmin/analytics/superadmin-analytics-skeleton";
import { cn } from "@/lib/utils";

function Bone({
  className,
  style,
  tone = "default",
}: {
  className?: string;
  style?: CSSProperties;
  tone?: "default" | "ink" | "light";
}) {
  return (
    <div
      style={style}
      className={cn(
        "erp-ld-bone",
        tone === "ink" && "erp-ld-bone-ink",
        tone === "light" && "erp-ld-bone-light",
        className,
      )}
    />
  );
}

/** Matches `CompanyUsageWorkspace` layout, zoom, cards, and breakpoints. */
export function CompanyUsageTabSkeleton({ label = "Loading company usage" }: { label?: string }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      data-company-usage-skeleton=""
      className="flex min-w-0 flex-col gap-5 md:[zoom:0.95]"
    >
      <span className="sr-only">{label}</span>

      <div aria-hidden className="flex min-w-0 flex-col gap-5">
        {/* Storage summary */}
        <section className="flex flex-col gap-5 rounded-[22px] bg-card p-4 md:rounded-[var(--radius-card)] md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="hidden size-11 items-center justify-center rounded-2xl bg-[var(--color-violet-soft)] md:inline-flex">
                <Bone tone="ink" className="size-5 rounded-md!" />
              </div>
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <Bone className="h-5 w-20" />
                  <Bone className="h-6 w-20 rounded-full!" />
                </div>
                <Bone className="hidden h-3.5 w-44 md:block" />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 max-md:w-full max-md:flex-col max-md:items-stretch">
              <Bone className="h-3.5 w-40 max-md:order-2 max-md:self-center" />
              <div className="flex h-11 items-center justify-center rounded-[14px] border border-[var(--color-control-border)] bg-card px-4 md:h-10 md:w-36 md:rounded-full">
                <Bone className="h-3.5 w-28" />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex items-baseline gap-2.5">
              <Bone className="h-11 w-36" />
              <Bone className="h-4 w-28" />
            </div>
          </div>

          <div className="flex flex-col gap-3.5">
            <Bone className="h-3 w-full rounded-full!" />
            <div className="flex gap-2 md:flex-wrap md:gap-3.5">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className={cn(
                    "flex min-w-0 flex-1 flex-col items-center gap-1.5 rounded-2xl px-1.5 py-3 md:flex-[1_1_200px] md:flex-row md:items-start md:gap-3 md:px-4 md:py-3.5",
                    i === 2
                      ? "border border-dashed border-[var(--color-control-border)]"
                      : "bg-[var(--color-field)]",
                  )}
                >
                  <Bone className="mt-1.5 hidden size-2.5 shrink-0 rounded-[3px]! md:block" />
                  <div className="flex flex-col items-center gap-1.5 md:items-start">
                    <Bone className="h-3 w-16 md:w-24" />
                    <Bone className="h-4 w-14 md:w-20" />
                    <Bone className="h-3 w-12 md:w-28" />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-3 rounded-2xl bg-[var(--color-violet-soft)]/40 p-3.5 md:flex-row md:items-center md:justify-between md:px-4">
            <Bone tone="ink" className="h-4 w-96 max-w-full" />
            <div className="flex h-11 shrink-0 items-center justify-center rounded-[14px] bg-[var(--color-ink-solid)] px-[18px] md:h-10 md:w-32 md:rounded-full">
              <Bone tone="light" className="h-3.5 w-24" />
            </div>
          </div>
        </section>

        {/* Breakdown + cap */}
        <div className="flex flex-wrap items-start gap-4">
          <section className="flex min-w-0 flex-[999_1_520px] flex-col gap-[22px] rounded-[22px] bg-card p-4 md:rounded-[var(--radius-card)] md:p-6">
            <div className="space-y-1.5">
              <Bone className="h-5 w-44" />
              <Bone className="h-3.5 w-72 max-w-full" />
            </div>

            <div className="flex flex-col gap-4">
              {[136, 168, 112, 128, 96, 120].map((w, i) => (
                <div key={i} className="flex flex-col gap-1.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <Bone className="h-3.5" style={{ width: w }} />
                    <div className="flex items-baseline gap-2">
                      <Bone className="h-3.5 w-14" />
                      <Bone className="h-3 w-8" />
                    </div>
                  </div>
                  <Bone className="h-2 w-full rounded-full!" />
                </div>
              ))}
            </div>

            <div className="flex flex-col gap-1.5 border-t border-[var(--color-border-subtle)] pt-5">
              <div className="mb-1.5 flex items-center justify-between gap-2.5">
                <Bone className="h-4 w-44" />
                <Bone className="hidden h-[34px] w-24 rounded-full! md:block" />
              </div>
              {Array.from({ length: 5 }).map((_, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between gap-3 border-t border-[var(--color-border-subtle)] py-2.5 md:grid md:grid-cols-[minmax(0,2fr)_90px_90px_minmax(80px,1.2fr)] md:px-1"
                >
                  <Bone className="h-3.5 w-36 max-w-full" />
                  <Bone className="h-3.5 w-14 md:justify-self-end" />
                  <Bone className="hidden h-3.5 w-16 md:block md:justify-self-end" />
                  <Bone className="hidden h-1.5 w-full rounded-full! md:block" />
                </div>
              ))}
            </div>
          </section>

          <aside className="flex min-w-0 flex-[1_1_340px] flex-col gap-[18px] rounded-[22px] bg-card p-4 md:max-w-[420px] md:rounded-[var(--radius-card)] md:p-6">
            <div className="space-y-1.5">
              <Bone className="h-5 w-28" />
              <Bone className="h-3.5 w-40" />
            </div>

            <div className="flex gap-1 rounded-full bg-[var(--color-field)] p-1">
              <div className="flex h-11 flex-1 items-center justify-center rounded-full bg-[var(--color-ink-solid)]">
                <Bone tone="light" className="h-3.5 w-16" />
              </div>
              <div className="flex h-11 flex-1 items-center justify-center rounded-full">
                <Bone className="h-3.5 w-16" />
              </div>
              <div className="flex h-11 flex-1 items-center justify-center rounded-full">
                <Bone className="h-3.5 w-14" />
              </div>
            </div>

            <div className="rounded-2xl bg-[var(--color-field)] p-3.5">
              <Bone className="h-3.5 w-60 max-w-full" />
            </div>

            <div className="space-y-2.5">
              <Bone className="h-3.5 w-36" />
              <div className="flex flex-col gap-2">
                <div className="flex h-12 items-center gap-3 rounded-2xl border border-[var(--color-border-subtle)] px-3.5">
                  <Bone className="size-4 rounded-full!" />
                  <Bone className="h-3.5 w-44" />
                </div>
                <div className="flex h-12 items-center gap-3 rounded-2xl border border-[var(--color-border-subtle)] px-3.5">
                  <Bone className="size-4 rounded-full!" />
                  <Bone className="h-3.5 w-40" />
                </div>
              </div>
            </div>
          </aside>
        </div>

        {/* Active time (locked to this company) */}
        <ActivitySectionSkeleton locked />
      </div>
    </div>
  );
}
