import { renderBillingTemplate, type BillingTemplateVars } from "@/lib/collections/whatsapp-billing/render";

export const EMAIL_TEMPLATE_PLACEHOLDERS = [
  "party_name",
  "invoice_no",
  "amount",
  "balance",
  "due_date",
  "days_overdue",
  "company_name",
] as const;

export const FIRST_NOTICE_TEMPLATE_NAME = "First notice";

export const DEFAULT_EMAIL_TEMPLATES: { name: string; subject: string; body: string; isDefault: boolean }[] = [
  // Same wording as the WhatsApp First Notice (WHATSAPP_PARTY_DOCUMENT_FIRST_NOTICE_BODY), using email placeholders.
  {
    name: FIRST_NOTICE_TEMPLATE_NAME,
    subject: "Invoice {invoice_no} from {company_name}",
    body: [
      "Respected {party_name},",
      "",
      "Assalam-o-Alaikum,",
      "",
      "It is to inform you that your Income Tax Return for this Tax Year has been successfully filed.",
      "",
      "We therefore attach herewith our invoice for Professional Services with the following details:",
      "",
      "Invoice Number: {invoice_no}",
      "Due date: {due_date}",
      "From: {company_name}",
      "",
      "The total is {amount}.",
      "Outstanding balance: {balance}.",
      "",
      "You are kindly requested to clear the outstanding amount at your earliest convenience by depositing cash at our office or transferring the amount to our designated bank account.",
      "",
      "We sincerely appreciate your trust in our services and look forward to your continued support and valuable referrals.",
      "",
      "Thanks & Regards,",
      "{company_name}",
    ].join("\n"),
    isDefault: true,
  },
  {
    name: "Friendly reminder",
    subject: "Payment reminder: invoice {invoice_no} from {company_name}",
    body: [
      "Dear {party_name},",
      "",
      "This is a friendly reminder that invoice {invoice_no} has an outstanding balance of {balance} (due {due_date}).",
      "The invoice is attached for your reference.",
      "",
      "If you have already paid, please ignore this message.",
      "",
      "Regards,",
      "{company_name}",
    ].join("\n"),
    isDefault: false,
  },
  {
    name: "Overdue notice",
    subject: "Overdue: invoice {invoice_no} - {balance} outstanding",
    body: [
      "Dear {party_name},",
      "",
      "Invoice {invoice_no} was due on {due_date} and is now {days_overdue} day(s) overdue. The outstanding balance is {balance}.",
      "Please arrange payment at your earliest convenience. The invoice is attached.",
      "",
      "Regards,",
      "{company_name}",
    ].join("\n"),
    isDefault: false,
  },
  {
    name: "Final notice",
    subject: "Final notice: invoice {invoice_no}",
    body: [
      "Dear {party_name},",
      "",
      "Despite earlier reminders, invoice {invoice_no} ({balance}) remains unpaid. Please settle this balance immediately or contact us if there is an issue.",
      "",
      "Regards,",
      "{company_name}",
    ].join("\n"),
    isDefault: false,
  },
];

export const SAMPLE_EMAIL_VARS: BillingTemplateVars = {
  party_name: "Ali Traders",
  invoice_no: "COL-0001",
  amount: "Rs 150,000",
  balance: "Rs 100,000",
  due_date: "10 Nov 2026",
  days_overdue: "5",
  company_name: "Your Company",
  payment_instructions: "",
};

export function renderEmailTemplate(text: string, vars: Partial<BillingTemplateVars>): string {
  return renderBillingTemplate(text, vars);
}

export function emailBodyToHtml(text: string): string {
  const escape = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return text
    .split("\n")
    .map((line) => (line.trim() ? `<p style="margin:0 0 10px">${escape(line)}</p>` : "<br />"))
    .join("");
}
