"use client";

import { Navigation3 } from "@/components/blocks/navigation-3";
import { JadeedXBrandIcon } from "@/components/jadeedx-brand-icon";
import { useI18n } from "@/components/language-provider";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import {
  APP_LOCALES,
  LOCALE_NATIVE_LABELS,
  type AppLocale,
} from "@/lib/i18n/locale";
import { cn } from "@/lib/utils";
import { MARKETING_WHATSAPP } from "@/components/marketing/marketing-contact-link";

function MarketingNavLanguages() {
  const { t, locale, setLocale } = useI18n();

  const options = APP_LOCALES.map((value) => ({
    value,
    label: LOCALE_NATIVE_LABELS[value],
  }));

  return (
    <ErpDropdown
      value={locale}
      options={options}
      onChange={(value) => setLocale(value as AppLocale)}
      triggerLabel={t("landing.nav.languages")}
      aria-label={t("landing.header.languageAria")}
      size="sm"
      minMenuWidth={200}
      popupClassName="marketing-nav-lang-menu"
      className={cn(
        "marketing-nav-lang marketing-nav-lang--inline marketing-focus-ring",
        locale === "ur-ar" && "font-['Noto_Naskh_Arabic']",
      )}
    />
  );
}

export function MarketingHeader() {
  const { t, locale, setLocale } = useI18n();

  const links = [
    { label: t("landing.nav.product"), href: "#product" },
    { label: t("landing.nav.fbr"), href: "#fbr" },
    { label: t("landing.nav.assistant"), href: "#assistant" },
    { label: t("landing.nav.pricing"), href: "#pricing" },
  ];

  return (
    <Navigation3
      className="nav-3--marketing"
      style={{ marginTop: "calc(12px + env(safe-area-inset-top, 0px))" }}
      brandHref="/"
      brandAriaLabel={t("landing.refresh.home")}
      brand={
        <>
          <JadeedXBrandIcon className="nav-3-brand-icon size-[34px] rounded-none" />
          <span>Amekit Sales and Collect</span>
        </>
      }
      links={links}
      navLeadingSlot={<MarketingNavLanguages />}
      mobileLeadingSlot={
        <div className="marketing-mobile-languages" role="group" aria-label={t("landing.header.languageAria")}>
          <p>{t("landing.refresh.language")}</p>
          <div>{APP_LOCALES.map(value => (
            <button key={value} type="button" aria-pressed={locale === value}
              lang={value === "ur-ar" ? "ur" : value === "ur" ? "ur-Latn" : "en"}
              dir={value === "ur-ar" ? "rtl" : "ltr"}
              className="marketing-focus-ring" onClick={() => setLocale(value)}>
              {LOCALE_NATIVE_LABELS[value]}
            </button>
          ))}</div>
        </div>
      }
      navigationLabel={t("landing.refresh.navigation")}
      openMenuLabel={t("landing.refresh.openMenu")}
      closeMenuLabel={t("landing.refresh.closeMenu")}
      loginHref="/login"
      loginLabel={t("landing.header.signIn")}
      primaryHref={MARKETING_WHATSAPP}
      primaryLabel={t("landing.refresh.demo")}
      primaryExternal
    />
  );
}
