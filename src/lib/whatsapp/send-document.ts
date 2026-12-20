import "server-only";
import type { InboxAttachmentSource } from "@/lib/whatsapp/inbox/dynamic-attachment";
import { recordBusinessSend } from "@/lib/whatsapp/inbox/record-outbound";
import { recordWhatsAppUsageEvent } from "@/lib/whatsapp/pricing/usage-events";
import { recordDocumentSend } from "@/lib/collections/whatsapp-billing/document-send-log";

import { getDocumentByRoute } from "@/actions/documents";
import { resolveCompanyForDocument } from "@/lib/company-context";
import { loadDocumentPdfAttachment } from "@/lib/document-email/send-document-email";
import { INVALID_MOBILE_MESSAGE, parsePkMobile } from "@/lib/phone-pk";
import { db } from "@/lib/db";
import { assertMessageTemplateGrant } from "@/lib/superadmin/message-template-grants";
import { mapWhatsAppErrorCode } from "@/lib/whatsapp/client";
import { resolveCompanyWhatsAppSendingAccount } from "@/lib/whatsapp/company-connection";
import { getMetaTemplateApproval, getMetaTemplateApprovalForWaba } from "@/lib/whatsapp/meta-message-templates";
import {
  formatPartyDocumentDate,
  formatPartyDocumentMoney,
  summarizePartyCollections,
} from "@/lib/whatsapp/party-document-rules";
import { whatsAppSkipMessage, isPlatformWhatsAppEnabled, readPlatformWhatsAppCredentials, WHATSAPP_GRAPH_API_BASE } from "@/lib/whatsapp/platform-account";
import {
  buildDocumentPdfPayload,
  buildPartyDocumentPayload,
  documentWhatsAppTypeLabel,
  DOCUMENT_WHATSAPP_TYPE_LABELS,
  getWhatsAppTemplateName,
  PARTY_DOCUMENT_NOTICE_TYPES,
} from "@/lib/whatsapp/templates";
import { uploadWhatsAppDocument } from "@/lib/whatsapp/upload-media";
import { documentPayableAmount } from "@/lib/invoice-templates/utility-bill/payable-total";

const GRAPH_API_BASE = WHATSAPP_GRAPH_API_BASE;
const TEMPLATE_KIND = "document_pdf" as const;

/**
 * A real one-page PDF Meta will accept as a document-header sample.
 * The previous stub was only a `%PDF` header, so the media upload or the template send was rejected.
 */
