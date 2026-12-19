"use client";

import { useMemo, useSyncExternalStore, type CSSProperties } from "react";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { DashboardPeriodToggle } from "@/components/dashboard-period";
import { useI18n } from "@/components/language-provider";
import { projectLayoutToColumns } from "@/lib/dashboard/grid-engine";
import {
  DASHBOARD_SKELETON_STORAGE_KEY,
  parseSkeletonFootprint,
} from "@/lib/dashboard/layout-schema";
import {
  DASHBOARD_TABLET_COLS,
  type DashboardGridItem,
  type DashboardSizeTier,
  type DashboardSkeletonFootprintItem,
  type DashboardSkeletonKind,
  type DashboardWidgetId,
  type DashboardWidgetTone,
} from "@/lib/dashboard/types";
import { cn } from "@/lib/utils";
import "./dashboard-grid.css";

const SPARK_PATHS = [
  "M0 24 C20 16 32 26 52 16 S92 7 112 14 S152 5 174 10 S190 4 200 6",
  "M0 26 C24 20 38 28 58 18 S96 9 116 15 S156 8 200 9",
];

const BAR_HEIGHTS = [34, 62, 46, 82, 58, 92, 68, 44, 78, 88, 52, 72];

const DEFAULT_EXECUTIVE_FOOTPRINT: DashboardSkeletonFootprintItem[] = [
  { widgetId: "sales-revenue-kpi", x: 0, y: 0, w: 3, h: 2, skeletonKind: "kpi-spark", tone: "lime" },
  { widgetId: "sales-invoices-kpi", x: 3, y: 0, w: 3, h: 2, skeletonKind: "kpi-spark", tone: "white" },
  { widgetId: "purchases-spend-kpi", x: 6, y: 0, w: 3, h: 2, skeletonKind: "kpi-spark", tone: "violet" },
  { widgetId: "sales-fbr-compliance", x: 9, y: 0, w: 3, h: 2, skeletonKind: "kpi-spark", tone: "ink" },
  { widgetId: "sales-volume-chart", x: 0, y: 2, w: 8, h: 4, skeletonKind: "bar-chart", tone: "white" },
  { widgetId: "sales-recent-activity", x: 8, y: 2, w: 4, h: 4, skeletonKind: "ranked-list", tone: "white" },
  { widgetId: "collections-outstanding", x: 0, y: 6, w: 4, h: 3, skeletonKind: "kpi-spark", tone: "ink" },
  { widgetId: "purchases-pipeline", x: 4, y: 6, w: 4, h: 3, skeletonKind: "pipeline-steps", tone: "white" },
  { widgetId: "ops-action-queue", x: 8, y: 6, w: 4, h: 3, skeletonKind: "queue-card", tone: "white" },
];

function boneClass(tone: DashboardWidgetTone): string {
  if (tone === "ink" || tone === "forest") return "erp-ld-bone erp-ld-bone-light";
  if (tone === "lime" || tone === "violet") return "erp-ld-bone erp-ld-bone-ink";
  return "erp-ld-bone";
}

function surfaceToneClass(tone: DashboardWidgetTone): string {
  switch (tone) {
    case "lime":
      return "erp-card-tone-lime bg-[var(--color-lime)]";
    case "violet":
      return "erp-card-tone-violet bg-[var(--color-violet-soft)]";
    case "ink":
      return "bg-[var(--color-ink-solid)]";
    case "forest":
      return "bg-[var(--color-forest)]";
    default:
      return "bg-card";
  }
}

function RingBone({
  size = 48,
  dark = false,
  tinted = false,
}: {
  size?: number;
  dark?: boolean;
  tinted?: boolean;
}) {
  return (
    <div
      style={{ width: size, height: size }}
      className={cn(
        "shrink-0 rounded-full border-[5px]",
        dark
          ? "border-white/15"
          : tinted
            ? "border-black/10"
            : "border-[var(--color-field)]"
      )}
    />
  );
}

function SparklineBone({
  stroke,
  variant = 0,
  heightClass = "h-7",
}: {
  stroke: string;
  variant?: 0 | 1;
  heightClass?: string;
}) {
  return (
    <svg className={cn("w-full opacity-70", heightClass)} viewBox="0 0 200 30" preserveAspectRatio="none">
      <path
        className="erp-ld-draw"
        pathLength={100}
        d={SPARK_PATHS[variant]}
        fill="none"
        stroke={stroke}
        strokeWidth={1.6}
        strokeLinecap="round"
      />
    </svg>
  );
}

