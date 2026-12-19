import type { AppLocale } from "@/lib/i18n/locale";

/**
 * Intl locale for thread dates. Follows the app's existing convention: Arabic-script Urdu keeps
 * Western digits (latn numbering), every other UI locale uses the en-GB date pattern.
 */
export function threadDateLocale(locale: AppLocale): string {
  return locale === "ur-ar" ? "ur-PK-u-nu-latn" : "en-GB";
}

/** Medium date and short time in the active UI locale. Empty string for an unparseable value. */
export function formatThreadWhen(iso: string, locale: AppLocale): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(threadDateLocale(locale), { dateStyle: "medium", timeStyle: "short" });
}
