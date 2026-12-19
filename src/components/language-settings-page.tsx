"use client";

import { useEffect, useState } from "react";
import { Check, Minus } from "lucide-react";
import { LanguagePreviewSection } from "@/components/language-preview-section";
import { useI18n } from "@/components/language-provider";
import { APP_LOCALES, LOCALE_NATIVE_LABELS, isRtlLocale, type AppLocale } from "@/lib/i18n/locale";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { DirtyPill, MobileSaveBar, SavedToast } from "@/components/access/access-ui";
import { saveRegionPrefs } from "@/actions/region-prefs";
import {
  formatDateByPref,
  formatGroupedNumber,
  type DateFormatPref,
  type NumberGroupingPref,
  type RegionPrefs,
} from "@/lib/region-format";
import { cn } from "@/lib/utils";

const GREETINGS: Record<AppLocale, string> = {
  en: "Hello, welcome back",
  ur: "Assalam o Alaikum, khush aamdeed",
  "ur-ar": "السلام علیکم، خوش آمدید",
};

const cardClass =
  "rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-5 sm:p-7";

const chipClass =
  "rounded-full bg-[var(--color-field)] px-2.5 py-0.5 text-xs font-medium text-muted-foreground";

export function LanguageSettingsPage({
  initialRegion,
  companyName,
  companyLogoUrl,
}: {
  initialRegion: RegionPrefs;
  companyName: string;
  companyLogoUrl: string | null;
}) {
  const { locale, setLocale, t, switching } = useI18n();
  const [pending, setPending] = useState<AppLocale>(locale);
  const [previous, setPrevious] = useState<AppLocale | null>(null);
  const [savedRegion, setSavedRegion] = useState<RegionPrefs>(initialRegion);
  const [region, setRegion] = useState<RegionPrefs>(initialRegion);
  const [previousRegion, setPreviousRegion] = useState<RegionPrefs | null>(null);
  const [savingRegion, setSavingRegion] = useState(false);

  // Keep the selection in step when the language changes elsewhere (sidebar switch, undo).
  useEffect(() => {
    setPending(locale);
  }, [locale]);

  const localeDirty = pending !== locale;
  const regionDirty = region.dateFormat !== savedRegion.dateFormat || region.numberGrouping !== savedRegion.numberGrouping;
  const dirty = localeDirty || regionDirty;
  const showSaved = !dirty && ((previous !== null && previous !== locale) || previousRegion !== null);
  const busy = switching || savingRegion;

  async function persistRegion(next: RegionPrefs) {
    setSavingRegion(true);
    try {
      setSavedRegion(await saveRegionPrefs(next));
    } finally {
      setSavingRegion(false);
    }
  }

  async function apply() {
    if (regionDirty) {
      setPreviousRegion(savedRegion);
      await persistRegion(region);
    }
    if (localeDirty) {
      setPrevious(locale);
      setLocale(pending);
    }
  }

  function reset() {
    setPending(locale);
    setRegion(savedRegion);
  }

  const dateOptions: { value: DateFormatPref; label: string }[] = [
    { value: "text", label: t("language.dateText") },
    { value: "numeric", label: t("language.dateNumeric") },
    { value: "iso", label: t("language.dateIso") },
  ];
  const groupOptions: { value: NumberGroupingPref; label: string }[] = [
    { value: "international", label: t("language.groupIntl") },
    { value: "lakh", label: t("language.groupLakh") },
  ];
  const optionClass = (selected: boolean) =>
    cn(
      "flex min-h-14 flex-col items-start gap-1 rounded-2xl border-2 px-3 py-2.5 text-start transition-colors",
      selected
        ? "border-[var(--color-violet-deep)] bg-[var(--color-violet-soft)]"
        : "border-[var(--color-border-subtle)] bg-card hover:bg-[var(--color-field)]/50"
    );

  const changeCount = (localeDirty ? 1 : 0) + (region.dateFormat !== savedRegion.dateFormat ? 1 : 0) + (region.numberGrouping !== savedRegion.numberGrouping ? 1 : 0);
  const saveProps = {
    label: `${changeCount} unsaved ${changeCount === 1 ? "change" : "changes"}`,
    saving: busy,
    onDiscard: reset,
    onSave: () => void apply(),
  };

  return (
    <div className="flex flex-col gap-4 pb-28 max-md:gap-3 [zoom:0.9]">
      <AppHeaderSlot>{dirty ? <DirtyPill {...saveProps} /> : showSaved ? <SavedToast /> : null}</AppHeaderSlot>

      <div className="flex flex-col items-start gap-4 xl:flex-row">
        <div className="flex w-full flex-col gap-4 max-md:gap-3 xl:max-w-[30rem] xl:flex-none">
          <section className={cn(cardClass, "flex flex-col gap-4")} aria-label={t("language.title")}>
            <div className="flex flex-col gap-3" role="radiogroup" aria-label={t("language.title")}>
              {APP_LOCALES.map((value) => {
                const selected = pending === value;
                const rtl = isRtlLocale(value);
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={busy}
                    onClick={() => setPending(value)}
                    className={cn(
                      "flex min-h-11 w-full items-start gap-3.5 rounded-2xl border-2 p-4 text-start transition-colors",
                      selected
                        ? "border-[var(--color-violet-deep)] bg-[var(--color-violet-soft)]"
                        : "border-[var(--color-border-subtle)] bg-card hover:bg-[var(--color-field)]/50"
                    )}
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "mt-0.5 size-[22px] shrink-0 rounded-full border-2",
                        selected
                          ? "border-[var(--color-violet-deep)] bg-[var(--color-violet-deep)] shadow-[inset_0_0_0_4px_var(--color-violet-soft)]"
                          : "border-muted-foreground/60 bg-card"
                      )}
                    />
                    <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className={"text-xl font-semibold leading-snug text-[var(--color-ink)]"}>
                          {LOCALE_NATIVE_LABELS[value]}
                        </span>
                        {locale === value ? (
                          <span className="rounded-full bg-[var(--color-lime)] px-2.5 py-0.5 text-xs font-semibold text-[var(--color-ink)]">
                            {t("language.current")}
                          </span>
                        ) : null}
                      </span>
                      <span dir={rtl ? "rtl" : "ltr"} className="text-sm leading-relaxed text-muted-foreground">
                        {GREETINGS[value]}
                      </span>
                      <span className="flex flex-wrap gap-1.5">
                        <span className={chipClass}>
                          {rtl ? t("language.scriptArabic") : t("language.scriptLatin")}
                        </span>
                        <span className={chipClass}>{rtl ? t("language.rtl") : t("language.ltr")}</span>
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className={cn(cardClass, "flex flex-col gap-5")} aria-labelledby="language-region-heading">
            <h2 id="language-region-heading" className="text-base font-semibold text-[var(--color-ink)]">
              {t("language.regionTitle")}
            </h2>
            <div className="flex flex-col gap-2" role="radiogroup" aria-label={t("language.dateFormat")}>
              <p className="text-sm font-semibold text-[var(--color-ink)]">{t("language.dateFormat")}</p>
              <div className="grid grid-cols-3 gap-2">
                {dateOptions.map((o) => (
                  <button key={o.value} type="button" role="radio" aria-checked={region.dateFormat === o.value} disabled={busy}
                    onClick={() => setRegion((r) => ({ ...r, dateFormat: o.value }))} className={optionClass(region.dateFormat === o.value)}>
                    <span className="text-xs font-semibold text-[var(--color-ink)]">{o.label}</span>
                    <span className="text-xs tabular-nums text-muted-foreground" dir="ltr">{formatDateByPref("2026-10-12", o.value)}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-2" role="radiogroup" aria-label={t("language.numberGrouping")}>
              <p className="text-sm font-semibold text-[var(--color-ink)]">{t("language.numberGrouping")}</p>
              <div className="grid grid-cols-2 gap-2">
                {groupOptions.map((o) => (
                  <button key={o.value} type="button" role="radio" aria-checked={region.numberGrouping === o.value} disabled={busy}
                    onClick={() => setRegion((r) => ({ ...r, numberGrouping: o.value }))} className={optionClass(region.numberGrouping === o.value)}>
                    <span className="text-xs font-semibold text-[var(--color-ink)]">{o.label}</span>
                    <span className="text-xs tabular-nums text-muted-foreground" dir="ltr">{formatGroupedNumber(1250000, o.value)}</span>
                  </button>
                ))}
              </div>
            </div>
          </section>

          <section className={cn(cardClass, "flex flex-col gap-4")} aria-labelledby="language-scope-heading">
            <h2 id="language-scope-heading" className="text-base font-semibold text-[var(--color-ink)]">
              {t("language.scopeTitle")}
            </h2>
            <ul className="flex flex-col gap-3 text-sm leading-relaxed text-muted-foreground" role="list">
              <li className="flex items-start gap-3">
                <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--color-lime)]/50 text-[var(--color-ink)]">
                  <Check className="size-3.5" strokeWidth={3} aria-hidden />
                </span>
                {t("language.scopeApplies")}
              </li>
              <li className="flex items-start gap-3">
                <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--color-field)] text-muted-foreground">
                  <Minus className="size-3.5" strokeWidth={2.5} aria-hidden />
                </span>
                {t("language.scopeEnglishOnly")}
              </li>
            </ul>
            <p className="border-t border-[var(--color-border-subtle)] pt-3 text-xs text-muted-foreground">
              {t("language.digitsNote")}
            </p>
          </section>
        </div>

        <div className={cn(cardClass, "min-w-0 w-full xl:sticky xl:top-6 xl:flex-1")}>
          <LanguagePreviewSection previewLocale={pending} region={region} companyName={companyName} companyLogoUrl={companyLogoUrl} />
        </div>
      </div>

      {dirty ? <MobileSaveBar {...saveProps} /> : showSaved ? (
        <div className="pointer-events-none sticky bottom-5 z-20 flex justify-center pb-1 pr-14 md:hidden">
          <SavedToast />
        </div>
      ) : null}
    </div>
  );
}
