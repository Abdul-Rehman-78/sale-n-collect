"use client";

import BendingMarqueeTw from "@/components/ui/bending-marquee-tw";
import { useI18n } from "@/components/language-provider";

const MARQUEE_KEYS = [
  "landing.hero.marquee.fbr",
  "landing.hero.marquee.mobile",
  "landing.hero.marquee.sales",
  "landing.hero.marquee.purchases",
  "landing.hero.marquee.inventory",
  "landing.hero.marquee.insights",
  "landing.hero.marquee.whatsapp",
  "landing.hero.marquee.csv",
] as const;

export function MarketingHeroMarquee() {
  const { t } = useI18n();
  const items = MARQUEE_KEYS.map((key) => t(key));

  return (
    <div className="marketing-hero-marquee marketing-full-bleed" data-animate="hero-marquee">
      <BendingMarqueeTw
        items={items}
        separator="✳"
        bandColor="#274b3f"
        color="#f7faf3"
        panelHeight={132}
        bend={42}
        depth={-160}
        perspective={900}
        speed={56}
        direction="left"
        fontSize={20}
        fontWeight={600}
        letterSpacing={0.4}
        bandPadding={16}
        itemGap={28}
        rowGap={16}
        markSway={12}
        pauseOnHover
        fit={false}
        fullWidth
        className="w-full"
      />
    </div>
  );
}
