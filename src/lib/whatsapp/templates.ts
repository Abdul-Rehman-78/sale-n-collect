/**
 * Pure builders for the Meta WhatsApp Cloud API template payloads used by Amekit Sales and Collect.
 * No network access and no logging here.
 */

export const WHATSAPP_TEMPLATE_LANGUAGE = "en";

export type WhatsAppTemplateKind =
  | "signup_otp"
  | "invite"
  | "password_reset_otp"
  | "password_changed"
  | "welcome"
  | "document_pdf"
  | "party_document"
  | "party_document_first_notice"
  | "ai_handoff"
  | "payment_thanks"
  | "payment_thanks_partial"
  | "fiscalize_review_requested"
  | "fiscalize_review_decided";

const DEFAULT_TEMPLATE_NAMES: Record<WhatsAppTemplateKind, string> = {
  signup_otp: "salesflow_auth",
  invite: "jadeedx_invite",
  password_reset_otp: "salesflow_auth",
  password_changed: "erp_password_changed",
  welcome: "erp_welcome",
  document_pdf: "erp_document_pdf",
  party_document: "erp_party_document",
  party_document_first_notice: "erp_party_document_first_notice",
  ai_handoff: "erp_ai_handoff",
  payment_thanks: "erp_payment_thanks",
  payment_thanks_partial: "erp_payment_thanks_partial",
  fiscalize_review_requested: "erp_fiscalize_review_requested",
  fiscalize_review_decided: "erp_fiscalize_review_decided",
};

const TEMPLATE_ENV_NAMES: Record<WhatsAppTemplateKind, string> = {
  signup_otp: "WHATSAPP_TEMPLATE_SIGNUP_OTP",
  invite: "WHATSAPP_TEMPLATE_INVITE",
  password_reset_otp: "WHATSAPP_TEMPLATE_PASSWORD_RESET_OTP",
  password_changed: "WHATSAPP_TEMPLATE_PASSWORD_CHANGED",
  welcome: "WHATSAPP_TEMPLATE_WELCOME",
  document_pdf: "WHATSAPP_TEMPLATE_DOCUMENT",
  party_document: "WHATSAPP_TEMPLATE_PARTY_DOCUMENT",
  party_document_first_notice: "WHATSAPP_TEMPLATE_PARTY_DOCUMENT_FIRST_NOTICE",
  ai_handoff: "WHATSAPP_TEMPLATE_AI_HANDOFF",
  payment_thanks: "WHATSAPP_TEMPLATE_PAYMENT_THANKS",
  payment_thanks_partial: "WHATSAPP_TEMPLATE_PAYMENT_THANKS_PARTIAL",
  fiscalize_review_requested: "WHATSAPP_TEMPLATE_FISCALIZE_REVIEW_REQUESTED",
  fiscalize_review_decided: "WHATSAPP_TEMPLATE_FISCALIZE_REVIEW_DECIDED",
};

/** Utility template body used when the team recipient's customer-care window is closed. */
export const WHATSAPP_AI_HANDOFF_BODY =
  "Client: {{customer_name}}\nAsked: {{handoff_reason}}\nOpen inbox: https://erp.salesandcollect.com/whatsapp/inbox";

export function aiHandoffTemplatePreviewBody(args: {
  contactName?: string;
  customerName?: string;
  reason?: string;
} = {}) {
  return WHATSAPP_AI_HANDOFF_BODY
    .replace("{{contact_name}}", args.contactName || "Contact")
    .replace("{{customer_name}}", args.customerName || "Customer")
    .replace("{{handoff_reason}}", args.reason || "Needs a human response");
}

/**
 * Meta utility template body (language en) for erp_document_pdf.
 * Named parameters — Meta's editor rejects positional {{1}} style.
 * Bold markers and line breaks match the approved template.
 * The period after {{company_name}} is in the template, so the company value must not end with a period.
 */
export const WHATSAPP_DOCUMENT_PDF_BODY =
  "Please see the attached *{{document_label}}* *{{document_number}}* \n\nFrom *{{company_name}}*. \n\nTotal: *{{total_amount}}*. \n\nThank you for your business.";

export const WHATSAPP_DOCUMENT_PDF_FOOTER = "Amekit Sales and Collect Document Delivery";

/** Body plus footer, the same join Meta uses when the template is rendered. */
export function documentPdfTemplatePreviewBody(): string {
  return `${WHATSAPP_DOCUMENT_PDF_BODY}\n\n${WHATSAPP_DOCUMENT_PDF_FOOTER}`;
}

export const DOCUMENT_PDF_PARAMETER_NAMES = {
  label: "document_label",
  number: "document_number",
  company: "company_name",
  total: "total_amount",
} as const;

