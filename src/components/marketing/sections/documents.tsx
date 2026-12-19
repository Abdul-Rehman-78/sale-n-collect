"use client";

import { Check } from "lucide-react";
import { MarketingDocumentsSectors } from "@/components/marketing/marketing-documents-sectors";
import { MarketingHsAutofillDemo } from "@/components/marketing/marketing-hs-autofill-demo";
import { useI18n } from "@/components/language-provider";

export function MarketingDocumentsSection() {
  const { t } = useI18n();

  const checks = [
    t("landing.docs.check1"),
    t("landing.docs.check2"),
    t("landing.docs.check3"),
    t("landing.docs.check4"),
    t("landing.docs.check5"),
    t("landing.docs.check6"),
  ];

  return (
    <section id="documents" className="marketing-section marketing-documents-section scroll-mt-28">
      <div className="marketing-container marketing-section-stack marketing-section-stack--heading-balance">
        <header className="marketing-hero-centered w-full" data-animate="rise">
          <h2 className="marketing-hero-title text-[var(--m-ink)]">
            <span className="block text-balance">{t("landing.docs.titleLine1")}</span>
            <span className="mt-1 block text-balance">{t("landing.docs.titleLine2")}</span>
          </h2>
        </header>

        <div className="grid gap-4 md:grid-cols-2 md:items-stretch md:gap-6">
          <MarketingDocumentsSectors className="md:min-h-0" />

          <div className="flex flex-col gap-4 md:gap-5">
            <article
              data-animate="rise"
              className="marketing-card marketing-records-card flex min-h-0 flex-1 flex-col bg-[var(--m-white)] p-6 md:p-8"
            >
              <p className="marketing-docs-kicker shrink-0">{t("landing.docs.extractKicker")}</p>
              <h3 className="mt-2 shrink-0 text-lg font-semibold leading-snug text-[var(--m-ink)]">
                {t("landing.docs.extractTitle")}
              </h3>
              <p className="marketing-body marketing-muted mt-2 shrink-0 text-pretty text-sm leading-relaxed">
                {t("landing.docs.extractBody")}
              </p>
              <ul className="mt-5 grid min-h-0 flex-1 content-start gap-3 sm:grid-cols-2 sm:gap-x-4 sm:gap-y-3">
                {checks.map((label) => (
                  <li key={label} className="flex items-start gap-2.5 text-sm text-[var(--m-ink)]">
                    <Check
                      className="mt-0.5 size-4 shrink-0 text-[var(--m-forest)]"
                      strokeWidth={2.5}
                      aria-hidden
                    />
                    <span>{label}</span>
                  </li>
                ))}
              </ul>
            </article>

            <article
              data-animate="rise"
              className="marketing-card bg-[var(--m-white)] p-6 md:p-8"
            >
              <h3 className="text-lg font-semibold text-[var(--m-ink)]">{t("landing.docs.chainTitle")}</h3>
              <p className="marketing-body marketing-muted mt-2 text-pretty text-sm leading-relaxed">
                {t("landing.docs.chainNote")}
              </p>
              <MarketingHsAutofillDemo
                itemLabel={t("landing.docs.hsItemLabel")}
                itemName={t("landing.docs.hsItemName")}
                hsLabel={t("landing.docs.hsCodeLabel")}
                hsCode={t("landing.docs.hsCodeValue")}
                statusLooking={t("landing.docs.hsStatusLooking")}
                statusMatched={t("landing.docs.hsStatusMatched")}
                ariaLabel={t("landing.docs.hsAriaLabel")}
              />
            </article>
          </div>
        </div>
      </div>
    </section>
  );
}
