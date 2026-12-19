"use client";

import type { ComponentType } from "react";
import {
  Activity,
  BarChart3,
  Boxes,
  Landmark,
  Layers,
  MessageSquareMore,
} from "lucide-react";
import { useI18n } from "@/components/language-provider";
import { INSIGHTS_DOMAIN_LIST, INSIGHTS_WIDGET_REGISTRY, type WidgetSignal } from "@/lib/insights-hub/registry";
import type { InsightsDomainId, InsightsWidgetId } from "@/lib/insights-hub/types";
import { cn } from "@/lib/utils";

const DOMAIN_ICON: Record<InsightsDomainId, ComponentType<{ className?: string; strokeWidth?: number }>> = {
  finance: BarChart3,
  cashflow: Landmark,
  comms: MessageSquareMore,
  workspace: Activity,
  operations: Boxes,
};

export function InsightsDomainTiles({
  selectedDomain,
  onSelectDomain,
  permittedIds,
  signalsById,
  searching,
}: {
  selectedDomain: InsightsDomainId | "all";
  onSelectDomain: (domain: InsightsDomainId | "all") => void;
  permittedIds: readonly InsightsWidgetId[];
  signalsById: Partial<Record<InsightsWidgetId, WidgetSignal>>;
  searching: boolean;
}) {
  const { t } = useI18n();

  const availableDomains = INSIGHTS_DOMAIN_LIST.filter((domain) =>
    permittedIds.some((id) => INSIGHTS_WIDGET_REGISTRY[id].domain === domain.id)
  );

  if (availableDomains.length <= 1) return null;

  const totalPermitted = permittedIds.length;
  const totalWithData = permittedIds.filter((id) => signalsById[id]?.hasData !== false).length;
  const anyAttention = permittedIds.some((id) => (signalsById[id]?.attentionItems.length ?? 0) > 0);
  const allActive = !searching && selectedDomain === "all";

  return (
    <nav aria-label={t("insightsHub.allDomains")} className="min-w-0">
      <div className="scrollbar-hide flex gap-2 overflow-x-auto pb-0.5 md:flex-wrap md:overflow-visible">
        <button
          type="button"
          onClick={() => onSelectDomain("all")}
          className={cn(
            "group relative flex min-h-11 shrink-0 items-center gap-2.5 rounded-2xl border px-3.5 py-2 text-start transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.98]",
            allActive
              ? "border-transparent bg-[var(--color-ink-solid)] text-[var(--color-on-ink)]"
              : "border-[var(--color-border-subtle)] bg-card text-foreground hover:bg-[var(--color-field)]",
            searching && "opacity-70"
          )}
        >
          <span
            className={cn(
              "flex size-7 shrink-0 items-center justify-center",
              allActive ? "text-[var(--color-on-ink)]" : "text-[var(--color-ink-2)]"
            )}
          >
            <Layers className="size-5" strokeWidth={1.7} aria-hidden />
          </span>
          <span className="flex flex-col leading-tight">
            <span className="text-[13px] font-semibold whitespace-nowrap">{t("insightsHub.allDomains")}</span>
            <span
              className={cn(
                "text-[11px] tabular-nums whitespace-nowrap",
                allActive ? "text-white/75" : "text-muted-foreground"
              )}
            >
              {totalWithData} / {totalPermitted} active
            </span>
          </span>
          {anyAttention ? (
            <span
              aria-hidden
              className={cn(
                "size-2 shrink-0 rounded-full",
                allActive ? "bg-[var(--color-lime)]" : "bg-amber-500"
              )}
            />
          ) : null}
        </button>

        {availableDomains.map((domain) => {
          const Icon = DOMAIN_ICON[domain.id];
          const domainWidgets = permittedIds.filter(
            (id) => INSIGHTS_WIDGET_REGISTRY[id].domain === domain.id
          );
          const activeCount = domainWidgets.filter((id) => signalsById[id]?.hasData !== false).length;
          const pct = domainWidgets.length ? Math.round((activeCount / domainWidgets.length) * 100) : 0;
          const hasDanger = domainWidgets.some((id) =>
            signalsById[id]?.attentionItems.some((a) => a.severity === "danger")
          );
          const hasWarn = domainWidgets.some((id) =>
            signalsById[id]?.attentionItems.some((a) => a.severity === "warning")
          );
          const active = !searching && selectedDomain === domain.id;

          return (
            <button
              key={domain.id}
              type="button"
              onClick={() => onSelectDomain(active ? "all" : domain.id)}
              className={cn(
                "group relative flex min-h-11 shrink-0 items-center gap-2.5 rounded-2xl border px-3.5 py-2 text-start transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.98]",
                active
                  ? "border-transparent bg-[var(--color-ink-solid)] text-[var(--color-on-ink)]"
                  : "border-[var(--color-border-subtle)] bg-card text-foreground hover:bg-[var(--color-field)]",
                searching && "opacity-70"
              )}
            >
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center",
                  active ? "text-[var(--color-on-ink)]" : "text-[var(--color-ink-2)]"
                )}
              >
                <Icon className="size-5" strokeWidth={1.7} aria-hidden />
              </span>
              <span className="flex min-w-0 flex-col gap-1 leading-tight">
                <span className="flex items-center gap-1.5 text-[13px] font-semibold whitespace-nowrap">
                  <span>{t(`insightsHub.domain.${domain.id}` as Parameters<typeof t>[0])}</span>
                  {hasDanger ? (
                    <span className="size-1.5 rounded-full bg-red-500" aria-hidden />
                  ) : hasWarn ? (
                    <span className="size-1.5 rounded-full bg-amber-500" aria-hidden />
                  ) : null}
                </span>
                <span className="flex items-center gap-2">
                  <span
                    className={cn(
                      "block h-1 w-10 overflow-hidden rounded-full",
                      active ? "bg-white/20" : "bg-[var(--color-field)]"
                    )}
                  >
                    <span
                      className={cn(
                        "block h-full rounded-full",
                        active ? "bg-[var(--color-lime)]" : "bg-[var(--color-forest)]"
                      )}
                      style={{ width: `${Math.max(activeCount > 0 ? 18 : 0, pct)}%` }}
                    />
                  </span>
                  <span
                    className={cn(
                      "text-[11px] tabular-nums whitespace-nowrap",
                      active ? "text-white/75" : "text-muted-foreground"
                    )}
                  >
                    {activeCount}/{domainWidgets.length}
                  </span>
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
