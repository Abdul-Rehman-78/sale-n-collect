export type DocumentEmailDocType =
  | "sale_invoice"
  | "sale_invoice_nontax"
  | "sale_quotation"
  | "sale_order"
  | "delivery_challan"
  | "purchase_order"
  | "purchase_invoice"
  | "credit_note"
  | "debit_note"
  | "payment_receipt"
  | "payment_reminder";

export type DocumentEmailStatus =
  | "queued"
  | "sent"
  | "failed"
  | "skipped"
  | "opened";

export type EmailAutomationTrigger =
  | "manual_only"
  | "on_create"
  | "on_approval"
  | "on_post"
  | "on_fbr_fiscalized";

export type TenantEmailSettings = {
  senderName: string;
  senderEmail: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUsername: string;
  /** Encrypted at rest; never sent to client */
  smtpPasswordEnc?: string;
  replyTo: string;
  defaultCc: string;
  defaultBcc: string;
  signature: string;
  bankDetails: string;
  useResendApi: boolean;
};

export type EmailAutomationRule = {
  documentType: DocumentEmailDocType;
  trigger: EmailAutomationTrigger;
  enabled: boolean;
  remindersEnabled: boolean;
  daysBeforeDue: number;
  daysAfterDueEvery: number;
  maxReminders: number;
};

export type DocumentEmailTemplate = {
  id: string;
  documentType: DocumentEmailDocType;
  subject: string;
  bodyHtml: string;
  bodyText: string;
};

export type TemplateContext = Record<string, string>;
