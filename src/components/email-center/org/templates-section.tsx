import "server-only";

import { CompanyDocumentEmailTemplatesEditor } from "@/components/email-center/org/company-document-email-templates-editor";
import { EmailSectionCard } from "@/components/email-center/ui";
import { EmailPreviewFrame } from "@/components/superadmin/templates/email-preview-frame";
import { INVOICE_LOGO_KEY, getAppSetting } from "@/lib/app-settings";
import { loadCompanyBankDetails } from "@/lib/company-bank-details-store";
import { loadCompanyMailDefaults } from "@/lib/email-center/company-defaults";
import { db } from "@/lib/db";
import { loadEffectiveDocumentEmailTemplates } from "@/lib/document-email/settings-store";
import { getServerT } from "@/lib/i18n/server";
import { resolveInvoiceFooter } from "@/lib/resolve-invoice-footer";
import { COMPANY_PREVIEW_LOGO_SRC, buildCompanyDocumentMessagePreviews } from "@/lib/superadmin/document-template-preview";
import { getMessageTemplateGrants } from "@/lib/superadmin/message-template-grants";

/**
 * Company Admin email template management under Settings -> Email -> Templates.
 * Shows granted Branded Follow-up shells AND the editable Sales & Purchase document
 * email templates resolved from the centralized template management system.
 */
export async function EmailTemplatesSection({ tenantId }: { tenantId: string }) {
  const t = await getServerT();
  const [grantsRaw, docEmailTemplates, company, logo, bankDetails, mailDefaults] = await Promise.all([
    getMessageTemplateGrants(tenantId),
    loadEffectiveDocumentEmailTemplates(tenantId),
    db.company.findFirst({ where: { tenantId } }),
    getAppSetting(INVOICE_LOGO_KEY),
    loadCompanyBankDetails(tenantId).catch(() => ""),
    loadCompanyMailDefaults(tenantId).catch(() => null),
  ]);
  const grants = grantsRaw.filter((id) => id !== "document-whatsapp");

  const footer = await resolveInvoiceFooter(company);
  const previews =
    grants.length > 0
      ? await buildCompanyDocumentMessagePreviews(
          {
            name: company?.name || "",
            ntn: company?.ntn || "",
            strn: company?.strn || "",
            province: company?.province || "",
            address: footer.address,
            phone: footer.phone,
            landline: footer.landline,
          },
          grants,
          logo ? { companyLogoSrc: COMPANY_PREVIEW_LOGO_SRC } : undefined,
        )
      : null;

  const brandedTemplates = previews
    ? ([
        {
          id: "document-followup",
          title: t("emailSuper.templates.followup.name"),
          html: previews.emailPreviewHtml,
          subject: previews.emailPreviewSubject,
        },
        {
          id: "document-followup-isp",
          title: t("emailSuper.templates.isp.name"),
          html: previews.ispEmailPreviewHtml,
          subject: previews.ispEmailPreviewSubject,
        },
      ] as const).filter((template) => grants.includes(template.id) && template.html)
    : [];

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <CompanyDocumentEmailTemplatesEditor
        initialTemplates={docEmailTemplates}
        companyName={company?.name || ""}
        bankDetails={bankDetails}
        signature={mailDefaults?.signature ?? ""}
      />

      {brandedTemplates.length > 0 ? (
        <div className="grid min-w-0 items-start gap-5 xl:grid-cols-2">
          {brandedTemplates.map((template) => (
            <EmailSectionCard key={template.id} title={template.title}>
              <div className="min-w-0 space-y-4">
                <p className="break-words rounded-xl bg-[var(--color-field)] px-3 py-2 text-sm">
                  <span className="font-medium">{t("companyMessageTemplates.subjectLabel")}: </span>
                  {template.subject}
                </p>
                <EmailPreviewFrame html={template.html!} title={template.title} companyLogoSrc={logo} />
              </div>
            </EmailSectionCard>
          ))}
        </div>
      ) : null}
    </div>
  );
}
