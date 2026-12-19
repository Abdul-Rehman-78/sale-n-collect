import { isApologyTemplateName } from "@/lib/whatsapp/inbox/apology-templates";

/** One invoice's share of a combined payment (suggested or booked). */
export type InboxPaymentAllocation = {
  receivableId: string;
  invoiceNo: string;
  amount: number;
  outstanding?: number;
  paymentId?: string | null;
  remainingAfter?: number | null;
  paymentKind?: "full" | "partial" | null;
};

export type InboxPaymentProofPayload = {
  receiptId: string;
  status: "pending_review" | "auto_recorded" | "confirmed" | "rejected" | "duplicate";
  amount: number | null;
  currency?: string;
  bankName?: string | null;
  transactionRef?: string | null;
  transactionStatus?: string;
  confidence?: number | null;
  matchedReceivableId?: string | null;
  matchedInvoiceNo?: string | null;
  paymentId?: string | null;
  paymentKind?: "full" | "partial" | null;
  remainingAfter?: number | null;
  guardrailReasons?: string[];
  /** Oldest-first split proposed when the payment may cover several invoices. */
  suggestedAllocations?: InboxPaymentAllocation[];
  /** Invoices actually paid from this receipt (one entry per payment). */
  allocations?: InboxPaymentAllocation[];
  /** Amount above the total of every open invoice. */
  overpaysBy?: number;
};

export type InboxPayload = {
  type: string;
  text?: string;
  caption?: string;
  attachmentId?: string;
  replyTo?: string;
  /** Voice message cloud STT transcript (persisted and broadcast live to open inboxes). */
  transcript?: string;
  transcriptLanguage?: string | null;
  preferredReplyLanguage?: "en" | "ur" | "ur-ar";
  /** Short 1-line summary for non-receipt images. */
  imageSummary?: string;
  /** Structured bank payment receipt extraction attached to an inbound screenshot. */
  paymentProof?: InboxPaymentProofPayload;
  /** Customer reactions keyed by their WhatsApp number (one emoji each). */
  reactions?: Record<string, string>;
  template?: { name: string; language: string; components: unknown[] };
};
export type InboxMessage = {
  id: string;
  seq: number;
  direction: string;
  status: string;
  payload: InboxPayload;
  createdAt: string;
  error: string;
  providerMessageId?: string;
  requestId?: string;
};
export type Conversation = {
  id: string;
  recipient: string;
  profileName: string;
  lastMessageAt: string;
  lastInboundAt: string | null;
  preview: string;
  unread: number;
  partyId?: string;
  aiMode?: "active" | "paused";
  aiStateVersion?: number;
  needsHuman?: boolean;
  handoffReason?: string | null;
  handoffReasonCode?: string | null;
  handoffRunId?: string | null;
  /** When the current needs-human flag was last triggered. The AI resumes 24h after this. */
  needsHumanSince?: string | null;
  /** Set when Meta reported this number cannot receive WhatsApp messages (error 131026); cleared once it is reachable. */
  notOnWhatsAppAt?: string | null;
  assignedTo?: string | null;
  assignedUserName?: string | null;
  /** Resolved ERP Party name when linked by partyId or matching phone number. */
  partyName?: string | null;
  /** Matching message snippet returned when search matched an older message. */
  matchedSnippet?: string | null;
  /** Which field caused this conversation to match the active search query. */
  matchSource?: "name" | "phone" | "preview" | "message" | null;
};
export type TemplateComponent = {
  type: string;
  format?: string;
  text?: string;
  buttons?: { type: string; text: string; url?: string }[];
};
export type InboxTemplate = {
  name: string;
  language: string;
  status: string;
  category?: string;
  components: TemplateComponent[];
};

export const INBOX_REPLY_TEMPLATE_NAMES = [
  "erp_payment_thanks",
  "erp_payment_thanks_partial",
  "bank_account_details",
  "request_follow_up",
  "waiting_for_details",
  "quote_follow_up",
  "support_follow_up",
] as const;

/** Reply templates that also exist as an Urdu (Arabic script) translation under the same name. */
export const INBOX_URDU_TEMPLATE_NAMES: string[] = ["erp_payment_thanks", "erp_payment_thanks_partial"];

export type InboxReplyTemplateName = (typeof INBOX_REPLY_TEMPLATE_NAMES)[number];

/** Normalizes regional Meta language codes (e.g. en_US, ur_PK) to the inbox's supported language groups. */
export function inboxTemplateLanguageGroup(language: string): "en" | "ur" | null {
  const norm = language.trim().toLowerCase().replace("_", "-");
  if (norm === "en" || norm.startsWith("en-")) return "en";
  if (norm === "ur" || norm.startsWith("ur-")) return "ur";
  return null;
}

