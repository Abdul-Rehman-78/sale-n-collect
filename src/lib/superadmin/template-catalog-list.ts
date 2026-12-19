/**
 * Client-safe list of superadmin message templates. No server imports here, so client
 * components can render the template list and forms.
 */

export type TemplateChannel = "email" | "whatsapp" | "invoice";

export const TEMPLATE_CATALOG = [
  // Email — Platform & Auth
  { id: "email_signup_otp", channel: "email", group: "Sign up", label: "Verification code" },
  { id: "email_invitation", channel: "email", group: "Team", label: "Team invitation" },
  { id: "email_password_reset_otp", channel: "email", group: "Password", label: "Password reset code" },
  { id: "email_password_changed", channel: "email", group: "Password", label: "Password updated" },
  { id: "email_welcome", channel: "email", group: "Onboarding", label: "Welcome (active)" },
  { id: "email_welcome_pending", channel: "email", group: "Onboarding", label: "Welcome (pending approval)" },
  // Email — Branded Follow-up Shells
  { id: "email_document_followup", channel: "email", group: "Branded Shells", label: "Document follow-up (branded)" },
  { id: "email_document_followup_isp", channel: "email", group: "Branded Shells", label: "ISP Engineering email" },
  // Email — Sales, Purchases & Collections Document Defaults
  { id: "doc_email_sale_invoice", channel: "email", group: "Sales & Purchases", label: "Sale Invoice (Tax)" },
  { id: "doc_email_sale_invoice_nontax", channel: "email", group: "Sales & Purchases", label: "Sale Invoice (Non-Tax)" },
  { id: "doc_email_bill_electricity", channel: "email", group: "Lake City bills", label: "Electricity bill (Lake City)" },
  { id: "doc_email_bill_rental", channel: "email", group: "Lake City bills", label: "Rental bill (Lake City)" },
  { id: "doc_email_sale_quotation", channel: "email", group: "Sales & Purchases", label: "Sale Quotation" },
  { id: "doc_email_sale_order", channel: "email", group: "Sales & Purchases", label: "Sale Order" },
  { id: "doc_email_delivery_challan", channel: "email", group: "Sales & Purchases", label: "Delivery Challan" },
  { id: "doc_email_credit_note", channel: "email", group: "Sales & Purchases", label: "Credit Note" },
  { id: "doc_email_debit_note", channel: "email", group: "Sales & Purchases", label: "Debit Note" },
  { id: "doc_email_payment_reminder", channel: "email", group: "Sales & Purchases", label: "Payment Reminder" },
  { id: "doc_email_payment_receipt", channel: "email", group: "Sales & Purchases", label: "Payment Receipt" },
  { id: "doc_email_purchase_order", channel: "email", group: "Sales & Purchases", label: "Purchase Order" },
  { id: "doc_email_purchase_invoice", channel: "email", group: "Sales & Purchases", label: "Purchase Invoice" },
  { id: "col_email_first_notice", channel: "email", group: "Collections", label: "First Notice (Collections)" },
  { id: "col_email_friendly_reminder", channel: "email", group: "Collections", label: "Friendly Reminder (Collections)" },
  { id: "col_email_overdue_notice", channel: "email", group: "Collections", label: "Overdue Notice (Collections)" },
  { id: "col_email_final_notice", channel: "email", group: "Collections", label: "Final Notice (Collections)" },
  { id: "col_email_invoice_dispatch", channel: "email", group: "Collections", label: "Collections Invoice Dispatch Email" },
  // WhatsApp
  { id: "wa_signup_otp", channel: "whatsapp", group: "Sign up", label: "salesflow_auth (signup)" },
  { id: "wa_invite", channel: "whatsapp", group: "Team", label: "jadeedx_invite" },
  { id: "wa_password_reset_otp", channel: "whatsapp", group: "Password", label: "salesflow_auth (reset)" },
  { id: "wa_password_changed", channel: "whatsapp", group: "Password", label: "erp_password_changed" },
  { id: "wa_welcome", channel: "whatsapp", group: "Onboarding", label: "erp_welcome" },
  { id: "wa_document_pdf", channel: "whatsapp", group: "Documents", label: "erp_document_pdf" },
  { id: "wa_party_document", channel: "whatsapp", group: "Documents", label: "erp_party_document" },
  { id: "wa_party_document_first_notice", channel: "whatsapp", group: "Documents", label: "erp_party_document_first_notice" },
  { id: "wa_payment_thanks_partial", channel: "whatsapp", group: "Documents", label: "erp_payment_thanks_partial" },
  { id: "wa_payment_thanks", channel: "whatsapp", group: "Documents", label: "erp_payment_thanks" },
  { id: "wa_payment_thanks_ur", channel: "whatsapp", group: "Documents", label: "erp_payment_thanks (Urdu)" },
  { id: "wa_payment_thanks_partial_ur", channel: "whatsapp", group: "Documents", label: "erp_payment_thanks_partial (Urdu)" },
  { id: "wa_ai_handoff", channel: "whatsapp", group: "Team", label: "erp_ai_handoff" },
  { id: "wa_fiscalize_review_requested", channel: "whatsapp", group: "Sales", label: "erp_fiscalize_review_requested" },
  { id: "wa_fiscalize_review_decided", channel: "whatsapp", group: "Sales", label: "erp_fiscalize_review_decided" },
  { id: "col_wa_invoice_dispatch", channel: "whatsapp", group: "Collections", label: "Collections Invoice WhatsApp Dispatch" },
  // Invoice & Print Formats
  { id: "inv_fbr_tax_standard", channel: "invoice", group: "Sales Invoices", label: "Standard FBR Tax Invoice" },
  { id: "inv_fbr_rental_bill", channel: "invoice", group: "Sales Invoices", label: "Monthly Rental Bill" },
  { id: "inv_fbr_backup_generation_bill", channel: "invoice", group: "Sales Invoices", label: "Backup Generation Bill" },
  { id: "inv_col_standard", channel: "invoice", group: "Collections Invoices", label: "Standard Tax Invoice (Collections)" },
  { id: "inv_col_payment_request", channel: "invoice", group: "Collections Invoices", label: "Payment Request (Collections)" },
  { id: "inv_col_statement", channel: "invoice", group: "Collections Invoices", label: "Consolidated Statement (Collections)" },
  { id: "inv_col_reminder", channel: "invoice", group: "Collections Invoices", label: "Reminder / Overdue Notice (Collections)" },
  { id: "inv_col_proforma", channel: "invoice", group: "Collections Invoices", label: "Proforma Invoice (Collections)" },
  { id: "inv_col_quotation", channel: "invoice", group: "Collections Invoices", label: "Fee Quotation / Estimate" },
  { id: "inv_col_claim", channel: "invoice", group: "Collections Invoices", label: "Employee / Individual Claim (Collections)" },
  { id: "inv_col_flyer_mab", channel: "invoice", group: "Collections Flyers", label: "MAB Tax & Corporate Consultants Flyer (Page 2)" },
  { id: "bank_stmt_lakecity_mall_hbl", channel: "invoice", group: "Bank Statements", label: "LAKECITY_MALL_HBL (HBL bank statement)" },
] as const;