export function whatsappDocumentPdfFixtureBytes(title = "Amekit Sales and Collect sample tax invoice"): Buffer {
  const safe = title.replace(/[()\\]/g, " ").replace(/[^\x20-\x7E]/g, " ").slice(0, 70);
  const content = `BT /F1 16 Tf 72 720 Td (${safe}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(Buffer.byteLength(body));
    body += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefStart = Buffer.byteLength(body);
  body += `xref\n0 ${objects.length + 1}\n`;
  body += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i++) {
    body += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}

type FetchImpl = typeof fetch;

export type SendDocumentWhatsAppResult =
  | { ok: true; wamid?: string }
  | { ok: false; message: string };

export const DOCUMENT_WHATSAPP_ALLOWED_TYPES = Object.keys(
  DOCUMENT_WHATSAPP_TYPE_LABELS,
) as (keyof typeof DOCUMENT_WHATSAPP_TYPE_LABELS)[];

export function isDocumentWhatsAppAllowed(documentType: string): boolean {
  return documentWhatsAppTypeLabel(documentType) !== null;
}

type DocumentSendAccount = {
  source: "platform" | "own";
  accessToken: string;
  phoneNumberId: string;
  wabaId: string | null;
  tenantId?: string;
};

async function resolveDocumentAccount(
  tenantId?: string,
): Promise<DocumentSendAccount | SendDocumentWhatsAppResult> {
  if (!tenantId) {
    if (!isPlatformWhatsAppEnabled()) return { ok: false, message: "WhatsApp is disabled." };
    const credentials = readPlatformWhatsAppCredentials();
    if (!credentials) return { ok: false, message: "WhatsApp is not configured." };
    return { source: "platform", ...credentials, wabaId: null };
  }
  const resolved = await resolveCompanyWhatsAppSendingAccount(tenantId);
  if (resolved.status === "skipped") {
    return { ok: false, message: whatsAppSkipMessage(resolved.reason) };
  }
  return resolved;
}

async function approvalForAccount(
  account: DocumentSendAccount,
  fetchImpl: FetchImpl,
  kind: "document_pdf" | "party_document" = TEMPLATE_KIND,
) {
  const templateName = getWhatsAppTemplateName(kind);
  if (account.source === "own" && account.wabaId) {
    return getMetaTemplateApprovalForWaba({
      templateName,
      wabaId: account.wabaId,
      accessToken: account.accessToken,
      fetchImpl,
    });
  }
  return getMetaTemplateApproval(templateName);
}

async function loadDocumentPdfBytes(
  documentType: string,
  doc: { id: string; number: string },
  partyName: string,
): Promise<{ filename: string; content: Buffer } | null> {
  const attachment = await loadDocumentPdfAttachment(documentType, doc, partyName);
  if (!attachment) return null;
  return { filename: attachment.filename, content: attachment.content };
}

type GraphSendBody = {
  messages?: Array<{ id?: string }>;
  error?: { code?: number; message?: string };
};

async function postDocumentTemplateMessage(args: {
  account: DocumentSendAccount;
  toE164: string;
  mediaId: string;
  filename: string;
  pdf?: Buffer;
  label: string;
  documentNumber: string;
  companyName: string;
  totalFormatted: string;
  fetchImpl: FetchImpl;
}): Promise<SendDocumentWhatsAppResult> {
  const templateName = getWhatsAppTemplateName(TEMPLATE_KIND);
  const payload = buildDocumentPdfPayload({
    to: args.toE164,
    templateName,
    mediaId: args.mediaId,
    filename: args.filename,
    label: args.label,
    documentNumber: args.documentNumber,
    companyName: args.companyName,
    totalFormatted: args.totalFormatted,
  });

  const response = await args.fetchImpl(
    `${GRAPH_API_BASE}/${args.account.phoneNumberId}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${args.account.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    },
  );

  let body: GraphSendBody = {};
  try {
    body = (await response.json()) as GraphSendBody;
  } catch {
    body = {};
  }

  if (!response.ok || body.error) {
    const code = body.error?.code ?? response.status;
    console.warn(
      JSON.stringify({
        event: "whatsapp_send_failed",
        kind: TEMPLATE_KIND,
        code,
        source: args.account.source,
        tenantId: args.account.tenantId,
      }),
    );
    return { ok: false, message: mapWhatsAppErrorCode(body.error?.code) };
  }

  const wamid = body.messages?.[0]?.id;
  console.log(
    JSON.stringify({
      event: "whatsapp_send",
      kind: TEMPLATE_KIND,
      wamid,
      source: args.account.source,
      tenantId: args.account.tenantId,
    }),
  );
  await recordBusinessSend({source:args.account.source,wabaId:args.account.wabaId,accessToken:args.account.accessToken,tenantId:args.account.tenantId,phoneNumberId:args.account.phoneNumberId,to:args.toE164,wamid,payload,text:[args.label,args.documentNumber,args.companyName,args.totalFormatted].join(' · '),mediaId:args.mediaId,pdf:args.pdf,filename:args.filename});
  if (args.account.tenantId && wamid) {
    await recordWhatsAppUsageEvent({
      tenantId: args.account.tenantId,
      providerMessageId: wamid,
      accountSource: args.account.source,
      phoneNumberId: args.account.phoneNumberId,
      recipient: args.toE164,
      templateName,
      category: "utility",
    });
  }
  return wamid ? { ok: true, wamid } : { ok: true };
}

/**
 * Uploads a PDF and sends erp_document_pdf.
 * Without tenantId this is the platform template test. With tenantId it uses that company's account.
 */