export const DOCUMENT_PDF_PARAM_LIMITS = {
  label: 60,
  number: 40,
  company: 100,
  total: 40,
} as const;

/** Trim and cap document template body params (not the OTP 80-char sanitizer). */
export function capDocumentPdfParam(
  value: string | null | undefined,
  field: keyof typeof DOCUMENT_PDF_PARAM_LIMITS,
): string {
  const collapsed = (value ?? "").replace(/\s+/g, " ").trim();
  return collapsed.slice(0, DOCUMENT_PDF_PARAM_LIMITS[field]);
}

/** Drop one trailing period so "Ltd." plus the template's sentence period does not render as "Ltd..". */
export function documentPdfCompanyParam(value: string): string {
  return value.replace(/\.\s*$/, "");
}

export function documentPdfBodyParams(args: {
  label: string;
  documentNumber: string;
  companyName: string;
  totalFormatted: string;
}): { label: string; number: string; company: string; total: string } {
  return {
    label: capDocumentPdfParam(args.label, "label") || "Document",
    number: capDocumentPdfParam(args.documentNumber, "number") || "—",
    company: documentPdfCompanyParam(capDocumentPdfParam(args.companyName, "company") || "Company"),
    total: capDocumentPdfParam(args.totalFormatted, "total") || "PKR 0",
  };
}

/** Fill the canonical document template body. Preview and send share these values. */
export function fillDocumentPdfBody(args: {
  label: string;
  documentNumber: string;
  companyName: string;
  totalFormatted: string;
}): string {
  const params = documentPdfBodyParams(args);
  return WHATSAPP_DOCUMENT_PDF_BODY.replaceAll("{{document_label}}", params.label)
    .replaceAll("{{document_number}}", params.number)
    .replaceAll("{{company_name}}", params.company)
    .replaceAll("{{total_amount}}", params.total);
}

/** Fixed Meta body labels by document type (not user-editable). */
export const DOCUMENT_WHATSAPP_TYPE_LABELS: Record<string, string> = {
  sale_invoice: "Tax invoice",
  sale_invoice_nontax: "Non-tax invoice",
  sale_quotation: "Quotation",
  sale_order: "Sale order",
  delivery_challan: "Delivery challan",
  purchase_order: "Purchase order",
  purchase_invoice: "Purchase invoice",
};

export function documentWhatsAppTypeLabel(documentType: string): string | null {
  return DOCUMENT_WHATSAPP_TYPE_LABELS[documentType] ?? null;
}

/**
 * Utility template body (language en). Static words at both ends.
 * Meta rejects a body that starts or ends with a parameter.
 */
export const WHATSAPP_PARTY_DOCUMENT_BODY =
  "Hello {{party_name}}. This is your {{notice_type}}. Please find your {{document_label}} number {{document_number}} dated {{document_date}} from {{company_name}} attached to this message. The total is {{total_amount}}. The due date is {{due_date}}. The balance is {{balance_amount}}. Thank you for your business.";

/**
 * First billing reminder. Matches the approved Meta body for erp_party_document_first_notice.
 * No notice_type, due_date, or balance slot. Static words at both ends.
 */
export const WHATSAPP_PARTY_DOCUMENT_FIRST_NOTICE_BODY =
  "Respected *{{party_name}}.* \n\nAssalam-o-Alaikum,\n\nIt is to inform you that your Income Tax Return for this Tax Year has been successfully filed.\n\nWe therefore attach herewith our invoice for Professional Services with the following details:\n\n*{{document_label}}*  Number *{{document_number}}*\nDated *{{document_date}}*\nFrom *{{company_name}}*.\n\nThe total is *{{total_amount}}*. \n\nYou are kindly requested to clear the outstanding amount at your earliest convenience by depositing cash at our office or transferring the amount to our designated bank account.\n\nWe sincerely appreciate your trust in our services and look forward to your continued support and valuable referrals.\n\nThanks & Regards,";

/** Same template slot. The send sheet uses the document notice. Friendly and overdue reminders pass their labels. */
export const PARTY_DOCUMENT_NOTICE_TYPES = {
  document: "Document notice",
  friendly: "Friendly reminder",
  final: "Final notice",
  overdue: "Overdue notice",
} as const;

export type PartyDocumentNoticeType =
  (typeof PARTY_DOCUMENT_NOTICE_TYPES)[keyof typeof PARTY_DOCUMENT_NOTICE_TYPES];

export const PARTY_DOCUMENT_PARAMETER_NAMES = {
  party: "party_name",
  notice: "notice_type",
  label: "document_label",
  number: "document_number",
  date: "document_date",
  company: "company_name",
  total: "total_amount",
  due: "due_date",
  balance: "balance_amount",
} as const;

