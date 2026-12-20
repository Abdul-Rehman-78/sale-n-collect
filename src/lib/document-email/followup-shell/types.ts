import type { DocumentEmailBrandId } from "@/lib/document-email/followup-shell/theme";
import type { TemplateContext } from "@/lib/document-email/types";
import type { SendMailAttachment } from "@/lib/email/company-mail";

export type DocumentFollowupFooterSnapshot = {
  name: string;
  ntn: string;
  strn?: string;
  address: string;
  province: string;
  phone: string;
  landline?: string;
  /** Raw PNG/JPG/WebP bytes for this send only (not SVG). */
  logoBytes?: Buffer | null;
};

export type BuildDocumentFollowupEmailPackageInput = {
  mode: "html" | "plain";
  subject: string;
  /** HTML middle fragment (html mode). */
  middleHtml?: string;
  /** Plain body (plain mode). */
  bodyText?: string;
  mergeContext: TemplateContext;
  footer: DocumentFollowupFooterSnapshot;
  /** Optional logo for this send (overrides footer.logoBytes). Raw bytes or PNG/JPG/WebP data URL. */
  logoOverrideBytes?: Buffer | string | null;
  /** Hidden inbox preheader; defaults to trimmed subject when omitted. */
  preheader?: string;
  /** Header shell. Defaults to the Amekit Sales and Collect follow-up card. */
  brand?: DocumentEmailBrandId;
};

export type DocumentFollowupEmailPackage = {
  subject: string;
  html: string;
  text: string;
  attachments: SendMailAttachment[];
};

export type BuildDocumentFollowupPreviewInput = {
  subject: string;
  middleHtml: string;
  mergeContext: TemplateContext;
  footer: DocumentFollowupFooterSnapshot;
  logoOverrideBytes?: Buffer | string | null;
  /** When set, preview HTML uses this src instead of inlining logo bytes. */
  companyLogoSrc?: string | null;
  preheader?: string;
  brand?: DocumentEmailBrandId;
};
