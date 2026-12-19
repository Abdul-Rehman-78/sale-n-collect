import "server-only";
import type { InboxAttachmentSource } from "@/lib/whatsapp/inbox/dynamic-attachment";
import { recordBusinessSend } from "@/lib/whatsapp/inbox/record-outbound";
import { recordWhatsAppUsageEvent } from "@/lib/whatsapp/pricing/usage-events";
import { recordDocumentSend } from "@/lib/collections/whatsapp-billing/document-send-log";

import { resolveCompanyForTenant } from "@/lib/company-context";
import { db } from "@/lib/db";
import { loadDocumentPdfAttachment } from "@/lib/document-email/send-document-email";
import { parsePkMobile } from "@/lib/phone-pk";
import { assertMessageTemplateGrant } from "@/lib/superadmin/message-template-grants";
import { mapWhatsAppErrorCode } from "@/lib/whatsapp/client";
import { resolveCompanyWhatsAppSendingAccount } from "@/lib/whatsapp/company-connection";
import { getMetaTemplateApproval, getMetaTemplateApprovalForWaba } from "@/lib/whatsapp/meta-message-templates";
import {
  formatPartyDocumentDate,
  formatPartyDocumentMoney,
  isPartyWhatsAppDocument,
  partyDocumentLabel,
  partyDocumentPdfName,
  PARTY_DOCUMENT_SEND_LIMIT,
  runPartyDocumentSends,
  summarizePartyCollections,
  type PartyDocumentSendRowResult,
  type PartyWhatsAppBlock,
  type PartyWhatsAppDocumentRow,
  type PartyWhatsAppKind,
  type PartyWhatsAppSheet,
} from "@/lib/whatsapp/party-document-rules";
import { whatsAppSkipMessage, WHATSAPP_GRAPH_API_BASE } from "@/lib/whatsapp/platform-account";
import { resolveBillingTemplateSend } from "@/lib/collections/whatsapp-billing/template-send";
import {
  buildPartyDocumentPayload,
  buildPartyDocumentPayloadFromBody,
  getWhatsAppTemplateName,
  type PartyDocumentMessageValues,
} from "@/lib/whatsapp/templates";
import { uploadWhatsAppDocument } from "@/lib/whatsapp/upload-media";
import { documentPayableAmount } from "@/lib/invoice-templates/utility-bill/payable-total";
import type { Document, Party, Receivable } from "@/types/database";

function templateNotApprovedMessage(templateName: string): string {
  return `${templateName} must be approved on this WhatsApp account.`;
}

const TEMPLATE_NOT_APPROVED = templateNotApprovedMessage("erp_party_document");

/** Chooses a template other than the default erp_party_document "Document notice". */
export type PartyDocumentTemplateChoice = { templateName: string; noticeType: string };

export type { PartyWhatsAppBlock, PartyWhatsAppDocumentRow, PartyWhatsAppSheet };

type FetchImpl = typeof fetch;

function partyKindOf(party: Party): PartyWhatsAppKind {
  return party.kind === "vendor" ? "vendor" : "customer";
}

function toRow(document: Document): PartyWhatsAppDocumentRow {
  const number = document.number || document.id;
  return {
    id: document.id,
    type: document.type,
    label: partyDocumentLabel(document.type),
    number,
    dateLabel: formatPartyDocumentDate(document.date),
    totalLabel: formatPartyDocumentMoney(documentPayableAmount(document)),
    fileName: partyDocumentPdfName(number),
  };
}

function blockForSkip(reason: "disabled" | "unconfigured" | "company_not_ready"): PartyWhatsAppBlock {
  if (reason === "disabled") return "disabled";
  if (reason === "company_not_ready") return "company_not_ready";
  return "unconfigured";
}

async function sendingGate(
  tenantId: string,
  fetchImpl: FetchImpl,
  options?: { templateOverride?: string; skipApprovalCheck?: boolean },
): Promise<
  | { ok: true; account: Extract<Awaited<ReturnType<typeof resolveCompanyWhatsAppSendingAccount>>, { status: "ready" }> }
  | { ok: false; message: string; code: PartyWhatsAppBlock }
