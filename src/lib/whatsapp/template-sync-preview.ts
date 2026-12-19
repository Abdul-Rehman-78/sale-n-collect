import type { MetaTemplateApproval, TemplatePreview, WhatsAppButtonPreview } from "@/lib/superadmin/template-catalog-list";
import type { SyncedMetaTemplate } from "@/lib/whatsapp/template-sync-types";

export function syncedTemplateApproval(item: SyncedMetaTemplate): MetaTemplateApproval {
  const status = item.status.toUpperCase();
  return { state: status === "APPROVED" ? "approved" : ["REJECTED", "FAILED", "PAUSED", "DISABLED"].includes(status) ? "rejected" : "pending", rawStatus: item.status, language: item.language };
}

export function syncedTemplatePreview(item: SyncedMetaTemplate, businessName: string): TemplatePreview {
  const header = item.components.find((component) => component.type.toUpperCase() === "HEADER");
  const body = item.components.find((component) => component.type.toUpperCase() === "BODY");
  const footer = item.components.find((component) => component.type.toUpperCase() === "FOOTER");
  const block = item.components.find((component) => component.type.toUpperCase() === "BUTTONS");
  const buttons: WhatsAppButtonPreview[] = (block?.buttons ?? []).map((button) => {
    const type = button.type.toUpperCase();
    const kind = type === "OTP" && button.otp_type?.toUpperCase() === "COPY_CODE" ? "copy_code" : type === "URL" ? "url" : type === "PHONE_NUMBER" ? "phone" : type === "QUICK_REPLY" ? "quick_reply" : "other";
    return { kind, label: button.text || button.type, value: button.url || button.phone_number || "" };
  });
  const unsupportedComponents = item.components.map(component => component.type.toUpperCase()).filter(type => !["HEADER", "BODY", "FOOTER", "BUTTONS"].includes(type));
  return { channel: "whatsapp", templateName: item.name, bodyText: body?.text ?? "", buttons, bodySource: "meta", metaApproval: syncedTemplateApproval(item), headerText: header?.text, headerFormat: header?.format, footerText: footer?.text, businessName, unsupportedComponents };
}
