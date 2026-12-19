"use client";

import { CompanyWhatsAppEditor } from "@/components/company/company-whatsapp-editor";
import { CompanyMessageTemplatesSection } from "@/components/company/company-message-templates-section";
import { useI18n } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n/message-keys";
import type { CompanyMessageTemplatePreviews } from "@/lib/company-workspace";
import { companyWhatsAppLabels } from "@/lib/whatsapp/company-whatsapp-copy";
import type { CompanyWhatsAppView } from "@/lib/whatsapp/company-connection-rules";

export function CompanyWhatsAppCard({
  tenantId,
  initial,
  messageTemplates,
  companyName,
}: {
  tenantId: string;
  initial: CompanyWhatsAppView;
  messageTemplates: CompanyMessageTemplatePreviews | null;
  companyName: string;
}) {
  const { t } = useI18n();
  const labels = companyWhatsAppLabels((key) => t(key as MessageKey));
  return (
    <CompanyWhatsAppEditor
      tenantId={tenantId}
      initial={initial}
      labels={labels}
      cancelLabel={t("company.cancel")}
      layout="tab"
      templates={messageTemplates ? <CompanyMessageTemplatesSection companyName={companyName} previews={messageTemplates} /> : null}
    />
  );
}