> {
  const account = await resolveCompanyWhatsAppSendingAccount(tenantId);
  if (account.status === "skipped") {
    return { ok: false, code: blockForSkip(account.reason), message: whatsAppSkipMessage(account.reason) };
  }
  if (options?.skipApprovalCheck) return { ok: true, account };
  const templateName = options?.templateOverride ?? getWhatsAppTemplateName("party_document");
  const approval =
    account.source === "own" && account.wabaId
      ? await getMetaTemplateApprovalForWaba({
          templateName,
          wabaId: account.wabaId,
          accessToken: account.accessToken,
          fetchImpl,
        })
      : await getMetaTemplateApproval(templateName);
  if (approval.state !== "approved") {
    return { ok: false, code: "not_approved", message: templateNotApprovedMessage(templateName) };
  }
  return { ok: true, account };
}

export async function loadPartyWhatsAppSheet(
  tenantId: string,
  partyId: string,
  fetchImpl: FetchImpl = fetch,
): Promise<PartyWhatsAppSheet | { ok: false; message: string }> {
  const party = await db.party.findFirst({ where: { id: partyId, tenantId } });
  if (!party) return { ok: false, message: "Party not found." };
  const kind = partyKindOf(party);
  const [documents, receivables, company, gate] = await Promise.all([
    db.document.findMany({
      where: { tenantId, partyId, status: "posted", cancelled: false },
      orderBy: { date: "desc" },
    }),
    db.receivable.findMany({ where: { tenantId } }),
    resolveCompanyForTenant(tenantId),
    sendingGate(tenantId, fetchImpl).catch(() => ({
      ok: false as const,
      code: "not_approved" as const,
      message: TEMPLATE_NOT_APPROVED,
    })),
  ]);
  const rows = documents.filter((document) => isPartyWhatsAppDocument(kind, document)).map(toRow);
  const collections = summarizePartyCollections({
    partyId: party.id,
    partyName: party.name,
    receivables: receivables.map((row: Receivable) => ({
      partyId: row.partyId,
      partyName: row.partyName,
      dueDate: row.dueDate,
      amountTotal: row.amountTotal,
      amountPaid: row.amountPaid,
      status: row.status,
      deletedAt: row.deletedAt,
    })),
  });
  return {
    partyId: party.id,
    partyName: party.name,
    partyKind: kind,
    phone: party.phone ?? "",
    companyName: company?.name ?? "",
    dueDate: collections.dueDate,
    balanceAmount: collections.balanceAmount,
    documents: rows,
    sendBlocked: gate.ok ? null : gate.code,
    sendBlockedReason: gate.ok ? null : gate.message,
  };
}

