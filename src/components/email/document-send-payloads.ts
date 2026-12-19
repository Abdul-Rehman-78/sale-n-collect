import type { BrandedDocumentSendFooterInput } from "@/actions/branded-document-send";

export type LegacyDocumentEmailSendPayload = {
  documentType: string;
  documentId: string;
  to: string;
  fromEmail: string;
  subject: string;
  bodyHtml: string;
  bodyText: string;
};

export function buildLegacyDocumentEmailSendPayload(input: {
  documentType: string;
  documentId: string;
  to: string;
  fromEmail: string;
  subject: string;
  bodyText: string;
  bodyHtmlFromPlain: (text: string) => string;
}): LegacyDocumentEmailSendPayload {
  const bodyHtml = input.bodyHtmlFromPlain(input.bodyText);
  return {
    documentType: input.documentType,
    documentId: input.documentId,
    to: input.to,
    fromEmail: input.fromEmail,
    subject: input.subject,
    bodyHtml,
    bodyText: input.bodyText,
  };
}

export type BrandedDocumentEmailClientPayload = {
  documentType: string;
  documentId: string;
  clientIdempotencyKey: string;
  mode: "html" | "plain";
  to: string;
  cc: string[];
  subject: string;
  middleHtml?: string;
  bodyText?: string;
  footer: BrandedDocumentSendFooterInput;
  emailBrand?: "jadeedx" | "isp";
};

export function buildBrandedDocumentEmailClientPayload(input: {
  documentType: string;
  documentId: string;
  clientIdempotencyKey: string;
  mode: "html" | "plain";
  to: string;
  cc: string[];
  subject: string;
  middleHtml: string;
  bodyText: string;
  footer: BrandedDocumentSendFooterInput;
  emailBrand?: "jadeedx" | "isp";
}): BrandedDocumentEmailClientPayload {
  if (input.mode === "html") {
    return {
      documentType: input.documentType,
      documentId: input.documentId,
      clientIdempotencyKey: input.clientIdempotencyKey,
      mode: "html",
      to: input.to,
      cc: input.cc,
      subject: input.subject,
      middleHtml: input.middleHtml,
      footer: input.footer,
      emailBrand: input.emailBrand,
    };
  }
  return {
    documentType: input.documentType,
    documentId: input.documentId,
    clientIdempotencyKey: input.clientIdempotencyKey,
    mode: "plain",
    to: input.to,
    cc: input.cc,
    subject: input.subject,
    bodyText: input.bodyText,
    footer: input.footer,
    emailBrand: input.emailBrand,
  };
}

export type WhatsAppChannelState = {
  disabled: boolean;
  reasonKey:
    | null
    | "brandedDocumentSend.whatsappDisabledType"
    | "brandedDocumentSend.whatsappDisabledGrant"
    | "brandedDocumentSend.whatsappDisabledApproval"
    | "brandedDocumentSend.whatsappDisabledGrantAndApproval";
};

export function resolveWhatsAppChannelState(input: {
  typeAllowed: boolean;
  grantEnabled: boolean;
  templateApproved: boolean;
}): WhatsAppChannelState {
  if (!input.typeAllowed) {
    return { disabled: true, reasonKey: "brandedDocumentSend.whatsappDisabledType" };
  }
  if (!input.grantEnabled && !input.templateApproved) {
    return {
      disabled: true,
      reasonKey: "brandedDocumentSend.whatsappDisabledGrantAndApproval",
    };
  }
  if (!input.grantEnabled) {
    return { disabled: true, reasonKey: "brandedDocumentSend.whatsappDisabledGrant" };
  }
  if (!input.templateApproved) {
    return { disabled: true, reasonKey: "brandedDocumentSend.whatsappDisabledApproval" };
  }
  return { disabled: false, reasonKey: null };
}

export function mintBrandedDocumentSendIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `send-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}
