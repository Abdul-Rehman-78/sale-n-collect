"use client";

import Image from "next/image";
import { Smartphone } from "lucide-react";
import { AppLink as Link } from "@/components/loading/app-link";
import { useI18n } from "@/components/language-provider";
import {
  AUTH_LOGOS,
  AuthInvoiceArtwork,
  AuthProviderStack,
} from "@/components/auth-invoice-artwork";
import { useAuthFlow } from "@/lib/i18n/use-auth-flow";
import type { AppLocale } from "@/lib/i18n/locale";

export type AuthPanelKey = "login" | "getAccess" | "invite" | "retired";

/** Language choices in the brand panel. Native labels stay the same in every locale. */
const LANGUAGE_OPTIONS: {
  value: AppLocale;
  labelKey: "languageEnglish" | "languageRomanUrdu" | "languageUrdu";
}[] = [
  { value: "en", labelKey: "languageEnglish" },
  { value: "ur", labelKey: "languageRomanUrdu" },
  { value: "ur-ar", labelKey: "languageUrdu" },
];

/** The EN / Roman Urdu / اردو toggle in the brand panel. Switching updates the whole sign-in flow. */
export function AuthLanguageSwitch() {
  const { locale, setLocale } = useI18n();
  const { copy } = useAuthFlow();

  return (
    <ul className="auth-lang-pill" aria-label={copy.brand.languagesLabel}>
      {LANGUAGE_OPTIONS.map((option) => {
        const active = option.value === locale;
        const arabicScript = option.value === "ur-ar";
        return (
          <li
            key={option.value}
            data-active={active ? "true" : undefined}
            lang={arabicScript ? "ur" : undefined}
            dir={arabicScript ? "rtl" : undefined}
            className={arabicScript ? "auth-urdu" : undefined}
          >
            <button
              type="button"
              className="auth-lang-option"
              aria-pressed={active}
              onClick={() => setLocale(option.value)}
            >
              {copy.brand[option.labelKey]}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function AuthMarketingPanel({
  panel = "login",
  mobileAction,
}: {
  /** Which headline, description and steps to show. */
  panel?: AuthPanelKey;
  /** Compact link shown in the header on phones (desktop shows it above the form). */
  mobileAction?: React.ReactNode;
}) {
  const { copy } = useAuthFlow();
  const content = copy.panels[panel];
  const highlights = "highlights" in content ? content.highlights : undefined;
  const accent = content.accent;

  return (
    <section className="auth-brand-panel" aria-label="Amekit Sales and Collect">
      <div className="auth-brand-bg" aria-hidden="true" />
      <header className="auth-brand-header">
        <Link href="/" className="auth-wordmark" dir="ltr" aria-label={copy.brand.homeLabel}>
          <span className="auth-wordmark-tile">
            <Image src={AUTH_LOGOS.cubeDark} alt="" width={30} height={30} unoptimized priority />
          </span>
          <span className="auth-wordmark-text">
            Jadeed<span>X</span>
            <span className="auth-wordmark-erp">ERP</span>
          </span>
        </Link>
        <AuthLanguageSwitch />
        {mobileAction ? <div className="auth-mobile-action">{mobileAction}</div> : null}
      </header>

      <div className="auth-marketing-copy">
        <h2 className="auth-brand-title">
          {content.title}
          {accent ? (
            <>
              {panel === "login" ? " " : <br />}
              <span className="auth-brand-accent">{accent}</span>
            </>
          ) : null}
        </h2>
        <p className="auth-marketing-description">{content.description}</p>
      </div>

      {highlights?.length ? (
        <ol className="auth-timeline">
          {highlights.map((item, index) => (
            <li key={item} data-state={index === 0 ? "current" : "upcoming"}>
              <span className="auth-timeline-dot" aria-hidden="true">
                {index + 1}
              </span>
              <span className="auth-timeline-text">{item}</span>
              {index === 0 ? <span className="auth-timeline-here">{copy.brand.youAreHere}</span> : null}
            </li>
          ))}
        </ol>
      ) : (
        <AuthInvoiceArtwork />
      )}

      <ul className="auth-marketing-facts">
        <li>
          {copy.brand.sendsThrough} <AuthProviderStack />
        </li>
        <li>
          <Smartphone className="size-4" strokeWidth={2} aria-hidden="true" />
          {copy.brand.installOnPhone}
        </li>
      </ul>
    </section>
  );
}
