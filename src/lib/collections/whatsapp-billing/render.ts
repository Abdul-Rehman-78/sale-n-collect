import { documentPdfTemplatePreviewBody } from "@/lib/whatsapp/templates";
import { STANDARD_INVOICE_TEMPLATE_ID } from "@/lib/invoice-templates/registry";
import { BACKUP_BILL_TEMPLATE_ID, RENTAL_BILL_TEMPLATE_ID, UTILITY_BILL_TEMPLATE_ID } from "@/lib/invoice-templates/utility-bill/config";

export const BILLING_PLACEHOLDERS = [
  "party_name",
  "invoice_no",
  "amount",
  "balance",
  "due_date",
  "days_overdue",
  "company_name",
  "payment_instructions",
] as const;

export type BillingPlaceholder = (typeof BILLING_PLACEHOLDERS)[number];

export type BillingTemplateVars = Record<BillingPlaceholder, string>;

const PLACEHOLDER_SET = new Set<string>(BILLING_PLACEHOLDERS);

/** Meta rejects empty parameters and newlines. Keep each variable on one line. */
export function billingParameterText(value: string | null | undefined, fallback = "-"): string {
  const text = (value ?? "").replace(/\s+/g, " ").trim().slice(0, 900);
  return text || fallback;
}

export function placeholdersInBody(body: string): BillingPlaceholder[] {
  const out: BillingPlaceholder[] = [];
  const re = /\{\{?\s*([a-z_]+)\s*\}?\}/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(body))) {
    const key = match[1];
    if (!PLACEHOLDER_SET.has(key)) continue;
    if (!out.includes(key as BillingPlaceholder)) out.push(key as BillingPlaceholder);
  }
  return out;
}

export function parseVariableKeys(raw: string, body: string): BillingPlaceholder[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      const keys = parsed.filter(
        (key): key is BillingPlaceholder => typeof key === "string" && PLACEHOLDER_SET.has(key),
      );
      if (keys.length) return keys;
    }
  } catch {
    // Fall through to the placeholders written in the body.
  }
  return placeholdersInBody(body);
}

/** Readable preview. Supports both `{key}` and `{{key}}` tokens; unknown tokens stay visible so a typo is obvious. */
export function renderBillingTemplate(body: string, vars: Partial<BillingTemplateVars>): string {
  return body.replace(/\{\{?\s*([a-z_]+)\s*\}?\}/g, (full, key: string) => {
    if (!PLACEHOLDER_SET.has(key)) return full;
    const value = vars[key as BillingPlaceholder];
    return value == null || value === "" ? full : value;
  });
}

/** Values for Meta body {{1}}, {{2}}, … in the saved variable order. */
export function templateParameterValues(
  variableKeys: readonly string[],
  vars: Partial<BillingTemplateVars>,
): string[] {
  return variableKeys.map((key) =>
    billingParameterText(PLACEHOLDER_SET.has(key) ? vars[key as BillingPlaceholder] : undefined),
  );
}

export const SAMPLE_BILLING_VARS: BillingTemplateVars = {
  party_name: "Al-Noor Traders",
  invoice_no: "RCV-2026-0001",
  amount: "PKR 150,000",
  balance: "PKR 150,000",
  due_date: "22/10/2026",
  days_overdue: "5",
  company_name: "Amekit Sales and Collect Traders",
  payment_instructions: "Please pay and share the receipt.",
};

export type DefaultBillingTemplate = {
  name: string;
  metaTemplateName: string;
  body: string;
  variableKeys: BillingPlaceholder[];
  paymentInstructions: string;
};

/** Names Meta used before billing sends moved to erp_party_document. */
export const LEGACY_BILLING_META_TEMPLATES = [
  "jadeedx_billing_friendly",
  "jadeedx_billing_overdue",
  "jadeedx_billing_final",
] as const;

export const BILLING_PARTY_TEMPLATE_NAME = "erp_party_document";
export const BILLING_FIRST_NOTICE_TEMPLATE_NAME = "erp_party_document_first_notice";
export const BILLING_FIRST_NOTICE_NAME = "First Notice";
/** The invoice-PDF message (erp_document_pdf): the invoice total and the attached PDF, no balance or due date. */
export const BILLING_INVOICE_PDF_NAME = "Invoice PDF";
export const BILLING_INVOICE_PDF_TEMPLATE_NAME = "erp_document_pdf";
/** Team alert when the AI assistant hands a customer chat to a person. Listed on the Message templates tab. */
export const BILLING_AI_HANDOFF_NAME = "erp_ai_handoff";
/**
 * Central catalog template (`PlatformTemplate.id`) that must be granted to the company before a WhatsApp notice
 * is offered or sent. Covers the billing notices and the Document notice used for invoice sends. Friendly
 * reminder, Overdue notice and Document notice all use erp_party_document.
 */
export const WHATSAPP_NOTICE_CATALOG_IDS: Record<string, string> = {
  "Document notice": "wa_party_document",
  "Friendly reminder": "wa_party_document",
  "Overdue notice": "wa_party_document",
  [BILLING_FIRST_NOTICE_NAME]: "wa_party_document_first_notice",
  [BILLING_INVOICE_PDF_NAME]: "wa_document_pdf",
  [BILLING_AI_HANDOFF_NAME]: "wa_ai_handoff",
};
export const BILLING_COLLECTION_LABEL = "Collection invoice";
export const BILLING_STATEMENT_LABEL = "Payment request";

