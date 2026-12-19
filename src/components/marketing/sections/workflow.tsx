"use client";

import { useI18n } from "@/components/language-provider";
import { cn } from "@/lib/utils";

export function MarketingWorkflowSection() {
  const { t } = useI18n();

  const steps = [
    {
      title: t("landing.fbr.step1Title"),
      body: t("landing.fbr.step1Body"),
      tone: "white" as const,
      step: 1,
    },
    {
      title: t("landing.fbr.step2Title"),
      body: t("landing.fbr.step2Body"),
      tone: "white" as const,
      step: 2,
    },
    {
      title: t("landing.fbr.step3Title"),
      body: t("landing.fbr.step3Body"),
      tone: "lime" as const,
      step: 3,
    },
  ];

  return (
    <section id="fbr" className="marketing-section marketing-fbr-section scroll-mt-28">
      <div className="marketing-container marketing-section-stack">
        <header className="marketing-hero-centered w-full" data-animate="rise">
          <h2 className="marketing-hero-title text-[var(--m-ink)]">
            <span className="block text-balance">{t("landing.fbr.titleLine1")}</span>
            <span className="mt-1 block text-balance">{t("landing.fbr.titleLine2")}</span>
          </h2>
          <p className="marketing-body marketing-muted mx-auto mt-4 max-w-xl">{t("landing.fbr.intro")}</p>
        </header>

        <div data-animate="stagger" className="marketing-workflow-steps grid gap-4 md:grid-cols-3">
          {steps.map((step) => (
            <article
              key={step.step}
              className={cn(
                "marketing-card p-6 transition-[box-shadow,transform] duration-200 ease-out",
                step.tone === "lime" ? "bg-[var(--m-lime)]" : "bg-[var(--m-white)]",
                "motion-safe:hover:-translate-y-0.5 motion-safe:hover:shadow-[0_12px_32px_rgb(16_19_19_/6%)]"
              )}
            >
              <div
                className="flex size-10 items-center justify-center rounded-xl bg-[var(--m-forest)] text-sm font-semibold text-[var(--m-on-forest)]"
                aria-hidden
              >
                {step.step}
              </div>
              <h3 className="mt-4 text-lg font-medium text-[var(--m-ink)]">{step.title}</h3>
              <p className="marketing-body marketing-muted mt-2">{step.body}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
