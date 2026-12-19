import type { CompanyValues } from "@/lib/company-settings-validation";
import type { CompanyBankAccount } from "@/lib/company-bank-accounts";
import type { MessageTemplateGrantId } from "@/lib/superadmin/message-template-grants";
import type { FinancialYear } from "@/types/database";
import type { CompanyWhatsAppView } from "@/lib/whatsapp/company-connection-rules";
import type { SalesFeedSettings } from "@/lib/collections/sales-feed";
import type { CompanyStorageSummary } from "@/lib/storage-quota/types";

export type CompanyMessageTemplatePreviews = {
  grants: MessageTemplateGrantId[];
  emailPreviewHtml?: string;
  emailPreviewSubject?: string;
  ispEmailPreviewHtml?: string;
  ispEmailPreviewSubject?: string;
  whatsAppBody?: string;
  /** Print logo, once. Preview HTML uses a placeholder src instead of embedding it twice. */
  companyLogoSrc?: string | null;
};

export type CompanyWorkspaceAccess = {
  companyView: boolean; companyUpdate: boolean; financialYearView: boolean; financialYearUpdate: boolean;
  documentsView: boolean; printFormatsView: boolean; fbrView: boolean;
  collectionsView: boolean; collectionsUpdate: boolean;
  storageView?: boolean;
};
export type CompanyWorkspaceData = {
  tenantId: string;
  companyName: string;
  /** Uploaded company logo (data URL), also shown in the sidebar header. */
  logoUrl: string | null;
  company: CompanyValues | null;
  bankAccounts: CompanyBankAccount[];
  years: FinancialYear[];
  access: CompanyWorkspaceAccess;
  messageTemplates: CompanyMessageTemplatePreviews | null;
  whatsapp: CompanyWhatsAppView | null;
  /** Which sales documents feed Collections. Null when the user cannot view Collections settings. */
  collectionsFeed: SalesFeedSettings | null;
  /** Company storage usage & quota summary (company admins only). */
  storage?: CompanyStorageSummary | null;
};
