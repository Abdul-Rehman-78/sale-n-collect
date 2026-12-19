import type { ReactNode } from "react";
import type { MessageKey } from "@/lib/i18n/message-keys";
import type { InboxReplyTemplateName } from "@/lib/whatsapp/inbox/types";

export const INBOX_TEMPLATE_TITLE_KEYS: Record<InboxReplyTemplateName, MessageKey> = {
  erp_payment_thanks: "inbox.templatePaymentFullTitle",
  erp_payment_thanks_partial: "inbox.templatePaymentPartialTitle",
  request_follow_up: "inbox.templateRequestTitle",
  waiting_for_details: "inbox.templateDetailsTitle",
  quote_follow_up: "inbox.templateQuoteTitle",
  support_follow_up: "inbox.templateSupportTitle",
  bank_account_details: "inbox.templateBankTitle",
};

const KNOWN_TEMPLATE_LABELS: Record<string, string> = {
  salesflow_auth: "Verification code",
  jadeedx_invite: "Team invitation",
  erp_password_changed: "Password changed",
  erp_welcome: "Welcome",
  erp_document_pdf: "Document delivery",
  erp_party_document: "Invoice or document notice",
  erp_party_document_first_notice: "First invoice reminder",
  erp_payment_thanks: "Payment thank you (fully settled)",
  erp_payment_thanks_partial: "Payment thank you (partially paid)",
  hello_world: "Hello",
};

export function getInboxTemplateLabel(
  name: string,
  t: (key: MessageKey) => string,
) {
  const titleKey = INBOX_TEMPLATE_TITLE_KEYS[name as InboxReplyTemplateName];
  if (titleKey) return t(titleKey);
  if (KNOWN_TEMPLATE_LABELS[name]) return KNOWN_TEMPLATE_LABELS[name];

  return name
    .replace(/[_-]+/g, " ")
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
    .replace(/\bErp\b/g, "ERP")
    .replace(/\bPdf\b/g, "PDF")
    .trim();
}

export function renderWhatsAppText(
  text: string,
  renderPlain?: (value: string) => ReactNode,
): ReactNode {
  const formattedPart = /(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~|```[\s\S]+?```)/g;
  const formatLeaf = (value: string) => (renderPlain ? renderPlain(value) : value);
  return text.split(formattedPart).map((part, index) => {
    if (part.startsWith("*") && part.endsWith("*")) {
      return <strong key={index} className="font-semibold">{formatLeaf(part.slice(1, -1))}</strong>;
    }
    if (part.startsWith("_") && part.endsWith("_")) {
      return <em key={index}>{formatLeaf(part.slice(1, -1))}</em>;
    }
    if (part.startsWith("~") && part.endsWith("~")) {
      return <s key={index}>{formatLeaf(part.slice(1, -1))}</s>;
    }
    if (part.startsWith("```") && part.endsWith("```")) {
      return <code key={index} className="rounded bg-black/5 px-1 py-0.5 font-mono text-[0.92em]">{formatLeaf(part.slice(3, -3))}</code>;
    }
    return <span key={index}>{formatLeaf(part)}</span>;
  });
}

/** Trims stray outer whitespace and collapses runs of blank lines so a bubble never shows empty space above or below its text. */
export function normalizeWhatsAppBody(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
