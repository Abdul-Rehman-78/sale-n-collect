import type { AppLocale } from "@/lib/i18n/locale";

export function isUrduDocListLocale(locale: AppLocale): boolean {
  return locale === "ur" || locale === "ur-ar";
}

/** KPI row dark "New …" CTA label — English baselines unchanged; larger/bolder for Urdu locales only. */
export function docListKpiCtaLabelClass(
  locale: AppLocale,
  variant: "desktopCard" | "desktopSaleShort" | "mobileRow"
): string {
  const ur = isUrduDocListLocale(locale);
  if (variant === "desktopCard") {
    return ur ? "text-sm font-bold leading-snug" : "text-xs font-medium leading-snug";
  }
  if (variant === "desktopSaleShort") {
    return ur ? "text-sm font-bold leading-snug tracking-wide" : "text-xs font-semibold leading-snug tracking-wide";
  }
  return ur ? "text-base font-bold leading-snug" : "text-sm font-semibold leading-snug";
}
