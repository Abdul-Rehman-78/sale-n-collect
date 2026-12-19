"use client";

import { useI18n } from "@/components/language-provider";
import { ArrowDown, Check } from "lucide-react";
import { LocaleMarketingImage } from "@/components/marketing/marketing-phone-frame";
import { MarketingContactLink } from "@/components/marketing/marketing-contact-link";

export function MarketingHeroSection() {
  const { t, locale } = useI18n();

  return (
    <section className="marketing-section marketing-hero-section">
      <div className="marketing-hero-stage">
        <div className="marketing-container">
          <div className="marketing-hero-centered">
            <p className="marketing-hero-eyebrow">{t("landing.refresh.eyebrow")}</p>
            <h1 className="marketing-hero-title text-[var(--m-ink)]">
              <span className="block overflow-hidden">
                <span data-animate="hero-headline" className="block">
                  {t("landing.hero.titleLine1")}
                </span>
              </span>
              <span className="mt-1 block overflow-hidden">
                <span data-animate="hero-headline" className="block">
                  {t("landing.hero.titleLine2")}
                </span>
              </span>
            </h1>

            <p
              data-animate="hero-intro"
              className="marketing-hero-lead marketing-muted mx-auto mt-5 max-w-2xl"
            >
              {t("landing.refresh.lead")}
            </p>
            <div className="marketing-hero-ctas">
              <MarketingContactLink />
              <a href="#product" className="marketing-cta marketing-cta-secondary marketing-focus-ring">
                {t("landing.refresh.explore")}<ArrowDown size={17} aria-hidden />
              </a>
            </div>
            <p className="marketing-hero-reassurance"><Check size={14} aria-hidden />{t("landing.refresh.note")}</p>
          </div>

          <div className="marketing-hero-dashboard mt-10" data-animate="hero-dashboard">
            <div className="marketing-card overflow-hidden bg-[var(--m-white)] p-3 md:p-4">
              <LocaleMarketingImage
                base="dashboard"
                locale={locale}
                alt={t("landing.hero.dashboardAlt")}
                width={1280}
                height={900}
                sizes="(min-width: 1200px) 600px, (min-width: 1024px) 55vw, (min-width: 768px) calc(100vw - 48px), calc(100vw - 40px)"
                priority
              />
            </div>
            <p className="marketing-body marketing-muted mt-3 text-center text-sm">
              {t("landing.hero.caption")}
            </p>
          </div>

        </div>
      </div>

    </section>
  );
}
