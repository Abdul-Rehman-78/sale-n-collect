"use client";

import { Check } from "lucide-react";
import { useI18n } from "@/components/language-provider";
import { MarketingPricingAmount } from "@/components/marketing/marketing-pricing-amount";
import { MarketingContactLink } from "@/components/marketing/marketing-contact-link";

export function MarketingCloseSection() {
  const { t } = useI18n();
  return (
    <section id="pricing" className="marketing-section marketing-price-section scroll-mt-28">
      <div className="marketing-container">
        <div data-animate="rise" className="marketing-price-layout marketing-card">
          <div className="marketing-price-intro">
            <p className="marketing-price-eyebrow">{t("landing.nav.pricing")}</p>
            <h2>{t("landing.refresh.pricingTitle")}</h2>
            <p>{t("landing.refresh.pricingLead")}</p>
            <span className="marketing-price-included"><Check size={16} aria-hidden />{t("landing.refresh.pricingNote")}</span>
          </div>
          <div className="marketing-price-offer">
            <p>{t("landing.fbr.pricingLabel")}</p>
            <MarketingPricingAmount variant="close" />
            <p className="marketing-price-period">{t("landing.fbr.pricingPerUser")} {t("landing.fbr.pricingPeriod")}</p>
            <p className="marketing-price-disclaimer">{t("landing.fbr.pricingDisclaimer")}</p>
            <MarketingContactLink />
          </div>
        </div>
      </div>
    </section>
  );
}
