"use client";

import { ArrowUpRight, Pin } from "lucide-react";
import { AppLink } from "@/components/loading/app-link";
import { useI18n } from "@/components/language-provider";
import { INSIGHTS_WIDGET_REGISTRY } from "@/lib/insights-hub/registry";
import type { InsightsWidgetId } from "@/lib/insights-hub/types";

export function QuietModulesShelf({
  quietIds,
  onPinToBoard,
}: {
  quietIds: readonly InsightsWidgetId[];
  onPinToBoard: (widgetId: InsightsWidgetId) => void;
}) {
  const { t } = useI18n();

  if (quietIds.length === 0) return null;

  return (
    <section
      aria-label={t("insightsHub.quietTitle")}
      className="rounded-[var(--radius-card)] border border-dashed border-[var(--color-border-subtle)] bg-card/65 p-5"
    >
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold text-foreground">{t("insightsHub.quietTitle")}</h2>
        <span className="rounded-full bg-[var(--color-field)] px-2.5 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
          {quietIds.length}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {quietIds.map((id) => {
          const meta = INSIGHTS_WIDGET_REGISTRY[id];
          return (
            <div
              key={id}
              className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--color-border-subtle)] bg-card p-4"
            >
              <div>
                <h3 className="text-sm font-semibold text-foreground">{meta.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{meta.emptyHint}</p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <AppLink
                  href={meta.sourceHref}
                  className="inline-flex min-h-9 items-center gap-1 rounded-full bg-[var(--color-ink-solid)] px-3.5 text-xs font-semibold text-[var(--color-on-ink)] transition-opacity hover:opacity-90"
                >
                  <span>{meta.emptyCtaLabel}</span>
                  <ArrowUpRight className="size-3.5" aria-hidden />
                </AppLink>
                <button
                  type="button"
                  onClick={() => onPinToBoard(id)}
                  className="inline-flex min-h-9 items-center gap-1 rounded-full border border-[var(--color-border-subtle)] px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-[var(--color-field)] hover:text-foreground"
                >
                  <Pin className="size-3" aria-hidden />
                  <span>{t("insightsHub.pinToBoard")}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
