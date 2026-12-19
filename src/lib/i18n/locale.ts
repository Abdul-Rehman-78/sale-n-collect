import { DOCUMENT_LTR_PREFIXES_FOR_SCRIPT } from "@/lib/i18n/english-only-routes";

export type AppLocale = "en" | "ur" | "ur-ar";

export const APP_LOCALES = ["en", "ur", "ur-ar"] as const satisfies readonly AppLocale[];

/** Labels stay in their own language (never passed through `t`). */
export const LOCALE_NATIVE_LABELS: Record<AppLocale, string> = {
  en: "English",
  ur: "Roman Urdu",
  "ur-ar": "اردو",
};

export const LOCALE_STORAGE_KEY = "jadeedx-locale";
export const LOCALE_COOKIE = "jadeedx-locale";

/** Roman Urdu (`ur`) keeps LTR layout; Arabic-script Urdu (`ur-ar`) is RTL. */
export function normalizeLocale(value: string | null | undefined): AppLocale {
  if (value === "ur-ar") return "ur-ar";
  if (value === "ur") return "ur";
  return "en";
}

export function isRtlLocale(locale: AppLocale): boolean {
  return locale === "ur-ar";
}

export function localeToDir(locale: AppLocale): "ltr" | "rtl" {
  return isRtlLocale(locale) ? "rtl" : "ltr";
}

export function localeToHtmlLang(locale: AppLocale): string {
  if (locale === "ur-ar") return "ur";
  if (locale === "ur") return "ur-Latn";
  return "en";
}

export function applyDocumentLocale(locale: AppLocale) {
  const root = document.documentElement;
  root.lang = localeToHtmlLang(locale);
  root.dir = localeToDir(locale);
  root.dataset.locale = locale;
  try {
    document.cookie = `${LOCALE_COOKIE}=${locale};path=/;max-age=31536000;samesite=lax`;
  } catch {
    // ignore
  }
}

/** Cookie first (matches SSR); then localStorage so client prefs still apply when cookie is missing. */
export const LOCALE_INIT_SCRIPT = `(function(){try{var l=null;var m=document.cookie.match(/(?:^|; )${LOCALE_COOKIE}=([^;]+)/);if(m)l=decodeURIComponent(m[1]);if(!l)l=localStorage.getItem("${LOCALE_STORAGE_KEY}");if(l!=="ur-ar"&&l!=="ur"&&l!=="en")l="en";var r=document.documentElement;var path=location.pathname.replace(/\\/$/,"")||"/";var forceLtr=${JSON.stringify(DOCUMENT_LTR_PREFIXES_FOR_SCRIPT)}.some(function(p){return path===p||path.indexOf(p+"/")===0;});if(forceLtr){r.lang="en";r.dir="ltr";}else{r.lang=l==="ur-ar"?"ur":l==="ur"?"ur-Latn":"en";r.dir=l==="ur-ar"?"rtl":"ltr";}r.dataset.locale=l;document.cookie="${LOCALE_COOKIE}="+l+";path=/;max-age=31536000;samesite=lax";try{localStorage.setItem("${LOCALE_STORAGE_KEY}",l);}catch(e){}}catch(e){}})();`;
