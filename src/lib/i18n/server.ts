import { cookies } from "next/headers";
import { LOCALE_COOKIE, normalizeLocale, type AppLocale } from "@/lib/i18n/locale";
import { createTranslator } from "@/lib/i18n/translate";

export async function getRequestLocale(): Promise<AppLocale> {
  const cookieStore = await cookies();
  return normalizeLocale(cookieStore.get(LOCALE_COOKIE)?.value);
}

export async function getServerT() {
  const locale = await getRequestLocale();
  return createTranslator(locale);
}
