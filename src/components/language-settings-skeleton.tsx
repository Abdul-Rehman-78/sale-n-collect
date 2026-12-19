"use client";

import { cn } from "@/lib/utils";

function Bone({ className }: { className?: string }) {
  return <div className={cn("erp-ld-bone", className)} />;
}

const CARD_CLASS =
  "rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-5 sm:p-7";

function LanguageOptionsCardSkeleton() {
  const rows = [
    { selected: true, titleWidth: "w-20", hasCurrent: true, greetingWidth: "w-36", rtl: false },
    { selected: false, titleWidth: "w-28", hasCurrent: false, greetingWidth: "w-48 max-w-full", rtl: false },
    { selected: false, titleWidth: "w-12", hasCurrent: false, greetingWidth: "w-36", rtl: true },
  ];

  return (
    <section className={cn(CARD_CLASS, "flex flex-col gap-4")}>
      <div className="flex flex-col gap-3">
        {rows.map((row, index) => (
          <div
            key={index}
            className={cn(
              "flex min-h-11 w-full items-start gap-3.5 rounded-2xl border-2 p-4",
              row.selected
                ? "border-[var(--color-violet-deep)] bg-[var(--color-violet-soft)]"
                : "border-[var(--color-border-subtle)] bg-card"
            )}
          >
            <Bone className="mt-0.5 size-[22px] shrink-0 rounded-full!" />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Bone className={cn("h-6", row.titleWidth)} />
                {row.hasCurrent ? (
                  <span className="inline-flex rounded-full bg-[var(--color-lime)] px-2.5 py-1">
                    <Bone className="erp-ld-bone-ink h-3 w-11" />
                  </span>
                ) : null}
              </div>
              <Bone className={cn("h-4", row.greetingWidth, row.rtl && "self-end")} />
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                <Bone className="h-5 w-20 rounded-full!" />
                <Bone className="h-5 w-20 rounded-full!" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function RegionFormatCardSkeleton() {
  return (
    <section className={cn(CARD_CLASS, "flex flex-col gap-5")}>
      <Bone className="h-5 w-36" />

      <div className="flex flex-col gap-2">
        <Bone className="h-4 w-24" />
        <div className="grid grid-cols-3 gap-2">
          {[0, 1, 2].map((index) => (
            <div
              key={index}
              className={cn(
                "flex min-h-14 flex-col items-start justify-center gap-1.5 rounded-2xl border-2 px-3 py-2.5",
                index === 0
                  ? "border-[var(--color-violet-deep)] bg-[var(--color-violet-soft)]"
                  : "border-[var(--color-border-subtle)] bg-card"
              )}
            >
              <Bone className="h-3 w-16 max-w-full" />
              <Bone className="h-3 w-20 max-w-full" />
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <Bone className="h-4 w-32" />
        <div className="grid grid-cols-2 gap-2">
          {[0, 1].map((index) => (
            <div
              key={index}
              className={cn(
                "flex min-h-14 flex-col items-start justify-center gap-1.5 rounded-2xl border-2 px-3 py-2.5",
                index === 0
                  ? "border-[var(--color-violet-deep)] bg-[var(--color-violet-soft)]"
                  : "border-[var(--color-border-subtle)] bg-card"
              )}
            >
              <Bone className="h-3 w-20 max-w-full" />
              <Bone className="h-3 w-20 max-w-full" />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function ScopeCardSkeleton() {
  return (
    <section className={cn(CARD_CLASS, "flex flex-col gap-4")}>
      <Bone className="h-5 w-40" />
      <div className="flex flex-col gap-3">
        {[0, 1].map((row) => (
          <div key={row} className="flex items-start gap-3">
            <Bone className="mt-0.5 size-6 shrink-0 rounded-full!" />
            <div className="min-w-0 flex-1 space-y-2 pt-1">
              <Bone className="h-3.5 w-full" />
              <Bone className={cn("h-3.5", row === 0 ? "w-4/5" : "w-3/5")} />
            </div>
          </div>
        ))}
      </div>
      <div className="border-t border-[var(--color-border-subtle)] pt-3">
        <Bone className="h-3 w-5/6" />
      </div>
    </section>
  );
}

function PreviewCardSkeleton() {
  return (
    <div className={cn(CARD_CLASS, "min-w-0 w-full xl:sticky xl:top-6 xl:flex-1")}>
      <section className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <Bone className="h-5 w-20" />
        </div>

        <div className="flex flex-col gap-3 rounded-[20px] bg-[var(--color-canvas,#f1f0ec)] p-3 sm:flex-row">
          <aside className="flex shrink-0 flex-col gap-1 rounded-2xl bg-card p-2.5 sm:w-36">
            <div className="flex items-center gap-2 px-1.5 pb-2.5 pt-1">
              <Bone className="size-8 shrink-0 rounded-[var(--radius-field)]!" />
              <Bone className="h-4 w-16" />
            </div>
            <div className="px-2 pb-1">
              <Bone className="h-2.5 w-16" />
            </div>
            <div className="rounded-full bg-[var(--color-violet-soft)] px-3 py-2.5">
              <Bone className="h-3.5 w-12" />
            </div>
            <div className="px-3 py-2.5">
              <Bone className="h-3.5 w-20" />
            </div>
            <div className="px-3 py-2.5">
              <Bone className="h-3.5 w-14" />
            </div>
          </aside>

          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <div className="rounded-2xl bg-[var(--color-lime)] px-4 py-3.5">
              <Bone className="erp-ld-bone-ink h-3 w-20" />
              <Bone className="erp-ld-bone-ink mt-2 h-7 w-36 max-w-full" />
            </div>

            <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-card px-3.5 py-3">
              <Bone className="h-8 w-14 rounded-lg!" />
              <Bone className="h-8 w-16 rounded-lg!" />
              <Bone className="h-4 w-16 rounded-full!" />
            </div>

            <div className="overflow-hidden rounded-2xl bg-card">
              <div className="grid grid-cols-3 gap-3 px-3.5 py-2.5 sm:grid-cols-4">
                <Bone className="h-3 w-12" />
                <Bone className="hidden h-3 w-12 sm:block" />
                <Bone className="h-3 w-10" />
                <Bone className="h-3 w-10 justify-self-end" />
              </div>
              {[0, 1].map((row) => (
                <div
                  key={row}
                  className="grid grid-cols-3 items-center gap-3 border-t border-[var(--color-border-subtle)] px-3.5 py-3 sm:grid-cols-4"
                >
                  <Bone className="h-3.5 w-14" />
                  <Bone className={cn("hidden h-3.5 sm:block", row === 0 ? "w-24" : "w-28")} />
                  <Bone className="h-3.5 w-20" />
                  <Bone className="h-3.5 w-16 justify-self-end" />
                </div>
              ))}
            </div>
          </div>
        </div>

        <Bone className="h-3 w-72 max-w-full" />
      </section>
    </div>
  );
}

/** Matches LanguageSettingsPage's zoom, card geometry, 2-column layout, and preview panel. */
export function LanguageSettingsSkeleton({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      data-language-settings-skeleton=""
      className="erp-main-safe-bottom"
    >
      <span className="sr-only">{label}</span>
      <div aria-hidden className="flex flex-col gap-4 pb-28 max-md:gap-3" style={{ zoom: 0.9 }}>
        <div className="flex flex-col items-start gap-4 xl:flex-row">
          <div className="flex w-full flex-col gap-4 max-md:gap-3 xl:max-w-[30rem] xl:flex-none">
            <LanguageOptionsCardSkeleton />
            <RegionFormatCardSkeleton />
            <ScopeCardSkeleton />
          </div>
          <PreviewCardSkeleton />
        </div>
      </div>
    </div>
  );
}
