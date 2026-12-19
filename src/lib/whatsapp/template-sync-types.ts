import type { MetaTemplateApproval, TemplateId } from "@/lib/superadmin/template-catalog-list";

export type SyncedMetaComponent = {
  type: string;
  format?: string;
  text?: string;
  buttons?: Array<{ type: string; text?: string; otp_type?: string; url?: string; phone_number?: string }>;
};

export type SyncedMetaTemplate = {
  id: string;
  name: string;
  language: string;
  status: string;
  components: SyncedMetaComponent[];
};

export type WhatsAppTemplateSnapshot = {
  account: { source: "own" | "platform"; companyName: string | null; phone: string | null; wabaId: string | null; phoneNumberId: string | null };
  templates: SyncedMetaTemplate[];
  names: Partial<Record<TemplateId, string>>;
  approvals: Partial<Record<TemplateId, MetaTemplateApproval>>;
  syncedAt: string | null;
  error: string | null;
};

export type WhatsAppTemplateAccountOption = { tenantId: string; companyName: string; phone: string };

export type WhatsAppTemplateAccountLink = WhatsAppTemplateAccountOption & {
  wabaId: string;
  phoneNumberId: string;
  templateName: string;
  language: string;
};

export type WhatsAppTemplateAccountLinks = Partial<Record<TemplateId, WhatsAppTemplateAccountLink[]>>;