export type TemplateId = (typeof TEMPLATE_CATALOG)[number]["id"];

/**
 * Catalog rows that stand for a translation of a Meta template under the same name. Rows not listed here use the
 * English version (or the first approved one).
 */
const CATALOG_TEMPLATE_LANGUAGE: Partial<Record<string, string>> = {
  wa_payment_thanks_ur: "ur",
  wa_payment_thanks_partial_ur: "ur",
};

export function catalogTemplateLanguage(id: string): string | undefined {
  return CATALOG_TEMPLATE_LANGUAGE[id];
}

export type TemplateSample = {
  name: string;
  companyName: string;
  role: "admin" | "staff";
};

export const DEFAULT_TEMPLATE_SAMPLE: TemplateSample = {
  name: "Moiz",
  companyName: "Acme Traders",
  role: "staff",
};

export type DocumentTemplateSample = {
  documentNumber: string;
  totalFormatted: string;
  partyOrCompanyName: string;
};

export const DEFAULT_DOCUMENT_TEMPLATE_SAMPLE: DocumentTemplateSample = {
  documentNumber: "SI-0024",
  totalFormatted: "PKR 1,250,000",
  partyOrCompanyName: "Acme Traders (Pvt.) Ltd.",
};

/** Templates whose test form uses document number, total, and party/company instead of name/company/role. */
export function templateUsesDocumentSample(id: TemplateId): boolean {
  return (
    id === "email_document_followup" ||
    id === "email_document_followup_isp" ||
    id === "wa_document_pdf" ||
    id === "col_wa_invoice_dispatch" ||
    id.startsWith("doc_email_") ||
    id.startsWith("col_email_") ||
    id.startsWith("inv_")
  );
}

