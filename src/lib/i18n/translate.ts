import { buildNavMessages } from "@/lib/i18n/nav-messages";
import { NAV_UR } from "@/lib/i18n/nav-ur";
import { NAV_UR_AR } from "@/lib/i18n/nav-ur-ar";
import { STATIC_EN } from "@/lib/i18n/static-en";
import { STATIC_UR } from "@/lib/i18n/static-ur";
import { STATIC_UR_AR } from "@/lib/i18n/static-ur-ar";
import type { AppLocale } from "@/lib/i18n/locale";
import type { MessageKey } from "@/lib/i18n/message-keys";
import type { Messages, TFunction, TranslateParams } from "@/lib/i18n/types";

const NAV_EN = buildNavMessages();

const EN_MESSAGES: Messages = { ...NAV_EN, ...STATIC_EN };
const UR_LATN_MESSAGES: Messages = { ...EN_MESSAGES, ...NAV_UR, ...STATIC_UR };
const UR_AR_MESSAGES: Messages = { ...EN_MESSAGES, ...NAV_UR_AR, ...STATIC_UR_AR };

const warnedMissing = new Set<string>();

function interpolate(template: string, params?: TranslateParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, key: string) => {
    const value = params[key];
    return value === undefined ? `{${key}}` : String(value);
  });
}

export function getMessages(locale: AppLocale): Messages {
  if (locale === "ur-ar") return UR_AR_MESSAGES;
  if (locale === "ur") return UR_LATN_MESSAGES;
  return EN_MESSAGES;
}

export function createTranslator(locale: AppLocale): TFunction {
  const messages = getMessages(locale);
  const en = EN_MESSAGES;

  return (key: MessageKey, params?: TranslateParams) => {
    let text = messages[key];
    if (text === undefined || text === "") {
      text = en[key];
      if (locale !== "en" && process.env.NODE_ENV === "development" && !warnedMissing.has(key)) {
        warnedMissing.add(key);
        console.warn(`[i18n] Missing ${locale} key: ${key}`);
      }
    }
    if (text === undefined || text === "") {
      if (process.env.NODE_ENV === "development" && !warnedMissing.has(key)) {
        warnedMissing.add(key);
        console.warn(`[i18n] Missing translation key: ${key}`);
      }
      return String(key);
    }
    return interpolate(String(text), params);
  };
}

export function translateRole(locale: AppLocale, role: string): string {
  const t = createTranslator(locale);
  const key = role.trim().toLowerCase();
  if (key === "superadmin") return t("role.superadmin");
  if (key === "admin") return t("role.admin");
  if (key === "staff") return t("role.staff");
  return role;
}
