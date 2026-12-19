"use client";

import { EmailPreviewFrame } from "@/components/superadmin/templates/email-preview-frame";
import { WhatsAppChatPreview } from "@/components/superadmin/templates/whatsapp-chat-preview";
import type { CompanyMessageTemplatePreviews } from "@/lib/company-workspace";
import { useI18n } from "@/components/language-provider";

export function CompanyMessageTemplatesSection({
  companyName,
  previews,
  variant = "company-settings",
}: {
  companyName: string;
  previews: CompanyMessageTemplatePreviews;
  variant?: "company-settings" | "superadmin";
}) {
  const { t } = useI18n();
  const hasEmail = Boolean(previews.emailPreviewHtml);
  const hasIspEmail = Boolean(previews.ispEmailPreviewHtml);
  const hasWhatsApp = previews.grants.includes("document-whatsapp") && previews.whatsAppBody;
  const empty = !hasEmail && !hasIspEmail && !hasWhatsApp;
  const superadmin = variant === "superadmin";

  return (
    <section className="rounded-[var(--radius-card)] bg-card p-5 sm:p-7">
      {superadmin ? (
        <>
          <h2 className="text-base font-semibold">Preview</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Sample manual send using this company&apos;s print footer and logo. Toggle templates above to
            update.
          </p>
        </>
      ) : (
        <>
          <h2 className="text-lg font-semibold">{t("companyMessageTemplates.title")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("companyMessageTemplates.subtitle")}</p>
        </>
      )}

      {empty ? (
        <p className="mt-4 text-sm text-muted-foreground">
          {superadmin
            ? "Enable a template above to see how it will look for this company."
            : t("companyMessageTemplates.empty")}
        </p>
      ) : (
        <div className="mt-5 flex flex-col gap-6">
          {hasEmail ? (
            <div className="flex flex-col gap-3">
              <h3 className="text-sm font-semibold">{t("companyMessageTemplates.emailHeading")}</h3>
              {previews.emailPreviewSubject ? (
                <div className="rounded-xl border border-[var(--color-border-subtle)] bg-muted/40 px-3 py-3 text-sm">
                  <span className="font-medium">{t("companyMessageTemplates.subjectLabel")}: </span>
                  {previews.emailPreviewSubject}
                </div>
              ) : null}
              <EmailPreviewFrame
                html={previews.emailPreviewHtml!}
                title={t("companyMessageTemplates.emailPreviewTitle")}
                companyLogoSrc={previews.companyLogoSrc}
              />
            </div>
          ) : null}

          {hasIspEmail ? (
            <div className="flex flex-col gap-3">
              <h3 className="text-sm font-semibold">{t("companyMessageTemplates.ispEmailHeading")}</h3>
              {previews.ispEmailPreviewSubject ? (
                <div className="rounded-xl border border-[var(--color-border-subtle)] bg-muted/40 px-3 py-3 text-sm">
                  <span className="font-medium">{t("companyMessageTemplates.subjectLabel")}: </span>
                  {previews.ispEmailPreviewSubject}
                </div>
              ) : null}
              <EmailPreviewFrame
                html={previews.ispEmailPreviewHtml!}
                title={t("companyMessageTemplates.ispEmailPreviewTitle")}
                companyLogoSrc={previews.companyLogoSrc}
              />
            </div>
          ) : null}

          {hasWhatsApp ? (
            <div className="flex flex-col gap-3">
              <h3 className="text-sm font-semibold">{t("companyMessageTemplates.whatsAppHeading")}</h3>
              <p className="text-sm text-muted-foreground">{t("companyMessageTemplates.whatsAppPdfNote")}</p>
              <div className="mx-auto w-full max-w-md">
                <WhatsAppChatPreview
                  bodyText={previews.whatsAppBody!}
                  buttons={[]}
                  businessName={companyName.trim() || "Company"}
                  documentFileName="SI-0024.pdf"
                />
              </div>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
