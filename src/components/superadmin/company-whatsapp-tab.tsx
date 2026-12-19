import { CompanyWhatsAppEditor } from "@/components/company/company-whatsapp-editor";
import { requireSuperadmin } from "@/lib/auth/session";
import { COMPANY_WHATSAPP_LABELS_EN } from "@/lib/whatsapp/company-whatsapp-copy";
import { loadCompanyWhatsAppView } from "@/lib/whatsapp/company-connection";

export async function CompanyWhatsAppTab({ tenantId }: { tenantId: string }) {
  await requireSuperadmin();
  const view = await loadCompanyWhatsAppView(tenantId, "superadmin");
  return (
    <CompanyWhatsAppEditor
      tenantId={tenantId}
      initial={view}
      labels={COMPANY_WHATSAPP_LABELS_EN}
      showOwnerSwitch
      cancelLabel="Cancel"
    />
  );
}