export const PARTY_DOCUMENT_PARAM_LIMITS = {
  party: 100,
  notice: 40,
  label: 60,
  number: 40,
  date: 40,
  company: 100,
  total: 40,
  due: 40,
  balance: 40,
} as const;

export const PARTY_DOCUMENT_UNAVAILABLE = "Not available";

export function capPartyDocumentParam(
  value: string | null | undefined,
  field: keyof typeof PARTY_DOCUMENT_PARAM_LIMITS,
): string {
  const collapsed = (value ?? "").replace(/\s+/g, " ").trim();
  return collapsed.slice(0, PARTY_DOCUMENT_PARAM_LIMITS[field]);
}

export type PartyDocumentMessageValues = {
  partyName: string;
  partyKind: "customer" | "vendor";
  /** Defaults to Document notice. Friendly reminder and Overdue notice fill notice_type on erp_party_document. */
  noticeType?: PartyDocumentNoticeType | string;
  documentLabel: string;
  documentNumber: string;
  documentDate: string;
  companyName: string;
  totalAmount: string;
  dueDate: string;
  balanceAmount: string;
};

export function partyDocumentMessageParams(args: PartyDocumentMessageValues) {
  const partyFallback = args.partyKind === "vendor" ? "Vendor" : "Customer";
  return {
    party: capPartyDocumentParam(args.partyName, "party") || partyFallback,
    notice: capPartyDocumentParam(args.noticeType, "notice") || PARTY_DOCUMENT_NOTICE_TYPES.document,
    label: capPartyDocumentParam(args.documentLabel, "label") || "Document",
    number: capPartyDocumentParam(args.documentNumber, "number") || "—",
    date: capPartyDocumentParam(args.documentDate, "date") || "—",
    company: documentPdfCompanyParam(capPartyDocumentParam(args.companyName, "company") || "Company"),
    total: capPartyDocumentParam(args.totalAmount, "total") || "PKR 0",
    due: capPartyDocumentParam(args.dueDate, "due") || PARTY_DOCUMENT_UNAVAILABLE,
    balance: capPartyDocumentParam(args.balanceAmount, "balance") || PARTY_DOCUMENT_UNAVAILABLE,
  };
}

export function fillPartyDocumentBody(args: PartyDocumentMessageValues): string {
  const params = partyDocumentMessageParams(args);
  return WHATSAPP_PARTY_DOCUMENT_BODY.replaceAll("{{party_name}}", params.party)
    .replaceAll("{{notice_type}}", params.notice)
    .replaceAll("{{document_label}}", params.label)
    .replaceAll("{{document_number}}", params.number)
    .replaceAll("{{document_date}}", params.date)
    .replaceAll("{{company_name}}", params.company)
    .replaceAll("{{total_amount}}", params.total)
    .replaceAll("{{due_date}}", params.due)
    .replaceAll("{{balance_amount}}", params.balance);
}

/** Fill the First Notice body. notice_type, due_date, and balance_amount are not part of this template. */
export function fillPartyDocumentFirstNoticeBody(args: PartyDocumentMessageValues): string {
  const params = partyDocumentMessageParams(args);
  return WHATSAPP_PARTY_DOCUMENT_FIRST_NOTICE_BODY.replaceAll("{{party_name}}", params.party)
    .replaceAll("{{document_label}}", params.label)
    .replaceAll("{{document_number}}", params.number)
    .replaceAll("{{document_date}}", params.date)
    .replaceAll("{{company_name}}", params.company)
    .replaceAll("{{total_amount}}", params.total);
}

const PARTY_DOCUMENT_FILLABLE = new Set<string>(Object.values(PARTY_DOCUMENT_PARAMETER_NAMES));

/** Named placeholders in the order they appear in an approved template body. */
export function partyDocumentPlaceholders(body: string): string[] {
  const names: string[] = [];
  for (const match of body.matchAll(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g)) {
    const name = match[1];
    if (name && !names.includes(name)) names.push(name);
  }
  return names;
}

/** A placeholder this send cannot fill, or null when every name maps to a party-document value. */
export function unsupportedPartyDocumentPlaceholder(body: string): string | null {
  return partyDocumentPlaceholders(body).find((name) => !PARTY_DOCUMENT_FILLABLE.has(name)) ?? null;
}

export function partyDocumentParameterText(values: PartyDocumentMessageValues): Record<string, string> {
  const params = partyDocumentMessageParams(values);
  const names = PARTY_DOCUMENT_PARAMETER_NAMES;
  return {
    [names.party]: params.party,
    [names.notice]: params.notice,
    [names.label]: params.label,
    [names.number]: params.number,
    [names.date]: params.date,
    [names.company]: params.company,
    [names.total]: params.total,
    [names.due]: params.due,
    [names.balance]: params.balance,
  };
}

