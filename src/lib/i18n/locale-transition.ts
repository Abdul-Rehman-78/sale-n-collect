import type { AppLocale } from "@/lib/i18n/locale";

/** Called from an effect after the translated React tree commits. No cosmetic wait. */
export async function waitForLocalePaint(locale: AppLocale) {
  if (locale === "ur-ar" && document.fonts) {
    try { await document.fonts.load('16px "Noto Naskh Arabic"'); } catch { /* Use the font fallback if loading fails. */ }
  }
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
}
