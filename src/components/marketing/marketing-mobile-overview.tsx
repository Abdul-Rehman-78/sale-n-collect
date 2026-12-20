"use client";

import { ArrowUpRight, FileCheck2 } from "lucide-react";
import { useI18n } from "@/components/language-provider";

/** Readable product summary for the landing hero, rather than a scaled phone screenshot. */
export function MarketingMobileOverview() {
  const { t } = useI18n();
  return (
    <figure className="marketing-mobile-overview" aria-label={t("landing.refresh.overview")}>
      <div className="marketing-overview-bar">
        <span><FileCheck2 size={17} aria-hidden />Amekit Sales and Collect</span>
        <span>{t("landing.refresh.month")}</span>
      </div>
      <div className="marketing-overview-sales">
        <div><span>{t("landing.refresh.sales")}</span><strong dir="ltr">PKR 2,480,000</strong></div>
        <span className="marketing-overview-growth" dir="ltr"><ArrowUpRight size={14} aria-hidden />18.6%</span>
      </div>
      <svg className="marketing-overview-chart" viewBox="0 0 320 64" role="img" aria-label={t("landing.refresh.chart")}>
        <path d="M0 52H320M0 28H320" stroke="#e0e5d8" strokeDasharray="3 5" />
        <path d="M2 51C16 51 22 38 36 41S56 49 71 34S95 40 113 31S136 39 154 22S177 35 197 19S219 28 240 14S265 24 283 9S305 15 318 3" fill="none" stroke="#274b3f" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
      <dl className="marketing-overview-metrics">
        {([['invoices', '128'], ['customers', '42'], ['pending', '3']] as const).map(([key, value]) => (
          <div key={key}><dt>{t(`landing.refresh.${key}`)}</dt><dd dir="ltr">{value}</dd></div>
        ))}
      </dl>
      <figcaption>{t("landing.refresh.sample")}</figcaption>
    </figure>
  );
}