export async function sendDocumentWhatsAppWithFixturePdf(input: {
  phone: string | null | undefined;
  pdf: Buffer;
  filename?: string;
  label: string;
  documentNumber: string;
  companyName: string;
  totalFormatted: string;
  tenantId?: string;
  fetchImpl?: FetchImpl;
}): Promise<SendDocumentWhatsAppResult> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const account = await resolveDocumentAccount(input.tenantId);
  if ("ok" in account) return account;

  const approval = await approvalForAccount(account, fetchImpl);
  if (approval.state !== "approved") {
    return { ok: false, message: "WhatsApp document template is not approved yet." };
  }

  const parsed = parsePkMobile(input.phone);
  if (!parsed.ok) {
    return { ok: false, message: INVALID_MOBILE_MESSAGE };
  }
  if (parsed.blank) {
    return { ok: false, message: "WhatsApp number is required." };
  }

  if (!input.pdf.length) {
    return { ok: false, message: "PDF attachment is empty." };
  }

  const filename = input.filename?.trim() || "document.pdf";
  const upload = await uploadWhatsAppDocument(input.pdf, {
    fetchImpl,
    filename,
    accessToken: account.accessToken,
    phoneNumberId: account.phoneNumberId,
  });
  if (!upload.ok) {
    return { ok: false, message: upload.message };
  }

  return postDocumentTemplateMessage({
    account,
    toE164: parsed.e164,
    mediaId: upload.mediaId,
    filename,
    pdf: input.pdf,
    label: input.label,
    documentNumber: input.documentNumber,
    companyName: input.companyName,
    totalFormatted: input.totalFormatted,
    fetchImpl,
  });
}

export type SendDocumentWhatsAppInput = {
  tenantId: string;
  documentType: string;
  documentId: string;
  phone: string | null | undefined;
  fetchImpl?: FetchImpl;
  /** Who sent it, for delivery history. */
  actor?: string;
  createdBy?: string | null;
  /** Retry from delivery history: update this row instead of adding a new one. */
  existingLogId?: string;
};

/**
 * Manual document WhatsApp: print PDF as template header after grant, approval, and gates.
 * The outcome (sent or failed) is recorded in delivery history so it shows delivery status and can be retried.
 */
export async function sendDocumentWhatsApp(
  input: SendDocumentWhatsAppInput,
): Promise<SendDocumentWhatsAppResult> {
  const meta: { number?: string; partyName?: string; e164?: string } = {};
  const result = await sendDocumentWhatsAppCore(input, meta);
  // Nothing to log when the document itself could not be found: there is no party or number to show.
  // A retry always updates its row, so a failure before the document loads never leaves it stuck as queued.
  if (meta.number !== undefined || input.existingLogId) {
    await recordDocumentSend({
      tenantId: input.tenantId,
      documentType: input.documentType,
      documentId: input.documentId,
      documentNumber: meta.number ?? "",
      partyName: meta.partyName ?? "",
      phone: meta.e164 ?? (input.phone ?? "").trim(),
      ok: result.ok,
      ...(result.ok ? { wamid: result.wamid } : { error: result.message }),
      actor: input.actor,
      createdBy: input.createdBy,
      existingLogId: input.existingLogId,
    });
  }
  return result;
}