export const MAX_TEMPLATE_TEXT_LENGTH = 80;

/** Resolve a template name from env, falling back to the Amekit Sales and Collect default. */
export function getWhatsAppTemplateName(
  kind: WhatsAppTemplateKind,
  env: Record<string, string | undefined> = process.env,
): string {
  const configured = env[TEMPLATE_ENV_NAMES[kind]]?.trim();
  return configured || DEFAULT_TEMPLATE_NAMES[kind];
}

/**
 * Meta rejects empty text parameters, newlines, and very long strings.
 * Collapse whitespace to one line, trim, cap length, and use the fallback when empty.
 */
export function sanitizeTemplateText(value: string | null | undefined, fallback: string): string {
  const collapsed = (value ?? "").replace(/\s+/g, " ").trim();
  const text = collapsed.slice(0, MAX_TEMPLATE_TEXT_LENGTH).trim();
  return text || fallback;
}

/** Meta `to` field: E.164 digits without the leading `+`. */
export function toMetaRecipient(e164: string): string {
  return e164.replace(/\D/g, "");
}

/** URL tokens are passed through untruncated (only trimmed) so the link stays valid. */
function tokenParam(token: string): string {
  return token.trim() || "invalid";
}

export function roleLabel(role: "admin" | "staff" | undefined): string {
  if (role === "admin") return "Admin";
  if (role === "staff") return "Staff";
  return "Team member";
}

export type WhatsAppTemplatePayload = {
  messaging_product: "whatsapp";
  to: string;
  type: "template";
  template: {
    name: string;
    language: { code: string };
    components: Array<Record<string, unknown>>;
  };
};

function buildPayload(
  to: string,
  name: string,
  components: Array<Record<string, unknown>>,
  language: string = WHATSAPP_TEMPLATE_LANGUAGE,
): WhatsAppTemplatePayload {
  return {
    messaging_product: "whatsapp",
    to: toMetaRecipient(to),
    type: "template",
    template: {
      name,
      language: { code: language },
      components,
    },
  };
}

/**
 * Authentication template (`salesflow_auth`).
 * The approved copy-code button is sent as a URL parameter holding the same code as the body.
 * A marketing `copy_code` / `coupon_code` button does not match this template (Meta 132018).
 */
export function buildSignupOtpPayload(args: {
  to: string;
  code: string;
  templateName: string;
}): WhatsAppTemplatePayload {
  return buildPayload(args.to, args.templateName, [
    {
      type: "body",
      parameters: [{ type: "text", text: args.code }],
    },
    {
      type: "button",
      sub_type: "url",
      index: "0",
      parameters: [{ type: "text", text: args.code }],
    },
  ]);
}

/** Utility template, named params. Button param `invite_token` is the token only. */
export function buildInvitePayload(args: {
  to: string;
  companyName: string;
  role?: "admin" | "staff";
  token: string;
  templateName: string;
}): WhatsAppTemplatePayload {
  return buildPayload(args.to, args.templateName, [
    {
      type: "body",
      parameters: [
        {
          type: "text",
          parameter_name: "company_name",
          text: sanitizeTemplateText(args.companyName, "your company"),
        },
        {
          type: "text",
          parameter_name: "role",
          text: roleLabel(args.role),
        },
      ],
    },
    {
      type: "button",
      sub_type: "url",
      index: "0",
      parameters: [
        {
          type: "text",
          parameter_name: "invite_token",
          text: tokenParam(args.token),
        },
      ],
    },
  ]);
}

/** Utility template, named body `user_name` and `company_name`. No button. */
export function buildPasswordChangedPayload(args: {
  to: string;
  name: string;
  companyName: string;
  templateName: string;
}): WhatsAppTemplatePayload {
  return buildPayload(args.to, args.templateName, [
    {
      type: "body",
      parameters: [
        {
          type: "text",
          parameter_name: "user_name",
          text: sanitizeTemplateText(args.name, "there"),
        },
        {
          type: "text",
          parameter_name: "company_name",
          text: sanitizeTemplateText(args.companyName, "your company"),
        },
      ],
    },
  ]);
}