export function isInboxReplyTemplate(
  template: Pick<InboxTemplate, "name" | "language">,
): boolean {
  // Apology templates are English only and live in their own tab of the template dialog.
  if (isApologyTemplateName(template.name)) return inboxTemplateLanguageGroup(template.language) === "en";
  if (!INBOX_REPLY_TEMPLATE_NAMES.includes(template.name as InboxReplyTemplateName)) return false;
  const group = inboxTemplateLanguageGroup(template.language);
  // Only the payment thank-yous have an Urdu translation (same name, language `ur` / `ur_*`).
  return (
    group === "en" ||
    (group === "ur" && INBOX_URDU_TEMPLATE_NAMES.includes(template.name))
  );
}

export type InboxTemplatesResponse = {
  templates: InboxTemplate[];
  variableDefaults: Record<string, string>;
};
export function templateVariableValues(
  template: InboxTemplate | null,
  defaults: Record<string, string>,
  current: Record<string, string> = {},
) {
  const values = { ...current };
  for (const component of template?.components ?? []) {
    for (const key of slots(component.text)) {
      const value = defaults[key]?.trim();
      const field = `${component.type}:${key}`;
      if (value && !values[field]?.trim()) values[field] = value;
    }
  }
  return values;
}
export const BUCKET = "whatsapp-inbox";
export function freeFormAllowed(
  lastInboundAt: string | null,
  now = Date.now(),
) {
  const stamp = Date.parse(lastInboundAt ?? "");
  return Number.isFinite(stamp) && stamp <= now && now - stamp < 86400000;
}
/** Cushion before the 24h mark so a template-to-text conversion never lands at the window edge. */
export const FREE_FORM_CONVERSION_MARGIN_MS = 5 * 60 * 1000;
/** Window is open with enough time left to send free-form text instead of a billed template. */
export function freeFormConversionAllowed(
  lastInboundAt: string | null,
  now = Date.now(),
) {
  const stamp = Date.parse(lastInboundAt ?? "");
  return (
    Number.isFinite(stamp) &&
    stamp <= now &&
    now - stamp < 86400000 - FREE_FORM_CONVERSION_MARGIN_MS
  );
}
/**
 * Free-form text can only carry a text header and body/footer text. Any other header (media, location) or
 * any button keeps the template send, so no part of the approved message is silently dropped.
 */
export function templateFreeFormConvertible(components: TemplateComponent[]) {
  return components.every(
    (c) =>
      (c.type !== "HEADER" || c.format === "TEXT") &&
      !(c.buttons && c.buttons.length > 0),
  );
}
/**
 * Renders template components as the plain message the customer would read.
 * `valueOf` returns the filled value for a component type and placeholder key, or undefined.
 */
export function renderFreeFormText(
  components: TemplateComponent[],
  valueOf: (componentType: string, key: string) => string | undefined,
  separator = "\n",
) {
  return components
    .map((component) =>
      (component.text ?? "").replace(/\{\{([^}]+)\}\}/g, (match, key: string) => valueOf(component.type, key) ?? match),
    )
    .filter(Boolean)
    .join(separator);
}
/**
 * Thread payload for a send: the server's payload is authoritative for its type and template, so an
 * optimistic text bubble never hides a message Meta received as a template (or the reverse).
 */
export function mergeSentPayload(server: InboxPayload, pending?: InboxPayload): InboxPayload {
  const merged = { ...server, ...pending };
  if (!pending || pending.type === server.type) return merged;
  return { ...merged, type: server.type, template: server.template };
}
export function mediaKind(mime: string) {
  return mime.startsWith("image/")
    ? "image"
    : mime.startsWith("audio/")
      ? "audio"
      : mime.startsWith("video/")
        ? "video"
        : "document";
}
export function mediaLimit(mime: string) {
  return (
    (mediaKind(mime) === "image"
      ? 5
      : mediaKind(mime) === "document"
        ? 100
        : 16) *
    1024 *
    1024
  );
}
export const allowedMimes = new Set([
  "image/jpeg",
  "image/png",
  "audio/aac",
  "audio/mp4",
  "audio/mpeg",
  "audio/amr",
  "audio/ogg",
  "video/mp4",
  "video/3gpp",
  "application/pdf",
  "text/plain",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
]);
export function templateUnsupported(t: InboxTemplate) {
  return (
    t.category === "AUTHENTICATION" ||
    t.components.some(
      (c) =>
        ["CAROUSEL", "LIMITED_TIME_OFFER"].includes(c.type) ||
        c.buttons?.some(
          (b) => !["URL", "PHONE_NUMBER", "QUICK_REPLY"].includes(b.type),
        ),
    )
  );
}
export function slots(text = "") {
  return [
    ...new Set(Array.from(text.matchAll(/\{\{([^}]+)\}\}/g), (m) => m[1])),
  ];
}