async function postPartyTemplate(args: {
  account: Extract<Awaited<ReturnType<typeof resolveCompanyWhatsAppSendingAccount>>, { status: "ready" }>;
  toE164: string;
  mediaId: string;
  filename: string;
  documentId: string;
  pdf?: Buffer;
  attachmentSource?: InboxAttachmentSource;
  values: PartyDocumentMessageValues;
  fetchImpl: FetchImpl;
  /** Approved body of a non-default template. Absent for the default erp_party_document. */
  template?: { templateName: string; body: string };
}): Promise<{ ok: true; wamid?: string } | { ok: false; message: string }> {
  const templateName = args.template?.templateName ?? getWhatsAppTemplateName("party_document");
  const payload = args.template
    ? buildPartyDocumentPayloadFromBody({
        to: args.toE164,
        templateName,
        mediaId: args.mediaId,
        filename: args.filename,
        values: args.values,
        body: args.template.body,
      })
    : buildPartyDocumentPayload({
        to: args.toE164,
        templateName,
        mediaId: args.mediaId,
        filename: args.filename,
        values: args.values,
      });
  const response = await args.fetchImpl(`${WHATSAPP_GRAPH_API_BASE}/${args.account.phoneNumberId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${args.account.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  let body: { messages?: Array<{ id?: string }>; error?: { code?: number } } = {};
  try {
    body = (await response.json()) as typeof body;
  } catch {
    body = {};
  }
  if (!response.ok || body.error) {
    const code = body.error?.code ?? response.status;
    console.warn(
      JSON.stringify({
        event: "whatsapp_send_failed",
        kind: "party_document",
        template: templateName,
        documentId: args.documentId,
        code,
        source: args.account.source,
        tenantId: args.account.tenantId,
      }),
    );
    return { ok: false, message: mapWhatsAppErrorCode(body.error?.code) };
  }
  console.log(
    JSON.stringify({
      event: "whatsapp_send",
      kind: "party_document",
      template: templateName,
      documentId: args.documentId,
      wamid: body.messages?.[0]?.id,
      source: args.account.source,
      tenantId: args.account.tenantId,
    }),
  );
  await recordBusinessSend({source:args.account.source,wabaId:args.account.wabaId,accessToken:args.account.accessToken,tenantId:args.account.tenantId,phoneNumberId:args.account.phoneNumberId,to:args.toE164,wamid:body.messages?.[0]?.id,payload,text:Object.values(args.values).join(' · '),mediaId:args.mediaId,filename:args.filename,pdf:args.pdf,attachmentSource:args.attachmentSource});
  if (args.account.tenantId && body.messages?.[0]?.id) {
    await recordWhatsAppUsageEvent({
      tenantId: args.account.tenantId,
      providerMessageId: body.messages[0].id,
      accountSource: args.account.source,
      phoneNumberId: args.account.phoneNumberId,
      recipient: args.toE164,
      templateName,
      category: "utility",
    });
  }
  return { ok: true, wamid: body.messages?.[0]?.id };
}

export async function sendPartyWhatsAppDocuments(args: {
  tenantId: string;
  partyId: string;
  phone: string;
  documentIds: string[];
  /** Optional template chosen in settings (e.g. First Notice). Defaults to erp_party_document. */
  template?: PartyDocumentTemplateChoice;
  fetchImpl?: FetchImpl;
  /** Who sent it, for delivery history. */
  actor?: string;
  createdBy?: string | null;
}): Promise<
  { ok: true; results: PartyDocumentSendRowResult[] } | { ok: false; message: string; code?: PartyWhatsAppBlock }
> {
  const fetchImpl = args.fetchImpl ?? fetch;
  const ids = args.documentIds.map((id) => id.trim()).filter(Boolean);
  if (ids.length === 0) return { ok: false, message: "Select a document to send." };
  if (ids.length > PARTY_DOCUMENT_SEND_LIMIT) {
    return { ok: false, message: "Select at most 25 documents." };
  }

  try {
    await assertMessageTemplateGrant(args.tenantId, "document-whatsapp");
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "This messaging template is not enabled for your company." };
  }

  const parsed = parsePkMobile(args.phone);
  if (!parsed.ok) return { ok: false, message: parsed.message };
  if (parsed.blank) return { ok: false, message: "WhatsApp number is required." };

  const party = await db.party.findFirst({ where: { id: args.partyId, tenantId: args.tenantId } });
  if (!party) return { ok: false, message: "Party not found." };

  const defaultName = getWhatsAppTemplateName("party_document");
  const isCustomTemplate = Boolean(args.template && args.template.templateName !== defaultName);
  const gate = await sendingGate(args.tenantId, fetchImpl, {
    templateOverride: args.template?.templateName,
    skipApprovalCheck: isCustomTemplate,
  });
  if (!gate.ok) return gate;

  let chosen: { templateName: string; body: string } | undefined;
  if (isCustomTemplate && args.template) {
    const prepared = await resolveBillingTemplateSend({
      tenantId: args.tenantId,
      templateName: args.template.templateName,
      account: gate.account,
      fetchImpl,
    });
    if (!prepared.ok) return { ok: false, message: prepared.error, code: "not_approved" };
    chosen = { templateName: args.template.templateName, body: prepared.body };
  }

  await db.party.update({ where: { id: party.id }, data: { phone: parsed.e164 } });

  const kind = partyKindOf(party);
  const company = await resolveCompanyForTenant(args.tenantId);
  const receivables = await db.receivable.findMany({ where: { tenantId: args.tenantId } });
  const collections = summarizePartyCollections({
    partyId: party.id,
    partyName: party.name,
    receivables,
  });
  const valuesBase = {
    ...(args.template ? { noticeType: args.template.noticeType } : {}),
    partyName: party.name,
    partyKind: kind,
    companyName: company?.name ?? "",
    dueDate: collections.dueDate,
    balanceAmount: collections.balanceAmount,
  };

  const results = await runPartyDocumentSends({
    orderedIds: ids,
    isPosted: () => true,
    send: async (documentId) => {
      const document = await db.document.findFirst({ where: { id: documentId, tenantId: args.tenantId } });
      if (!document || document.partyId !== party.id || !isPartyWhatsAppDocument(kind, document)) {
        return { ok: false, skipped: true, message: "This document is no longer posted." };
      }
      const row = toRow(document);
      // Every attempt lands in delivery history, so the user sees its status and can retry a failed one.
      const logged = async (
        result: { ok: true; wamid?: string } | { ok: false; message: string },
      ) => {
        await recordDocumentSend({
          tenantId: args.tenantId,
          documentType: document.type,
          documentId: document.id,
          documentNumber: row.number,
          partyName: party.name,
          phone: parsed.e164,
          ok: result.ok,
          ...(result.ok ? { wamid: result.wamid } : { error: result.message }),
          actor: args.actor,
          createdBy: args.createdBy,
        });
        return result;
      };
      const attachment = await loadDocumentPdfAttachment(document.type, document, party.name);
      if (!attachment?.content.length) {
        return logged({ ok: false, message: "Could not generate the document PDF for WhatsApp." });
      }
      const upload = await uploadWhatsAppDocument(attachment.content, {
        fetchImpl,
        filename: attachment.filename || row.fileName,
        accessToken: gate.account.accessToken,
        phoneNumberId: gate.account.phoneNumberId,
      });
      if (!upload.ok) return logged({ ok: false, message: upload.message });
      return logged(await postPartyTemplate({
        account: gate.account,
        toE164: parsed.e164,
        mediaId: upload.mediaId,
        filename: attachment.filename || row.fileName,
        documentId: document.id,
        fetchImpl,
        template: chosen,
        pdf: attachment.content,
        attachmentSource: {
          kind: "erp_document",
          ref: { documentType: document.type, documentId: document.id, partyName: party.name },
        },
        values: {
          ...valuesBase,
          documentLabel: row.label,
          documentNumber: row.number,
          documentDate: row.dateLabel,
          totalAmount: row.totalLabel,
        },
      }));
    },
  });

  return { ok: true, results };
}

/** Send a pre-rendered PDF (e.g. a collection invoice) using a party-document WhatsApp template. */
export async function sendPartyPdfWithTemplate(args: {
  tenantId: string;
  toE164: string;
  documentId: string;
  pdf: Buffer;
  filename: string;
  values: PartyDocumentMessageValues;
  template: PartyDocumentTemplateChoice;
  fetchImpl?: FetchImpl;
}): Promise<{ ok: true; wamid?: string } | { ok: false; message: string }> {
  const fetchImpl = args.fetchImpl ?? fetch;
  const defaultName = getWhatsAppTemplateName("party_document");
  const isCustomTemplate = args.template.templateName !== defaultName;
  const gate = await sendingGate(args.tenantId, fetchImpl, {
    templateOverride: args.template.templateName,
    skipApprovalCheck: isCustomTemplate,
  });
  if (!gate.ok) return { ok: false, message: gate.message };

  let chosen: { templateName: string; body: string } | undefined;
  if (isCustomTemplate) {
    const prepared = await resolveBillingTemplateSend({
      tenantId: args.tenantId,
      templateName: args.template.templateName,
      account: gate.account,
      fetchImpl,
    });
    if (!prepared.ok) return { ok: false, message: prepared.error };
    chosen = { templateName: args.template.templateName, body: prepared.body };
  }

  const upload = await uploadWhatsAppDocument(args.pdf, {
    phoneNumberId: gate.account.phoneNumberId,
    accessToken: gate.account.accessToken,
    filename: args.filename,
    fetchImpl,
  });
  if (!upload.ok) return { ok: false, message: upload.message };

  return postPartyTemplate({
    account: gate.account,
    toE164: args.toE164,
    mediaId: upload.mediaId,
    filename: args.filename,
    documentId: args.documentId,
    pdf: args.pdf,
    values: { ...args.values, noticeType: args.template.noticeType },
    template: chosen,
    fetchImpl,
  });
}