/** Utility template, named body `user_name`, `company_name`, `next_step`. No button. */
export function buildWelcomePayload(args: {
  to: string;
  name: string;
  companyName: string;
  pendingApproval?: boolean;
  templateName: string;
}): WhatsAppTemplatePayload {
  const nextStep = args.pendingApproval
    ? "A Amekit Sales and Collect administrator will activate your account before you can sign in."
    : "You can sign in to Amekit Sales and Collect now.";
  return buildPayload(args.to, args.templateName, [
    {
      type: "body",
      parameters: [
        {
          type: "text",
          parameter_name: "user_name",
          text: sanitizeTemplateText(args.name, "there"),
        },
        {
          type: "text",
          parameter_name: "company_name",
          text: sanitizeTemplateText(args.companyName, "your company"),
        },
        { type: "text", parameter_name: "next_step", text: nextStep },
      ],
    },
  ]);
}

/** Utility template with a PDF document header and four named body parameters. */
export function buildDocumentPdfPayload(args: {
  to: string;
  templateName: string;
  mediaId: string;
  filename: string;
  label: string;
  documentNumber: string;
  companyName: string;
  totalFormatted: string;
}): WhatsAppTemplatePayload {
  const params = documentPdfBodyParams(args);
  return buildPayload(args.to, args.templateName, [
    {
      type: "header",
      parameters: [
        {
          type: "document",
          document: {
            id: args.mediaId,
            filename: args.filename,
          },
        },
      ],
    },
    {
      type: "body",
      parameters: [
        { type: "text", parameter_name: DOCUMENT_PDF_PARAMETER_NAMES.label, text: params.label },
        { type: "text", parameter_name: DOCUMENT_PDF_PARAMETER_NAMES.number, text: params.number },
        { type: "text", parameter_name: DOCUMENT_PDF_PARAMETER_NAMES.company, text: params.company },
        { type: "text", parameter_name: DOCUMENT_PDF_PARAMETER_NAMES.total, text: params.total },
      ],
    },
  ]);
}

/** Utility template with a PDF header and the party-document body parameters. */
export function buildPartyDocumentPayload(args: {
  to: string;
  templateName: string;
  mediaId: string;
  filename: string;
  values: PartyDocumentMessageValues;
}): WhatsAppTemplatePayload {
  const params = partyDocumentMessageParams(args.values);
  const names = PARTY_DOCUMENT_PARAMETER_NAMES;
  return buildPayload(args.to, args.templateName, [
    {
      type: "header",
      parameters: [
        {
          type: "document",
          document: { id: args.mediaId, filename: args.filename },
        },
      ],
    },
    {
      type: "body",
      parameters: [
        { type: "text", parameter_name: names.party, text: params.party },
        { type: "text", parameter_name: names.notice, text: params.notice },
        { type: "text", parameter_name: names.label, text: params.label },
        { type: "text", parameter_name: names.number, text: params.number },
        { type: "text", parameter_name: names.date, text: params.date },
        { type: "text", parameter_name: names.company, text: params.company },
        { type: "text", parameter_name: names.total, text: params.total },
        { type: "text", parameter_name: names.due, text: params.due },
        { type: "text", parameter_name: names.balance, text: params.balance },
      ],
    },
  ]);
}

/** First Notice PDF header plus body parameters. Omits notice_type, due_date, and balance_amount. */
export function buildPartyDocumentFirstNoticePayload(args: {
  to: string;
  templateName: string;
  mediaId: string;
  filename: string;
  values: PartyDocumentMessageValues;
}): WhatsAppTemplatePayload {
  return buildPartyDocumentPayloadFromBody({ ...args, body: WHATSAPP_PARTY_DOCUMENT_FIRST_NOTICE_BODY });
}

/** Document header plus one named body parameter for each placeholder in the approved template. */
export function buildPartyDocumentPayloadFromBody(args: {
  to: string;
  templateName: string;
  mediaId: string;
  filename: string;
  values: PartyDocumentMessageValues;
  body: string;
}): WhatsAppTemplatePayload {
  const text = partyDocumentParameterText(args.values);
  return buildPayload(args.to, args.templateName, [
    {
      type: "header",
      parameters: [
        {
          type: "document",
          document: { id: args.mediaId, filename: args.filename },
        },
      ],
    },
    {
      type: "body",
      parameters: partyDocumentPlaceholders(args.body).map((name) => ({
        type: "text",
        parameter_name: name,
        text: text[name] || PARTY_DOCUMENT_UNAVAILABLE,
      })),
    },
  ]);
}

/** ERP WhatsApp inbox. The handoff button appends the conversation id to this URL. */
export const WHATSAPP_INBOX_URL = "https://erp.salesandcollect.com/whatsapp/inbox";

/** Full inbox link that opens one conversation. Used in free-text handoff messages. */
export function whatsappInboxConversationLink(conversationId: string): string {
  return `${WHATSAPP_INBOX_URL}?conversation=${encodeURIComponent(conversationId)}`;
}