export type TemplatePreviewSample = TemplateSample & Partial<DocumentTemplateSample>;

export function resolveDocumentTemplateSample(sample: TemplatePreviewSample): DocumentTemplateSample {
  return {
    documentNumber: sample.documentNumber?.trim() || DEFAULT_DOCUMENT_TEMPLATE_SAMPLE.documentNumber,
    totalFormatted: sample.totalFormatted?.trim() || DEFAULT_DOCUMENT_TEMPLATE_SAMPLE.totalFormatted,
    partyOrCompanyName: sample.partyOrCompanyName?.trim() || DEFAULT_DOCUMENT_TEMPLATE_SAMPLE.partyOrCompanyName,
  };
}

export type WhatsAppButtonPreview = { kind: "copy_code" | "url" | "phone" | "quick_reply" | "other"; label: string; value: string };

export type MetaTemplateApprovalState = "approved" | "pending" | "rejected" | "not_found" | "unconfigured";

export type MetaTemplateApproval = {
  state: MetaTemplateApprovalState;
  rawStatus?: string;
  language?: string;
};

export function metaApprovalBadgeLabel(state: MetaTemplateApprovalState): string {
  switch (state) {
    case "approved":
      return "Approved";
    case "pending":
      return "Pending";
    case "rejected":
      return "Rejected";
    case "not_found":
      return "Not in Meta";
    case "unconfigured":
      return "Not synced";
  }
}

export function metaApprovalDisplayLabel(approval: MetaTemplateApproval): string {
  const status = approval.rawStatus?.trim().toUpperCase();
  if (status && !["APPROVED", "PENDING", "REJECTED"].includes(status)) {
    const words = status.toLowerCase().replace(/_/g, " ");
    return words.charAt(0).toUpperCase() + words.slice(1);
  }
  return metaApprovalBadgeLabel(approval.state);
}

export type TemplatePreview =
  | { channel: "email"; subject: string; text: string; html: string }
  | {
      channel: "whatsapp";
      templateName: string;
      bodyText: string;
      buttons: WhatsAppButtonPreview[];
      /** `meta` when loaded from the WhatsApp Business API; `fallback` when WABA is not configured. */
      bodySource: "meta" | "fallback";
      metaApproval: MetaTemplateApproval;
      /** Sample PDF filename shown in the chat bubble for document-header templates. */
      documentFileName?: string;
      headerText?: string;
      headerFormat?: string;
      footerText?: string;
      businessName?: string;
      unsupportedComponents?: string[];
    }
  | {
      channel: "invoice";
      title: string;
      description: string;
      moduleLabel: string;
      html: string;
    };

export function channelOfTemplate(id: TemplateId): TemplateChannel {
  return TEMPLATE_CATALOG.find((t) => t.id === id)?.channel ?? "email";
}