export function WidgetBodySkeleton({
  widgetId,
  kind,
  tier = "medium",
  tone = "white",
  cols = 4,
  rows = 2,
  isMobile = false,
}: {
  widgetId?: DashboardWidgetId;
  kind: DashboardSkeletonKind;
  tier?: DashboardSizeTier;
  tone?: DashboardWidgetTone;
  cols?: number;
  rows?: number;
  isMobile?: boolean;
}) {
  const bone = boneClass(tone);
  const darkSurface = tone === "ink" || tone === "forest";
  const tintedSurface = tone === "lime" || tone === "violet";
  const chipBg = darkSurface
    ? "bg-white/[0.08]"
    : tintedSurface
      ? "bg-black/[0.06]"
      : "bg-[var(--color-field)]";
  const sparkStroke =
    tone === "ink" || tone === "forest"
      ? "var(--color-lime-strong)"
      : tone === "violet"
        ? "var(--color-violet-deep)"
        : "var(--color-forest)";

  const is2UpMobile = isMobile && tier === "compact";

  // ── 1. WhatsApp Delivery & Inbox ─────────────────────────────────────────
  if (widgetId === "comms-whatsapp-delivery") {
    if (isMobile) {
      return (
        <div className="flex flex-col gap-3" aria-hidden>
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <RingBone size={52} />
              <div className="space-y-1.5">
                <div className={cn(bone, "h-2.5 w-16")} />
                <div className={cn(bone, "h-5 w-20")} />
              </div>
            </div>
            <div className={cn(bone, "h-6 w-20 rounded-full!")} />
          </div>
          <div className="space-y-2">
            <div className={cn(bone, "h-2 w-full rounded-full!")} />
            <div className="grid grid-cols-3 gap-2">
              {[0, 1, 2].map((i) => (
                <div key={i} className="rounded-[10px] bg-[var(--color-field)] px-2.5 py-2 space-y-1.5">
                  <div className={cn(bone, "h-2.5 w-12")} />
                  <div className={cn(bone, "h-4 w-8")} />
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-[14px] bg-[var(--color-field)]/75 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <div className={cn(bone, "h-3 w-24")} />
              <div className={cn(bone, "h-3 w-14")} />
            </div>
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex h-10 items-center justify-between rounded-[10px] bg-card px-3">
                <div className={cn(bone, "h-3 w-32")} />
                <div className={cn(bone, "h-4 w-12 rounded-full!")} />
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (cols >= 6) {
      return (
        <div className="grid h-full min-h-0 grid-cols-12 items-stretch gap-3" aria-hidden>
          <div className="col-span-5 flex min-h-0 flex-col justify-between gap-2.5">
            <div className="flex flex-1 items-center gap-3.5">
              <RingBone size={rows >= 4 ? 96 : 80} />
              <div className="min-w-0 flex-1 space-y-2">
                <div className={cn(bone, "h-2.5 w-16")} />
                <div className={cn(bone, "h-6 w-20")} />
                <div className={cn(bone, "h-5 w-20 rounded-full!")} />
              </div>
            </div>
            <div className={cn(bone, "h-2 w-full rounded-full!")} />
            <div className="grid grid-cols-3 gap-2">
              {[0, 1, 2].map((i) => (
                <div key={i} className="rounded-[10px] bg-[var(--color-field)] px-2 py-2 space-y-1.5">
                  <div className={cn(bone, "h-2 w-10")} />
                  <div className={cn(bone, "h-4 w-7")} />
                </div>
              ))}
            </div>
          </div>
          <div className="col-span-7 flex min-h-0 flex-col gap-2 rounded-[14px] bg-[var(--color-field)]/75 p-2.5">
            <div className="flex items-center justify-between">
              <div className={cn(bone, "h-3 w-24")} />
              <div className={cn(bone, "h-3 w-14")} />
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-1.5">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex flex-1 items-center justify-between rounded-[10px] bg-card px-2.5">
                  <div className={cn(bone, "h-3 w-28")} />
                  <div className={cn(bone, "h-4 w-12 rounded-full!")} />
                </div>
              ))}
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="flex h-full min-h-0 flex-col justify-between gap-2" aria-hidden>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <RingBone size={44} />
            <div className="space-y-1.5">
              <div className={cn(bone, "h-3.5 w-24")} />
              <div className={cn(bone, "h-2.5 w-20")} />
            </div>
          </div>
          <div className={cn(bone, "h-5 w-16 rounded-full!")} />
        </div>
        <div className={cn(bone, "h-2 w-full rounded-full!")} />
        <div className="flex min-h-0 flex-1 flex-col justify-between rounded-[14px] bg-[var(--color-field)]/75 p-2.5">
          <div className="flex justify-between">
            <div className={cn(bone, "h-2.5 w-20")} />
            <div className={cn(bone, "h-2.5 w-12")} />
          </div>
          <div className={cn(bone, "h-6 w-full rounded-[10px]!")} />
        </div>
      </div>
    );
  }

  // ── 2. Bank Reconciliation ───────────────────────────────────────────────
  if (widgetId === "collections-bank-rec") {
    if (isMobile) {
      return (
        <div className="flex flex-col gap-2.5" aria-hidden>
          <div className="flex items-center justify-between rounded-[14px] bg-[var(--color-field)] px-3.5 py-2.5">
            <div className="space-y-1.5">
              <div className={cn(bone, "h-2.5 w-14")} />
              <div className={cn(bone, "h-5 w-14")} />
              <div className={cn(bone, "h-2.5 w-16")} />
            </div>
            <RingBone size={46} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            {[0, 1].map((i) => (
              <div key={i} className="rounded-[14px] bg-[var(--color-field)] px-3 py-2.5 space-y-1.5">
                <div className={cn(bone, "h-2.5 w-14")} />
                <div className={cn(bone, "h-4 w-20")} />
                <div className={cn(bone, "h-2 w-12")} />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex flex-col items-center gap-1 rounded-[10px] bg-[var(--color-field)] py-2">
                <div className={cn(bone, "h-2 w-10")} />
                <div className={cn(bone, "h-4 w-6")} />
              </div>
            ))}
          </div>
        </div>
      );
    }

    return (
      <div className="flex h-full min-h-0 flex-col justify-between gap-2" aria-hidden>
        <div className={cn("grid grid-cols-3 gap-2", rows >= 4 ? "shrink-0" : "flex-1")}>
          <div className="flex items-center justify-between rounded-[14px] bg-[var(--color-field)] px-3 py-2">
            <div className="space-y-1.5">
              <div className={cn(bone, "h-2.5 w-12")} />
              <div className={cn(bone, "h-4 w-10")} />
            </div>
            {cols > 4 ? <RingBone size={38} /> : null}
          </div>
          {[0, 1].map((i) => (
            <div key={i} className="flex flex-col justify-center rounded-[14px] bg-[var(--color-field)] px-3 py-2 space-y-1.5">
              <div className={cn(bone, "h-2.5 w-14")} />
              <div className={cn(bone, "h-4 w-20")} />
            </div>
          ))}
        </div>
        <div className={cn("grid grid-cols-4 gap-1.5", rows >= 4 ? "shrink-0" : "flex-1")}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex flex-col items-center justify-center gap-1 rounded-[10px] bg-[var(--color-field)] py-2">
              <div className={cn(bone, "h-2 w-10")} />
              <div className={cn(bone, "h-4 w-6")} />
            </div>
          ))}
        </div>
        {rows >= 4 ? (
          <div className="min-h-0 flex-1 rounded-[14px] bg-[var(--color-field)]/60 p-2.5 flex flex-col justify-between">
            <div className={cn(bone, "h-2.5 w-28")} />
            <div className={cn(bone, "h-12 w-full rounded-[10px]!")} />
          </div>
        ) : null}
      </div>
    );
  }

  // ── 3. Ring / Compliance KPIs (Cash Collected, Outstanding, FBR, Payables) ──
  if (
    widgetId === "collections-cash-collected" ||
    widgetId === "collections-outstanding" ||
    widgetId === "sales-fbr-compliance" ||
    widgetId === "purchases-payables-kpi"
  ) {
    // Mobile 2-up compact KPI (no side ring, compact % pill + footer)
    if (is2UpMobile) {
      return (
        <div className="flex h-full flex-col justify-between gap-2.5" aria-hidden>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-1.5">
              <div className={cn(bone, "h-5 w-24 max-w-[72%]")} />
              {widgetId !== "collections-cash-collected" ? (
                <div className={cn(bone, "h-4 w-9 shrink-0 rounded-full!")} />
              ) : null}
            </div>
            <div className={cn(bone, "h-3 w-28 max-w-[85%]")} />
          </div>

          {widgetId === "collections-cash-collected" ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <div className={cn(bone, "h-2.5 w-16")} />
                <div className={cn(bone, "h-3.5 w-8 rounded-full!")} />
              </div>
              <div className={cn(bone, "h-1.5 w-full rounded-full!")} />
            </div>
          ) : (
            <div className={cn("space-y-1 border-t pt-2", darkSurface ? "border-white/10" : "border-black/10")}>
              <div className="flex items-center justify-between">
                <div className={cn(bone, "h-2.5 w-14")} />
                <div className={cn(bone, "h-2.5 w-12")} />
              </div>
              {widgetId === "collections-outstanding" ? (
                <div className="flex items-center justify-between">
                  <div className={cn(bone, "h-2.5 w-10")} />
                  <div className={cn(bone, "h-2.5 w-12")} />
                </div>
              ) : null}
            </div>
          )}
        </div>
      );
    }

    // Desktop wide horizontal split (Purchases Payables w>=6, Outstanding w>=6 h<=2)
    const isHorizontalWide =
      !isMobile &&
      ((widgetId === "purchases-payables-kpi" && cols >= 6) ||
        (widgetId === "collections-outstanding" && cols >= 6 && rows <= 2));

    if (isHorizontalWide) {
      return (
        <div className="flex h-full min-h-0 items-center justify-between gap-4" aria-hidden>
          <div className="min-w-0 flex-1 space-y-2">
            <div className={cn(bone, "h-7 w-40 max-w-[85%]")} />
            <div className={cn(bone, "h-3 w-32 max-w-[75%]")} />
          </div>
          <div className="flex shrink-0 items-center gap-3 border-s border-white/12 ps-4">
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-[10px] bg-white/[0.08] px-3 py-2 space-y-1">
                <div className={cn(bone, "h-2 w-10")} />
                <div className={cn(bone, "h-4 w-12")} />
              </div>
              <div className="rounded-[10px] bg-white/[0.08] px-3 py-2 space-y-1">
                <div className={cn(bone, "h-2 w-10")} />
                <div className={cn(bone, "h-4 w-12")} />
              </div>
            </div>
            <RingBone size={50} dark />
          </div>
        </div>
      );
    }

    // Standard / Tall / Mobile full-width ring KPI
    const showTwoBottomCards =
      (isMobile && !is2UpMobile && widgetId !== "sales-fbr-compliance") ||
      (widgetId === "collections-outstanding" && rows >= 3) ||
      (widgetId === "collections-cash-collected" && (cols >= 6 || rows >= 3));
    const showQueue = widgetId === "sales-fbr-compliance" && rows >= 3;
    const showRing = isMobile || widgetId !== "collections-cash-collected" || cols >= 4;

    return (
      <div className="flex h-full min-h-0 flex-col justify-between gap-2.5" aria-hidden>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-2">
            <div className={cn(bone, "h-7 w-36 max-w-[85%]")} />
            <div className={cn(bone, "h-3 w-28 max-w-[75%]")} />
          </div>
          {showRing ? <RingBone size={48} dark={darkSurface} tinted={tintedSurface} /> : null}
        </div>

        {showQueue ? (
          <div className="flex min-h-0 flex-1 flex-col gap-1.5 rounded-[14px] bg-white/[0.07] p-2.5">
            <div className="flex justify-between">
              <div className={cn(bone, "h-2.5 w-20")} />
              <div className={cn(bone, "h-2.5 w-16")} />
            </div>
            {[0, 1].map((i) => (
              <div key={i} className="flex h-9 items-center justify-between rounded-[10px] bg-white/[0.06] px-2.5">
                <div className={cn(bone, "h-3 w-28")} />
                <div className={cn(bone, "h-4 w-10 rounded-full!")} />
              </div>
            ))}
          </div>
        ) : showTwoBottomCards ? (
          <div className="grid grid-cols-2 gap-2">
            {[0, 1].map((i) => (
              <div key={i} className={cn("rounded-[12px] px-3 py-2 space-y-1.5", chipBg)}>
                <div className={cn(bone, "h-2.5 w-14")} />
                <div className={cn(bone, "h-4 w-20")} />
              </div>
            ))}
          </div>
        ) : widgetId === "collections-cash-collected" ? (
          <div className="space-y-1.5">
            <div className={cn(bone, "h-2.5 w-24")} />
            <div className={cn(bone, "h-1.5 w-full rounded-full!")} />
          </div>
        ) : (
          <div className={cn("flex items-center justify-between border-t pt-2", darkSurface ? "border-white/10" : "border-black/10")}>
            <div className={cn(bone, "h-3 w-24")} />
            <div className={cn(bone, "h-3 w-16")} />
          </div>
        )}
      </div>
    );
  }

  // ── 4. Sparkline KPIs (Sales Revenue, Sales Invoices, Purchase Spend) ────
  if (kind === "kpi-spark") {
    if (!isMobile && cols >= 6) {
      return (
        <div className="flex h-full min-h-0 items-stretch gap-4" aria-hidden>
          <div className="flex min-w-0 flex-1 flex-col justify-center gap-2">
            <div className={cn(bone, "h-8 w-40 max-w-[85%]")} />
            <div className="flex items-center gap-2">
              <div className={cn(bone, "h-4 w-14 rounded-full!")} />
              <div className={cn(bone, "h-3 w-20")} />
            </div>
          </div>
          <div className={cn("flex w-[48%] shrink-0 flex-col justify-between gap-2 border-s ps-4", tintedSurface ? "border-black/10" : "border-[var(--color-border-subtle)]")}>
            <div className="grid grid-cols-2 gap-2">
              {[0, 1].map((i) => (
                <div key={i} className={cn("rounded-[10px] px-2.5 py-1.5 space-y-1", chipBg)}>
                  <div className={cn(bone, "h-2 w-12")} />
                  <div className={cn(bone, "h-3.5 w-16")} />
                </div>
              ))}
            </div>
            <SparklineBone stroke={sparkStroke} variant={tone === "lime" ? 0 : 1} heightClass="h-8" />
          </div>
        </div>
      );
    }

    return (
      <div className={cn("flex min-h-0 flex-col justify-between gap-2", (!isMobile || is2UpMobile) && "h-full")} aria-hidden>
        <div className="space-y-2">
          <div className={cn(bone, is2UpMobile ? "h-5 w-24 max-w-[82%]" : "h-7 w-32 max-w-[78%]")} />
          <div className="flex items-center gap-2">
            <div className={cn(bone, "h-4 w-12 rounded-full!")} />
            <div className={cn(bone, "h-3 w-16 max-w-[55%]")} />
          </div>
        </div>
        {isMobile && !is2UpMobile && (widgetId === "sales-invoices-kpi" || widgetId === "purchases-spend-kpi") ? (
          <div className="grid grid-cols-2 gap-2">
            {[0, 1].map((i) => (
              <div key={i} className={cn("rounded-[10px] px-2.5 py-1.5 space-y-1", chipBg)}>
                <div className={cn(bone, "h-2 w-14")} />
                <div className={cn(bone, "h-3.5 w-16")} />
              </div>
            ))}
          </div>
        ) : null}
        <div className="mt-auto w-full pt-0.5">
          <SparklineBone stroke={sparkStroke} variant={tone === "lime" ? 0 : 1} heightClass={is2UpMobile ? "h-6" : "h-7"} />
        </div>
      </div>
    );
  }

  // ── 5. Bar Charts (Sales Overview, Collection Stage Trend, Purchase Spend Trend) ──
  if (kind === "bar-chart") {
    const count = isMobile ? 7 : tier === "large" ? 12 : 8;
    return (
      <div className={cn("flex min-h-0 flex-col gap-2", !isMobile && "h-full")} aria-hidden>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className={cn(bone, "h-6 w-32")} />
            <div className={cn(bone, "h-4 w-12 rounded-full!")} />
          </div>
          <div className={cn(bone, "h-5 w-32 rounded-full!")} />
        </div>

        <div
          className={cn(
            "relative flex items-end gap-2 px-1 pb-5 pt-2",
            isMobile ? "h-[195px]" : "min-h-[120px] flex-1"
          )}
        >
          <div className="pointer-events-none absolute inset-x-0 top-2 bottom-6 flex flex-col justify-between">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="border-t border-dashed border-[var(--color-border-subtle)]" />
            ))}
          </div>
          {BAR_HEIGHTS.slice(0, count).map((h, i) => (
            <div
              key={i}
              className="erp-ld-bar relative z-10 w-full flex-1 rounded-t-md bg-[var(--color-chart-sales)]"
              style={{
                height: `${h}%`,
                opacity: i % 3 === 0 ? 0.5 : 0.2,
                animationDelay: `${i * 28}ms`,
              }}
            />
          ))}
        </div>
        <div className="flex gap-2 px-1">
          {BAR_HEIGHTS.slice(0, count).map((_, i) => (
            <div key={i} className={cn(bone, "h-2 flex-1")} />
          ))}
        </div>
      </div>
    );
  }

  // ── 6. Ranked Lists (Top Customers, Recent Documents, Priority Follow-ups, Top Suppliers) ──
  if (kind === "ranked-list") {
    const rowCount = isMobile ? 4 : rows >= 4 || tier === "large" ? 5 : 3;
    const isProgressList =
      widgetId === "sales-top-customers" || widgetId === "purchases-top-vendors";

    if (isMobile) {
      return (
        <div className="flex flex-col gap-2" aria-hidden>
          {Array.from({ length: rowCount }, (_, idx) => (
            <div
              key={idx}
              className="flex min-h-[50px] items-center gap-2.5 rounded-[12px] bg-[var(--color-field)]/55 px-3 py-2.5"
            >
              <div className={cn(bone, "size-8 shrink-0 rounded-full!")} />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className={cn(bone, "h-3")} style={{ width: `${64 - idx * 6}%` }} />
                  <div className={cn(bone, "h-3 w-16 shrink-0")} />
                </div>
                {isProgressList ? (
                  <div className={cn(bone, "h-1.5 w-full rounded-full!")} />
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <div className={cn(bone, "h-2.5 w-24")} />
                    <div className={cn(bone, "h-3.5 w-14 rounded-full!")} />
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      );
    }

    return (
      <div className="flex h-full min-h-0 flex-col justify-between gap-2" aria-hidden>
        {Array.from({ length: rowCount }, (_, idx) => (
          <div
            key={idx}
            className="flex flex-1 items-center gap-3 rounded-[12px] bg-[var(--color-field)]/55 px-3"
          >
            <div className={cn(bone, "size-9 shrink-0 rounded-full!")} />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <div className={cn(bone, "h-3")} style={{ width: `${70 - idx * 7}%` }} />
              <div className={cn(bone, isProgressList ? "h-1.5 w-full rounded-full!" : "h-2.5 w-28")} />
            </div>
            <div className={cn(bone, "h-3.5 w-16 shrink-0")} />
          </div>
        ))}
      </div>
    );
  }

  // ── 7. Receivables Ageing ────────────────────────────────────────────────
  if (kind === "ageing-bars") {
    return (
      <div className={cn("flex min-h-0 flex-col gap-2.5", !isMobile && "h-full")} aria-hidden>
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <div className={cn(bone, "h-5 w-28")} />
            <div className={cn(bone, "h-3 w-24")} />
          </div>
          <div className={cn(bone, "h-2 w-full rounded-full!")} />
        </div>

        {isMobile ? (
          <div className="flex flex-col gap-2">
            {[86, 64, 48, 32].map((w, idx) => (
              <div
                key={idx}
                className="flex min-h-[46px] flex-col justify-center gap-1.5 rounded-[12px] bg-[var(--color-field)]/55 px-3 py-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className={cn(bone, "h-3 w-20")} />
                  <div className={cn(bone, "h-3 w-24")} />
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-card">
                  <div className={cn(bone, "h-full rounded-full!")} style={{ width: `${w}%` }} />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col justify-between gap-2">
            {[86, 64, 48, 32].map((w, idx) => (
              <div key={idx} className="flex items-center gap-2.5">
                <div className={cn(bone, "h-3 w-16 shrink-0")} />
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--color-field)]">
                  <div className={cn(bone, "h-full rounded-full!")} style={{ width: `${w}%` }} />
                </div>
                <div className={cn(bone, "h-3 w-20 shrink-0")} />
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ── 8. Procurement Pipeline ──────────────────────────────────────────────
  if (kind === "pipeline-steps") {
    return (
      <div className={cn("flex min-h-0 flex-col justify-between gap-2.5", !isMobile && "h-full")} aria-hidden>
        <div className={cn("grid grid-cols-3 gap-2", !isMobile && "min-h-0 flex-1")}>
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="flex min-h-[78px] flex-col justify-between rounded-[14px] bg-[var(--color-field)] p-2.5"
            >
              <div className="flex items-center justify-between gap-1">
                <div className={cn(bone, "h-2.5 w-10")} />
                <div className={cn(bone, "h-4 w-6 rounded-full!")} />
              </div>
              <div className="space-y-1.5">
                <div className={cn(bone, "h-4 w-16 max-w-full")} />
                <div className={cn(bone, "h-1.5 w-full rounded-full!")} />
              </div>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between rounded-[10px] bg-[var(--color-field)]/70 px-3 py-2">
          <div className={cn(bone, "h-3 w-20")} />
          <div className={cn(bone, "h-3 w-24")} />
        </div>
      </div>
    );
  }

  // ── 9. Reminders & Recurring CTA ─────────────────────────────────────────
  if (kind === "cta-card") {
    return (
      <div className={cn("flex min-h-0 flex-col justify-between gap-3", !isMobile && "h-full")} aria-hidden>
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className={cn(bone, "h-6 w-32")} />
            <div className={cn(bone, "h-5 w-16 rounded-full!")} />
          </div>
          <div className={cn(bone, "h-3 w-48 max-w-full")} />
        </div>
        <div className="flex gap-2">
          <div className={cn(bone, isMobile ? "h-10" : "h-9", "flex-1 rounded-[10px]!")} />
          <div className={cn(bone, isMobile ? "h-10" : "h-9", "flex-1 rounded-[10px]!")} />
        </div>
      </div>
    );
  }

  // ── 10. Operations & Quick Actions ───────────────────────────────────────
  return (
    <div className={cn("flex min-h-0 flex-col justify-between gap-2.5", !isMobile && "h-full")} aria-hidden>
      <div className="grid grid-cols-3 gap-2">
        {[0, 1, 2].map((i) => (
          <div key={i} className="rounded-[14px] bg-[var(--color-field)] px-3 py-2.5 space-y-1.5">
            <div className={cn(bone, "size-3.5 rounded-sm!")} />
            <div className={cn(bone, "h-5 w-8")} />
            <div className={cn(bone, "h-2.5 w-12")} />
          </div>
        ))}
      </div>
      {isMobile || rows >= 3 ? (
        <div className={cn("rounded-[14px] border border-[var(--color-border-subtle)] p-2 space-y-1.5", !isMobile && "min-h-0 flex-1")}>
          {[0, 1].map((i) => (
            <div key={i} className="flex h-8 items-center justify-between rounded-[10px] bg-[var(--color-field)]/55 px-2.5">
              <div className={cn(bone, "h-2.5 w-28")} />
              <div className={cn(bone, "h-4 w-12 rounded-full!")} />
            </div>
          ))}
        </div>
      ) : null}
      <div className={cn("flex gap-2", isMobile && "flex-wrap")}>
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className={cn(
              bone,
              "rounded-[10px]!",
              isMobile ? "h-10 flex-1 basis-[calc(50%-0.25rem)]" : "h-8 flex-1"
            )}
          />
        ))}
      </div>
    </div>
  );
}

const emptySubscribe = () => () => {};
let cachedRawFootprint: string | null | undefined;
let cachedParsedFootprint: DashboardSkeletonFootprintItem[] | null = null;

function readCachedFootprintSnapshot(): DashboardSkeletonFootprintItem[] | null {
  try {
    const raw = window.localStorage.getItem(DASHBOARD_SKELETON_STORAGE_KEY);
    if (raw === cachedRawFootprint) return cachedParsedFootprint;
    cachedRawFootprint = raw;
    cachedParsedFootprint = parseSkeletonFootprint(raw);
    return cachedParsedFootprint;
  } catch {
    return null;
  }
}

/** Placeholder pills matching the live preset switcher and Customize button. */
function DashboardHeaderPillsSkeleton({ mobile = false }: { mobile?: boolean }) {
  return (
    <div aria-hidden className={cn("flex items-center gap-2", mobile && "w-full justify-between")}>
      <div className="inline-flex h-9 w-36 items-center gap-1.5 rounded-full border border-[var(--color-border-subtle)] bg-card px-3.5">
        <div className="erp-ld-bone size-4 shrink-0 rounded-full!" />
        <div className="erp-ld-bone h-2.5 w-20" />
        <div className="erp-ld-bone ms-auto size-3.5 shrink-0 rounded-sm!" />
      </div>
      <div className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--color-border-subtle)] bg-card px-3.5">
        <div className="erp-ld-bone size-3.5 shrink-0 rounded-sm!" />
        <div className="erp-ld-bone h-2.5 w-14" />
      </div>
    </div>
  );
}

/**
 * Layout-aware full dashboard skeleton.
 * Reads cached non-sensitive geometry from localStorage synchronously on client navigations
 * (returning null on SSR for hydration safety) so repeat visits mirror the user's exact
 * customized or preset grid on frame 0 without jumping from the default layout.
 */
export function DashboardGridSkeleton({
  withPeriodControl = true,
  footprint: explicitFootprint,
}: {
  withPeriodControl?: boolean;
  footprint?: DashboardSkeletonFootprintItem[];
}) {
  const { t } = useI18n();
  const cachedFootprint = useSyncExternalStore(
    emptySubscribe,
    readCachedFootprintSnapshot,
    () => null
  );

  const items = explicitFootprint ?? cachedFootprint ?? DEFAULT_EXECUTIVE_FOOTPRINT;

  // Project onto 6-column tablet grid matching DashboardGridCanvas
  const tabletProjected = useMemo(() => {
    const asGridItems: DashboardGridItem[] = items.map((item, idx) => ({
      id: String(idx),
      widgetId: item.widgetId ?? "sales-revenue-kpi",
      x: item.x,
      y: item.y,
      w: item.w,
      h: item.h,
    }));
    const projected = projectLayoutToColumns(asGridItems, DASHBOARD_TABLET_COLS);
    return projected.map((p) => ({
      projected: p,
      source: items[Number(p.id)] ?? items[0],
    }));
  }, [items]);

  // Reading-order mobile list with exact 2-up KPI pairing + orphan promotion matching DashboardGridCanvas
  const mobileLayout = useMemo(() => {
    const sorted = [...items].sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x));
    const compactFlags = sorted.map(
      (item) => item.skeletonKind === "kpi-spark" && item.h <= 2 && item.w <= 4
    );
    let i = 0;
    while (i < compactFlags.length) {
      if (!compactFlags[i]) {
        i++;
        continue;
      }
      let end = i;
      while (end < compactFlags.length && compactFlags[end]) end++;
      if ((end - i) % 2 === 1) {
        compactFlags[end - 1] = false;
      }
      i = end;
    }
    return sorted.map((item, idx) => ({ item, isCompactKpi: compactFlags[idx] }));
  }, [items]);

  return (
    <div className="flex min-w-0 flex-col gap-3.5 md:gap-4" data-dashboard-skeleton="" aria-busy="true">
      {withPeriodControl ? (
        <>
          {/* Desktop: the app header shows the preset switcher and Customize, same as the live page. */}
          <AppHeaderSlot>
            <DashboardHeaderPillsSkeleton />
          </AppHeaderSlot>
          {/* Mobile: period toggle, then preset switcher and Customize on one row. */}
          <div className="flex flex-col gap-2.5 md:hidden">
            <DashboardPeriodToggle className="w-full" />
            <DashboardHeaderPillsSkeleton mobile />
          </div>
        </>
      ) : null}
      <span role="status" className="sr-only">
        {t("dashboard.loading")}
      </span>

      {/* Desktop 12-column mirrored grid (lg+) */}
      <div aria-hidden className="dash-grid-root hidden lg:block">
        <div className="dash-grid-12">
          {items.map((item, idx) => {
            const style: CSSProperties = {
              gridColumn: `${item.x + 1} / span ${item.w}`,
              gridRow: `${item.y + 1} / span ${item.h}`,
              animationDelay: `${Math.min(idx * 35, 280)}ms`,
            };
            const bone = boneClass(item.tone);
            const tier: DashboardSizeTier =
              item.w >= 6 && item.h >= 4 ? "large" : item.w >= 6 ? "wide" : "medium";
            return (
              <div
                key={idx}
                style={style}
                className={cn(
                  "erp-dash-rise dash-widget-card flex min-h-0 flex-col gap-2.5 overflow-hidden p-4",
                  surfaceToneClass(item.tone)
                )}
              >
                <div className="flex min-h-6 shrink-0 items-center justify-between gap-2">
                  <div className={cn(bone, "h-3.5 w-28 max-w-[65%]")} />
                  <div className={cn(bone, "size-6 shrink-0 rounded-full!")} />
                </div>
                <div className="min-h-0 flex-1">
                  <WidgetBodySkeleton
                    widgetId={item.widgetId}
                    kind={item.skeletonKind}
                    tone={item.tone}
                    tier={tier}
                    cols={item.w}
                    rows={item.h}
                    isMobile={false}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Tablet 6-column projected mirrored grid (md..lg) */}
      <div aria-hidden className="dash-grid-root hidden md:block lg:hidden">
        <div className="dash-grid-6">
          {tabletProjected.map(({ projected, source }, idx) => {
            const style: CSSProperties = {
              gridColumn: `${projected.x + 1} / span ${projected.w}`,
              gridRow: `${projected.y + 1} / span ${projected.h}`,
              animationDelay: `${Math.min(idx * 35, 240)}ms`,
            };
            const bone = boneClass(source.tone);
            const tier: DashboardSizeTier =
              source.w >= 6 && source.h >= 4 ? "large" : source.w >= 6 ? "wide" : "medium";
            return (
              <div
                key={idx}
                style={style}
                className={cn(
                  "erp-dash-rise dash-widget-card flex min-h-0 flex-col gap-2.5 overflow-hidden p-4",
                  surfaceToneClass(source.tone)
                )}
              >
                <div className="flex min-h-6 shrink-0 items-center justify-between gap-2">
                  <div className={cn(bone, "h-3.5 w-28 max-w-[65%]")} />
                  <div className={cn(bone, "size-6 shrink-0 rounded-full!")} />
                </div>
                <div className="min-h-0 flex-1">
                  <WidgetBodySkeleton
                    widgetId={source.widgetId}
                    kind={source.skeletonKind}
                    tone={source.tone}
                    tier={tier}
                    cols={source.w}
                    rows={source.h}
                    isMobile={false}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Mobile stacked & 2-up KPI mirrored skeleton (< md) */}
      <div aria-hidden className="grid min-w-0 grid-cols-2 gap-2.5 md:hidden">
        {mobileLayout.map(({ item, isCompactKpi }, idx) => {
          const bone = boneClass(item.tone);
          return (
            <div
              key={idx}
              className={cn("min-w-0", isCompactKpi ? "col-span-1" : "col-span-2")}
            >
              <div
                data-mobile="true"
                data-mobile-compact={isCompactKpi ? "true" : undefined}
                style={{ animationDelay: `${Math.min(idx * 35, 240)}ms` }}
                className={cn(
                  "erp-dash-rise dash-widget-card flex flex-col overflow-hidden",
                  isCompactKpi ? "gap-2 p-3.5" : "gap-2.5 p-4",
                  surfaceToneClass(item.tone)
                )}
              >
                <div className="flex min-h-6 shrink-0 items-center justify-between gap-2">
                  <div className={cn(bone, isCompactKpi ? "h-3 w-20 max-w-[75%]" : "h-3.5 w-28 max-w-[65%]")} />
                  <div className={cn(bone, "size-6 shrink-0 rounded-full!")} />
                </div>
                <div className="min-h-0 flex-1">
                  <WidgetBodySkeleton
                    widgetId={item.widgetId}
                    kind={item.skeletonKind}
                    tone={item.tone}
                    tier={isCompactKpi ? "compact" : "medium"}
                    cols={item.w}
                    rows={item.h}
                    isMobile
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