async function sendDocumentWhatsAppCore(
  input: SendDocumentWhatsAppInput,
  meta: { number?: string; partyName?: string; e164?: string },
): Promise<SendDocumentWhatsAppResult> {
  const fetchImpl = input.fetchImpl ?? fetch;

  try {
    await assertMessageTemplateGrant(input.tenantId, "document-whatsapp");
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "This messaging template is not enabled for your company.",
    };
  }

  if (!isDocumentWhatsAppAllowed(input.documentType)) {
    return { ok: false, message: "WhatsApp is not available for this document type." };
  }

  const account = await resolveDocumentAccount(input.tenantId);
  if ("ok" in account) return account;

  const approval = await approvalForAccount(account, fetchImpl, "party_document");
  if (approval.state !== "approved") {
    return { ok: false, message: "WhatsApp document template is not approved yet." };
  }

  const parsed = parsePkMobile(input.phone);
  if (!parsed.ok) {
    return { ok: false, message: INVALID_MOBILE_MESSAGE };
  }
  if (parsed.blank) {
    return { ok: false, message: "WhatsApp number is required." };
  }

  const doc = await getDocumentByRoute(input.documentType, input.documentId);
  if (!doc) {
    return { ok: false, message: "Document not found." };
  }

  const label = documentWhatsAppTypeLabel(input.documentType);
  if (!label) {
    return { ok: false, message: "WhatsApp is not available for this document type." };
  }

  const party = doc.partyId ? await db.party.findFirst({ where: { id: doc.partyId } }) : null;
  const partyName = party?.name ?? "";
  meta.number = doc.number || input.documentId;
  meta.partyName = partyName;
  meta.e164 = parsed.e164;
  const attachment = await loadDocumentPdfBytes(input.documentType, doc, partyName);
  if (!attachment?.content.length) {
    return { ok: false, message: "Could not generate the document PDF for WhatsApp." };
  }

  const upload = await uploadWhatsAppDocument(attachment.content, {
    fetchImpl,
    filename: attachment.filename,
    accessToken: account.accessToken,
    phoneNumberId: account.phoneNumberId,
  });
  if (!upload.ok) {
    return { ok: false, message: upload.message };
  }

  const company = await resolveCompanyForDocument(doc);
  const receivables = await db.receivable.findMany({ where: { tenantId: input.tenantId } });
  const collections = summarizePartyCollections({
    partyId: party?.id ?? doc.partyId ?? "",
    partyName,
    receivables,
  });
  const templateName = getWhatsAppTemplateName("party_document");
  const payload = buildPartyDocumentPayload({
    to: parsed.e164,
    templateName,
    mediaId: upload.mediaId,
    filename: attachment.filename,
    values: {
      partyName,
      partyKind: party?.kind === "vendor" ? "vendor" : "customer",
      noticeType: PARTY_DOCUMENT_NOTICE_TYPES.document,
      documentLabel: label,
      documentNumber: doc.number || input.documentId,
      documentDate: formatPartyDocumentDate(doc.date),
      companyName: company?.name ?? "",
      totalAmount: formatPartyDocumentMoney(documentPayableAmount(doc)),
      dueDate: collections.dueDate,
      balanceAmount: collections.balanceAmount,
    },
  });

  const response = await fetchImpl(`${GRAPH_API_BASE}/${account.phoneNumberId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${account.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  let body: GraphSendBody = {};
  try {
    body = (await response.json()) as GraphSendBody;
  } catch {
    body = {};
  }

  if (!response.ok || body.error) {
    const code = body.error?.code ?? response.status;
    console.warn(
      JSON.stringify({
        event: "whatsapp_send_failed",
        kind: "party_document",
        code,
        source: account.source,
        tenantId: account.tenantId,
      }),
    );
    return { ok: false, message: mapWhatsAppErrorCode(body.error?.code) };
  }

  const wamid = body.messages?.[0]?.id;
  console.log(
    JSON.stringify({
      event: "whatsapp_send",
      kind: "party_document",
      wamid,
      source: account.source,
      tenantId: account.tenantId,
    }),
  );
  await recordBusinessSend({source:account.source,wabaId:account.wabaId,accessToken:account.accessToken,tenantId:account.tenantId,phoneNumberId:account.phoneNumberId,to:parsed.e164,wamid,payload,text:[partyName,label,doc.number,company?.name].join(' · '),pdf:attachment.content,filename:attachment.filename,mediaId:upload.mediaId,attachmentSource:{kind:"erp_document",ref:{documentType:input.documentType,documentId:doc.id,partyName}}});
  if (account.tenantId && wamid) {
    await recordWhatsAppUsageEvent({
      tenantId: account.tenantId,
      providerMessageId: wamid,
      accountSource: account.source,
      phoneNumberId: account.phoneNumberId,
      recipient: parsed.e164,
      templateName,
      category: "utility",
    });
  }
  return wamid ? { ok: true, wamid } : { ok: true };
}
