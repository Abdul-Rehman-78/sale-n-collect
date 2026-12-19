"use client";

import type { ReactNode } from "react";
import { docHeroLabelKey } from "@/components/document-list/doc-hero-label";
import type { DocListKpis } from "@/components/document-list/document-list-kpis";
import type { DocStatusTab, DocStatusTabId } from "@/components/document-list/doc-status-tabs";
import { useI18n } from "@/components/language-provider";
import { Kpi, KpiSegments, type KpiSegment, type KpiTone } from "@/components/ui/kpi";
import { cn } from "@/lib/utils";

const GROUP_A: DocStatusTabId[] = ["all", "posted", "draft", "cancelled"];
const GROUP_B: DocStatusTabId[] = ["fiscalized", "failed"];

const TAB_TONE: Record<DocStatusTabId, KpiTone> = {
  all: "info",
  posted: "hero",
  draft: "warn",
  cancelled: "sand",
  fiscalized: "soft",
  failed: "risk",
};

function toSegments(group: DocStatusTab[], total: number): KpiSegment<DocStatusTabId>[] {
  return group.map((tab) => ({
    id: tab.id,
    label: tab.label,
    value: tab.count,
    tone: TAB_TONE[tab.id],
    // "All" is the whole; the rest show their share of it.
    share: tab.id === "all" || tab.id === "fiscalized" || tab.id === "failed" ? undefined : total ? tab.count / total : 0,
    lit: tab.id === "failed" || tab.id === "cancelled" || tab.id === "draft",
  }));
}

/**
 * md+ overview, one row on xl: hero total with trend, status segments (All/Posted/Draft/Cancelled),
 * FBR segments (Fiscalized/Failed, sale invoices only) and the New action. Below xl the hero and
 * New share the first row. Phones keep the stacked KPI strip.
 */
export function DocListOverview({
  type,
  kpis,
  tabs,
  active,
  onSelect,
  newCard,
}: {
  type: string;
  kpis: DocListKpis;
  tabs: DocStatusTab[];
  active: DocStatusTabId | null;
  onSelect: (id: DocStatusTabId) => void;
  newCard?: ReactNode;
}) {
  const { t } = useI18n();
  const groupA = tabs.filter((tab) => GROUP_A.includes(tab.id));
  const groupB = tabs.filter((tab) => GROUP_B.includes(tab.id));
  const total = tabs.find((tab) => tab.id === "all")?.count ?? 0;
  const label = t("common.filterByStatus");
  const heroKey = docHeroLabelKey(type);
  const cols = [
    "minmax(0,3.4fr)",
    groupA.length ? "minmax(0,3fr)" : null,
    groupB.length ? "minmax(0,2fr)" : null,
    newCard ? "minmax(0,15rem)" : null,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div
      className="grid grid-cols-2 gap-3 max-md:hidden xl:[grid-template-columns:var(--overview-cols)]"
      style={{ "--overview-cols": cols } as React.CSSProperties}
    >
      <Kpi
        tone="hero"
        label={heroKey ? t(heroKey) : kpis.hero.label}
        prefix="Rs"
        value={(kpis.hero.amount ?? 0).toLocaleString("en-PK", { maximumFractionDigits: 0 })}
        caption={t("kpi.last28Days")}
        visual={{ kind: "trend", series: kpis.hero.series.map((p) => p.value) }}
        className={cn(!newCard && "col-span-2 xl:col-span-1")}
      />
      <KpiSegments
        segments={toSegments(groupA, total)}
        active={active}
        onSelect={onSelect}
        label={label}
        className={cn("order-3 xl:order-2", !groupB.length && "col-span-2 xl:col-span-1")}
      />
      <KpiSegments
        segments={toSegments(groupB, total)}
        active={active}
        onSelect={onSelect}
        label={label}
        className="order-4 xl:order-3"
      />
      {newCard ? <div className="order-2 grid xl:order-4 [&>*]:h-[141px]">{newCard}</div> : null}
    </div>
  );
}
