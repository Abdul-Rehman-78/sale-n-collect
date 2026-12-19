"use client";

import { useI18n } from "@/components/language-provider";
import { APP_LOCALES, LOCALE_NATIVE_LABELS, type AppLocale } from "@/lib/i18n/locale";
import { Field, FieldLabel } from "@/components/ui/field";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { cn } from "@/lib/utils";

const OPTIONS = APP_LOCALES.map((value) => ({
  value,
  label: LOCALE_NATIVE_LABELS[value],
}));

export function LanguageSettingsField({
  className,
  onSelectingLocale,
  compact = false,
}: {
  className?: string;
  onSelectingLocale?: (locale: AppLocale) => void;
  /** Hides the label and helper text; the caller supplies its own label. */
  compact?: boolean;
}) {
  const { locale, setLocale, t, switching } = useI18n();

  const helper =
    locale === "ur-ar"
      ? t("language.helperUrdu")
      : locale === "ur"
        ? t("language.helper")
        : t("language.helperEnglish");

  return (
    <Field className={cn(className)}>
      {compact ? null : (
        <>
          <FieldLabel>{t("language.title")}</FieldLabel>
          <p className="mb-2 text-sm text-muted-foreground">{helper}</p>
        </>
      )}
      <ErpDropdown
        disabled={switching}
        value={locale}
        onChange={(value) => {
          const next = value as AppLocale;
          onSelectingLocale?.(next);
          setLocale(next);
        }}
        options={OPTIONS}
        aria-label={t("language.title")}
        className={cn("w-full bg-card hover:bg-card", compact ? "h-12 rounded-[14px] px-4 text-[15px]" : "max-w-xs")}
        size="md"
      />
    </Field>
  );
}
