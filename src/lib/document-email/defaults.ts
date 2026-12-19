import type { DocumentEmailDocType, DocumentEmailTemplate } from "@/lib/document-email/types";

const SALE_INVOICE_SUBJECT = "Invoice {{invoice_number}} – {{total_amount}}";

const SALE_INVOICE_BODY = `Dear {{party_name}},

Please find attached invoice {{invoice_number}} dated {{doc_date}} for {{total_amount}}.

Payment is due by {{due_date}}.

{{bank_details}}

{{signature}}`;

function tpl(
  documentType: DocumentEmailDocType,
  subject: string,
  body: string
): DocumentEmailTemplate {
  return {
    id: `default-${documentType}`,
    documentType,
    subject,
    bodyHtml: body.replace(/\n/g, "<br />\n"),
    bodyText: body,
  };
}

export const DEFAULT_EMAIL_TEMPLATES: DocumentEmailTemplate[] = [
  tpl("sale_invoice", SALE_INVOICE_SUBJECT, SALE_INVOICE_BODY),
  tpl(
    "sale_invoice_nontax",
    SALE_INVOICE_SUBJECT,
    SALE_INVOICE_BODY
  ),
  tpl(
    "purchase_order",
    "Purchase Order {{doc_number}} – {{company_name}}",
    `Dear {{party_name}},\n\nPlease find attached Purchase Order {{doc_number}} dated {{doc_date}} for {{currency}} {{total_amount}}.\n\nKindly confirm acceptance and delivery as per the agreed terms.\n\n{{items_table}}\n\n{{signature}}`
  ),
  tpl(
    "delivery_challan",
    "Delivery Challan {{doc_number}} – goods dispatched",
    `Dear {{party_name}},\n\nPlease find attached Delivery Challan {{doc_number}} dated {{doc_date}}.\n\nKindly acknowledge receipt of the goods listed below.\n\n{{items_table}}\n\n{{signature}}`
  ),
  tpl(
    "payment_reminder",
    "Payment reminder: Invoice {{invoice_number}} – {{currency}} {{amount_due}} due {{due_date}}",
    `Dear {{party_name}},\n\nThis is a courteous reminder that Invoice {{invoice_number}} dated {{doc_date}} for {{currency}} {{amount_due}} remains outstanding. The due date is {{due_date}}.\n\nPlease arrange payment at your earliest convenience.\n\n{{bank_details}}\n\n{{signature}}`
  ),
  tpl(
    "payment_receipt",
    "Payment received – {{currency}} {{total_amount}}",
    `Dear {{party_name}},\n\nThank you for your payment of {{currency}} {{total_amount}} against Invoice {{invoice_number}}.\n\n{{signature}}`
  ),
  tpl(
    "credit_note",
    "Credit Note {{doc_number}} – {{company_name}}",
    `Dear {{party_name}},\n\nPlease find attached Credit Note {{doc_number}} dated {{doc_date}} for {{currency}} {{total_amount}}.\n\n{{items_table}}\n\n{{signature}}`
  ),
  tpl(
    "debit_note",
    "Debit Note {{doc_number}} – {{company_name}}",
    `Dear {{party_name}},\n\nPlease find attached Debit Note {{doc_number}} dated {{doc_date}} for {{currency}} {{total_amount}}.\n\n{{items_table}}\n\n{{signature}}`
  ),
  tpl(
    "sale_quotation",
    "Quotation {{doc_number}} – {{company_name}}",
    `Dear {{party_name}},\n\nPlease find attached Quotation {{doc_number}} dated {{doc_date}} for {{currency}} {{total_amount}}.\n\n{{items_table}}\n\n{{signature}}`
  ),
  tpl(
    "sale_order",
    "Sale Order {{doc_number}} – {{company_name}}",
    `Dear {{party_name}},\n\nPlease find attached Sale Order {{doc_number}} dated {{doc_date}} for {{currency}} {{total_amount}}.\n\n{{items_table}}\n\n{{signature}}`
  ),
  tpl(
    "purchase_invoice",
    "Purchase Invoice {{doc_number}} – {{company_name}}",
    `Dear {{party_name}},\n\nPlease find attached Purchase Invoice {{doc_number}} dated {{doc_date}} for {{currency}} {{total_amount}}.\n\nKindly confirm acceptance and delivery as per the agreed terms.\n\n{{items_table}}\n\n{{signature}}`
  ),
];

export function defaultTemplateFor(documentType: DocumentEmailDocType): DocumentEmailTemplate {
  return (
    DEFAULT_EMAIL_TEMPLATES.find((t) => t.documentType === documentType) ??
    DEFAULT_EMAIL_TEMPLATES[0]
  );
}
