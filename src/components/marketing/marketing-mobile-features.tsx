"use client";

import { BarChart3, Check, ChevronDown, FileUp, Mail, Sparkles } from "lucide-react";
import { useI18n } from "@/components/language-provider";

const FEATURES = [
  { key: "dashboard", icon: BarChart3 },
  { key: "import", icon: FileUp },
  { key: "assistant", icon: Sparkles },
  { key: "email", icon: Mail },
] as const;

export function MarketingMobileFeatures() {
  const { t } = useI18n();
  return (
    <div className="marketing-mobile-features md:hidden">
      {FEATURES.map(({ key, icon: Icon }, index) => (
        <details name="marketing-features" key={key} open={index === 0}>
          <summary className="marketing-focus-ring">
            <span className="marketing-mobile-feature-icon"><Icon size={21} strokeWidth={1.6} aria-hidden /></span>
            <span><small>{t(`landing.feature.${key}.eyebrow`)}</small><strong>{t(`landing.feature.${key}.title`)}</strong></span>
            <ChevronDown size={18} aria-hidden />
          </summary>
          <div className="marketing-mobile-feature-body">
            <p>{t(`landing.feature.${key}.lead`)}</p>
            <ul>{([1, 2, 3, 4, 5] as const).map(point => (
              <li key={point}><Check size={14} aria-hidden /><span>{t(`landing.feature.${key}.point${point}`)}</span></li>
            ))}</ul>
          </div>
        </details>
      ))}
    </div>
  );
}
