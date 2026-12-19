"use client";



import { BentoEmailSend } from "@/components/blocks/bento-email-send";
import { Bento17 } from "@/components/blocks/bento-17";
import { Bento35 } from "@/components/blocks/bento-35";
import { Bento42 } from "@/components/blocks/bento-42";
import { marketingBento35Turns } from "@/components/marketing/bento-35-marketing-turns";

import { useI18n } from "@/components/language-provider";

import {
  MARKETING_AUDIENCE_ROW_CLASS,
  MARKETING_AUDIENCE_TILE_CLASS,
} from "@/components/marketing/marketing-audience-tile";

import { MarketingFeatureCard } from "@/components/marketing/marketing-feature-card";

import { marketingAssetPath } from "@/components/marketing/marketing-phone-frame";

import { cn } from "@/lib/utils";
import { MarketingMobileFeatures } from "@/components/marketing/marketing-mobile-features";



const TILE_BODY_CLASS = cn(MARKETING_AUDIENCE_TILE_CLASS, "p-0");

const FEATURE_TILE_CLASS = cn(
  MARKETING_AUDIENCE_TILE_CLASS,
  "marketing-feature-card--spread",
);



export function MarketingAudiencesSection() {

  const { t, locale } = useI18n();

  const dashboardSrc = marketingAssetPath("dashboard", locale);



  const dashboardPoints = [
    t("landing.feature.dashboard.point1"),
    t("landing.feature.dashboard.point2"),
    t("landing.feature.dashboard.point3"),
    t("landing.feature.dashboard.point4"),
    t("landing.feature.dashboard.point5"),
  ];



  const importPoints = [
    t("landing.feature.import.point1"),
    t("landing.feature.import.point2"),
    t("landing.feature.import.point3"),
    t("landing.feature.import.point4"),
    t("landing.feature.import.point5"),
  ];



  const assistantPoints = [
    t("landing.feature.assistant.point1"),
    t("landing.feature.assistant.point2"),
    t("landing.feature.assistant.point3"),
    t("landing.feature.assistant.point4"),
    t("landing.feature.assistant.point5"),
  ];

  const emailPoints = [
    t("landing.feature.email.point1"),
    t("landing.feature.email.point2"),
    t("landing.feature.email.point3"),
    t("landing.feature.email.point4"),
    t("landing.feature.email.point5"),
  ];



  return (

    <section id="product" className="marketing-section marketing-section--compact-top scroll-mt-28">
      <div className="marketing-container marketing-section-stack">
        <header className="marketing-hero-centered w-full" data-animate="rise">
          <h2 className="marketing-hero-title text-[var(--m-ink)]">
            <span className="block text-balance">{t("landing.product.heading")}</span>
          </h2>
        </header>

        <MarketingMobileFeatures />
        <div className="hidden flex-col gap-4 md:flex md:gap-6">

          <div className={MARKETING_AUDIENCE_ROW_CLASS}>

            <Bento42

              className={cn(TILE_BODY_CLASS, "h-full p-0")}

              beforeLabel={t("landing.bento.beforeLabel")}
              beforeInvoice={{
                title: t("landing.bento.beforeInvoiceTitle"),
                invoiceNo: t("landing.bento.beforeInvoiceNo"),
                date: t("landing.bento.beforeInvoiceDate"),
                buyer: t("landing.bento.beforeInvoiceBuyer"),
                line1: t("landing.bento.beforeInvoiceLine1"),
                line2: t("landing.bento.beforeInvoiceLine2"),
                total: t("landing.bento.beforeInvoiceTotal"),
                fbrNote: t("landing.bento.beforeInvoiceFbr"),
              }}
              afterLabel={t("landing.bento.afterLabel")}

              afterImageSrc={dashboardSrc}

              afterImageAlt={t("landing.hero.dashboardAlt")}

              ariaLabel={t("landing.bento.ariaLabel")}

            />

            <MarketingFeatureCard

              className={FEATURE_TILE_CLASS}

              tone="white"

              eyebrow={t("landing.feature.dashboard.eyebrow")}

              title={t("landing.feature.dashboard.title")}

              lead={t("landing.feature.dashboard.lead")}

              points={dashboardPoints}

            />

          </div>



          <div className={MARKETING_AUDIENCE_ROW_CLASS}>
            <MarketingFeatureCard
              className={FEATURE_TILE_CLASS}
              tone="lavender"
              eyebrow={t("landing.feature.import.eyebrow")}
              title={t("landing.feature.import.title")}
              lead={t("landing.feature.import.lead")}
              points={importPoints}
            />
            <Bento17
              className={cn(TILE_BODY_CLASS, "h-full p-0")}
              title={t("landing.bento17.title")}
              fileName={t("landing.bento17.fileName")}
              fileMeta={t("landing.bento17.fileMeta")}
              uploadingLabel={t("landing.bento17.uploading")}
              extractingLabel={t("landing.bento17.extracting")}
              ariaLabel={t("landing.bento17.ariaLabel")}
              docTitle={t("landing.bento17.docTitle")}
              docNoLabel={t("landing.bento17.docNoLabel")}
              docNo={t("landing.bento17.docNo")}
              docDateLabel={t("landing.bento17.docDateLabel")}
              docDate={t("landing.bento17.docDate")}
              supplierLabel={t("landing.bento17.supplierLabel")}
              supplierName={t("landing.bento17.supplierName")}
              colItem={t("landing.bento17.colItem")}
              colQty={t("landing.bento17.colQty")}
              colRate={t("landing.bento17.colRate")}
              totalLabel={t("landing.bento17.totalLabel")}
              totalValue={t("landing.bento17.totalValue")}
              lines={[
                {
                  item: t("landing.bento17.line1Item"),
                  qty: t("landing.bento17.line1Qty"),
                  rate: t("landing.bento17.line1Rate"),
                  amount: t("landing.bento17.line1Amount"),
                },
                {
                  item: t("landing.bento17.line2Item"),
                  qty: t("landing.bento17.line2Qty"),
                  rate: t("landing.bento17.line2Rate"),
                  amount: t("landing.bento17.line2Amount"),
                },
                {
                  item: t("landing.bento17.line3Item"),
                  qty: t("landing.bento17.line3Qty"),
                  rate: t("landing.bento17.line3Rate"),
                  amount: t("landing.bento17.line3Amount"),
                },
              ]}
            />
          </div>



          <div className={MARKETING_AUDIENCE_ROW_CLASS}>
            <Bento35
              className={cn(TILE_BODY_CLASS, "h-full p-0")}
              title={t("landing.bento35.title")}
              ariaLabel={t("landing.bento35.ariaLabel")}
              turns={marketingBento35Turns(t)}
            />
            <MarketingFeatureCard
              className={FEATURE_TILE_CLASS}
              tone="lime"
              eyebrow={t("landing.feature.assistant.eyebrow")}
              title={t("landing.feature.assistant.title")}
              lead={t("landing.feature.assistant.lead")}
              points={assistantPoints}
            />
          </div>

          <div className={MARKETING_AUDIENCE_ROW_CLASS}>
            <MarketingFeatureCard
              className={FEATURE_TILE_CLASS}
              tone="white"
              eyebrow={t("landing.feature.email.eyebrow")}
              title={t("landing.feature.email.title")}
              lead={t("landing.feature.email.lead")}
              points={emailPoints}
            />
            <BentoEmailSend
              className={cn(TILE_BODY_CLASS, "h-full p-0")}
              ariaLabel={t("landing.bentoEmail.ariaLabel")}
              title={t("landing.bentoEmail.title")}
              toLabel={t("landing.bentoEmail.toLabel")}
              subjectLabel={t("landing.bentoEmail.subjectLabel")}
              subject={t("landing.bentoEmail.subject")}
              attachment={t("landing.bentoEmail.attachment")}
              sendLabel={t("landing.bentoEmail.sendLabel")}
              sendingLabel={t("landing.bentoEmail.sendingLabel")}
              sentLabel={t("landing.bentoEmail.sentLabel")}
              recipients={[
                {
                  id: "vendor",
                  name: t("landing.bentoEmail.recipientVendorName"),
                  meta: t("landing.bentoEmail.recipientVendorMeta"),
                },
                {
                  id: "customer",
                  name: t("landing.bentoEmail.recipientCustomerName"),
                  meta: t("landing.bentoEmail.recipientCustomerMeta"),
                },
              ]}
            />
          </div>

        </div>

      </div>

    </section>

  );

}


