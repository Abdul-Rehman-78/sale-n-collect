import type { CSSProperties } from "react";
import type { InsightsWidgetId, InsightsWidgetSize } from "@/lib/insights-hub/types";
import { cn } from "@/lib/utils";

function Bone({ className, style }: { className?: string; style?: CSSProperties }) {
  return <div className={cn("erp-ld-bone", className)} style={style} />;
}

/** Hero 5/7 skeleton matching Company overview + 4 colored hero stat tiles. */
export function HeroPulseSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading company overview"
      className="grid grid-cols-1 gap-3.5 xl:grid-cols-12 xl:items-stretch"
    >
      <span className="sr-only">Loading company overview…</span>

      {/* Left: Company overview + 4 alert bar bones */}
      <div
        aria-hidden
        className="flex flex-col justify-start gap-3 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-4 xl:col-span-5"
      >
        <Bone className="h-6 w-40" />
        <div className="flex flex-col gap-1.5">
          {[0, 1, 2, 3].map((row) => (
            <div
              key={row}
              className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-field)]/55 px-3 py-2"
            >
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <Bone className="size-4 shrink-0 rounded-full!" />
                <Bone className={cn("h-3.5", row % 2 === 0 ? "w-44" : "w-52")} />
              </div>
              <Bone className="h-7 w-20 shrink-0 rounded-full!" />
            </div>
          ))}
        </div>
      </div>

      {/* Right: 4 colored KPI tile skeletons matching Lime / White / Violet / Ink */}
      <div aria-hidden className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:col-span-7">
        {/* Lime tile */}
        <div className="flex min-h-[126px] flex-col justify-between gap-2.5 rounded-[var(--radius-card)] bg-[var(--color-lime)] p-4">
          <div className="space-y-2">
            <Bone className="erp-ld-bone-ink h-3 w-20" />
            <div className="flex items-baseline gap-2">
              <Bone className="erp-ld-bone-ink h-7 w-32" />
              <Bone className="erp-ld-bone-ink h-5 w-14 rounded-full!" />
            </div>
          </div>
          <div className="space-y-2">
            <Bone className="erp-ld-bone-ink h-[26px] w-full rounded-xl!" />
            <div className="flex justify-between gap-2">
              <Bone className="erp-ld-bone-ink h-2.5 w-16" />
              <Bone className="erp-ld-bone-ink h-2.5 w-20" />
            </div>
          </div>
        </div>

        {/* White tile */}
        <div className="flex min-h-[126px] flex-col justify-between gap-2.5 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-4">
          <div className="space-y-2">
            <Bone className="h-3 w-28" />
            <Bone className="h-7 w-36" />
          </div>
          <div className="space-y-2">
            <Bone className="h-2 w-full rounded-full!" />
            <div className="flex justify-between gap-2">
              <Bone className="h-2.5 w-24" />
              <Bone className="h-2.5 w-24" />
            </div>
          </div>
        </div>

        {/* Violet tile */}
        <div className="flex min-h-[126px] flex-col justify-between gap-2.5 rounded-[var(--radius-card)] bg-[var(--color-violet-soft)] p-4">
          <div className="space-y-2">
            <Bone className="erp-ld-bone-ink h-3 w-28" />
            <Bone className="erp-ld-bone-ink h-7 w-28" />
          </div>
          <div className="space-y-2">
            <Bone className="erp-ld-bone-ink h-2 w-full rounded-full!" />
            <div className="flex justify-between gap-2">
              <Bone className="erp-ld-bone-ink h-2.5 w-20" />
              <Bone className="erp-ld-bone-ink h-2.5 w-16" />
            </div>
          </div>
        </div>

        {/* Dark Ink tile */}
        <div className="flex min-h-[126px] flex-col justify-between gap-2.5 rounded-[var(--radius-card)] bg-[var(--color-ink-solid)] p-4">
          <div className="space-y-2">
            <div className="h-3 w-24 animate-pulse rounded-md bg-white/15 motion-reduce:animate-none" />
            <div className="h-7 w-16 animate-pulse rounded-lg bg-white/20 motion-reduce:animate-none" />
          </div>
          <div className="space-y-2">
            <div className="h-2 w-full animate-pulse rounded-full bg-white/15 motion-reduce:animate-none" />
            <div className="flex justify-between gap-2">
              <div className="h-2.5 w-24 animate-pulse rounded-md bg-white/15 motion-reduce:animate-none" />
              <div className="h-2.5 w-16 animate-pulse rounded-md bg-white/15 motion-reduce:animate-none" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Card body shimmer skeleton tailored to each Insights widget's real layout. */
