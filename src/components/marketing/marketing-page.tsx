"use client";

import { MarketingMotionRoot } from "@/components/marketing/marketing-motion-root";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { MarketingHeader } from "@/components/marketing/marketing-header";
import { MarketingHeroMarquee } from "@/components/marketing/marketing-hero-marquee";
import { MarketingAssistantSection } from "@/components/marketing/sections/assistant";
import { MarketingAudiencesSection } from "@/components/marketing/sections/audiences";
import { MarketingCloseSection } from "@/components/marketing/sections/close";
import { MarketingDocumentsSection } from "@/components/marketing/sections/documents";
import { MarketingHeroSection } from "@/components/marketing/sections/hero";
import { MarketingWorkflowSection } from "@/components/marketing/sections/workflow";
import { useI18n } from "@/components/language-provider";

export function MarketingPage() {
  const { t } = useI18n();

  return (
    <MarketingMotionRoot>
      <div
        data-marketing-root
        className="marketing-root min-h-dvh"
      >
        <a href="#main-content" className="marketing-skip marketing-focus-ring">
          {t("landing.skip")}
        </a>
        <MarketingHeader />
        <main id="main-content">
          <MarketingHeroSection />
          <MarketingHeroMarquee />
          <MarketingWorkflowSection />
          <MarketingAudiencesSection />
          <MarketingDocumentsSection />
          <MarketingAssistantSection />
          <MarketingCloseSection />
        </main>
        <MarketingFooter />
      </div>
    </MarketingMotionRoot>
  );
}
