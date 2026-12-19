"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { useI18n } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n/message-keys";
import { cn } from "@/lib/utils";

const FAQ_IDS = ["fbr", "po", "mobile"] as const;
type FaqId = (typeof FAQ_IDS)[number];

const FAQ_KEYS: Record<FaqId, { question: MessageKey; answer: MessageKey }> = {
  fbr: {
    question: "landing.assistant.faq1.question",
    answer: "landing.assistant.faq1.answer",
  },
  po: {
    question: "landing.assistant.faq2.question",
    answer: "landing.assistant.faq2.answer",
  },
  mobile: {
    question: "landing.assistant.faq3.question",
    answer: "landing.assistant.faq3.answer",
  },
};

export function MarketingAssistantFaq() {
  const { t } = useI18n();
  const [openId, setOpenId] = useState<FaqId>("fbr");

  const active = FAQ_KEYS[openId];

  return (
    <div className="marketing-assistant-faq flex h-full min-h-[300px] flex-col md:min-h-[320px]">
      <p className="text-sm leading-relaxed text-[var(--m-soft-forest)]">
        {t("landing.assistant.faqIntro")}
      </p>

      <div className="mt-5 flex flex-col gap-2" role="tablist" aria-label={t("landing.assistant.faqAria")}>
        {FAQ_IDS.map((id) => {
          const selected = openId === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-expanded={selected}
              onClick={() => setOpenId(id)}
              className={cn(
                "marketing-focus-ring flex min-h-10 w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition-[background-color,color,box-shadow] duration-200",
                selected
                  ? "bg-[var(--m-white)] text-[var(--m-forest)] shadow-sm"
                  : "bg-[var(--m-white)]/12 text-[var(--m-on-forest)] hover:bg-[var(--m-white)]/18",
              )}
            >
              <span className="min-w-0 leading-snug">{t(FAQ_KEYS[id].question)}</span>
              <ChevronDown
                className={cn(
                  "size-4 shrink-0 transition-transform duration-300",
                  selected && "rotate-180",
                )}
                strokeWidth={2}
                aria-hidden
              />
            </button>
          );
        })}
      </div>

      <div
        className="marketing-assistant-faq-answer mt-4 flex min-h-[7.75rem] flex-1 flex-col rounded-xl bg-[var(--m-white)]/10 p-4"
        role="tabpanel"
        aria-live="polite"
      >
        <p
          key={openId}
          className="marketing-assistant-faq-answer-text m-0 text-sm leading-relaxed text-[var(--m-on-forest)]"
        >
          {t(active.answer)}
        </p>
      </div>
    </div>
  );
}