export function WidgetCardBodySkeleton({
  widgetId,
  size = "standard",
}: {
  widgetId: InsightsWidgetId;
  size?: InsightsWidgetSize;
}) {
  if (widgetId === "sales-fbr") {
    return (
      <div role="status" aria-busy="true" className="flex flex-col gap-3.5">
        <span className="sr-only">Loading sales telemetry…</span>
        <div aria-hidden className={cn("grid gap-3.5", size === "wide" ? "grid-cols-1 @2xl:grid-cols-12" : "grid-cols-1")}>
          {size !== "compact" ? (
            <div className={cn("flex flex-col gap-3 rounded-2xl border border-[var(--color-border-subtle)] p-3.5", size === "wide" && "@2xl:col-span-7")}>
              <Bone className="h-3.5 w-28" />
              <div className="flex h-[200px] items-end gap-4 px-4 pt-6">
                {[28, 16, 48, 92, 36].map((h, i) => (
                  <Bone key={i} className="flex-1 rounded-t-lg!" style={{ height: `${h}%` }} />
                ))}
              </div>
            </div>
          ) : null}
          <div className={cn("flex flex-col gap-2.5", size === "wide" && "@2xl:col-span-5")}>
            <div className="space-y-2 rounded-2xl bg-[var(--color-field)] p-3.5">
              <Bone className="h-3.5 w-28" />
              {[0, 1, 2, 3].map((row) => (
                <div key={row} className="flex items-center gap-2.5">
                  <Bone className="size-7 shrink-0 rounded-full!" />
                  <div className="flex-1 space-y-1.5">
                    <Bone className="h-3 w-3/4" />
                    <Bone className="h-1 w-full rounded-full!" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (widgetId === "whatsapp") {
    return (
      <div role="status" aria-busy="true" className="flex flex-col gap-3">
        <span className="sr-only">Loading WhatsApp telemetry…</span>
        <div aria-hidden className="space-y-3 rounded-2xl bg-[var(--color-field)] p-3.5">
          <div className="flex justify-between">
            <div className="space-y-1.5">
              <Bone className="h-3 w-24" />
              <Bone className="h-7 w-14" />
            </div>
            <div className="flex flex-col items-end space-y-1.5">
              <Bone className="h-3 w-24" />
              <Bone className="h-7 w-14" />
            </div>
          </div>
          <Bone className="h-3 w-full rounded-full!" />
          <div className="grid grid-cols-3 gap-1.5 @xs:grid-cols-5">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="space-y-1.5 rounded-xl bg-card px-2 py-2.5">
                <Bone className="mx-auto h-2.5 w-10" />
                <Bone className="mx-auto h-4 w-6" />
              </div>
            ))}
          </div>
        </div>
        <div aria-hidden className="space-y-2 rounded-2xl border border-[var(--color-border-subtle)] p-3.5">
          <Bone className="h-3.5 w-32" />
          <Bone className="h-14 w-full" />
        </div>
        <div aria-hidden className="space-y-2 rounded-2xl bg-[var(--color-field)] p-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center justify-between gap-2">
              <Bone className="h-3.5 w-44" />
              <Bone className="h-5 w-14 rounded-full!" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (widgetId === "email") {
    return (
      <div role="status" aria-busy="true" className={cn("grid items-start gap-3", size === "wide" ? "grid-cols-1 @2xl:grid-cols-12" : "grid-cols-1")}>
        <span className="sr-only">Loading email telemetry…</span>
        <div aria-hidden className={cn("flex flex-col gap-2.5", size === "wide" && "@2xl:col-span-5")}>
          <div className="flex items-center justify-between rounded-2xl bg-[var(--color-field)] p-3">
            <div className="flex items-center gap-2.5">
              <Bone className="size-9 rounded-xl!" />
              <div className="space-y-1.5">
                <Bone className="h-2.5 w-20" />
                <Bone className="h-3.5 w-28" />
              </div>
            </div>
            <Bone className="h-5 w-16 rounded-full!" />
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="space-y-1.5 rounded-2xl bg-[var(--color-field)] p-2.5">
                <Bone className="h-2.5 w-12" />
                <Bone className="h-5 w-8" />
              </div>
            ))}
          </div>
        </div>
        <div aria-hidden className={cn("space-y-1.5 rounded-2xl bg-[var(--color-field)] p-3", size === "wide" && "@2xl:col-span-7")}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex items-center justify-between gap-2 rounded-xl bg-card px-2.5 py-2">
              <div className="flex items-center gap-2">
                <Bone className="size-7 rounded-lg!" />
                <div className="space-y-1.5">
                  <Bone className="h-3 w-44" />
                  <Bone className="h-2.5 w-32" />
                </div>
              </div>
              <Bone className="h-5 w-12 rounded-full!" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (widgetId === "storage") {
    return (
      <div role="status" aria-busy="true" className="flex flex-col gap-3.5">
        <span className="sr-only">Loading storage telemetry…</span>
        <div aria-hidden className="space-y-2.5 rounded-2xl bg-[var(--color-field)] p-3.5">
          <div className="flex items-center justify-between">
            <Bone className="h-7 w-20" />
            <Bone className="h-5 w-16 rounded-full!" />
          </div>
          <Bone className="h-2 w-full rounded-full!" />
        </div>
        <div aria-hidden className="space-y-2">
          <Bone className="h-3 w-full rounded-full!" />
          <div className="flex justify-between">
            <Bone className="h-3 w-24" />
            <Bone className="h-3 w-24" />
          </div>
        </div>
        <div aria-hidden className="space-y-2 rounded-2xl bg-[var(--color-field)] p-3.5">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex justify-between">
              <Bone className="h-3 w-36" />
              <Bone className="h-3 w-14" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Collections, Bank Rec, Purchases, Activity, Operations
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-3">
      <span className="sr-only">Loading module telemetry…</span>
      <div aria-hidden className="grid grid-cols-2 gap-2.5 @md:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="space-y-2 rounded-2xl bg-[var(--color-field)] p-3">
            <Bone className="h-3 w-20" />
            <Bone className="h-6 w-24" />
            <Bone className="h-2.5 w-16" />
          </div>
        ))}
      </div>
      <div aria-hidden className="space-y-2 rounded-2xl border border-[var(--color-border-subtle)] p-3.5">
        <Bone className="h-3.5 w-32" />
        {[0, 1, 2].map((row) => (
          <div key={row} className="flex items-center justify-between gap-3">
            <Bone className="h-3 w-28" />
            <Bone className="h-2 flex-1 rounded-full!" />
            <Bone className="h-3 w-16" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function InsightsHubSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading Insights" className="flex flex-col gap-4">
      <span className="sr-only">Loading Insights Hub</span>
      {/* Mobile search + period placeholder */}
      <div aria-hidden className="flex flex-col gap-2.5 md:hidden">
        <Bone className="h-12 w-full rounded-full!" />
        <Bone className="h-12 w-full rounded-2xl!" />
      </div>

      {/* Domain tiles strip */}
      <div aria-hidden className="flex gap-2 overflow-hidden">
        {[128, 136, 144, 140, 132].map((w, i) => (
          <div
            key={i}
            className="flex h-12 shrink-0 items-center gap-2.5 rounded-2xl border border-[var(--color-border-subtle)] bg-card px-3.5"
            style={{ width: w }}
          >
            <Bone className="size-5 shrink-0 rounded-md!" />
            <div className="flex-1 space-y-1.5">
              <Bone className="h-3 w-full" />
              <Bone className="h-1.5 w-2/3 rounded-full!" />
            </div>
          </div>
        ))}
      </div>

      <HeroPulseSkeleton />

      {/* Bento cards */}
      <div className="flex flex-col gap-4">
        <div className="@container rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-5">
          <div aria-hidden className="mb-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bone className="size-2.5 rounded-full!" />
              <Bone className="h-4 w-44" />
            </div>
            <Bone className="h-8 w-20 rounded-full!" />
          </div>
          <WidgetCardBodySkeleton widgetId="sales-fbr" size="wide" />
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {(["collections", "bank-rec"] as const).map((id) => (
            <div key={id} className="@container rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-5">
              <div aria-hidden className="mb-3.5 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Bone className="size-2.5 rounded-full!" />
                  <Bone className="h-4 w-40" />
                </div>
                <Bone className="h-8 w-20 rounded-full!" />
              </div>
              <WidgetCardBodySkeleton widgetId={id} size="standard" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