/**
 * Button parameter for a URL button whose address is `.../whatsapp/inbox?conversation={{1}}`.
 * Meta takes only the dynamic suffix (the conversation id), not the full URL.
 */
export function inboxConversationButtonParameter(conversationId: string) {
  return { type: "text", text: encodeURIComponent(conversationId) };
}

/** Utility template used for company team handoff alerts. */
export function buildAiHandoffPayload(args: {
  to: string;
  templateName: string;
  contactName: string;
  customerName: string;
  reason: string;
  /** When set, the URL button in erp_ai_handoff opens this conversation in the inbox. */
  conversationId?: string;
  /** Position of the URL button in the approved template (Meta index). Defaults to 0. */
  buttonIndex?: number;
}): WhatsAppTemplatePayload {
  const components: Array<Record<string, unknown>> = [{
    type: "body",
    parameters: [
      { type: "text", parameter_name: "customer_name", text: sanitizeTemplateText(args.customerName, "Customer") },
      { type: "text", parameter_name: "handoff_reason", text: sanitizeTemplateText(args.reason, "Needs a human response") },
    ],
  }];
  if (args.conversationId) {
    components.push({
      type: "button",
      sub_type: "url",
      index: String(args.buttonIndex ?? 0),
      parameters: [inboxConversationButtonParameter(args.conversationId)],
    });
  }
  return buildPayload(args.to, args.templateName, components);
}

/** ERP fiscalize-approval page. The review buttons append the approval id to this URL. */
export const WHATSAPP_FISCALIZE_APPROVAL_URL = "https://erp.salesandcollect.com/approvals/fiscalize";

/**
 * Button parameter for a URL button whose address is `.../approvals/fiscalize/{{1}}`.
 * Meta takes only the dynamic suffix (the approval id), not the full URL.
 */
export function fiscalizeApprovalButtonParameter(approvalId: string) {
  return { type: "text", text: encodeURIComponent(approvalId) };
}

/**
 * Utility template alerting an admin that a posted sale invoice is waiting for their fiscalize approval.
 * Meta rejects a body that starts or ends with a variable (a bare trailing period after one is not
 * enough — it needs a real closing word), so static text wraps both ends.
 */
export const WHATSAPP_FISCALIZE_REVIEW_REQUESTED_BODY =
  "Approval needed: {{requester_name}} asked you to approve sending invoice {{invoice_number}} ({{company_name}}) to FBR. Tap below to review and decide.";

/**
 * Utility template for an approve/reject fiscalize-approval decision, sent back to the requester.
 * Meta rejects a body that starts or ends with a variable (a bare trailing period after one is not
 * enough — it needs a real closing word), so static text wraps both ends.
 */
export const WHATSAPP_FISCALIZE_REVIEW_DECIDED_BODY =
  "FBR approval update: {{decider_name}} {{decision_word}} invoice {{invoice_number}}. Note: {{decision_note}}. Tap below for details.";

/** Utility template used when a staff member asks an admin to approve fiscalizing a sale invoice. */
export function buildFiscalizeReviewRequestedPayload(args: {
  to: string;
  templateName: string;
  requesterName: string;
  invoiceNumber: string;
  companyName: string;
  approvalId: string;
  /** Position of the URL button in the approved template (Meta index). Defaults to 0. */
  buttonIndex?: number;
}): WhatsAppTemplatePayload {
  const components: Array<Record<string, unknown>> = [{
    type: "body",
    parameters: [
      { type: "text", parameter_name: "requester_name", text: sanitizeTemplateText(args.requesterName, "A team member") },
      { type: "text", parameter_name: "invoice_number", text: sanitizeTemplateText(args.invoiceNumber, "this invoice") },
      { type: "text", parameter_name: "company_name", text: sanitizeTemplateText(args.companyName, "your company") },
    ],
  }, {
    type: "button",
    sub_type: "url",
    index: String(args.buttonIndex ?? 0),
    parameters: [fiscalizeApprovalButtonParameter(args.approvalId)],
  }];
  return buildPayload(args.to, args.templateName, components);
}

