"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { useI18n } from "@/components/language-provider";
import { MarketingPhoneAiChat } from "@/components/marketing/marketing-phone-ai-chat";
import { MarketingAssistantMobilePreview } from "@/components/marketing/marketing-assistant-mobile-preview";
import { MarketingPhoneFrame, marketingAssetPath } from "@/components/marketing/marketing-phone-frame";

const PREVIEWS = ["dashboard", "sales", "assistant"] as const;

export function MarketingAssistantSection() {
  const { t, locale, dir } = useI18n();
  const [active, setActive] = useState(0);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const id = useId();
  const phones = [
    { id: "dashboard", label: t("landing.phones.dashboard"), src: marketingAssetPath("mobile-dashboard", locale), alt: t("landing.phones.dashboardAlt") },
    { id: "sales", label: t("landing.phones.sales"), src: marketingAssetPath("mobile-sales", locale), alt: t("landing.phones.salesAlt") },
    { id: "assistant", label: t("landing.phones.assistant"), alt: t("landing.phones.assistantAlt"), src: undefined },
  ];

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number;
    if (event.key === "ArrowRight") next = (index + (dir === "rtl" ? 2 : 1)) % 3;
    else if (event.key === "ArrowLeft") next = (index + (dir === "rtl" ? 1 : 2)) % 3;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = 2;
    else return;
    event.preventDefault();
    setActive(next);
    tabRefs.current[next]?.focus();
  }

  const phone = phones[active];
  return (
    <section id="assistant" className="marketing-section marketing-assistant-section scroll-mt-28">
      <div className="marketing-container">
        <div className="marketing-card overflow-hidden bg-[var(--m-forest)] p-5 text-[var(--m-on-forest)] md:p-8">
          <div className="flex flex-col items-center gap-8 md:gap-10">
            <header className="marketing-assistant-intro w-full max-w-3xl text-center" data-animate="rise">
              <h2 className="marketing-hero-title text-[var(--m-on-forest)]">
                <span className="block text-balance">{t("landing.assistant.headlineLine1")}</span>
                <span className="mt-1 block text-balance">{t("landing.assistant.headlineLine2")}</span>
              </h2>
              <p className="marketing-body mx-auto mt-4 max-w-2xl text-pretty text-[var(--m-soft-forest)]">{t("landing.assistant.headlineLead")}</p>
            </header>

            <div className="marketing-mobile-preview md:hidden">
              <div className="marketing-phone-tabs" role="tablist" aria-label={t("landing.refresh.preview")}>
                {PREVIEWS.map((key, index) => (
                  <button key={key} type="button" role="tab" id={`${id}-tab-${index}`}
                    aria-controls={`${id}-panel`} aria-selected={active === index} tabIndex={active === index ? 0 : -1}
                    ref={el => { tabRefs.current[index] = el; }} onClick={() => setActive(index)}
                    onKeyDown={event => onTabKeyDown(event, index)} className="marketing-focus-ring">
                    {phones[index].label}
                  </button>
                ))}
              </div>
              <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${active}`} tabIndex={0} className="marketing-focus-ring marketing-mobile-preview-panel">
                <MarketingPhoneFrame key={phone.id} alt={phone.id === "assistant" ? t("landing.refresh.assistantAlt") : phone.alt} src={phone.src} uniformScreen
                  frameClassName="marketing-selected-phone" sizes="(max-width: 359px) 248px, 272px">
                  {phone.id === "assistant" ? <MarketingAssistantMobilePreview /> : undefined}
                </MarketingPhoneFrame>
              </div>
            </div>

            <div data-animate="stagger" className="hidden w-full max-w-4xl items-start justify-center gap-8 md:flex">
              {phones.map(item => (
                <div key={item.id} className="flex w-full max-w-[200px] flex-1 flex-col items-center">
                  <MarketingPhoneFrame alt={item.alt} src={item.src} uniformScreen frameClassName="w-full max-w-[200px]" sizes="200px">
                    {item.id === "assistant" ? <MarketingPhoneAiChat /> : undefined}
                  </MarketingPhoneFrame>
                  <p className="mt-3 text-center text-sm font-medium text-[var(--m-soft-forest)]">{item.label}</p>
                </div>
              ))}
            </div>
            <p className="marketing-body text-center text-sm text-[var(--m-soft-forest)]">{t("landing.refresh.previewCaption")}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
