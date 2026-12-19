"use client";

import { DocListKpiNewCta } from "@/components/document-list/doc-list-kpi-new-cta";
import { type DocListKpis } from "@/components/document-list/document-list-kpis";
import { KpiSparkline } from "@/components/ui/area-chart-kpi-card";
import { Kpi } from "@/components/ui/kpi";
import { KpiCard } from "@/components/ui/kpi-card";
import { useI18n } from "@/components/language-provider";
import { cn } from "@/lib/utils";

export type MobileKpiSelect = {
  active: "all" | "posted" | "fiscalized" | null;
  onSelect: (id: "all" | "posted" | "fiscalized") => void;
};

export function DocumentKpiStrip({
  kpis,
  launchSlot,
  mobileLaunchSlot,
  mobileHeroSparkline,
  newButton,
  mobileStack,
  hideDesktop,
  mobileExtra,
  mobileSelect,
}: {
  kpis: DocListKpis;
  launchSlot?: React.ReactNode;
  /** Mobile-only action below the stacked KPIs (md and up uses `launchSlot`). */
  mobileLaunchSlot?: React.ReactNode;
  /** Mobile stacked hero: compact trend strip inside the lime total card (mobile only) */
  mobileHeroSparkline?: boolean;
  /** Mobile stacked 3-up cards: center label and value (mobile only) */
  mobileCenteredMetrics?: boolean;
  newButton?: { href: string; label: string };
  /** Purchase/sale lists: below md show a stacked layout (hero / 3-up / action). md and up is unchanged. */
  mobileStack?: boolean;
  /** The list renders its own md+ overview, so skip the five-card desktop grid. */
  hideDesktop?: boolean;
  /** Extra mobile card between the 3-up stats and the New action (e.g. FBR progress). */
  mobileExtra?: React.ReactNode;
  /** Turns the mobile 3-up stats into status filters. */
  mobileSelect?: MobileKpiSelect;
}) {
  const { t } = useI18n();
  const periodHint = t("kpi.last28Days");

  return (
    <>
      {mobileStack ? (
        <div className="flex flex-col gap-3 md:hidden">
          <Kpi
            tone="hero"
            label={kpis.hero.label}
            prefix="Rs"
            value={(kpis.hero.amount ?? 0).toLocaleString("en-PK", { maximumFractionDigits: 0 })}
            caption={periodHint}
            visual={mobileHeroSparkline ? { kind: "trend", series: kpis.hero.series.map((p) => p.value) } : undefined}
          />
          <div className="grid grid-cols-3 gap-3">
            <Kpi
              size="sm"
              align="center"
              tone="info"
              label={kpis.count.mobileLabel ?? kpis.count.label}
              value={kpis.count.value}
              selected={mobileSelect?.active === "all"}
              onClick={mobileSelect ? () => mobileSelect.onSelect("all") : undefined}
            />
            <Kpi
              size="sm"
              align="center"
              tone="hero"
              label={kpis.posted.label}
              value={kpis.posted.value}
              selected={mobileSelect?.active === "posted"}
              onClick={mobileSelect ? () => mobileSelect.onSelect("posted") : undefined}
            />
            <Kpi
              size="sm"
              align="center"
              tone="soft"
              label={(kpis.mobileFourth ?? kpis.fourth).mobileLabel ?? (kpis.mobileFourth ?? kpis.fourth).label}
              value={(kpis.mobileFourth ?? kpis.fourth).value}
              selected={mobileSelect?.active === "fiscalized"}
              onClick={mobileSelect ? () => mobileSelect.onSelect("fiscalized") : undefined}
            />
          </div>
          {mobileExtra}
          {newButton && !mobileLaunchSlot ? (
            <DocListKpiNewCta
              href={newButton.href}
              label={newButton.label}
              variant="mobileRow"
              mobileRowLayout="iconStart"
            />
          ) : null}
          {mobileLaunchSlot}
        </div>
      ) : null}
      <div
        className={cn(
          "grid grid-cols-2 gap-3 xl:grid-cols-[1.5fr_1fr_1fr_1fr_auto] xl:items-stretch",
          mobileStack && "max-md:hidden",
          hideDesktop && "md:hidden"
        )}
      >
        <KpiCard tone="lime" title={kpis.hero.label} value={kpis.hero.value} hint={periodHint} className="col-span-2 xl:col-span-1">
          <KpiSparkline
            data={kpis.hero.series}
            color="var(--color-ink)"
            gradientId="docKpiHero"
            formatTooltip={(value) => value.toLocaleString("en-PK")}
            height={44}
          />
        </KpiCard>
        <KpiCard title={kpis.count.label} value={kpis.count.value}>
          <KpiSparkline data={kpis.count.series} color="var(--color-violet-deep)" gradientId="docKpiCount" height={36} />
        </KpiCard>
        <KpiCard tone="violet" title={kpis.posted.label} value={kpis.posted.value}>
          <KpiSparkline data={kpis.posted.series} color="var(--color-ink)" gradientId="docKpiPosted" height={36} />
        </KpiCard>
        <KpiCard tone="ink" title={kpis.fourth.label} value={kpis.fourth.value}>
          <KpiSparkline data={kpis.fourth.series} color="var(--color-lime-strong)" gradientId="docKpiFourth" height={36} />
        </KpiCard>
        {launchSlot}
        {newButton ? (
          <DocListKpiNewCta href={newButton.href} label={newButton.label} variant="desktopCard" />
        ) : null}
      </div>
    </>
  );
}