/** Utility template telling the requester whether their fiscalize approval was approved or rejected. */
export function buildFiscalizeReviewDecidedPayload(args: {
  to: string;
  templateName: string;
  deciderName: string;
  decision: "approve" | "reject";
  invoiceNumber: string;
  decisionNote: string;
  approvalId: string;
  /** Position of the URL button in the approved template (Meta index). Defaults to 0. */
  buttonIndex?: number;
}): WhatsAppTemplatePayload {
  const decisionWord = args.decision === "approve" ? "approved" : "did not approve";
  const decisionNoteFallback = args.decision === "approve" ? "Submit to FBR" : "No Note";
  const components: Array<Record<string, unknown>> = [{
    type: "body",
    parameters: [
      { type: "text", parameter_name: "decider_name", text: sanitizeTemplateText(args.deciderName, "An admin") },
      { type: "text", parameter_name: "decision_word", text: decisionWord },
      { type: "text", parameter_name: "invoice_number", text: sanitizeTemplateText(args.invoiceNumber, "this invoice") },
      { type: "text", parameter_name: "decision_note", text: sanitizeTemplateText(args.decisionNote, decisionNoteFallback) },
    ],
  }, {
    type: "button",
    sub_type: "url",
    index: String(args.buttonIndex ?? 0),
    parameters: [fiscalizeApprovalButtonParameter(args.approvalId)],
  }];
  return buildPayload(args.to, args.templateName, components);
}

/**
 * Templates (languages en and ur) sent after a collection payment is confirmed. Meta approved them as Utility.
 * One template per outcome, each with only the figures as variables:
 * `erp_payment_thanks` (invoice fully settled) and `erp_payment_thanks_partial` (balance remains).
 * Static words at both ends; the amounts are bold in the template text and the values are bare numbers.
 */
export const WHATSAPP_PAYMENT_THANKS_BODY =
  "Dear *{{customer_name}}*,\n\nThank you for your payment of *PKR {{payment_amount}}* for invoice *{{invoice_no}}*.\nYour invoice is now *fully settled*.\n\nThank you for your trust in our company. We truly appreciate your support and look forward to serving you again.\n\nWe would also be happy to assist your friends and family with our services. Your referrals mean a lot to us.\n\nBest Regards,\n\nOur Team";

export const WHATSAPP_PAYMENT_THANKS_PARTIAL_BODY =
  "Dear *{{customer_name}}*,\n\nThank you for your partial payment of *PKR {{payment_amount}}* for invoice *{{invoice_no}}*.\n\nYour remaining balance is *PKR {{remaining_balance}}*.\nKindly settle the remaining amount at your earliest convenience.\n\nThank you for your trust in our company. We truly appreciate your support and look forward to serving you again.\n\nWe would also be happy to assist your friends and family with our services. Your referrals mean a lot to us.\n\nBest Regards,\n\nOur Team";

/**
 * Urdu (Arabic script) translations, registered at Meta as language `ur` under the same template names and with
 * the same variables, so one name carries both languages.
 */
export const WHATSAPP_PAYMENT_THANKS_BODY_UR =
  "محترم *{{customer_name}}*،\n\nانوائس *{{invoice_no}}* کے لیے آپ کی *PKR {{payment_amount}}* کی ادائیگی کا شکریہ۔\nآپ کا انوائس اب *مکمل طور پر ادا* ہو چکا ہے۔\n\nہماری کمپنی پر آپ کے اعتماد کا بہت شکریہ۔ ہم آپ کے تعاون کی قدر کرتے ہیں اور دوبارہ آپ کی خدمت کے منتظر ہیں۔\n\nہمیں آپ کے دوستوں اور اہلِ خانہ کی بھی اپنی خدمات کے ساتھ مدد کر کے خوشی ہوگی۔ آپ کے ریفرلز ہمارے لیے بہت اہم ہیں۔\n\nنیک تمناؤں کے ساتھ،\n\nہماری ٹیم";

export const WHATSAPP_PAYMENT_THANKS_PARTIAL_BODY_UR =
  "محترم *{{customer_name}}*،\n\nانوائس *{{invoice_no}}* کے لیے آپ کی *PKR {{payment_amount}}* کی جزوی ادائیگی کا شکریہ۔\n\nآپ کا بقیہ بیلنس *PKR {{remaining_balance}}* ہے۔\nبراہِ کرم بقیہ رقم اپنی سہولت کے مطابق جلد از جلد ادا کر دیں۔\n\nہماری کمپنی پر آپ کے اعتماد کا بہت شکریہ۔ ہم آپ کے تعاون کی قدر کرتے ہیں اور دوبارہ آپ کی خدمت کے منتظر ہیں۔\n\nہمیں آپ کے دوستوں اور اہلِ خانہ کی بھی اپنی خدمات کے ساتھ مدد کر کے خوشی ہوگی۔ آپ کے ریفرلز ہمارے لیے بہت اہم ہیں۔\n\nنیک تمناؤں کے ساتھ،\n\nہماری ٹیم";

export type PaymentThanksLanguage = "en" | "ur";

/**
 * The body Meta held before `erp_payment_thanks` was edited to carry the invoice number (amount only).
 * Sent only while Meta still serves that body; see `paymentThanksBodyHasInvoice`.
 */
