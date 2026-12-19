"use client";

import { useMemo } from "react";
import { useI18n } from "@/components/language-provider";
import { PlatformStatusLabel } from "@/components/platform/platform-table";
import { Button } from "@/components/ui/button";
import { type AppLocale, isRtlLocale } from "@/lib/i18n/locale";
import { createTranslator } from "@/lib/i18n/translate";
import { formatDateByPref, formatGroupedNumber, type RegionPrefs } from "@/lib/region-format";
import { cn } from "@/lib/utils";

const ROWS = [
  { no: "SI-0024", iso: "2026-10-12", amount: 125000 },
  { no: "SI-0023", iso: "2026-10-10", amount: 1250000 },
];

/** Miniature ERP that renders in the language being previewed (not the active one). */
export function LanguagePreviewSection({
  previewLocale,
  region,
  companyName,
  companyLogoUrl,
}: {
  previewLocale: AppLocale;
  region: RegionPrefs;
  companyName: string;
  companyLogoUrl: string | null;
}) {
  const { t } = useI18n();
  const previewT = useMemo(() => createTranslator(previewLocale), [previewLocale]);
  const rtl = isRtlLocale(previewLocale);

  const navItems = [
    { key: "nav.group.sales" as const, active: true },
    { key: "nav.item./docs/sale_invoice" as const, active: false },
    { key: "nav.group.settings" as const, active: false },
  ];

  return (
    <section className="space-y-4" aria-labelledby="language-preview-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="language-preview-heading" className="text-base font-semibold text-[var(--color-ink)]">
            {t("language.previewTitle")}
          </h2>
        </div>
        {rtl ? (
          <span className="rounded-full bg-[var(--color-violet-soft)] px-3 py-1 text-xs font-semibold text-[var(--color-ink)]">
            {t("language.rtlBadge")}
          </span>
        ) : null}
      </div>

      <div
        dir={rtl ? "rtl" : "ltr"}
        className="flex flex-col gap-3 rounded-[20px] bg-[var(--color-canvas,#f1f0ec)] p-3 sm:flex-row"
      >
        <aside className="flex shrink-0 flex-col gap-1 rounded-2xl bg-card p-2.5 sm:w-36">
          <div className="flex items-center gap-2 px-1.5 pb-2.5 pt-1">
            <span
              className={cn(
                "flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-field)]",
                companyLogoUrl ? "bg-white" : "bg-[var(--color-violet-soft)] text-xs font-medium text-[var(--color-ink)]"
              )}
              aria-hidden
            >
              {companyLogoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- tenant logo is a data URL from Print Formats
                <img src={companyLogoUrl} alt="" className="size-full object-contain p-0.5" />
              ) : (
                companyName.charAt(0).toUpperCase()
              )}
            </span>
            <span className="line-clamp-2 min-w-0 text-sm font-semibold text-[var(--color-ink)]">{companyName}</span>
          </div>
          <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {previewT("language.previewNavLabel")}
          </p>
          {navItems.map((item) => (
            <div
              key={item.key}
              className={cn(
                "rounded-full px-3 py-2 text-sm",
                item.active
                  ? "bg-[var(--color-violet-soft)] font-semibold text-[var(--color-ink)]"
                  : "text-muted-foreground"
              )}
            >
              {previewT(item.key)}
            </div>
          ))}
        </aside>

        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="rounded-2xl bg-[var(--color-lime)] px-4 py-3.5 text-[var(--color-ink)]">
            <p className="text-xs opacity-80">{previewT("language.kpiLabel")}</p>
            <p className="text-2xl font-bold tabular-nums">Rs {formatGroupedNumber(1375000, region.numberGrouping)}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-card px-3.5 py-3">
            <Button type="button" size="sm" className="pointer-events-none min-h-9 shadow-none" tabIndex={-1}>
              {previewT("common.save")}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="pointer-events-none min-h-9 border-[var(--color-border-subtle)] bg-card shadow-none"
              tabIndex={-1}
            >
              {previewT("common.cancel")}
            </Button>
            <span className="pointer-events-none">
              <PlatformStatusLabel label={previewT("common.posted")} variant="success" icon="dot" />
            </span>
          </div>

          <div className="overflow-x-auto rounded-2xl bg-card">
            <table className="w-full min-w-[340px] border-collapse text-start text-xs sm:text-sm">
              <thead>
                <tr className="text-muted-foreground">
                  <th className="px-3.5 py-2.5 text-start font-medium">{previewT("common.number")}</th>
                  <th className="hidden px-3.5 py-2.5 text-start font-medium sm:table-cell">{previewT("invoice.customer")}</th>
                  <th className="px-3.5 py-2.5 text-start font-medium">{previewT("common.date")}</th>
                  <th className="px-3.5 py-2.5 text-end font-medium">{previewT("common.total")}</th>
                </tr>
              </thead>
              <tbody>
                {ROWS.map((r, i) => (
                  <tr key={r.no} className="border-t border-[var(--color-border-subtle)]">
                    <td className="px-3.5 py-2.5 font-semibold tabular-nums text-[var(--color-ink)]">{r.no}</td>
                    <td className="hidden px-3.5 py-2.5 text-[var(--color-ink)] sm:table-cell" dir="ltr">
                      {i === 0 ? previewT("language.previewSampleParty") : "Karachi Steel Works"}
                    </td>
                    <td className="px-3.5 py-2.5 tabular-nums text-muted-foreground">{formatDateByPref(r.iso, region.dateFormat)}</td>
                    <td className="px-3.5 py-2.5 text-end font-semibold tabular-nums text-[var(--color-ink)]">Rs {formatGroupedNumber(r.amount, region.numberGrouping)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <p className="text-xs text-muted-foreground">{t("language.sampleNote")}</p>
    </section>
  );
}
