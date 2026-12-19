"use client";

import { useI18n } from "@/components/language-provider";
import { LOCALE_NATIVE_LABELS, type AppLocale } from "@/lib/i18n/locale";
import { cn } from "@/lib/utils";

const LOCALES: AppLocale[] = ["en", "ur", "ur-ar"];

export function MarketingAssistantLanguagesStack() {
  const { t } = useI18n();

  return (
    <div
      className="w-full text-center"
      aria-label={t("landing.language.aria")}
    >
      <p className="m-0 text-sm font-medium text-[var(--m-on-forest)]">
        {t("landing.language.stackTitle")}
      </p>
      <ul className="mt-4 flex flex-col items-center gap-2 p-0">
        {LOCALES.map((value) => (
          <li
            key={value}
            dir="auto"
            className={cn(
              "text-base font-semibold leading-snug text-[var(--m-on-forest)]",
              value === "ur-ar" && "font-['Noto_Naskh_Arabic']",
            )}
          >
            {LOCALE_NATIVE_LABELS[value]}
          </li>
        ))}
      </ul>
    </div>
  );
}