export const WHATSAPP_PAYMENT_THANKS_AMOUNT_ONLY_BODY =
  "Dear {{customer_name}},\n\nThank you for your payment of *PKR {{payment_amount}}*.\n\nThank you for your trust in our company. We truly appreciate your support and look forward to serving you again.\n\nWe would also be happy to assist your friends and family with our services. Your referrals mean a lot to us.\n\nBest Regards,\n\nOur Team";

export type PaymentThanksVariant = "full" | "partial";

/** Remaining balance at or below one paisa counts as settled. */
export function paymentThanksVariant(remainingBalance: number): PaymentThanksVariant {
  return Math.max(0, remainingBalance) > 0.01 ? "partial" : "full";
}

export const PAYMENT_THANKS_PARAMETER_NAMES = {
  customer: "customer_name",
  amount: "payment_amount",
  invoice: "invoice_no",
  remaining: "remaining_balance",
} as const;

/** Bare amount with thousands separators; decimals only when non-zero. No currency, no asterisks. */
export function formatPaymentThanksAmount(amount: number): string {
  const safe = Number.isFinite(amount) && amount > 0 ? amount : 0;
  return new Intl.NumberFormat("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(safe);
}

/** Values may not be empty; a missing invoice number reads as "Not available" (same rule as party documents). */
export function paymentThanksParams(args: {
  amount: number;
  customerName: string;
  invoiceNo?: string | null;
  remainingBalance?: number;
}) {
  return {
    customer: sanitizeTemplateText(args.customerName, "Customer"),
    amount: formatPaymentThanksAmount(args.amount),
    invoice: sanitizeTemplateText(args.invoiceNo, "Not available"),
    remaining: formatPaymentThanksAmount(args.remainingBalance ?? 0),
  };
}

export function paymentThanksTemplateKind(variant: PaymentThanksVariant): WhatsAppTemplateKind {
  return variant === "partial" ? "payment_thanks_partial" : "payment_thanks";
}

/** False while Meta still serves the old amount-only body of `erp_payment_thanks`. An unknown body counts as new. */
export function paymentThanksBodyHasInvoice(bodyText: string | null | undefined): boolean {
  return !bodyText || bodyText.includes("{{invoice_no}}");
}

export function fillPaymentThanksBody(args: {
  amount: number;
  customerName: string;
  invoiceNo?: string | null;
  remainingBalance?: number;
  /** Omit for the old amount-only body. */
  variant?: PaymentThanksVariant;
  language?: PaymentThanksLanguage;
  /** Live approved Meta body when available, so company-specific WABA wording is preserved. */
  bodyOverride?: string | null;
}): string {
  const params = paymentThanksParams(args);
  const urdu = args.language === "ur";
  const body =
    args.bodyOverride?.trim() ||
    (!args.variant
      ? WHATSAPP_PAYMENT_THANKS_AMOUNT_ONLY_BODY
      : args.variant === "partial"
        ? urdu
          ? WHATSAPP_PAYMENT_THANKS_PARTIAL_BODY_UR
          : WHATSAPP_PAYMENT_THANKS_PARTIAL_BODY
        : urdu
          ? WHATSAPP_PAYMENT_THANKS_BODY_UR
          : WHATSAPP_PAYMENT_THANKS_BODY);
  return body
    .replaceAll("{{customer_name}}", params.customer)
    .replaceAll("{{payment_amount}}", params.amount)
    .replaceAll("{{invoice_no}}", params.invoice)
    .replaceAll("{{remaining_balance}}", params.remaining);
}

/** Body-only template with named parameters. Without `variant` it builds the old amount-only shape. */
export function buildPaymentThanksPayload(args: {
  to: string;
  templateName: string;
  amount: number;
  customerName: string;
  invoiceNo?: string | null;
  remainingBalance?: number;
  variant?: PaymentThanksVariant;
  /** Urdu only exists for the fully settled and partial templates. */
  language?: PaymentThanksLanguage;
}): WhatsAppTemplatePayload {
  const params = paymentThanksParams(args);
  const names = PAYMENT_THANKS_PARAMETER_NAMES;
  const parameters = [
    { type: "text", parameter_name: names.customer, text: params.customer },
    { type: "text", parameter_name: names.amount, text: params.amount },
    ...(args.variant
      ? [{ type: "text", parameter_name: names.invoice, text: params.invoice }]
      : []),
    ...(args.variant === "partial"
      ? [{ type: "text", parameter_name: names.remaining, text: params.remaining }]
      : []),
  ];
  return buildPayload(args.to, args.templateName, [{ type: "body", parameters }], args.variant ? args.language : undefined);
}