/** Document name for the Sales bill structures. The invoice number follows it in the message. */
const BILLING_BILL_LABELS: Record<string, string> = {
  sales_standard: "Sales invoice",
  sales_electricity: "Electricity bill",
  sales_rental: "Monthly rental bill",
  sales_backup: "Backup generation bill",
};

/** The bill's own name for a Sales structure id, or null for any other structure. */
export function billingBillLabel(structureId: string | null | undefined): string | null {
  return (structureId && BILLING_BILL_LABELS[structureId]) || null;
}

/** Sales bill structure for each source sale document's invoice template. */
const SALES_STRUCTURE_BY_SOURCE_TEMPLATE: Record<string, string> = {
  [STANDARD_INVOICE_TEMPLATE_ID]: "sales_standard",
  [UTILITY_BILL_TEMPLATE_ID]: "sales_electricity",
  [RENTAL_BILL_TEMPLATE_ID]: "sales_rental",
  [BACKUP_BILL_TEMPLATE_ID]: "sales_backup",
};

/** The Sales bill structure for a sale whose invoice template is given, or null. */
export function billingStructureForSourceTemplate(invoiceTemplateId: string | null | undefined): string | null {
  return (invoiceTemplateId && SALES_STRUCTURE_BY_SOURCE_TEMPLATE[invoiceTemplateId]) || null;
}

/** The document name for a sale whose invoice template is given (Sales invoice, Monthly rental bill, ...), or null. */
export function billingLabelForSourceTemplate(invoiceTemplateId: string | null | undefined): string | null {
  return billingBillLabel(billingStructureForSourceTemplate(invoiceTemplateId));
}

/** Document name in the invoice-PDF message: the bill's name for Sales bills, else "Collection invoice". */
export function billingInvoiceLabel(structureId: string | null | undefined): string {
  return billingBillLabel(structureId) ?? BILLING_COLLECTION_LABEL;
}

/** Fill the approved Meta body. Unknown tokens stay visible. */
export function fillApprovedBillingBody(body: string, values: Record<string, string>): string {
  return body.replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (full, key: string) =>
    values[key] == null || values[key] === "" ? full : values[key],
  );
}

/** Friendly reminder and Overdue notice share erp_party_document. First Notice is its own template. */
export function billingNoticeType(name: string): string | null {
  const normalized = name.trim().toLowerCase();
  if (normalized === "friendly reminder") return "Friendly reminder";
  if (normalized === "first notice") return BILLING_FIRST_NOTICE_NAME;
  if (normalized === "overdue notice") return "Overdue notice";
  if (normalized === "invoice pdf") return BILLING_INVOICE_PDF_NAME;
  return null;
}

export function isBillingInvoicePdf(name: string): boolean {
  return billingNoticeType(name) === BILLING_INVOICE_PDF_NAME;
}

export function isBillingFirstNotice(name: string): boolean {
  return billingNoticeType(name) === BILLING_FIRST_NOTICE_NAME;
}

const BILLING_NOTICE_ORDER = [
  BILLING_FIRST_NOTICE_NAME,
  "Friendly reminder",
  "Overdue notice",
  BILLING_INVOICE_PDF_NAME,
] as const;

/** First Notice, Friendly reminder, Overdue notice, then Invoice PDF. Unknown names stay after those. */
export function compareBillingNotices(left: string, right: string): number {
  const rank = (name: string) => {
    const notice = billingNoticeType(name) ?? name;
    const index = BILLING_NOTICE_ORDER.indexOf(notice as (typeof BILLING_NOTICE_ORDER)[number]);
    return index === -1 ? BILLING_NOTICE_ORDER.length : index;
  };
  return rank(left) - rank(right);
}

export const DEFAULT_BILLING_TEMPLATES: readonly DefaultBillingTemplate[] = [
  {
    name: BILLING_FIRST_NOTICE_NAME,
    metaTemplateName: BILLING_FIRST_NOTICE_TEMPLATE_NAME,
    body: "Notice from {company_name} for {party_name}. Invoice {invoice_no} balance {balance} was due {due_date} and is {days_overdue} days overdue. {payment_instructions}",
    variableKeys: [
      "company_name",
      "party_name",
      "invoice_no",
      "balance",
      "due_date",
      "days_overdue",
      "payment_instructions",
    ],
    paymentInstructions: "Please pay today and share the receipt.",
  },
  {
    name: "Friendly reminder",
    metaTemplateName: BILLING_PARTY_TEMPLATE_NAME,
    body: "Hello {party_name}, invoice {invoice_no} has a balance of {balance} due on {due_date}. {payment_instructions}",
    variableKeys: ["party_name", "invoice_no", "balance", "due_date", "payment_instructions"],
    paymentInstructions: "Please pay and share the receipt.",
  },
  {
    name: "Overdue notice",
    metaTemplateName: BILLING_PARTY_TEMPLATE_NAME,
    body: "Hello {party_name}, invoice {invoice_no} is {days_overdue} days overdue. Balance due {balance}. {payment_instructions}",
    variableKeys: ["party_name", "invoice_no", "days_overdue", "balance", "payment_instructions"],
    paymentInstructions: "Please pay and share the receipt.",
  },
  {
    name: BILLING_INVOICE_PDF_NAME,
    metaTemplateName: BILLING_INVOICE_PDF_TEMPLATE_NAME,
    body: documentPdfTemplatePreviewBody(),
    variableKeys: [],
    paymentInstructions: "",
  },
];
