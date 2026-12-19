"use client";

import { Bento35 } from "@/components/blocks/bento-35";
import { marketingBento35Turns } from "@/components/marketing/bento-35-marketing-turns";
import { useI18n } from "@/components/language-provider";

export function MarketingPhoneAiChat() {
  const { t } = useI18n();

  return (
    <Bento35
      phoneChart
      className="marketing-phone-ai-chat bento-35 h-full min-h-0 rounded-none border-0 p-0 shadow-none"
      title={t("landing.bento35.title")}
      ariaLabel={t("landing.bento35.ariaLabel")}
      phoneChartAriaLabel={t("landing.bento35.chartAriaLabel")}
      turns={marketingBento35Turns(t)}
    />
  );
}
